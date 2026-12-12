"""Fundamentals job: annual statements (Yahoo) → our ratios → Financial Quality score → MongoDB.

Writes to `financialfundamentals` with source "econex_statements", one document per company per
fiscal year (unique on symbol + source + asOfDate, where asOfDate is the period-end date). The
newest year of each company carries `isLatest: true` and the Financial Quality score.

These documents live beside the provider's own key statistics (source "yahoo_key_statistics");
readers must always filter by source.

CLI:  python -m src.fundamentals.pipeline
"""
from __future__ import annotations

import logging
import time
from datetime import datetime, timezone

from pymongo import UpdateOne
from pymongo.database import Database

from src.core import db as dbm
from src.core.config import get_settings
from src.fundamentals.quality import financial_quality, valuation_inputs
from src.fundamentals.statements import compute_ratios, extract_years
from src.ingestion import yahoo
from src.ingestion.market_pipeline import _record_source
from src.market.universe import Universe, load_universe

log = logging.getLogger("fundamentals")
SOURCE = "econex_statements"
FQ_VERSION = "fq-v1.0"
PE_LOW_FLAG = 3
NOTE = ("Ratios computed by ECONEX from annual statements as published on Yahoo Finance "
        "(consolidated, in the reporting currency). Definitions: docs/methodology. Verify against the company's annual report.")


def run_fundamentals(db: Database, uni: Universe, fetched: dict | None = None) -> dict:
    """`fetched` lets tests inject statements ({ticker: {income, balance, cashflow}})."""
    dbm.ensure_collections(db)
    at = datetime.now(timezone.utc)
    statements = fetched if fetched is not None else yahoo.fetch_statements_many([s.provider_ticker for s in uni.stocks])
    caps = {c["symbol"]: c.get("marketCap") for c in db[dbm.COMPANIES].find({}, {"symbol": 1, "marketCap": 1})}

    ops, latest_rows, missing = [], [], []
    for s in uni.stocks:
        st = statements.get(s.provider_ticker)
        years = compute_ratios(extract_years(st["income"], st["balance"], st["cashflow"]), s.sector) if st else []
        if not years:
            missing.append(s.symbol)
            continue
        currency = st.get("currency") or "unknown"
        for i, y in enumerate(years):
            ratios, flags = dict(y["ratios"]), list(y["flags"])
            if i == 0:  # valuation only makes sense for the latest year against today's market cap
                if currency == "INR":
                    ratios.update(valuation_inputs(caps.get(s.symbol), y["raw"]["netIncome"], y["raw"]["equity"]))
                    if ratios["pe"] is not None and ratios["pe"] < PE_LOW_FLAG:
                        flags.append(f"P/E below {PE_LOW_FLAG} usually means a one-off gain (for example a demerger "
                                     "or asset sale) in the latest year. Treat the P/E with caution.")
                else:
                    ratios.update({"pe": None, "pb": None})
                    flags.append(f"Statements are reported in {currency}, while the market price is in INR, so P/E and "
                                 "P/B are not computed. Percent ratios (ROE, margins, growth) are unaffected.")
                latest_rows.append({"symbol": s.symbol, "sector": s.sector, "values": ratios})
            pe_dt = datetime(y["periodEnd"].year, y["periodEnd"].month, y["periodEnd"].day, tzinfo=timezone.utc)
            ops.append(UpdateOne(
                {"symbol": s.symbol, "source": SOURCE, "asOfDate": y["periodEnd"].isoformat()},
                {"$set": {"fiscalYear": y["fiscalYear"], "periodEnd": pe_dt, "sector": s.sector, "raw": y["raw"],
                          "ebitUsed": y["ebitUsed"], "ratios": ratios, "notMeaningful": y["notMeaningful"],
                          "flags": flags, "isLatest": i == 0, "currency": currency, "basis": "consolidated",
                          "asOf": at, "note": NOTE},
                 "$unset": {"financialQuality": ""}},
                upsert=True))

    fq = financial_quality(latest_rows)
    for row in latest_rows:
        q = fq[row["symbol"]]
        ops.append(UpdateOne({"symbol": row["symbol"], "source": SOURCE, "isLatest": True},
                             {"$set": {"financialQuality": {**q, "methodologyVersion": FQ_VERSION, "computedAt": at,
                                                            "universeSize": len(latest_rows)}}}))
    if ops:
        # The isLatest flag moves forward when a new fiscal year appears: clear it first.
        db[dbm.FUNDAMENTALS].update_many({"source": SOURCE, "symbol": {"$in": [r["symbol"] for r in latest_rows]}},
                                         {"$set": {"isLatest": False}})
        db[dbm.FUNDAMENTALS].bulk_write(ops, ordered=True)

    scored = sum(1 for v in fq.values() if v["score"] is not None)
    _record_source(db, "yahoo_statements", bool(latest_rows), len(latest_rows),
                   None if not missing else f"no statements: {', '.join(missing)}", failedSymbols=missing,
                   freshness="ANNUAL")
    return {"companies": len(latest_rows), "yearDocs": len(ops) - len(latest_rows), "scored": scored, "missing": missing}


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    settings = get_settings()
    t0 = time.time()
    result = run_fundamentals(dbm.get_db(), load_universe(settings.universe_path))
    log.info("fundamentals finished in %.1fs: %s", time.time() - t0, result)


if __name__ == "__main__":
    main()

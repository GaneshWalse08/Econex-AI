"""Fundamentals job: annual statements (Yahoo) → our ratios → Financial Quality score → MongoDB.

Writes to `financialfundamentals`:
  source "econex_statements": one document per company per fiscal year (unique on symbol + source +
    asOfDate = period-end date), with raw fields, our ratios and the statement `tables`. The newest
    year carries `isLatest: true`, the Financial Quality score (with its inputs), the trailing-twelve-
    month figures, the holders snapshot and the rule-based pros and cons.
  source "econex_quarterly": one document per company per quarter (quarters accumulate over time).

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
from src.fundamentals.analysis import pros_and_cons, sector_medians
from src.fundamentals.presentation import annual_tables, holders_snapshot, profit_and_loss, ttm
from src.fundamentals.quality import financial_quality, valuation_inputs
from src.fundamentals.statements import FINANCIAL_SECTORS, compute_ratios, extract_quarters, extract_years
from src.ingestion import yahoo
from src.ingestion.market_pipeline import _record_source
from src.market.universe import Universe, load_universe

log = logging.getLogger("fundamentals")
SOURCE = "econex_statements"
QSOURCE = "econex_quarterly"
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
    per_company: dict[str, dict] = {}
    for s in uni.stocks:
        st = statements.get(s.provider_ticker)
        years = compute_ratios(extract_years(st["income"], st["balance"], st["cashflow"]), s.sector) if st else []
        if not years:
            missing.append(s.symbol)
            continue
        currency = st.get("currency") or "unknown"
        financial = s.sector in FINANCIAL_SECTORS
        for y in years:
            y["tables"] = annual_tables(y["raw"], financial)
        quarters = extract_quarters(st.get("qIncome"), st.get("qBalance"))
        for q in quarters:
            q["pl"] = profit_and_loss(q["raw"], financial)
            q_dt = datetime(q["periodEnd"].year, q["periodEnd"].month, q["periodEnd"].day, tzinfo=timezone.utc)
            ops.append(UpdateOne(
                {"symbol": s.symbol, "source": QSOURCE, "asOfDate": q["periodEnd"].isoformat()},
                {"$set": {"periodEnd": q_dt, "sector": s.sector, "raw": q["raw"], "pl": q["pl"], "currency": currency,
                          "basis": "consolidated", "asOf": at, "note": NOTE}},
                upsert=True))
        trailing = ttm(quarters, financial)
        cap = caps.get(s.symbol)
        pe_ttm = (cap / trailing["netProfit"] if currency == "INR" and cap and trailing and trailing.get("netProfit")
                  and trailing["netProfit"] > 0 else None)
        per_company[s.symbol] = {"years": years, "financial": financial, "sector": s.sector, "peTtm": pe_ttm}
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
                per_company[s.symbol]["peDisplay"] = pe_ttm if pe_ttm is not None else ratios.get("pe")
                per_company[s.symbol]["peBasis"] = "ttm" if pe_ttm is not None else ("fy" if ratios.get("pe") else None)
            pe_dt = datetime(y["periodEnd"].year, y["periodEnd"].month, y["periodEnd"].day, tzinfo=timezone.utc)
            ops.append(UpdateOne(
                {"symbol": s.symbol, "source": SOURCE, "asOfDate": y["periodEnd"].isoformat()},
                {"$set": {"fiscalYear": y["fiscalYear"], "periodEnd": pe_dt, "sector": s.sector, "raw": y["raw"],
                          "ebitUsed": y["ebitUsed"], "ratios": ratios, "notMeaningful": y["notMeaningful"],
                          "flags": flags, "isLatest": i == 0, "currency": currency, "basis": "consolidated",
                          "tables": y["tables"], "asOf": at, "note": NOTE,
                          **({"ttm": trailing, "peTtm": pe_ttm, "holders": holders_snapshot(st.get("holders")),
                              "holdersAsOf": at} if i == 0 else {})},
                 "$unset": {"financialQuality": "", **({} if i == 0 else {"ttm": "", "peTtm": "", "holders": "",
                                                                           "holdersAsOf": "", "analysis": ""})}},
                upsert=True))

    sectors = {sym: c["sector"] for sym, c in per_company.items()}
    pe_medians = sector_medians({sym: c.get("peDisplay") for sym, c in per_company.items()}, sectors)
    for sym, c in per_company.items():
        analysis = pros_and_cons(c["years"], c["financial"], c.get("peDisplay"), pe_medians.get(c["sector"]), c["sector"])
        ops.append(UpdateOne({"symbol": sym, "source": SOURCE, "isLatest": True},
                             {"$set": {"analysis": {**analysis, "peBasis": c.get("peBasis"), "computedAt": at}}}))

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
    return {"companies": len(latest_rows), "operations": len(ops), "scored": scored, "missing": missing}


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    settings = get_settings()
    t0 = time.time()
    result = run_fundamentals(dbm.get_db(), load_universe(settings.universe_path))
    log.info("fundamentals finished in %.1fs: %s", time.time() - t0, result)


if __name__ == "__main__":
    main()

from datetime import datetime

import numpy as np
import pandas as pd

from src.ingestion import transforms
from src.market.calendar import IST
from src.market.universe import Instrument, parse_universe


def frame(closes, dates):
    return pd.DataFrame({
        "open": [10.0] * len(closes), "high": [11.0] * len(closes), "low": [9.0] * len(closes),
        "close": closes, "adjClose": closes, "volume": [100.0] * len(closes),
        "dividends": [0.0] * len(closes), "splits": [0.0] * len(closes),
    }, index=pd.to_datetime(dates))


QUOTE = {"price": 10.7, "quoteTime": datetime(2026, 12, 11, 15, 39, tzinfo=IST), "dayHigh": 11.5, "dayLow": 8.5}


def test_missing_close_patched_from_same_session_quote_after_close():
    f = frame([10.0, np.nan], ["2026-12-10", "2026-12-11"])
    out, patched = transforms.patch_missing_close(f, QUOTE, datetime(2026, 12, 11, 18, 0, tzinfo=IST))
    assert len(patched) == 1
    last = out.iloc[-1]
    assert last["close"] == 10.7 and last["src"] == "quote"
    assert last["high"] == 11.5 and last["low"] == 8.5
    assert out.iloc[0]["src"] == "chart"


def test_missing_close_dropped_during_session_or_without_matching_quote():
    f = frame([10.0, np.nan], ["2026-12-10", "2026-12-11"])
    during, p1 = transforms.patch_missing_close(f, QUOTE, datetime(2026, 12, 11, 14, 0, tzinfo=IST))
    stale_quote = {**QUOTE, "quoteTime": datetime(2026, 12, 10, 15, 30, tzinfo=IST)}
    mismatch, p2 = transforms.patch_missing_close(f, stale_quote, datetime(2026, 12, 11, 18, 0, tzinfo=IST))
    for out, p in ((during, p1), (mismatch, p2)):
        assert p == [] and len(out) == 1  # never forward-filled


def test_split_detection_only_for_newer_splits():
    f = frame([10.0, 5.0], ["2026-12-10", "2026-12-11"])
    f.loc[pd.Timestamp("2026-12-11"), "splits"] = 2.0
    assert transforms.has_new_split(f, None) == datetime(2026, 12, 11)
    assert transforms.has_new_split(f, datetime(2026, 12, 11)) is None
    assert transforms.has_new_split(frame([1.0], ["2026-12-11"]), None) is None


def test_quote_doc_uses_stored_prev_close():
    inst = Instrument("INFY", "INFY.NS", "stock", "Information Technology")
    doc = transforms.build_quote_doc(inst, {**QUOTE, "volume": 1000.0}, 10.0, datetime(2026, 12, 11, 18, 0, tzinfo=IST), "Infosys")
    assert doc["changePct"] == 7.0 or abs(doc["changePct"] - 7.0) < 1e-9
    assert doc["tradedValue"] == 10700.0 and doc["freshness"] == "EOD" and doc["name"] == "Infosys"


def test_universe_parsing_and_duplicate_guard():
    raw = {"version": "t", "companies": [{"symbol": "A", "sector": "IT"}],
           "indices": [{"symbol": "^NSEI", "name": "NIFTY 50", "kind": "broad"}]}
    u = parse_universe(raw)
    assert u.stocks[0].provider_ticker == "A.NS" and u.indices[0].provider_ticker == "^NSEI"
    raw["companies"].append({"symbol": "A", "sector": "IT"})
    try:
        parse_universe(raw)
        raise AssertionError("duplicate not detected")
    except ValueError:
        pass


def test_real_universe_config_is_valid():
    from src.core.config import SERVICE_ROOT
    from src.market.universe import load_universe
    u = load_universe(SERVICE_ROOT / "config" / "universe.json")
    assert len(u.stocks) >= 100 and all(s.sector for s in u.stocks)


def test_new_dividend_detected_once():
    f = frame([10.0, 10.0], ["2026-12-10", "2026-12-11"])
    f.loc[pd.Timestamp("2026-12-10"), "dividends"] = 5.0
    assert transforms.has_new_action(f, "dividends", None) == datetime(2026, 12, 10)
    assert transforms.has_new_action(f, "dividends", datetime(2026, 12, 10)) is None
    assert transforms.has_new_action(f, "dividends", datetime(2026, 11, 1)) == datetime(2026, 12, 10)

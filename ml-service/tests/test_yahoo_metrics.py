"""Pure-function tests for the Yahoo profile metric mapping (no network)."""
import pytest

from src.ingestion.yahoo import dividend_yield, profile_metrics


def test_dividend_yield_from_rate_not_broken_yield_field():
    # Observed RELIANCE.NS payload shape: trailing yield fields report 0 although a dividend was paid.
    info = {"currentPrice": 1284.7, "dividendRate": 6.0, "trailingAnnualDividendRate": 0.0,
            "trailingAnnualDividendYield": 0.0, "dividendYield": 0.47}
    assert dividend_yield(info) == pytest.approx(6.0 / 1284.7)
    assert profile_metrics(info)["dividendYield"] == pytest.approx(0.00467, abs=1e-5)


def test_dividend_yield_fallbacks():
    assert dividend_yield({"regularMarketPrice": 100.0, "trailingAnnualDividendRate": 2.0}) == pytest.approx(0.02)
    assert dividend_yield({"currentPrice": 100.0, "dividendRate": 0.0}) == 0.0  # genuine non-payer
    assert dividend_yield({"currentPrice": 100.0}) is None                      # unknown, not zero
    assert dividend_yield({"dividendRate": 5.0}) is None                        # no price

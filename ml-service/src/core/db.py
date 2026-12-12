"""MongoDB access for the ML service (pymongo).

Collection names and document shapes are a shared contract with the backend's Mongoose
models (backend/src/models). Python owns writes to market collections; Node reads them.
"""
from functools import lru_cache

from pymongo import MongoClient
from pymongo.database import Database

from src.core.config import get_settings

COMPANIES = "companies"
STOCKS = "stocks"
HISTORICAL_PRICES = "historicalprices"
MARKET_SNAPSHOTS = "marketsnapshots"
FUNDAMENTALS = "financialfundamentals"
DATA_SOURCES = "datasourcemetadata"
ESG_METRICS = "esgmetrics"
ESG_SCORES = "esgscores"
ESG_REPORTS = "esgreports"
ESG_QUALITY = "esgdataquality"
ESG_METHODS = "esgmethodcomparisons"

TIMESERIES_OPTIONS = {"timeField": "date", "metaField": "meta", "granularity": "hours"}


@lru_cache
def get_client() -> MongoClient:
    return MongoClient(get_settings().mongodb_uri, serverSelectionTimeoutMS=10000, tz_aware=True)


def get_db() -> Database:
    # Database name comes from the URI path (…/econex); MongoClient exposes it as the default DB.
    return get_client().get_default_database()


def ensure_collections(db: Database) -> None:
    """Create the time-series price collection and indexes if missing (idempotent)."""
    existing = set(db.list_collection_names())
    if HISTORICAL_PRICES not in existing:
        db.create_collection(HISTORICAL_PRICES, timeseries=TIMESERIES_OPTIONS)
    db[HISTORICAL_PRICES].create_index([("meta.symbol", 1), ("date", 1)])
    db[COMPANIES].create_index("symbol", unique=True)
    db[COMPANIES].create_index("sector")
    db[STOCKS].create_index("symbol", unique=True)
    db[STOCKS].create_index("changePct")
    db[STOCKS].create_index("sector")
    db[MARKET_SNAPSHOTS].create_index("asOf")
    # Snapshots are short-term operational data: expire after 30 days.
    db[MARKET_SNAPSHOTS].create_index("createdAt", expireAfterSeconds=30 * 24 * 3600, name="ttl_createdAt")
    db[FUNDAMENTALS].create_index([("symbol", 1), ("source", 1), ("asOfDate", 1)], unique=True)
    db[FUNDAMENTALS].create_index([("source", 1), ("isLatest", 1)])
    db[DATA_SOURCES].create_index("source", unique=True)
    db[ESG_METRICS].create_index([("symbol", 1), ("fiscalYear", 1)], unique=True)
    db[ESG_SCORES].create_index([("symbol", 1), ("fiscalYear", 1), ("methodologyVersion", 1)], unique=True)
    db[ESG_SCORES].create_index([("methodologyVersion", 1), ("isLatest", 1), ("esgScore", -1)])
    db[ESG_QUALITY].create_index([("symbol", 1), ("fiscalYear", 1)], unique=True)
    db[ESG_REPORTS].create_index("sha256", unique=True)
    db[ESG_METHODS].create_index([("reportingCycle", 1), ("methodologyVersion", 1)], unique=True)

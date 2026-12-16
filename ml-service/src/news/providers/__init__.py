"""News providers behind one interface (base.NewsProvider). The rest of the pipeline only sees base.Article,
so a provider can be replaced by adding one file here and changing NEWS_PROVIDER."""
from __future__ import annotations

from src.news.providers.base import NewsProvider


def get_provider(name: str) -> NewsProvider:
    if name == "marketaux":
        from src.news.providers.marketaux import MarketauxProvider
        return MarketauxProvider()
    if name == "gdelt":
        from src.news.providers.gdelt_provider import GdeltProvider
        return GdeltProvider()
    raise ValueError(f"unknown news provider {name!r}")

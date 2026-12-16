"""What every news provider must deliver."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Protocol


class ProviderError(RuntimeError):
    """The provider could not answer (network, bad request, refused). What was collected so far is kept."""


class QuotaExhausted(ProviderError):
    """The plan's request allowance is used up: stop and wait for the reset, never retry."""


class NotConfigured(ProviderError):
    """No API key in the environment."""


@dataclass
class Article:
    """One article as the provider returned it. Nothing here is guessed: a missing value stays None or empty."""
    provider: str
    provider_id: str | None
    title: str
    url: str
    domain: str | None
    published_at: datetime              # timezone-aware UTC
    timestamp_kind: str                 # "published" (publisher's time) or "first_seen" (GDELT: when its crawler saw it)
    description: str | None = None
    snippet: str | None = None
    highlights: list[str] = field(default_factory=list)      # sentences the provider quotes from the article
    provider_tags: list[dict] = field(default_factory=list)  # provider's own company guesses: kept as a note, never used to link
    category: str | None = None         # the provider's own list name (Finnhub: general, forex, crypto, merger)


@dataclass
class Page:
    articles: list[Article]
    found: int | None = None            # how many articles match in total, when the provider says so
    skipped: int = 0                    # items without a title, link or valid publication time


class NewsProvider(Protocol):
    name: str
    sent: int                           # requests this object has sent, retries included

    def latest(self, page: int = 1, after: datetime | None = None, before: datetime | None = None, purpose: str = "feed") -> Page: ...
    def search(self, names: list[str], page: int = 1, after: datetime | None = None, before: datetime | None = None) -> Page: ...
    def remaining(self) -> int | None: ...

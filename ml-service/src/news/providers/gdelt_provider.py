"""GDELT behind the common interface: the FUTURE FALLBACK. Not called unless NEWS_PROVIDER=gdelt.
It reuses the cautious collector in src.news.gdelt. GDELT gives the time it first SAW an article, not the
publisher's time, so its articles are marked timestamp_kind="first_seen"."""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

from src.news import gdelt
from src.news.providers.base import Article, Page, ProviderError


def to_article(a: dict) -> Article | None:
    title = " ".join((a.get("title") or "").split())
    if not title or not a.get("url") or not a.get("seendate"):
        return None
    return Article(provider="gdelt", provider_id=None, title=title, url=a["url"], domain=a.get("domain"),
                   published_at=gdelt._seen(a["seendate"]), timestamp_kind="first_seen")


class GdeltProvider:
    name = "gdelt"
    sent = 0

    def _query(self, q: str, after: datetime | None, before: datetime | None) -> Page:
        end = before or datetime.now(timezone.utc)
        self.sent += 1
        try:
            reply = gdelt._get({"query": f"{q} sourcecountry:IN sourcelang:english", "mode": "artlist", "maxrecords": gdelt.MAX_RECORDS,
                                "format": "json", "sort": "datedesc", "startdatetime": gdelt._fmt(after or end - timedelta(days=1)),
                                "enddatetime": gdelt._fmt(end)})
        except gdelt.GdeltRefused as e:
            raise ProviderError(str(e)) from None
        if reply.get("error"):
            raise ProviderError(f"GDELT: {reply['error'].strip()}")
        rows = [to_article(a) for a in reply.get("articles") or []]
        return Page([r for r in rows if r], skipped=sum(r is None for r in rows))

    def latest(self, page: int = 1, after: datetime | None = None, before: datetime | None = None, purpose: str = "feed") -> Page:
        return self._query("(stocks OR shares OR Nifty OR Sensex)", after, before) if page == 1 else Page([])

    def search(self, names: list[str], page: int = 1, after: datetime | None = None, before: datetime | None = None) -> Page:
        terms = [f'"{n}"' for n in names if len(n) >= 5 and not any(c in n for c in "&'.")]
        if page > 1 or not terms:
            return Page([])
        return self._query(f"({' OR '.join(terms)})" if len(terms) > 1 else terms[0], after, before)

    def remaining(self) -> None:
        return None


def saved_articles() -> list[Article]:
    out = []
    for f in sorted(gdelt.RAW.glob("*/*.json")) if gdelt.RAW.exists() else []:
        out += [x for x in (to_article(a) for a in json.loads(f.read_text(encoding="utf-8")).get("articles") or []) if x]
    return out

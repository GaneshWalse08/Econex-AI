"""Finnhub market news (https://finnhub.io/docs/api/market-news): world business headlines, free with a key.

Why market news and not company news: Finnhub's company news covers North American companies only. Its market news is mostly
about world markets, so it is collected NEXT TO the Indian feed, not instead of it.

  * Four lists: general, forex, crypto, merger. `minId` returns only articles newer than the last one we hold.
  * Free plan: about 60 requests a minute. One run uses 4. HTTP 429 waits a minute and tries once more.
  * The key travels in a header, never in a link, and is never logged.
  * Finnhub's terms: personal use only, no passing the data on. A public version of ECONEX needs its written approval.
"""
from __future__ import annotations

import html
import json
import logging
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

from src.core.config import get_settings
from src.news.providers.base import Article, NotConfigured, Page, ProviderError

log = logging.getLogger("news.finnhub")
API = "https://finnhub.io/api/v1/news"
UA = "research-data-client/1.0"
CATEGORIES = ("general", "forex", "crypto", "merger")
WAIT_S = {"busy": 60, "error": 5}


def _clean(s) -> str | None:
    s = " ".join(html.unescape(re.sub(r"<[^>]+>", " ", str(s or ""))).split())
    return s or None


def _headline(r: dict) -> str | None:
    """Some headlines end with the source ("… - Reuters"), which is shown separately."""
    t, src = _clean(r.get("headline")), _clean(r.get("source"))
    return re.sub(rf"\s+[-|–]\s+{re.escape(src)}$", "", t, flags=re.I) if t and src else t


def parse(rows: list[dict], category: str) -> tuple[Page, int]:
    """Reply → articles and the highest article id. Items without a headline, link or valid time are dropped, never repaired."""
    out, skipped, top, limit = [], 0, 0, datetime.now(timezone.utc) + timedelta(minutes=15)
    for r in rows:
        title, url, ts, rid = _headline(r), str(r.get("url") or ""), r.get("datetime"), r.get("id")
        top = max(top, rid if isinstance(rid, int) else 0)
        at = datetime.fromtimestamp(ts, timezone.utc) if isinstance(ts, (int, float)) and ts > 0 else None
        if not title or not url.startswith(("http://", "https://")) or at is None or at > limit:
            skipped += 1
            continue
        summary = _clean(r.get("summary"))
        out.append(Article(provider="finnhub", provider_id=str(rid) if rid else None, title=title, url=url, domain=_clean(r.get("source")),
                           published_at=at, timestamp_kind="published", description=summary if summary != title else None, category=category))
    return Page(out, None, skipped), top


class FinnhubProvider:
    name = "finnhub"

    def __init__(self, key: str | None = None, opener=urllib.request.urlopen, sleep=time.sleep):
        if key is None:
            secret = get_settings().finnhub_api_key
            key = secret.get_secret_value().strip() if secret else None
        if not key:
            raise NotConfigured("FINNHUB_API_KEY is not set in ml-service/.env")
        self._key, self._open, self._sleep, self.sent = key, opener, sleep, 0

    def news(self, category: str, min_id: int = 0) -> tuple[Page, int]:
        url = f"{API}?{urllib.parse.urlencode({'category': category, **({'minId': min_id} if min_id else {})})}"
        why = ""
        for attempt in range(2):
            self.sent += 1
            try:
                req = urllib.request.Request(url, headers={"User-Agent": UA, "X-Finnhub-Token": self._key})
                with self._open(req, timeout=30) as r:
                    body = json.loads(r.read().decode("utf-8", "replace"))
                if not isinstance(body, list):
                    raise ProviderError("Finnhub sent an unexpected reply")
                return parse(body, category)
            except urllib.error.HTTPError as e:
                if e.code in (401, 403):
                    raise ProviderError(f"Finnhub did not accept the API key (HTTP {e.code})") from None
                if e.code != 429 and e.code < 500:
                    raise ProviderError(f"Finnhub refused the request (HTTP {e.code})") from None
                why, wait = f"HTTP {e.code}", WAIT_S["busy" if e.code == 429 else "error"]
            except (urllib.error.URLError, TimeoutError, ConnectionError, json.JSONDecodeError) as e:
                why, wait = type(e).__name__, WAIT_S["error"]
            if attempt == 0:
                log.warning("finnhub %s: %s, one retry in %d s", category, why, wait)
                self._sleep(wait)
        raise ProviderError(f"Finnhub did not answer ({why})")

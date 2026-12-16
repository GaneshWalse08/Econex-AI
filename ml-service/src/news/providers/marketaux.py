"""Marketaux (https://www.marketaux.com/documentation): live Indian financial news.

Returns headline, description, a short snippet, link and publication time (UTC); never the full article.
Free plan: 25 requests a day, 3 articles per request, shared by everything using the key.

  * Every attempt, including a retry, is counted in the database BEFORE it is sent (src/news/usage.py) and checked
    against the X-UsageLimit-Remaining header of the reply.
  * HTTP 402 (daily allowance used) raises QuotaExhausted at once. It is never retried.
  * HTTP 429 (too many in a minute) waits for Retry-After or 60 s. Network errors and 5xx wait 5, then 30 s: three attempts at most.
  * Every reply is saved under data/raw/news/marketaux/. The API token is never logged or saved.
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
from pathlib import Path

from src.core.config import SERVICE_ROOT, get_settings
from src.news.providers.base import Article, NotConfigured, Page, ProviderError, QuotaExhausted
from src.news.usage import Usage

log = logging.getLogger("news.marketaux")
API = "https://api.marketaux.com/v1/news/all"
UA = "research-data-client/1.0"
RAW = SERVICE_ROOT / "data" / "raw" / "news" / "marketaux"
BACKOFF_S = (5, 30)
GAP_S = 2.0


def _clean(s: str | None) -> str | None:
    s = " ".join(html.unescape(re.sub(r"<[^>]+>", "", s or "")).split())
    return s or None


def _when(s: str | None) -> datetime | None:
    try:
        d = datetime.fromisoformat((s or "").replace("Z", "+00:00"))
    except ValueError:
        return None
    return d.astimezone(timezone.utc) if d.tzinfo else d.replace(tzinfo=timezone.utc)  # docs: all dates are UTC


def parse(payload: dict) -> Page:
    """Provider reply → articles. Items without a title, link or valid time are dropped and counted, never repaired."""
    out, skipped = [], 0
    for a in payload.get("data") or []:
        title, url, at = _clean(a.get("title")), a.get("url"), _when(a.get("published_at"))
        if not title or not str(url or "").startswith(("http://", "https://")) or at is None \
                or at > datetime.now(timezone.utc) + timedelta(minutes=15):
            skipped += 1
            continue
        ents = a.get("entities") or []
        marks = [re.sub(r"\[\+\d+ characters\]$", "", _clean(h.get("highlight")) or "") for e in ents for h in e.get("highlights") or []]
        out.append(Article(
            provider="marketaux", provider_id=a.get("uuid"), title=title, url=url, domain=a.get("source"), published_at=at,
            timestamp_kind="published", description=_clean(a.get("description")), snippet=_clean(a.get("snippet")),
            highlights=list(dict.fromkeys(m for m in marks if m)),
            provider_tags=[{"symbol": e.get("symbol"), "name": e.get("name"), "matchScore": e.get("match_score")} for e in ents]))
    return Page(out, (payload.get("meta") or {}).get("found"), skipped)


class MarketauxProvider:
    name = "marketaux"

    def __init__(self, token: str | None = None, raw: Path = RAW, sleep=time.sleep, opener=urllib.request.urlopen,
                 usage: Usage | None = None):
        if token is None:
            secret = get_settings().marketaux_api_token
            token = secret.get_secret_value().strip() if secret else None
        if not token:
            raise NotConfigured("MARKETAUX_API_TOKEN is not set in ml-service/.env")
        self._token, self._raw, self._sleep, self._open = token, raw, sleep, opener
        if usage is None:
            from src.core.db import get_db
            usage = Usage(get_db(), self.name, get_settings().marketaux_daily_limit)
        self.usage, self.sent = usage, 0  # sent: attempts made by this object, retries included
        self._last = 0.0

    def remaining(self) -> int:
        return self.usage.remaining()

    # ---- requests
    def _get(self, params: dict, purpose: str) -> dict:
        shown = dict(params)
        for attempt in range(len(BACKOFF_S) + 1):
            gap = GAP_S - (time.monotonic() - self._last)
            if gap > 0:
                self._sleep(gap)
            self._last = time.monotonic()
            key = self.usage.reserve(purpose, retry=attempt > 0)
            self.sent += 1
            url = f"{API}?{urllib.parse.urlencode({**params, 'api_token': self._token})}"
            try:
                with self._open(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=40) as r:
                    left = r.headers.get("X-UsageLimit-Remaining")
                    body = json.loads(r.read().decode("utf-8", "replace"))
                self.usage.settle(key, left)
                self._save(shown, body)
                log.info("marketaux %s: %s returned, %s found, %s requests left today", shown,
                         len(body.get("data") or []), (body.get("meta") or {}).get("found"), self.remaining())
                return body
            except urllib.error.HTTPError as e:
                self.usage.settle(key, e.headers.get("X-UsageLimit-Remaining") if e.headers else None, exhausted=e.code == 402, failed=True)
                if e.code == 402:
                    raise QuotaExhausted("Marketaux says today's allowance is used up; it resets at 00:00 UTC (05:30 IST)") from None
                if e.code != 429 and e.code < 500:
                    raise ProviderError(f"Marketaux refused the request (HTTP {e.code})") from None
                after = (e.headers.get("Retry-After") or "") if e.headers else ""
                wait = min(int(after), 300) if after.isdigit() else 60 if e.code == 429 else BACKOFF_S[min(attempt, len(BACKOFF_S) - 1)]
                why = f"HTTP {e.code}"
            except (urllib.error.URLError, TimeoutError, ConnectionError, json.JSONDecodeError) as e:
                self.usage.settle(key, None, failed=True)  # stays counted: the provider may have counted it too
                wait, why = BACKOFF_S[min(attempt, len(BACKOFF_S) - 1)], type(e).__name__
            if attempt < len(BACKOFF_S):
                log.warning("marketaux %s: retry %d in %d s", why, attempt + 1, wait)
                self._sleep(wait)
        raise ProviderError(f"Marketaux did not answer after {len(BACKOFF_S) + 1} attempts ({why})")

    def _save(self, params: dict, body: dict) -> None:
        self._raw.mkdir(parents=True, exist_ok=True)
        now = datetime.now(timezone.utc)
        with (self._raw / f"{now:%Y-%m-%d}.jsonl").open("a", encoding="utf-8") as f:
            f.write(json.dumps({"at": now.isoformat(), "params": params, "reply": body}, ensure_ascii=False) + "\n")

    @staticmethod
    def _base(page: int, after: datetime | None, before: datetime | None) -> dict:
        q = {"language": "en", "countries": "in", "sort": "published_at", "page": page}
        if after:
            q["published_after"] = after.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")
        if before:
            q["published_before"] = before.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")
        return q

    def latest(self, page: int = 1, after: datetime | None = None, before: datetime | None = None, purpose: str = "feed") -> Page:
        return parse(self._get(self._base(page, after, before), purpose))

    def search(self, names: list[str], page: int = 1, after: datetime | None = None, before: datetime | None = None) -> Page:
        terms = [f'"{n}"' for n in names if '"' not in n]
        return parse(self._get({**self._base(page, after, before), "search": " | ".join(terms)}, "search"))


def saved_articles(raw: Path = RAW) -> list[Article]:
    """Every article in the saved replies (to rebuild the database without spending requests)."""
    return [a for f in sorted(raw.glob("*.jsonl")) for line in f.read_text(encoding="utf-8").splitlines()
            for a in parse(json.loads(line)["reply"]).articles]

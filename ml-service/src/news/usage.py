"""One request counter per provider and UTC day (collection newsusage), shared by every process that uses the key.

A request is counted BEFORE it is sent, in one atomic step that refuses to pass the limit. So a retry, a crash while
waiting for the reply, or two programs running at once can never push the count over the daily allowance.
The provider's own "requests left" header can lower what we think is left (the key was also used elsewhere), never raise it.
"""
from __future__ import annotations

from datetime import datetime, timezone

from src.news.providers.base import QuotaExhausted

COLLECTION = "newsusage"


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Usage:
    def __init__(self, db, provider: str, limit: int, clock=utc_now):
        self.col, self.provider, self.limit, self.clock = db[COLLECTION], provider, limit, clock

    def _key(self) -> str:
        return f"{self.provider}:{self.clock():%Y-%m-%d}"

    def today(self) -> dict:
        return self.col.find_one({"_id": self._key()}) or {"used": 0}

    def remaining(self) -> int:
        d = self.today()
        return max(0, min(self.limit - d["used"], d.get("providerRemaining", self.limit)))

    def reserve(self, purpose: str, retry: bool = False) -> str:
        """Counts one request, or raises QuotaExhausted without counting. Returns the day's key for settle()."""
        key = self._key()
        self.col.update_one({"_id": key}, {"$setOnInsert": {"provider": self.provider, "day": key.split(":")[1], "used": 0}}, upsert=True)
        inc = {"used": 1, f"by.{purpose}": 1, **({"retries": 1} if retry else {})}
        stamp = {"$set": {"limit": self.limit, "updatedAt": self.clock()}}
        free = {"_id": key, "used": {"$lt": self.limit}}
        ok = self.col.update_one({**free, "providerRemaining": {"$gt": 0}}, {"$inc": {**inc, "providerRemaining": -1}, **stamp}).modified_count \
            or self.col.update_one({**free, "providerRemaining": {"$exists": False}}, {"$inc": inc, **stamp}).modified_count
        if not ok:
            raise QuotaExhausted(f"{self.provider}: today's request allowance is used up; it resets at 00:00 UTC (05:30 IST)")
        return key

    def settle(self, key: str, header_remaining: str | None, exhausted: bool = False, failed: bool = False) -> None:
        if key != self._key():
            return  # the reply came after midnight UTC: its header may describe the new day
        left = 0 if exhausted else int(header_remaining) if header_remaining and header_remaining.isdigit() else None
        change = {**({"$min": {"providerRemaining": left}} if left is not None else {}), **({"$inc": {"failed": 1}} if failed else {})}
        if change:
            self.col.update_one({"_id": key}, change)

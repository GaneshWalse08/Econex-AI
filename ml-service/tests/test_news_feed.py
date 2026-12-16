"""Feed-first collection against a simulated Marketaux server (made-up articles, offline): the daily limit, checkpoints,
no repeated pages, recovery after outages, and leftover requests for name searches."""
import io
import json
import random
import urllib.error
import urllib.parse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import mongomock
import pytest

from src.news import live
from src.news.providers import marketaux
from src.news.providers.base import QuotaExhausted
from src.news.usage import Usage

START = (datetime.now(timezone.utc) - timedelta(days=30)).replace(hour=0, minute=0, second=0, microsecond=0)
IST_WEIGHT = [1, 1, 1, 1, 1, 2, 4, 6, 8, 9, 9, 8, 8, 8, 8, 9, 9, 8, 7, 6, 5, 4, 3, 2]  # more news in the Indian day


class Sim:
    """Articles + an HTTP server that pages them newest first, 3 per request, and counts what the key really used."""

    def __init__(self, per_day, days, fail=0.0, inclusive=False, seed=1):
        rnd = self.rnd = random.Random(seed)
        self.fail, self.inclusive, self.clock = fail, inclusive, START
        times = []
        for d in range(-2, days):
            for _ in range(per_day):
                ist = rnd.choices(range(24), IST_WEIGHT)[0]
                times.append(START + timedelta(days=d, hours=ist - 5, minutes=30 + rnd.randrange(60) - 60, seconds=rnd.randrange(60)))
        names = [n[0] for n in live.NAMES.values()]
        self.news = sorted(({"uuid": f"u{i}", "title": f"{rnd.choice(names)} update {i * 7919} {rnd.random()}", "url": f"https://a.com/{i}",
                             "source": "a.com", "published_at": t.isoformat(), "entities": []} for i, t in enumerate(times)),
                           key=lambda a: a["published_at"], reverse=True)
        self.used, self.calls, self.delivered, self.down = {}, [], [], False
        self.db = mongomock.MongoClient(tz_aware=True).db

    def __call__(self, req, timeout):
        day = f"{self.clock:%Y-%m-%d}"
        self.used[day] = self.used.get(day, 0) + 1  # strictest reading: failed requests count too
        q = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(req.full_url).query))
        if self.down or self.rnd.random() < self.fail:
            raise urllib.error.URLError("down")
        self.calls.append(tuple(sorted((k, v) for k, v in q.items() if k != "api_token")))
        lo, hi = q.get("published_after", "0"), q.get("published_before", "9")
        hit = [a for a in self.news if a["published_at"][:19] <= f"{self.clock:%Y-%m-%dT%H:%M:%S}"
               and (lo <= a["published_at"][:19] <= hi if self.inclusive else lo < a["published_at"][:19] < hi)]
        page = hit[3 * (int(q["page"]) - 1):][:3]
        if "search" not in q:
            self.delivered += [a["uuid"] for a in page]
        body = io.BytesIO(json.dumps({"meta": {"found": len(hit)}, "data": page}).encode())
        body.headers = {"X-UsageLimit-Remaining": str(max(0, 25 - self.used[day]))}
        return body

    def run(self, at, tmp_path, monkeypatch, **kw):
        self.clock = at
        monkeypatch.setattr(live, "now", lambda: at)
        p = marketaux.MarketauxProvider("T", tmp_path, sleep=lambda s: None, opener=self, usage=Usage(self.db, "marketaux", 25, lambda: self.clock))
        return live.collect(self.db, p, **kw)

    def slots(self, days):
        return [START + timedelta(days=d, hours=h, minutes=m) for d in range(days) for h, m in live.SLOTS_UTC]


@pytest.mark.parametrize("per_day,fail,inclusive", [(30, 0, False), (60, 0, True), (74, 0, False), (74, 0.2, True), (150, 0.05, False)])
def test_schedule_never_passes_the_limit_and_never_repeats_a_page(tmp_path, monkeypatch, per_day, fail, inclusive):
    s = Sim(per_day, 10, fail, inclusive)
    runs = [s.run(at, tmp_path, monkeypatch) for at in s.slots(10)]
    assert len(s.used) == 10 and max(s.used.values()) <= 25
    assert {d["day"]: d["used"] for d in s.db.newsusage.find()} == s.used     # our count = what the server saw, retries included
    assert len(s.calls) == len(set(s.calls))                                   # no page asked for twice
    # No article comes twice from the feed, except one published in the one-second overlap where two windows meet, and only if
    # the provider's limits are inclusive. The overlap is on purpose: a repeat is merged, a gap would lose the article.
    edges = {(w["from"] - timedelta(seconds=k)).isoformat()[:19] for w in s.db.newsfeedwindows.find() for k in (0, 1)}
    at_edge = {a["uuid"] for a in s.news if a["published_at"][:19] in edges}
    twice = {u for u, n in Counter(s.delivered).items() if n > 1}
    assert twice <= (at_edge if inclusive else set())
    pages = defaultdict(list)                                                  # every window is read page by page, none skipped
    for c in s.calls:
        if "search" not in dict(c):
            pages[dict(c)["published_before"]].append(int(dict(c)["page"]))
    assert all(v == list(range(1, len(v) + 1)) for v in pages.values())
    if not fail:
        assert max(s.used.values()) <= 24 and s.db.newsusage.count_documents({"retries": {"$exists": True}}) == 0
    # Nothing is lost silently: windows join up without a gap, and every article that was not received lies in a window
    # that is still open or was given up, and is counted there as missing.
    ws = list(s.db.newsfeedwindows.find({}, sort=[("to", 1)]))
    assert all(a["to"] == b["from"] for a, b in zip(ws, ws[1:]))
    got = set(s.delivered)
    for w in ws:
        missing = [a for a in s.news if w["from"].isoformat()[:19] <= a["published_at"][:19] < w["to"].isoformat()[:19] and a["uuid"] not in got]
        assert not missing if w["status"] == "done" else w["found"] is None or len(missing) <= w["found"] - w["received"]
    if per_day <= 60 and not fail:
        assert runs[-1]["caughtUp"]


def test_missed_articles_are_recovered_from_the_checkpoint(tmp_path, monkeypatch):
    s = Sim(40, 4)
    slots = s.slots(4)
    for at in slots[:8]:
        s.run(at, tmp_path, monkeypatch)
    s.down = True                                  # provider down for half a day
    broken = [s.run(at, tmp_path, monkeypatch) for at in slots[8:12]]
    assert {r["status"] for r in broken} == {"failed"} and max(s.used.values()) <= 25
    s.down = False
    for at in slots[12:]:
        last = s.run(at, tmp_path, monkeypatch)
    assert last["caughtUp"] and s.db.newsfeedwindows.count_documents({"status": {"$ne": "done"}}) == 0
    assert len(s.delivered) == len(set(s.delivered))


def test_a_run_out_of_requests_resumes_at_the_next_page(tmp_path, monkeypatch):
    s = Sim(74, 2)
    a, b = s.slots(1)[:2]
    first = s.run(a, tmp_path, monkeypatch)
    w = s.db.newsfeedwindows.find_one()
    assert first["requests"] == 3 and not first["caughtUp"] and (w["status"], w["nextPage"], w["received"]) == ("open", 4, 9)
    s.news = [n for n in s.news if n["published_at"][:19] < w["to"].isoformat()[:19]]  # nothing new since
    s.run(b, tmp_path, monkeypatch)
    old = w["to"].strftime("%Y-%m-%dT%H:%M:%S")
    assert [int(dict(c)["page"]) for c in s.calls if dict(c)["published_before"] == old][:4] == [1, 2, 3, 4]


def test_long_absence_is_given_up_and_counted_not_hidden(tmp_path, monkeypatch):
    s = Sim(10, 22)
    s.run(START + timedelta(hours=2), tmp_path, monkeypatch)
    s.run(START + timedelta(days=20), tmp_path, monkeypatch)
    ws = {w["status"]: w for w in s.db.newsfeedwindows.find({}, sort=[("to", 1)])}
    assert "given_up" in ws and (ws["open"]["to"] - ws["open"]["from"]) == live.GIVE_UP
    assert live.feed_coverage(s.db, "marketaux", 60)["notAsked"] >= 1


def test_name_searches_only_use_leftovers_and_go_to_the_longest_silent(tmp_path, monkeypatch):
    s = Sim(20, 2)
    syms = live.target_symbols(s.db)
    s.db.newsarticles.insert_one({"symbol": syms[0], "relation": "about", "seenAt": START, "articleId": "x"})
    runs = [s.run(at, tmp_path, monkeypatch) for at in s.slots(1)]
    assert not any(r["searches"] for r in runs[:-1]) and runs[-1]["caughtUp"] and runs[-1]["searches"]
    searched = [x for r in runs[-1]["searches"] for x in r["symbols"]]
    assert syms[0] not in searched[:10] and len(searched) == len(set(searched))
    first = min(w["from"] for w in s.db.newsfeedwindows.find())
    assert all(dict(c)["published_before"] <= f"{first:%Y-%m-%dT%H:%M:%S}" for c in s.calls if "search" in dict(c))
    busy = Sim(150, 1)
    assert not any(busy.run(at, tmp_path, monkeypatch)["searches"] for at in busy.slots(1))  # feed not complete: no searches


def test_repeated_searches_walk_back_in_time(tmp_path, monkeypatch):
    s = Sim(20, 1)
    monkeypatch.setattr(live, "target_symbols", lambda db: ["INFY", "TCS"])
    monkeypatch.setattr(live, "runs_left", lambda at: 1)
    r = s.run(START + timedelta(hours=12), tmp_path, monkeypatch)
    befores = [dict(c)["published_before"] for c in s.calls if "search" in dict(c)]
    assert len(r["searches"]) >= 2 and befores == sorted(set(befores), reverse=True)


def test_manual_searches_and_forced_runs_are_also_capped(tmp_path, monkeypatch):
    s = Sim(150, 1)
    at = START + timedelta(hours=3)
    for _ in range(20):
        s.run(at, tmp_path, monkeypatch, force=True)
    s.run(at, tmp_path, monkeypatch, force=True, search_only=50)
    assert s.used == {f"{at:%Y-%m-%d}": 25}
    assert s.run(at + timedelta(hours=5), tmp_path, monkeypatch)["status"] == "quota_exhausted" and sum(s.used.values()) == 25


def test_counter_is_atomic_respects_header_and_resets_next_day():
    db, day = mongomock.MongoClient(tz_aware=True).db, [START]
    u = Usage(db, "marketaux", 25, lambda: day[0])

    def one(_):
        try:
            return bool(u.reserve("feed"))
        except QuotaExhausted:
            return False
    with ThreadPoolExecutor(8) as ex:
        assert sum(ex.map(one, range(60))) == 25
    day[0] += timedelta(days=1)
    assert u.remaining() == 25
    u.settle(u.reserve("feed"), "10")                        # the key was also used elsewhere
    assert u.remaining() == 10
    u.settle(u.reserve("feed", retry=True), "24")            # never raised again
    assert u.remaining() == 9 and u.today()["retries"] == 1 and u.today()["by"] == {"feed": 2}
    u.settle(u.reserve("search"), None, exhausted=True, failed=True)
    assert u.remaining() == 0 and u.today()["used"] == 3

"""NSE session helpers (IST). Exchange holidays are not modelled: on a holiday no new bar
exists, so quotes stay on the previous date and are labelled END-OF-DAY (correct outcome)."""
from datetime import date, datetime, time, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30), name="IST")
SESSION_OPEN = time(9, 15)
SESSION_CLOSE = time(15, 30)


def now_ist() -> datetime:
    return datetime.now(IST)


def is_session_open(at: datetime) -> bool:
    local = at.astimezone(IST)
    return local.weekday() < 5 and SESSION_OPEN <= local.time() <= SESSION_CLOSE


def quote_freshness(quote_time: datetime, at: datetime) -> str:
    """DELAYED while today's session is running and the quote is from today; otherwise EOD.
    Yahoo data for NSE is never real-time, so LIVE is never returned."""
    q = quote_time.astimezone(IST)
    a = at.astimezone(IST)
    if is_session_open(a) and q.date() == a.date():
        return "DELAYED"
    return "EOD"


def session_closed_for(day: date, at: datetime) -> bool:
    """True when the trading session of `day` is over at time `at`."""
    a = at.astimezone(IST)
    return a.date() > day or (a.date() == day and a.time() > SESSION_CLOSE)

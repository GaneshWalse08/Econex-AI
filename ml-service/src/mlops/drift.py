"""Does a model still see the kind of data it was tested on?

Two standard comparisons of "then" (reference) and "now":
  * PSI (population stability index): how differently the values fall into the same boxes. Rule of thumb: under 0.1 the same,
    0.1-0.25 a small change, over 0.25 a clear change. Small samples give a PSI above 0 by pure chance, so the amount
    expected by chance, (boxes - 1) x (1/n + 1/m), is taken off first.
  * a significance test: Kolmogorov-Smirnov for numbers, chi-square for categories. A change counts only when p < 0.01.
Drift says the input changed. It does not prove the answers got worse: that needs new correct answers to compare with.
"""
from __future__ import annotations

import numpy as np

SMALL, CLEAR, P_LIMIT, MIN_N, BOXES = 0.1, 0.25, 0.01, 30, 10
SAME, UNSURE, SLIGHT, CHANGED, TOO_FEW = "same", "unsure", "slight", "changed", "too_few"


def psi(ref: np.ndarray, cur: np.ndarray) -> float:
    """From two lists of counts. Half an observation in an empty box keeps the logarithm defined."""
    a, b = np.asarray(ref, float), np.asarray(cur, float)
    a, b = np.where(a == 0, 0.5, a), np.where(b == 0, 0.5, b)
    a, b = a / a.sum(), b / b.sum()
    return float(((b - a) * np.log(b / a)).sum())


def verdict(value: float, p: float) -> str:
    if value < SMALL:
        return SAME
    if p >= P_LIMIT:
        return UNSURE  # it looks different, but a sample this small can look so by chance
    return CHANGED if value > CLEAR else SLIGHT


def _result(raw: float, boxes: int, n: int, m: int, p: float, **extra) -> dict:
    value = max(0.0, raw - (boxes - 1) * (1 / n + 1 / m))
    return {"status": verdict(value, p), "psi": round(float(value), 4), "p": round(float(p), 5), "nThen": int(n), "nNow": int(m), **extra}


def _few(n: int, m: int) -> dict:
    return {"status": TOO_FEW, "psi": None, "p": None, "nThen": int(n), "nNow": int(m)}


def numbers(ref, cur) -> dict:
    """Continuous values. Boxes are the reference's own deciles. A stored reference is {n, values}: at most 400 of its n values,
    and the test then counts those 400, which makes it slower to call something a change, never quicker."""
    from scipy.stats import ks_2samp
    total = ref["n"] if isinstance(ref, dict) else None
    ref = ref["values"] if isinstance(ref, dict) else ref
    a, b = (np.asarray([v for v in x if v is not None and np.isfinite(v)], float) for x in (ref, cur))
    if len(a) < MIN_N or len(b) < MIN_N:
        return _few(len(a), len(b))
    edges = np.unique(np.quantile(a, np.linspace(0, 1, BOXES + 1))[1:-1])
    ca, cb = (np.bincount(np.searchsorted(edges, x, side="right"), minlength=len(edges) + 1) for x in (a, b))
    out = _result(psi(ca, cb), len(edges) + 1, len(a), len(b), ks_2samp(a, b).pvalue, then=float(np.median(a)), now=float(np.median(b)))
    return {**out, "nThen": int(total or len(a))}


def categories(ref: dict[str, int], cur: dict[str, int]) -> dict:
    from scipy.stats import chi2_contingency
    keys = [k for k in {**ref, **cur} if ref.get(k) or cur.get(k)]
    a, b = np.array([ref.get(k, 0) for k in keys]), np.array([cur.get(k, 0) for k in keys])
    if a.sum() < MIN_N or b.sum() < MIN_N:
        return _few(a.sum(), b.sum())
    p = chi2_contingency(np.vstack([a, b])).pvalue if len(keys) > 1 else 1.0
    return _result(psi(a, b), len(keys), a.sum(), b.sum(), p, then={k: round(float(x / a.sum()), 4) for k, x in zip(keys, a)},
                   now={k: round(float(x / b.sum()), 4) for k, x in zip(keys, b)})

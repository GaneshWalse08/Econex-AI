"""robots.txt rules with wildcard support (RFC 9309: longest match wins, Allow wins a tie).

The standard library's urllib.robotparser treats '*' literally and uses first-match order, which
gets rules like 'Disallow: /api' + 'Allow: /api/records/*/files' (Zenodo) wrong.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field


@dataclass
class Rules:
    rules: list[tuple[bool, str]] = field(default_factory=list)  # (allow, pattern)
    crawl_delay: float | None = None

    def allowed(self, path: str) -> bool:
        best: tuple[int, bool] | None = None
        for allow, pattern in self.rules:
            if not pattern:
                continue  # an empty Disallow means "allow everything"
            if _match(pattern, path):
                key = (len(pattern), allow)
                if best is None or key > best:
                    best = key
        return True if best is None else best[1]


def _match(pattern: str, path: str) -> bool:
    anchored = pattern.endswith("$")
    body = re.escape(pattern[:-1] if anchored else pattern).replace(r"\*", ".*")
    return re.match(body + ("$" if anchored else ""), path) is not None


def parse(text: str, agent: str) -> Rules:
    """Rules for our agent: the group naming it, else the '*' group. Several groups for the same
    agent are merged (some sites repeat 'User-agent: *')."""
    groups: dict[str, Rules] = {}
    current: list[str] = []
    last_was_agent = False
    for raw in text.splitlines():
        line = raw.split("#", 1)[0].strip()
        if ":" not in line:
            continue
        key, value = (s.strip() for s in line.split(":", 1))
        key = key.lower()
        if key == "user-agent":
            if not last_was_agent:
                current = []
            current.append(value.lower())
            groups.setdefault(value.lower(), Rules())
            last_was_agent = True
            continue
        last_was_agent = False
        for a in current:
            g = groups[a]
            if key in ("allow", "disallow"):
                g.rules.append((key == "allow", value))
            elif key == "crawl-delay":
                try:
                    g.crawl_delay = float(value)
                except ValueError:
                    pass
    token = agent.split("/", 1)[0].lower()
    for name, g in groups.items():
        if name != "*" and name in token:
            return g
    return groups.get("*", Rules())

"""Loads the configured research universe (config/universe.json)."""
import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path


@dataclass(frozen=True)
class Instrument:
    symbol: str           # ECONEX symbol: "INFY" for stocks, "^NSEI" for indices
    provider_ticker: str  # Yahoo ticker: "INFY.NS", "^NSEI"
    kind: str             # "stock" | "broad" | "sector" | "volatility"
    sector: str | None = None
    name: str | None = None


@dataclass(frozen=True)
class Universe:
    version: str
    stocks: tuple[Instrument, ...]
    indices: tuple[Instrument, ...]

    @property
    def all(self) -> tuple[Instrument, ...]:
        return self.stocks + self.indices

    def by_ticker(self) -> dict[str, Instrument]:
        return {i.provider_ticker: i for i in self.all}


def parse_universe(raw: dict) -> Universe:
    suffix = raw.get("exchangeSuffix", ".NS")
    stocks = tuple(Instrument(c["symbol"], c["symbol"] + suffix, "stock", c["sector"]) for c in raw["companies"])
    indices = tuple(Instrument(i["symbol"], i["symbol"], i["kind"], i.get("sector"), i["name"]) for i in raw["indices"])
    symbols = [s.symbol for s in stocks]
    if len(symbols) != len(set(symbols)):
        raise ValueError("Duplicate symbols in universe config")
    return Universe(raw["version"], stocks, indices)


@lru_cache
def load_universe(path: Path) -> Universe:
    return parse_universe(json.loads(Path(path).read_text(encoding="utf-8")))

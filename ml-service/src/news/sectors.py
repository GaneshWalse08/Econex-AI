"""Which sectors is an article about, and is it good or bad news for each of them?

Tagging. An article belongs to a sector when its headline names a company of ours in that sector, a large foreign company of the
same business, or a sector word ("bank stocks", "crude oil"). The summary is used only when the headline gives nothing.
"Whole market" collects economy-wide news (inflation, interest rates, Sensex). No match: no sector, never a guess.

Mood. The Module 6 model reads the headline once per sector, with the matched word as the thing it is asked about. It was
trained on (headline, thing) pairs, so "IT stocks rise, banks fall" can be good for one sector and bad for the other.
"""
from __future__ import annotations

import logging
import re
from functools import lru_cache

log = logging.getLogger("news.sectors")
TAG_VERSION = "s4"
MARKET = "Whole market"

# Plain words; s? and alternatives are regular expressions. Capitals matter only in CASED.
WORDS = {
    "Information Technology": r"IT|IT (?:stocks?|shares|sector|services|companies|firms)|software|artificial intelligence|semiconductors?|chip ?makers?|chip stocks?|cloud computing|data cent(?:er|re)s?|cyber ?security (?:stocks?|firms?|companies)|tech (?:stocks?|shares|sector|giants?)|big tech|H-?1B",
    "Automobile": r"autos?|auto(?:mobile|motive)?s? (?:stocks?|shares|sector|sales|makers?|industry|companies)|auto ?makers?|car ?makers?|electric (?:vehicles?|cars?)|EVs?|two-wheelers?|tractors?|SUVs?|tyres?|car sales",
    "Banking": r"(?<!central )(?<!world )(?<!investment )(?<!west )banks?|banking|lenders?|bad loans|NPAs?|deposit rates?|FD (?:rates?|schemes?)|home loans?",
    "Financial Services": r"NBFCs?|MFs?|mutual funds?|asset managers?|asset management|brokerage (?:firms?|stocks?|industry|business|fees?)|microfinance|gold loans?|fintechs?|private credit|private equity|hedge funds?",
    "Insurance": r"insurers?|insurance|reinsurance",
    "FMCG": r"FMCG|consumer goods|packaged foods?|soft drinks?|beverages?|cigarettes?|tobacco|edible oils?|palm oil|brewers?",
    "Pharmaceuticals": r"pharma|pharmaceuticals?|drug ?makers?|USFDA|FDA|vaccines?|generic drugs?|biotech|weight-loss drugs?",
    "Healthcare": r"hospitals?|healthcare|health care|diagnostics|medical devices?",
    "Oil, Gas & Consumable Fuels": r"crude(?: oil)?|oil (?:prices?|stocks?|producers?|output|supply|demand|futures|companies|majors?|marketing)|oil|brent|OPEC\+?|natural gas|gas (?:shortages?|prices?|supply|supplies|pipelines?|fields?)|LNG|LPG|petrol|diesel|refiner(?:s|y|ies)|coal",
    "Metals & Mining": r"steel|alumini?um|copper|iron ore|zinc|nickel|metals? (?:stocks?|shares|prices?)|metals?|mining|miners?|lithium|rare earths?",
    "Power": r"power (?:stocks?|sector|demand|plants?|grid|producers?|prices?)|electricity|utilities|nuclear (?:power|energy|plants?)|thermal power",
    "Renewable Energy": r"renewables?|renewable energy|solar|wind (?:power|energy|turbines?|farms?)|green hydrogen|clean energy",
    "Capital Goods": r"capital goods|defen[cs]e (?:stocks?|orders?|sector|contracts?|spending)|engineering (?:stocks?|companies)|industrial machinery|turbines?",
    "Infrastructure": r"(?<!AI )(?<!Hezbollah )(?<!military )(?<!energy )(?<!critical )(?<!Hamas )(?<!terror )infrastructure|airports?|airlines?|aviation|ports?|highways?|railways?|logistics|shipping|freight",
    "Construction Materials": r"cement",
    "Consumer Durables": r"consumer durables?|home appliances?|consumer electronics|air conditioners?|jewell?ery|jewell?ers?|paints?|smartphones?",
    "Consumer Services": r"retailers?|retail (?:sales|chains?|stocks?)|e-commerce|ecommerce|quick commerce|food delivery|hotels?|restaurants?|tourism|travel stocks?",
    "Chemicals": r"chemicals?|fertili[sz]ers?|agrochemicals?|pesticides?",
    "Realty": r"real estate|realty|property (?:stocks?|developers?|market|prices)|housing (?:sales|market|starts|prices)|home ?builders?|home prices|REITs?",
    "Telecom": r"telecoms?|telcos?|5G|6G|spectrum auction|wireless carriers?",
    MARKET: r"Sensex|Nifty|stock markets?|Wall Street|S&P 500|Dow(?: Jones)?|Nasdaq|inflation|CPI|GDP|interest rates?|rate (?:cuts?|hikes?)|repo rate|RBI|Fed(?:eral Reserve)?|ECB|central banks?(?! of India)|rupee|current account|fiscal deficit|tariffs?|trade (?:deal|war|deficit)|recession|FIIs?|FPIs?|foreign investors|bond yields?|Treasury yields?|D-Street|GST|jobs report|unemployment|investor sentiment",
}
# Large companies outside our list, so that their news reaches the right sector. Case matters: "Apple", not "apple".
GLOBAL = {
    "Information Technology": "Apple|Microsoft|Nvidia|NVIDIA|Alphabet|Google|Meta|Oracle|IBM|Intel|AMD|TSMC|Broadcom|Micron|Salesforce|Accenture|Cognizant|OpenAI|Anthropic|Palantir|Adobe|Qualcomm|ASML|SAP|Samsung|CoreWeave",
    "Automobile": "Tesla|Toyota|Ford|General Motors|GM|Volkswagen|BYD|Hyundai|Honda|Stellantis|BMW|Nissan|Rivian|Ferrari|Ola Electric|Ather Energy|Bharat Forge",
    "Banking": "JPMorgan|JP Morgan|Goldman Sachs|Morgan Stanley|Citigroup|Citi|Bank of America|Wells Fargo|HSBC|Barclays|UBS|Deutsche Bank",
    "Financial Services": "BlackRock|Berkshire Hathaway|Visa Inc|Mastercard|PayPal|Blackstone|KKR|Robinhood|Charles Schwab|Groww|Zerodha|Motilal Oswal|CreditAccess Grameen|Paytm",
    "FMCG": "Coca-Cola|PepsiCo|Procter & Gamble|Unilever|Mondelez|Kraft Heinz|Philip Morris|Diageo|Danone",
    "Pharmaceuticals": "Pfizer|Merck|Eli Lilly|Novo Nordisk|Johnson & Johnson|AstraZeneca|Moderna|Novartis|Roche|Sanofi|AbbVie|GSK|Bayer",
    "Healthcare": "UnitedHealth|CVS Health|HCA Healthcare|Fortis Healthcare|Narayana Hrudayalaya|Medtronic",
    "Oil, Gas & Consumable Fuels": "Exxon|ExxonMobil|Chevron|Shell|Saudi Aramco|Aramco|ConocoPhillips|TotalEnergies",
    "Metals & Mining": "Rio Tinto|BHP|Glencore|Alcoa|Freeport-McMoRan|ArcelorMittal|US Steel|U\\.S\\. Steel|Nucor",
    "Capital Goods": "Boeing|Airbus|Lockheed Martin|Caterpillar|GE Aerospace|Honeywell|RTX|Northrop Grumman|Rheinmetall|General Electric",
    "Infrastructure": "FedEx|UPS|Maersk|Delta Air Lines|United Airlines|American Airlines|Southwest Airlines|Ryanair|Lufthansa|SpiceJet|Akasa Air|Air India",
    "Consumer Durables": "Whirlpool|Sony|LG Electronics|Nike|Adidas|LVMH",
    "Consumer Services": "Amazon|Walmart|Target Corp|Costco|Starbucks|McDonald's|McDonald’s|Uber|DoorDash|Airbnb|Marriott|Home Depot|Alibaba|Netflix|Disney|Nykaa|Swiggy|Meesho|Lemon Tree",
    "Power": "CESC|Torrent Power|NextEra|Duke Energy",
    "Telecom": "AT&T|Verizon|T-Mobile|Vodafone",
}
ABBR = {"IT", "EV", "SUV", "NPA", "FD", "FDA", "USFDA", "RBI", "ECB", "CPI", "GDP", "GST", "FII", "FPI", "REIT", "OPEC", "LNG", "LPG", "NBFC", "FMCG", "MF"}
INDIA = re.compile(r"\b(?:India|Indian|Nifty|Sensex|RBI|SEBI|Sebi|rupee|rupees|crore|lakh|Mumbai|New Delhi|Dalal Street|Modi)\b|₹")


# The model learned from company headlines, where "rises" is good. For these things a rise is bad news.
BAD_WHEN_HIGH = re.compile(r"\b(?:inflation|CPI|deficits?|unemployment|jobless claims|bad loans|NPAs?|recession (?:risks?|fears?))\b[^.;:]{0,30}?\b(?:(?P<up>rises?|rising|rose|widens?|widened|jumps?|jumped|surges?|surged|climbs?|climbed|accelerates?|hits? (?:a )?(?:record )?high)|(?P<down>falls?|falling|fell|eases?|eased|cools?|cooled|narrows?|narrowed|drops?|dropped|slows?|slowed|declines?|declined))\b", re.I)


def correct(title: str, mood: dict) -> dict:
    """Turns the model's answer round only when it contradicts the rule above; its strength is kept. Neutral stays neutral."""
    m = BAD_WHEN_HIGH.search(title)
    if not m or mood["sentiment"] == "neutral":
        return mood
    right = "negative" if m.group("up") else "positive"
    return mood if mood["sentiment"] == right else {"sentiment": right, "sentimentScore": -mood["sentimentScore"], "corrected": True}


@lru_cache
def _rules() -> list[tuple[str, re.Pattern]]:
    edge = r"(?<![\w&-])(?:{})(?![\w&])"
    return [(s, re.compile(edge.format(p), re.I)) for s, p in WORDS.items()] + \
           [(s, re.compile(edge.format(p))) for s, p in GLOBAL.items()]


def _word(rx: re.Pattern, text: str) -> str | None:
    """First hit. Abbreviations count only in capitals: "IT stocks" is a sector, "it stocks" is not; "Fed", not "fed"."""
    for m in rx.finditer(text):
        head = m.group(0).split()[0]
        stem = head[:-1] if head.endswith("s") else head
        if (stem.upper() in ABBR and not stem.isupper()) or head in ("fed", "dow"):
            continue
        return m.group(0)
    return None


# Names shared with a foreign group ("Siemens", "ABB"), or with an ordinary word or other organisation, prove nothing about India.
NOT_PROOF = {"ABB", "BOSCHLTD", "COLPAL", "SIEMENS", "OFSS", "NESTLEIND", "FORTIS", "DIXON", "ETERNAL", "TITAN", "TRENT", "LT", "PERSISTENT",
             "PAGEIND", "PFC", "RECLTD", "ACC", "BEL", "HAL", "SRF", "MRF", "UPL", "PIIND", "VEDL", "RELIANCE", "POWERGRID", "FEDERALBNK", "IOC", "CONCOR"}


@lru_cache
def _only_indian() -> re.Pattern:
    from src.news.aliases import NAMES
    names = sorted({n for s, ns in NAMES.items() if s not in NOT_PROOF for n in ns if len(n) >= 6}, key=len, reverse=True)
    return re.compile(r"(?<![\w&])(?:" + "|".join(map(re.escape, names)) + r")(?![\w&])")


def region(item: dict) -> str:
    """India: the Indian feed, or an article that names India, or one of our companies by a name nobody else has, in its
    headline or summary. Everything else: World."""
    if any(s["provider"] != "finnhub" for s in item["sightings"]):
        return "India"
    text = f"{item['title']} {item.get('description') or ''}"
    return "India" if INDIA.search(text) or _only_indian().search(item["title"]) else "World"


def tag(title: str, text: str | None, company_sector: dict[str, str]) -> list[dict]:
    """[{sector, matchedName, matchedIn}], one row per sector."""
    from src.news.aliases import title_mentions
    for where, t in (("title", title), ("summary", text)):
        if not t:
            continue
        found: dict[str, str] = {}
        for sym, sector in company_sector.items():
            if sector not in found and (n := title_mentions(sym, t)):
                found[sector] = n
        for sector, rx in _rules():
            if sector not in found and (w := _word(rx, t)):
                found[sector] = w
        if len(found) > 1 and where == "summary":  # a long text names many things in passing: keep clear cases only
            return []
        if found:
            return [{"sector": s, "matchedName": w, "matchedIn": where} for s, w in found.items()]
    return []


def company_sectors(db) -> dict[str, str]:
    from src.news.aliases import NAMES
    return {c["symbol"]: c["sector"] for c in db["companies"].find({"sector": {"$ne": None}}, {"symbol": 1, "sector": 1}) if c["symbol"] in NAMES}


def update(db, force: bool = False, load=None) -> dict:
    """Tags and reads every article that is new, or whose headline, rules or model changed."""
    import json

    from src.ml.common import artifacts_dir
    from src.news.sentiment import LABEL_NAMES, load_selected
    if load is None:
        sel = json.loads((artifacts_dir() / "news_sentiment" / "selected.json").read_text(encoding="utf-8"))
        stamp, load = f"{TAG_VERSION}|{sel['selected']}|{sel['version']}", load_selected
    else:
        stamp = f"{TAG_VERSION}|test"
    todo = [i for i in db["newsitems"].find({}, {"title": 1, "description": 1, "sightings.provider": 1, "readKey": 1})
            if force or i.get("readKey") != f"{stamp}|{i['title']}"]
    if not todo:
        return {"read": 0}
    cs = company_sectors(db)
    pairs, rows = [], []
    for i in todo:
        i["tags"] = tag(i["title"], i.get("description"), cs)
        rows.append((i, len(pairs)))
        pairs += [(i["title"], "")] + [(i["title"], t["matchedName"] if t["matchedIn"] == "title" else "") for t in i["tags"]]
    _, model, aware = load()
    prob = model.predict_proba([p[0] for p in pairs], [p[1] for p in pairs] if aware else None)
    mood = [{"sentiment": LABEL_NAMES[int(p.argmax())], "sentimentScore": float(p[2] - p[0])} for p in prob]
    mood = [correct(title, m) for (title, _), m in zip(pairs, mood)]
    from pymongo import UpdateOne
    ops = [UpdateOne({"_id": i["_id"]}, {"$set": {**mood[k], "sectors": [{**t, **mood[k + 1 + n]} for n, t in enumerate(i["tags"])],
                                                  "region": region(i), "readKey": f"{stamp}|{i['title']}"}}) for i, k in rows]
    for n in range(0, len(ops), 500):
        db["newsitems"].bulk_write(ops[n:n + 500], ordered=False)
    db["newsitems"].create_index([("sectors.sector", 1), ("publishedAt", -1)])
    return {"read": len(ops), "withSector": sum(bool(i["tags"]) for i in todo)}

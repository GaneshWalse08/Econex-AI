"""How each of the 146 companies is named in news headlines.

A headline is linked to a company only if it contains one of the company's names:
  * names are matched as whole words, ignoring case, except ACRONYMS (all capitals), which must match
    exactly, so "SAIL" the company is not "sail" the verb;
  * AMBIGUOUS names ("Titan", "Trent", "Siemens", "ACC"…) also need a market word in the same
    headline (shares, Q2, profit…), so "Asia Cup: ACC meeting" or global "Siemens" news is not linked;
  * EXCLUDE removes sister companies ("SBI Life" is not State Bank of India).
The GDELT query uses the names without '&' or apostrophes (the API cannot search them); the title
match then uses every name.
"""
from __future__ import annotations

import re
from functools import lru_cache

NAMES: dict[str, list[str]] = {
    "ABB": ["ABB India", "ABB"], "ACC": ["ACC"], "ADANIENT": ["Adani Enterprises"], "ADANIGREEN": ["Adani Green"],
    "ADANIPORTS": ["Adani Ports", "APSEZ"], "ADANIPOWER": ["Adani Power"], "ALKEM": ["Alkem Laboratories", "Alkem"],
    "AMBUJACEM": ["Ambuja Cements", "Ambuja Cement"], "APOLLOHOSP": ["Apollo Hospitals"], "APOLLOTYRE": ["Apollo Tyres"],
    "ASHOKLEY": ["Ashok Leyland"], "ASIANPAINT": ["Asian Paints"], "AUBANK": ["AU Small Finance Bank", "AU Bank", "AU SFB"],
    "AUROPHARMA": ["Aurobindo Pharma"], "AXISBANK": ["Axis Bank"], "BAJAJ-AUTO": ["Bajaj Auto"], "BAJAJFINSV": ["Bajaj Finserv"],
    "BAJAJHLDNG": ["Bajaj Holdings"], "BAJFINANCE": ["Bajaj Finance"], "BALKRISIND": ["Balkrishna Industries", "BKT"],
    "BANKBARODA": ["Bank of Baroda", "BoB"], "BEL": ["Bharat Electronics", "BEL"], "BERGEPAINT": ["Berger Paints"],
    "BHARTIARTL": ["Bharti Airtel", "Airtel"], "BHEL": ["Bharat Heavy Electricals", "BHEL"], "BIOCON": ["Biocon"],
    "BOSCHLTD": ["Bosch Ltd", "Bosch India", "Bosch"], "BPCL": ["Bharat Petroleum", "BPCL"], "BRITANNIA": ["Britannia"],
    "CANBK": ["Canara Bank"], "CHOLAFIN": ["Cholamandalam Investment", "Chola Finance", "Cholamandalam"], "CIPLA": ["Cipla"],
    "COALINDIA": ["Coal India"], "COFORGE": ["Coforge"], "COLPAL": ["Colgate-Palmolive", "Colgate Palmolive", "Colgate"],
    "CONCOR": ["Container Corporation", "Concor"], "DABUR": ["Dabur"], "DIVISLAB": ["Divi's Laboratories", "Divi's Labs", "Divis Labs", "Divis Laboratories"],
    "DIXON": ["Dixon Technologies", "Dixon"], "DLF": ["DLF"], "DMART": ["Avenue Supermarts", "DMart", "D-Mart"],
    "DRREDDY": ["Dr Reddy's", "Dr. Reddy's", "Dr Reddys", "Dr Reddy"], "EICHERMOT": ["Eicher Motors", "Royal Enfield"],
    "ETERNAL": ["Zomato", "Blinkit", "Eternal"], "FEDERALBNK": ["Federal Bank"], "FORTIS": ["Fortis Healthcare", "Fortis"],
    "GAIL": ["GAIL"], "GMRAIRPORT": ["GMR Airports", "GMR"], "GODREJCP": ["Godrej Consumer"], "GODREJPROP": ["Godrej Properties"],
    "GRASIM": ["Grasim"], "HAL": ["Hindustan Aeronautics", "HAL"], "HAVELLS": ["Havells"], "HCLTECH": ["HCLTech", "HCL Tech", "HCL Technologies"],
    "HDFCAMC": ["HDFC AMC", "HDFC Asset Management"], "HDFCBANK": ["HDFC Bank"], "HDFCLIFE": ["HDFC Life"],
    "HEROMOTOCO": ["Hero MotoCorp", "Hero Motocorp"], "HINDALCO": ["Hindalco"], "HINDPETRO": ["Hindustan Petroleum", "HPCL"],
    "HINDUNILVR": ["Hindustan Unilever", "HUL"], "HINDZINC": ["Hindustan Zinc", "HZL"], "ICICIBANK": ["ICICI Bank"],
    "ICICIGI": ["ICICI Lombard"], "ICICIPRULI": ["ICICI Prudential Life", "ICICI Pru Life"], "IDFCFIRSTB": ["IDFC First Bank", "IDFC First"],
    "INDHOTEL": ["Indian Hotels", "IHCL"], "INDIGO": ["IndiGo", "InterGlobe Aviation", "InterGlobe"], "INDUSINDBK": ["IndusInd Bank", "IndusInd"],
    "INDUSTOWER": ["Indus Towers"], "INFY": ["Infosys", "Infy"], "INOXWIND": ["Inox Wind"], "IOC": ["Indian Oil", "IOC", "IOCL"],
    "IRCTC": ["IRCTC"], "IREDA": ["IREDA"], "IRFC": ["IRFC", "Indian Railway Finance"], "ITC": ["ITC"],
    "JINDALSTEL": ["Jindal Steel", "JSPL"], "JIOFIN": ["Jio Financial", "Jio Finance"], "JSWENERGY": ["JSW Energy"], "JSWSTEEL": ["JSW Steel"],
    "KOTAKBANK": ["Kotak Mahindra Bank", "Kotak Bank"], "KPITTECH": ["KPIT Technologies", "KPIT"], "LICI": ["Life Insurance Corporation", "LIC"],
    "LODHA": ["Lodha Developers", "Macrotech Developers", "Lodha"], "LT": ["Larsen & Toubro", "Larsen and Toubro", "Larsen", "L&T"],
    "LTM": ["LTIMindtree", "LTM Ltd", "LTM Limited"], "LUPIN": ["Lupin"], "M&M": ["Mahindra & Mahindra", "Mahindra and Mahindra", "M&M"],
    "MARICO": ["Marico"], "MARUTI": ["Maruti Suzuki", "Maruti"], "MAXHEALTH": ["Max Healthcare"], "MOTHERSON": ["Samvardhana Motherson", "Motherson"],
    "MPHASIS": ["Mphasis"], "MRF": ["MRF"], "MUTHOOTFIN": ["Muthoot Finance"], "NAUKRI": ["Info Edge", "Naukri"],
    "NESTLEIND": ["Nestle India", "Nestlé India"], "NHPC": ["NHPC"], "NMDC": ["NMDC"], "NTPC": ["NTPC"],
    "OFSS": ["Oracle Financial Services", "OFSS"], "ONGC": ["ONGC", "Oil and Natural Gas Corporation"], "PAGEIND": ["Page Industries"],
    "PERSISTENT": ["Persistent Systems"], "PETRONET": ["Petronet LNG", "Petronet"], "PFC": ["Power Finance Corporation", "PFC"],
    "PIDILITIND": ["Pidilite"], "PIIND": ["PI Industries"], "PNB": ["Punjab National Bank", "PNB"], "POLYCAB": ["Polycab"],
    "POWERGRID": ["Power Grid", "PowerGrid", "POWERGRID"], "PREMIERENE": ["Premier Energies"], "RECLTD": ["REC Ltd", "REC Limited", "REC"],
    "RELIANCE": ["Reliance Industries", "RIL", "Reliance"], "SAIL": ["Steel Authority of India", "SAIL"], "SBILIFE": ["SBI Life"],
    "SBIN": ["State Bank of India", "SBI"], "SHREECEM": ["Shree Cement"], "SHRIRAMFIN": ["Shriram Finance"],
    "SIEMENS": ["Siemens Ltd", "Siemens India", "Siemens"], "SJVN": ["SJVN"], "SRF": ["SRF"], "SUNPHARMA": ["Sun Pharma", "Sun Pharmaceutical"],
    "SUZLON": ["Suzlon"], "TATACHEM": ["Tata Chemicals"], "TATACONSUM": ["Tata Consumer"], "TATAELXSI": ["Tata Elxsi"],
    "TATAPOWER": ["Tata Power"], "TATASTEEL": ["Tata Steel"], "TCS": ["Tata Consultancy Services", "TCS"], "TECHM": ["Tech Mahindra"],
    "TITAN": ["Titan Company", "Titan"], "TMPV": ["Tata Motors Passenger Vehicles", "TMPV", "Tata Motors PV"],
    "TORNTPHARM": ["Torrent Pharma", "Torrent Pharmaceuticals"], "TRENT": ["Trent", "Zudio"], "TVSMOTOR": ["TVS Motor"],
    "ULTRACEMCO": ["UltraTech Cement", "UltraTech"], "UNITDSPR": ["United Spirits", "Diageo India"], "UPL": ["UPL"],
    "VBL": ["Varun Beverages"], "VEDL": ["Vedanta"], "VOLTAS": ["Voltas"], "WAAREEENER": ["Waaree Energies", "Waaree"],
    "WIPRO": ["Wipro"], "ZYDUSLIFE": ["Zydus Lifesciences", "Zydus"],
}

# names that also mean something else: the headline must also contain a market word
AMBIGUOUS = {"RELIANCE", "ABB", "ACC", "BOSCHLTD", "DIXON", "ETERNAL", "FORTIS", "GMRAIRPORT", "LODHA", "SIEMENS", "TITAN", "TRENT",
             "MARUTI", "LICI", "REC", "RECLTD", "BEL", "HAL", "GAIL", "SAIL", "ITC", "DLF", "UPL", "SRF", "MRF", "PFC", "IOC"}
# ...unless the name used is long and unique (these never need the market word)
UNIQUE_ENOUGH = {"Reliance Industries", "RIL", "Bosch Ltd", "Bosch India", "Siemens Ltd", "Siemens India", "ABB India", "Dixon Technologies", "Zomato", "Blinkit",
                 "Fortis Healthcare", "GMR Airports", "Lodha Developers", "Macrotech Developers", "Titan Company", "Maruti Suzuki",
                 "Life Insurance Corporation", "REC Ltd", "REC Limited", "Bharat Electronics", "Hindustan Aeronautics",
                 "Steel Authority of India", "Power Finance Corporation", "Indian Oil", "IOCL", "Zudio"}
MARKET_WORDS = re.compile(
    r"\b(shares?|stocks?|Q[1-4]|FY\d{2}|profit|loss|revenue|results?|earnings|sales|Sensex|Nifty|target( price)?|brokerage|dividend|"
    r"buyback|orders?|IPO|NSE|BSE|m-?cap|market cap|rating|upgrade|downgrade|stake|acquisition|acquires?|deal|Ltd|Limited|"
    r"company|CEO|MD|chairman|board|plant|capex|margin|guidance|block deal|rally|slumps?|jumps?|surges?|falls?|gains?|tanks?|"
    r"crore|cr|lakh|bn|billion|million|investors?|analysts?|tender|contract)\b", re.I)

EXCLUDE: dict[str, list[str]] = {
    "ITC": ["ITC Hotels"],
    "SBIN": ["SBI Life", "SBI Card", "SBI Cards", "SBI Mutual", "SBI MF", "SBI General", "SBI Funds", "SBI Research", "SBI Caps",
             "SBI Capital", "SBI Securities"],
    "NTPC": ["NTPC Green"], "PNB": ["PNB Housing", "PNB Gilts", "PNB MetLife"], "LICI": ["LIC Housing", "LIC Mutual", "LIC MF"],
    "LT": ["L&T Finance", "L&T Technology", "L&T Tech", "LTTS", "L&T Mutual", "L&T Realty"],
    "RELIANCE": ["Reliance Power", "Reliance Infra", "Reliance Capital", "Reliance Communications", "Reliance Home", "Reliance General",
                 "Reliance Nippon", "Reliance Securities", "Reliance Infrastructure", "Reliance on", "Reliance upon"],
    "SIEMENS": ["Siemens Energy", "Siemens Healthineers"], "BAJFINANCE": ["Bajaj Finserv", "Bajaj Housing Finance"],
    "TITAN": ["Titan Capital"],
    "INDIGO": ["Mood Indigo", "Indigo Paints"],
    "HDFCBANK": [], "ICICIBANK": ["ICICI Prudential", "ICICI Securities", "ICICI Lombard"], "KOTAKBANK": ["Kotak Mahindra AMC", "Kotak Securities"],
    "TATASTEEL": [], "VEDL": ["Vedanta Resources"], "GMRAIRPORT": ["GMR Power"], "ADANIENT": [], "IOC": ["Indian Oil Corporation Ltd's"],
    "INDHOTEL": [], "TRENT": [], "MARUTI": [], "COLPAL": [], "ETERNAL": [],
}


# the same letters with another meaning in this context: "TCS" is also tax collected at source
OTHER_MEANING = {"TCS": re.compile(r"\b(?:income tax|capital gains|TDS|LRS|remittances?|TCS (?:rate|rules?|refund|credit|on))\b", re.I)}

# ordinary English words: only the capitalised form can be the company ("reliance on oil", "persistent rain")
CASE_SENSITIVE = {"Reliance", "Titan", "Trent", "Eternal", "Britannia", "Persistent", "BoB"}


def _rx(name: str) -> re.Pattern:
    acronym = name.replace("&", "").replace("-", "").isupper() and len(name) <= 6
    # \b fails next to '&' or a trailing '.', so use explicit non-word look-arounds
    return re.compile(rf"(?<![\w&]){re.escape(name)}(?![\w&])", 0 if acronym or name in CASE_SENSITIVE else re.I)


@lru_cache
def matchers() -> dict[str, tuple[list[tuple[str, re.Pattern]], list[re.Pattern]]]:
    return {s: ([(n, _rx(n)) for n in names], [_rx(x) for x in EXCLUDE.get(s, [])]) for s, names in NAMES.items()}


def title_mentions(symbol: str, title: str) -> str | None:
    """The company name found in the headline, or None if the headline is not about this company."""
    names, excl = matchers()[symbol]
    if any(x.search(title) for x in excl):
        # a sister company is named; still linked only if this company is named separately as well
        cleaned = title
        for x in excl:
            cleaned = x.sub(" ", cleaned)
        title = cleaned
    for n, rx in names:
        if rx.search(title):
            if symbol in AMBIGUOUS and n not in UNIQUE_ENOUGH and not MARKET_WORDS.search(rx.sub(" ", title)):
                continue
            if n in OTHER_MEANING and OTHER_MEANING[n].search(title):
                continue
            return n
    return None


# Extra SEARCH forms (not used for title matching) for companies known only by a short name:
# GDELT refuses quoted phrases that are too short, so the full legal name is searched as well.
SEARCH_EXTRA = {s: [f"{n} Ltd", f"{n} Limited"] for s, n in
                (("ACC", "ACC"), ("DLF", "DLF"), ("GAIL", "GAIL India"), ("ITC", "ITC"), ("MRF", "MRF"), ("NHPC", "NHPC"),
                 ("NMDC", "NMDC"), ("NTPC", "NTPC"), ("SJVN", "SJVN"), ("SRF", "SRF"), ("UPL", "UPL"))}
SEARCH_EXTRA["KPITTECH"] = ["KPIT Technologies"]
MIN_PHRASE = 5  # GDELT answered "The specified phrase is too short" for the 4-letter "Infy"


def gdelt_query(symbol: str, short_terms: bool = True) -> str | None:
    """("Infosys" OR Infy) for the GDELT DOC API: names of MIN_PHRASE+ letters quoted, shorter ones as plain
    words (or left out with short_terms=False). Names GDELT cannot search (with & ' .) are left to the title match.
    None if nothing searchable is left."""
    names = [n for n in NAMES[symbol] + SEARCH_EXTRA.get(symbol, []) if not any(c in n for c in "&'.") and len(n) >= 3]
    long_ = [f'"{n}"' if " " in n or len(n) >= MIN_PHRASE else n for n in names if len(n) >= MIN_PHRASE]
    short = [n for n in names if len(n) < MIN_PHRASE and " " not in n] if short_terms else []
    terms = list(dict.fromkeys(long_ + short))
    if not terms:
        return None
    return f"({' OR '.join(terms)})" if len(terms) > 1 else terms[0]

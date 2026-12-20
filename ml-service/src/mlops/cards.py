"""Model cards (docs/models/*.md): numbers come from the stored tests, the words about use and limits are written here."""
from __future__ import annotations

from pathlib import Path

from src.core.config import SERVICE_ROOT
from src.mlops import gate

OUT = SERVICE_ROOT.parent / "docs" / "models"
GATE = {gate.PASSED: "passed", gate.FAILED: "not passed", gate.NOT_TESTED: "no stored test"}

# file → (title, module, jobs, what it is for, data, how tested, limits, code, data licence)
CARDS: dict[str, dict] = {
    "news-sentiment": {
        "title": "News mood (FinBERT, fine-tuned)", "module": "M6", "jobs": ["news_sentiment"], "page": "/news",
        "use": "Reads a company headline and says whether it is good, neutral or bad news for that company. Not a price forecast and not a reason to buy or sell.",
        "data": "SEntFiN 1.0: 10,753 Indian headlines with 14,405 (headline, company) labels, split 70/15/15 by headline.",
        "test": "Macro-F1 on the test headlines, never used for choosing. Second test on Twitter financial posts, which the model was not trained on.",
        "limits": ["Weaker on other kinds of text than Indian headlines (see the second test).", "Reads the headline only, not the article.",
                   "FinBERT was first trained on Financial PhraseBank, so its score there is not an independent test."],
        "licence": "SEntFiN MIT; FinBERT base model and PhraseBank restrict commercial use.", "code": "ml-service/src/news/sentiment.py"},
    "greenwashing": {
        "title": "Greenwashing analysis (three models)", "module": "M5", "jobs": ["claim_detection", "greenwashing_classification", "evidence_retrieval"], "page": "/greenwashing",
        "use": "Finds environmental claims in BRSR text, marks vague ones for a person to review, and finds passages that may support them. Never a verdict that a company is greenwashing.",
        "data": "ClimateBERT environmental claims (2,647 sentences) and 620 claims for greenwashing, written and labelled by an AI model (EmeraldData); evidence search is tested on the BRSR questions of the 114 companies with text.",
        "test": "Claims: held-out test and a different data source. Greenwashing: 5-fold cross-validation grouped by company, repeated 3 times. Search: share of questions whose right passage is in the first 5 results.",
        "limits": ["On text from a different source the claim finder misses most claims and the keyword list does better (see the second test).",
                   "The greenwashing classifier is wrong for about one sentence in four.", "English text only."],
        "licence": "ClimateBERT data CC BY-NC-SA: not for commercial use.", "code": "ml-service/src/ml/greenwashing/"},
    "esg-prediction": {
        "title": "ESG prediction (7 targets)", "module": "M4", "jobs": ["energy", "emissions", "water", "esg_score", "esg_e", "esg_s", "esg_g"], "page": "/esg/prediction",
        "use": "Estimates for companies without a BRSR filing, from financial data. Only energy use is estimated; the other targets did no better than a simple method and are not shown as estimates.",
        "data": "115 companies with an official FY26 filing. Financial, market and sector inputs only: no BRSR number is an input.",
        "test": "5-fold cross-validation repeated 5 times, settings tuned inside each training fold. A model must beat both simple methods (overall median, sector median) in a paired test.",
        "limits": ["115 companies is a small number to learn from.", "An energy estimate is typically about 3 times too high or too low: it shows the size, not the amount.",
                   "Always labelled an estimate, with its 80% range."],
        "licence": "Public BRSR filings; Yahoo Finance data for personal use.", "code": "ml-service/src/ml/esg_prediction.py"},
    "news-impact": {
        "title": "News impact on prices", "module": "M7", "jobs": ["news_impact"], "page": "/news/impact",
        "use": "Research only. Tests whether news helps to predict the next day. It does not, so no forecast is shown anywhere.",
        "data": "Headlines and daily prices, June to December 2026.", "test": "Trained on earlier months, tested on later ones; price only against price plus news, with a correction for repeated testing.",
        "limits": ["About half a year of news.", "No useful difference was found; a longer history could change that."],
        "licence": "GDELT (free with citation); prices Yahoo Finance.", "code": "ml-service/src/news/impact.py"},
    "recommendations": {
        "title": "Recommendations (hybrid rules + similarity)", "module": "M8", "jobs": ["recommendation"], "page": "/recommendations",
        "use": "Lists companies that match an investor profile and never break its limits. Not a forecast of which share will do well.",
        "data": "146 companies; 500 made-up investor profiles.", "test": "Fit with the profile (0 to 100) and how often a limit is broken, against simply listing the biggest companies.",
        "limits": ["No real investors were tested.", "Fit uses the same weights as the method: it shows that the profile is followed, not that the investment is good."],
        "licence": "Yahoo Finance data for personal use; public BRSR filings.", "code": "ml-service/src/reco/"},
    "portfolio-optimizer": {
        "title": "Portfolio optimizer (calmest mix)", "module": "M9", "jobs": ["portfolio"], "page": "/portfolios/new",
        "use": "Divides an amount over chosen companies with limits per company and sector. Shows how methods behaved in the past; never promises a return.",
        "data": "Daily prices of 124 to 145 companies, January 2018 to December 2026.", "test": "Rebuilt every month from earlier prices only, trading costs included, compared with equal amounts.",
        "limits": ["Today's companies are used for the past, so every row looks better than it was. Only differences mean something.", "The greener mix could not be tested: ESG scores exist for one year.", "Taxes are not included."],
        "licence": "Yahoo Finance data for personal use.", "code": "ml-service/src/portfolio/"},
    "assistant": {
        "title": "Research assistant (search + rules + number check)", "module": "M10", "jobs": ["assistant"], "page": "/assistant",
        "use": "Answers questions from stored ECONEX data with sources. An outside language model may word the answer; ECONEX checks its numbers and sources first. Gives no advice.",
        "data": "19,202 BRSR passages of 114 companies and the stored ECONEX data.", "test": "54 questions kept aside for choosing the right data; 3,984 search questions; 1,247 made-up answers, right and wrong, for the checker.",
        "limits": ["The test questions were written by the developer, so real users may get weaker results.", "The search finds the right passage for plainly worded questions in about 6 of 10 cases.", "The checker stops almost all wrong answers, not all."],
        "licence": "Public BRSR filings; Gemini and Groq free plans.", "code": "backend/src/assistant/"},
}


def _n(v) -> str:
    return "not stored" if v is None else f"{v:,.3f}"


def render(card: dict, jobs: dict[str, dict]) -> str:
    rows = [jobs[k] for k in card["jobs"] if k in jobs]
    first = next((r for r in rows if r.get("version")), {})
    lines = [f"# Model card: {card['title']}", "", f"Module {card['module'][1:]} · page `{card['page']}` · version `{first.get('version')}` · tested {str(first.get('trainedAt'))[:10]}", "",
             "Written by `python -m src.mlops.cli cards` from the stored test results. Change the words in `ml-service/src/mlops/cards.py`, not here.", "",
             "## What it is for", "", card["use"], "", "## Data", "", card["data"], "", f"Licence: {card['licence']}", "", "## Test", "", card["test"], "",
             "| Job | Method | Measure | Ours | Simple method | Better is | Quality gate | Used | MLflow run |", "|---|---|---|---:|---:|---|---|---|---|"]
    for r in rows:
        lines.append(f"| {r['key']} | {r['method']} | `{r['metric']}` | {_n(r['ours'])} | {_n(r['simple'])} ({r['simpleName']}) | {'higher' if r['higherIsBetter'] else 'lower'} | "
                     f"{GATE[r['gate']]} | {'yes' if r['inUse'] else 'no'} | {'`' + r['runId'][:8] + '`' if r.get('runId') else '–'} |")
    for r in rows:
        if r.get("elsewhere"):
            lines += ["", f"Second test, text from another source (`{r['key']}`, n = {r['elsewhere']['n']:,.0f}): ours {_n(r['elsewhere']['ours'])}, simple method {_n(r['elsewhere']['simple'])}."]
    lines += ["", "## Limits", "", *[f"- {x}" for x in card["limits"]], "", "## Code", "", f"`{card['code']}`", ""]
    return "\n".join(lines)


def write(db, out: Path = OUT) -> list[Path]:
    jobs = {j["key"]: j for j in gate.entries(list(db["modelevaluations"].find({}, {"_id": 0})))}
    out.mkdir(parents=True, exist_ok=True)
    paths = []
    for name, card in CARDS.items():
        (out / f"{name}.md").write_text(render(card, jobs), encoding="utf-8", newline="\n")
        paths.append(out / f"{name}.md")
    return paths

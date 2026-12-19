"""Module 6 online endpoint: sentiment of one headline typed by the user.

Collected news is scored in batch (python -m src.news.sentiment score) and read by the backend from
MongoDB; this endpoint only serves the "try a headline" box. It answers with the selected model and,
for comparison, the VADER word-list rule.
"""
from functools import lru_cache

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from src.core.security import require_internal_key

router = APIRouter(prefix="/ml/news", tags=["news"], dependencies=[Depends(require_internal_key)])


class SentimentRequest(BaseModel):
    text: str = Field(min_length=5, max_length=500)
    company: str | None = Field(default=None, max_length=80)


@lru_cache(maxsize=1)
def _models():
    from src.news import sentiment as st
    name, model, entity_aware = st.load_selected()
    return name, model, entity_aware, st.Vader()


def _answer(prob) -> dict:
    from src.news.sentiment import LABEL_NAMES
    p = [float(x) for x in prob]
    return {"label": LABEL_NAMES[max(range(3), key=lambda i: p[i])],
            "probabilities": dict(zip(LABEL_NAMES, (round(x, 4) for x in p))), "score": round(p[2] - p[0], 4)}


@router.post("/sentiment")
def sentiment(req: SentimentRequest) -> dict:
    try:
        name, model, entity_aware, vader = _models()
    except FileNotFoundError:
        raise HTTPException(status_code=503, detail="News sentiment model is not trained yet")
    from src.ml.common import small_models
    text, company = " ".join(req.text.split()), (req.company or "").strip()
    prob = model.predict_proba([text], [company] if entity_aware else None)[0]
    return {"text": text, "company": company or None, "model": name, "small": small_models(), "companyAware": entity_aware,
            "result": _answer(prob), "vader": _answer(vader.predict_proba([text])[0])}

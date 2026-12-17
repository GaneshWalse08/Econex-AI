"""ECONEX AI — Python ML/quant inference service (FastAPI).

Run:  uvicorn main:app --reload --port 8000     Docs: http://localhost:8000/docs
"""
from fastapi import FastAPI

from src.api import esg, greenwashing, health, market, models, news, portfolio, recommend
from src.core.config import get_settings


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="ECONEX AI ML Service",
        version=settings.version,
        description="Feature engineering, ESG scoring, NLP, forecasting, optimization and simulation endpoints.",
    )
    app.include_router(health.router)
    app.include_router(models.router)
    app.include_router(market.router)
    app.include_router(esg.router)
    app.include_router(greenwashing.router)
    app.include_router(news.router)
    app.include_router(recommend.router)
    app.include_router(portfolio.router)
    return app


app = create_app()

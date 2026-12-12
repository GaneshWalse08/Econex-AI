# ECONEX AI — Technical Blueprint (Phase 0)

> **Scope update (2026-12-13):** the project now has exactly 10 modules: market dashboard, stock intelligence, ESG scoring, ESG prediction, greenwashing, news sentiment, news impact, recommendations, portfolio optimizer and RAG assistant. Anything else described below is **out of scope and will not be built**: macro events, controversies tracker, forecasting as its own module, predictive rebalancing, what-if simulator, retirement planner, and a separate trade-off optimizer. See [13-ten-module-alignment.md](13-ten-module-alignment.md).


**Full title:** AI-Powered Sustainable Investment Intelligence and Personalized Portfolio Management Platform
**Foundation paper:** Joglekar, Gaikwad, Jadhav, Jain, Kulkarni — *"Sustainable Investment Using ESG Index"*, Dept. of Computer Engineering, VIT Pune.
**Blueprint date:** 2026-12-11
**Status:** Phase 0 deliverable. It is a design document, not a record of results. It describes no experiment as completed and reports no metric.

| # | Document | Covers (Part 23 sections) |
|---|----------|---------------------------|
| 01 | [Project understanding & paper comparison](01-project-understanding-and-paper-comparison.md) | §1, §2 |
| 02 | [System architecture](02-system-architecture.md) | §3 |
| 03 | [Feature / module architecture (25 modules)](03-module-architecture.md) | §4 |
| 04 | [ML/DL model roadmap](04-ml-model-roadmap.md) | §5 |
| 05 | [Dataset research](05-dataset-research.md) | §6 |
| 06 | [Database design](06-database-design.md) | §7 |
| 07 | [Backend & API architecture](07-backend-architecture.md) | §8 |
| 08 | [Frontend architecture](08-frontend-architecture.md) | §9 |
| 09 | [LLM, RAG & tool-calling architecture](09-llm-rag-architecture.md) | §10 |
| 10 | [Mathematical & financial methodology](10-math-financial-methodology.md) | §11 |
| 11 | [Research contributions & experiment design](11-research-contributions.md) | §12 |
| 12 | [Roadmap, feasibility, risks & build sequence](12-roadmap-feasibility-sequence.md) | §13, §14, §15, checklist |

## Global conventions used across all documents

- **Status tags.** Each capability carries one tag: `ESSENTIAL` (required for a defensible project), `ADVANCED` (planned and expected), or `RESEARCH-EXT` (built only if the data and time permit).
- **Honesty markers.** `VERIFY` marks a fact about an external dataset or API (size, licence, rate limit) that must be re-checked at download time. Until then, treat the figure as an expectation, not a fact.
- **Data freshness labels.** The UI shows one label for every market value: `LIVE`, `DELAYED`, `END-OF-DAY` or `DEMO`. The prototype's main source is Yahoo Finance via `yfinance`, which is unofficial and delayed. Nothing from it is ever labelled `LIVE`.
- **Regulatory note.** ECONEX AI is an academic research prototype. It is not a SEBI-registered Investment Adviser or Research Analyst. Every recommendation screen carries a disclaimer, and the system never executes trades.
- [13. Alignment with the frozen 10-module scope](13-ten-module-alignment.md)

# 11 — Research Contributions & Experiment Design

**Novelty stance.** Combining existing algorithms is not, by itself, a contribution. ECONEX's defensible contributions are:
- **Context:** Indian listed companies using SEBI BRSR disclosures, which are under-studied compared with US/EU ESG data.
- **Transparency and separation of concerns:** performance, reliability and greenwashing risk are kept as distinct scores.
- **Empirical comparisons** with proper baselines, out-of-sample tests and significance testing.

Negative results will be reported as they are.

| ID | Contribution | Hypothesis (H1) | Baseline | Method | Metrics | Main threats |
|---|---|---|---|---|---|---|
| C1 | Transparent industry-relative ESG score | The BRSR indicator score ranks companies differently from the paper's keyword "Green Score", and is more stable under missing-data perturbation | Keyword Green Score (re-implemented from the paper); zero-imputation | Spearman ρ between methods; rank stability when 10–30% of disclosed indicators are randomly masked (bootstrap) | Spearman ρ, mean rank shift, Kendall τ | No ground-truth ESG; we measure properties, not "correctness" |
| C2 | ESG data reliability engine | Reliability identifies data problems that a human audit confirms | No reliability score | Manually audit 30–50 company-years; check whether low-reliability cases contain more verified errors | Precision@k of flagged issues; point-biserial correlation | Small audit sample |
| C3 | Evidence-based greenwashing risk | The NLI and metric-consistency pipeline beats keyword/rule detection at identifying unsupported or contradicted claims | Keyword list + vague-word rules; TF-IDF+LR | Evaluate on the D12 annotated test split (grouped by company) | Macro-F1, per-class recall, κ vs annotators, McNemar | Label subjectivity; small set |
| C4 | Hybrid news + price impact | Adding news features lowers forecast error / raises AUC for 1-day and 5-day abnormal returns | Same model, price-only features | Walk-forward, identical folds, paired comparison | ΔRMSE, ΔAUC, DM test, per-sector breakdown | Sparse news; publication-time noise |
| C5 | Personalized ESG-aware ranking | Personalized ranking better matches stated preferences without materially worse risk | Financial-only ranking; generic ESG ranking | Offline: top-20 per synthetic profile set; backtest of top-N equal-weight | Preference-match score, top-N OOS Sharpe/vol/ESG, NDCG on feedback | Synthetic profiles ≠ real users |
| C6 | ESG-constrained optimization | Moderate ESG thresholds cost little out-of-sample Sharpe | Unconstrained MVO / Max-Sharpe; equal weight | Rolling backtest, sweeping ESG_min across percentiles | OOS Sharpe, Sortino, MDD, turnover, portfolio ESG; "ESG-Sharpe frontier" | Short ESG history implies ESG scores are held roughly static |
| C7 | Predictive rebalancing | Trigger-based rebalancing improves risk-adjusted net returns or ESG versus static and calendar rebalancing | Buy-and-hold; monthly calendar rebalance | Backtest with costs | Net Sharpe, MDD, turnover, cost drag, ESG drift | Few ESG events in-sample |
| C8 | Explainable verdict | Rule-grounded LLM explanations have zero unsupported numbers and are rated more useful | Template-only text; unguarded LLM | Numeric-grounding checker plus a blind user study (n ≈ 15–30) | Hallucinated-number rate, Likert usefulness | Small user study |
| C9 | Macro event intelligence | Sector reactions to RBI rate decisions differ significantly by sector | — (null: CAR = 0) | Event study over past MPC announcements | CAR, t-stats, CI per sector | Few events; confounding news |
| C10 | Retirement MC | MC reveals material shortfall probability where the deterministic projection shows "on track" | Deterministic projection | Profiles near the boundary; compare readiness labels | P(success) vs deterministic verdict; disagreement rate | Return-assumption sensitivity |

## The 10 mandated comparisons → mapping

1. Financial vs ESG-aware ranking → C5
2. ESG vs personalized ESG ranking → C5
3. Equal-weight vs MVO → C6 (baseline arm)
4. Unconstrained vs ESG-constrained → C6
5. Price-only vs price+news → C4
6. VADER vs FinBERT → sentiment eval on D5, D6 and D13 (macro-F1, McNemar)
7. Rule-based vs NLP greenwashing → C3
8. Static vs predictive rebalancing → C7
9. Baseline vs advanced model → every model table in 04
10. Deterministic vs Monte Carlo retirement → C10

Each experiment has a reproducible script (`ml-service/experiments/<id>/run.py`), an MLflow experiment, a fixed random seed, and a results file generated from the run. The report draws its numbers only from those generated files.

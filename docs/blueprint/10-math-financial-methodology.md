# 10 — Mathematical & Financial Methodology

Notation: assets i = 1..N, days t, simple return R_t = P_t/P_{t−1} − 1, log return r_t = ln(P_t/P_{t−1}). Annualization uses 252 trading days.

## 1. ESG scoring (M3)

**Step 1 — Indicator preparation.** For each indicator k and company c in year y, convert units to canonical ones (tCO₂e, GJ, kL, tonnes). Compute intensities where size would dominate: x = value / revenue (₹ crore).

**Step 2 — Industry-relative scoring.** Within peer group g (sector, or the universe if the group has fewer than 5 peers), winsorize at the 5th and 95th percentiles and take the percentile rank:

  p_{c,k} = rank(x_{c,k}) / n_g ∈ [0,1]

Direction: s_{c,k} = 100·p for positive indicators (renewable %, women %, independent directors %) and s_{c,k} = 100·(1 − p) for negative ones (emission intensity, LTIFR, waste intensity).
*Percentiles are used instead of min-max scaling because they are robust to outliers and to unit errors that survived cleaning.*

**Step 3 — Pillar aggregation with missing data.** With indicator weights w_k in pillar P and disclosure indicator d_{c,k} ∈ {0,1}:

  P_c = Σ_k w_k d_{c,k} s_{c,k} / Σ_k w_k d_{c,k}            (renormalized over disclosed indicators)
  completeness_{c,P} = Σ_k w_k d_{c,k} / Σ_k w_k

Missing values are **not** set to 0, because that would conflate "did not disclose" with "performs worst". A low-completeness score is instead shrunk toward the peer median:

  P̃_c = completeness·P_c + (1 − completeness)·median_g(P)

Both P_c and P̃_c are stored. The ranking uses P̃. This choice is a documented, testable assumption (see experiment C1 in [11](11-research-contributions.md)).

**Step 4 — Controversy deduction.** G̃ = G − min(D_max, Σ_j sev_j · decay(age_j)), with D_max = 15 and exponential decay over a 12-month half-life. The same applies to E or S, depending on controversy type.

**Step 5 — Overall.** ESG = 0.35·Ẽ + 0.30·S̃ + 0.35·G̃. The weights are configurable and versioned as an experimental choice, not a standard.

**Step 6 — Confidence** ∈ [0,1] = mean completeness × freshness factor × (0.8 + 0.2·assured). It is shown next to the score, never multiplied into it.

## 2. Financial quality score (M2/M10)

For each sector, z-score winsorized ratios and combine them:

  Profitability = mean(z_ROE, z_ROCE, z_OPM); Stability = mean(−z_D/E, z_CurrentRatio, z_InterestCover);
  Growth = mean(z_RevGrowth3y, z_EPSGrowth3y); Valuation = mean(−z_PE, −z_PB) (only for positive earnings);
  FQ = Φ(0.35·Prof + 0.30·Stab + 0.20·Growth + 0.15·Val)·100   (Φ = standard normal CDF → 0–100)

Banks and NBFCs use a separate ratio set (no D/E or current ratio; ROA and P/B instead), because their balance sheets are structurally different.

## 3. Technical indicators (M2/M17)

SMA_n = (1/n)Σ P. EMA_t = α P_t + (1 − α) EMA_{t−1}, α = 2/(n+1). RSI (Wilder): RS = avgGain_14 / avgLoss_14, RSI = 100 − 100/(1+RS). MACD = EMA12 − EMA26, Signal = EMA9(MACD), Hist = MACD − Signal. Bollinger = SMA20 ± 2σ20. ATR = Wilder-smoothed TR, with TR = max(H−L, |H−C_{t−1}|, |L−C_{t−1}|). Drawdown_t = P_t / max_{s≤t} P_s − 1.

## 4. Forecasting (M17)

Target for horizon h: y_t^{(h)} = Σ_{j=1..h} r_{t+j} = ln(P_{t+h}/P_t). Features use information up to the close of day t only. Point forecast price = P_t·exp(ŷ). Metrics:
- MAE = mean|y − ŷ|
- RMSE = √mean(y − ŷ)²
- DA = mean[sign(y) = sign(ŷ)]

MAPE on returns is undefined near zero, so it is reported only on price levels, with that caveat.

Diebold–Mariano: d_t = L(e_{1,t}) − L(e_{2,t}), DM = d̄ / √(V̂(d̄)) using a Newey-West variance with h−1 lags.

Intervals come from split-conformal on the validation residuals: [ŷ − q̂, ŷ + q̂], where q̂ is the ⌈(n+1)(1−α)⌉/n quantile of |residuals|.

## 5. Portfolio risk & performance (M13)

- Weights w, expected return vector μ (annualized mean of daily log returns × 252, or a shrunk estimate), covariance Σ (Ledoit-Wolf, × 252).
- Portfolio return μ_p = wᵀμ. Volatility σ_p = √(wᵀΣw).
- Sharpe = (R_p − R_f)/σ_p. R_f is the 91-day T-bill yield, documented with its date; daily Sharpe × √252.
- Sortino = (R_p − R_f)/σ_d, with σ_d = √(252·mean(min(0, r_t − r_f,daily)²)).
- Max drawdown = min_t (V_t / max_{s≤t} V_s − 1). CAGR = (V_end/V_start)^{1/years} − 1.
- **XIRR:** solve f(x) = Σ_i CF_i / (1+x)^{(d_i − d_0)/365} = 0 with Brent's method on [−0.99, 10]. Investments are negative cash flows and the current value is a terminal positive flow.
- Beta = Cov(r_p, r_m)/Var(r_m) against the NIFTY 50.
- HHI = Σ w_i²; effective N = 1/HHI.
- Turnover = ½ Σ|w_new − w_old|.
- Portfolio ESG = Σ w_i ESG_i. Contribution_i = w_i ESG_i / ESG_p.

## 6. Optimization (M15) and rebalancing (M16)

All programs are convex and solved with cvxpy (OSQP/ECOS/CLARABEL) or PyPortfolioOpt. Common constraints: 1ᵀw = 1, 0 ≤ w_i ≤ u_i (long-only and per-asset cap), Σ_{i∈s} w_i ≤ c_s (sector caps), sᵀw ≥ ESG_min (linear in w), optionally wᵀΣw ≤ σ²_max.

| Method | Program |
|---|---|
| Equal weight | w_i = 1/N |
| GMV | min wᵀΣw |
| MVO (risk aversion λ) | max wᵀμ − (λ/2) wᵀΣw |
| Max Sharpe | Substitute y = κw, κ ≥ 0: min yᵀΣy s.t. (μ − R_f)ᵀy = 1, 1ᵀy = κ, linear constraints scaled by κ. Then w = y/κ. |
| Risk parity | min Σ_i (w_i(Σw)_i − σ_p²/N)², or the convex log-barrier form: min ½ yᵀΣy − (1/N)Σ ln y_i, then w = y/1ᵀy |
| ESG-constrained | any of the above + sᵀw ≥ ESG_min, or an objective term + γ sᵀw |
| Transaction-cost-aware | objective − κ‖w − w₀‖₁ (κ = round-trip cost ≈ brokerage + STT + slippage, documented) |

**Discrete allocation:** shares_i = ⌊w_i B / P_i⌋, then a greedy loop spends the leftover cash on the asset with the largest weight shortfall while cash ≥ price. A MILP version (min Σ|w_i B − q_i P_i| s.t. Σ q_i P_i ≤ B) is used when N is small.

**Rebalancing acceptance rule:** propose w* only if U(w*) − U(w₀) > TC(w*, w₀) + ε. Here U is the profile's objective (e.g. MVO utility with an ESG term), TC = κ‖w* − w₀‖₁ · V, and ε is a hysteresis margin that prevents churn.

**Backtest protocol:** monthly rebalance. Estimation window of 252–756 days, using only data before the rebalance date. Costs are applied at each rebalance. Outputs are the net equity curve, Sharpe, Sortino, MDD and turnover, compared against NIFTY 50 and equal weight.

## 7. Retirement (M19)

Monthly rate r_m = (1 + r_a)^{1/12} − 1. Months to retirement n = 12·(T_ret − age).

- FV of existing savings: S·(1 + r_m)^n
- FV of SIP (end-of-month contributions): P·[((1 + r_m)^n − 1)/r_m]. For a start-of-month SIP, multiply by (1 + r_m).
- With a step-up of g per year, the contributions are simulated month by month (no closed form is assumed).
- Expenses at retirement: E_ret = E_now·(1 + i)^{years}
- Required corpus (expenses growing at inflation i, post-retirement return r_p, duration N years, annual withdrawal at the start of each year):
  C = E_ret · [1 − ((1+i)/(1+r_p))^N] / (r_p − i) · (1 + r_p); if r_p = i: C = N·E_ret
- Shortfall = max(0, C − Projected). Readiness = min(100, Projected/C·100).
- Required SIP to close the gap: P* = (C − S(1+r_m)^n) · r_m / ((1+r_m)^n − 1)

**Monte Carlo:** 10,000 paths. Monthly log return ~ N((μ − σ²/2)/12, σ/√12), with μ and σ per scenario. Conservative, base and optimistic are documented asset-mix assumptions. An optional block-bootstrap mode resamples NIFTY 50 historical monthly returns. Outputs are P(corpus ≥ C), the 10th/50th/90th percentiles, a histogram and a fan chart. Convergence is checked by confirming that the standard error of P(success) is below 0.5%. A sanity check confirms that the MC median at σ → 0 matches the deterministic formula.

## 8. Recommendation scoring (M10)

Hard filters first: sector/exclusions, liquidity (median 20-day traded value ≥ threshold), and risk suitability (σ_i ≤ band(profile) and MDD_i ≤ tolerance). Then:

  Score_i = 0.25·ESG_eff + 0.25·FQ + 0.20·RiskFit + 0.15·RetChar + 0.10·PrefMatch + 0.05·NewsSignal

- ESG_eff = ESG_pref-weighted × (0.85 + 0.15·Reliability/100) × (1 − 0.3·GW_risk)
- ESG_pref-weighted reweights the pillars by the user's priority
- RiskFit = 100 − distance between the asset's volatility and the profile's target band
- RetChar = percentile of the risk-adjusted forecast (0 if no validated model beats the baseline)
- All components lie in [0,100]

## 9. Regimes, volatility, event study

- EWMA: σ²_t = λσ²_{t−1} + (1 − λ) r²_{t−1}.
- GARCH(1,1): σ²_t = ω + α ε²_{t−1} + β σ²_{t−1}.
- QLIKE = mean(σ̂²/RV − ln(σ̂²/RV) − 1).
- HMM: Gaussian emissions over [r_20, σ_20]; Baum-Welch fit; Viterbi path.
- Event study: market model r_i = α + β r_m fitted on [−250, −30]. AR = r_i − α̂ − β̂ r_m. CAR over the event window; t = CAR / (σ_AR √L).

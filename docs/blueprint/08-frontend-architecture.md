# 08 — Frontend Architecture

## 1. Stack decisions

| Choice | Reason |
|---|---|
| React + Vite (JavaScript, JSDoc where helpful) | Fast dev server. JS keeps the learning curve low for a student team. API contracts are guarded by Zod at the form and backend boundary. |
| Tailwind CSS v4 + an in-house component kit (`components/ui`) | shadcn/ui assumes a TypeScript + Radix setup. A small, owned kit (Button, Card, Input, Badge, Tabs, Dialog, Table, Stat) keeps the bundle lean and the design consistent. Radix primitives are added only where accessibility needs them (Dialog, Tabs). |
| Redux Toolkit (+ RTK Query later) | Global auth, profile and UI state. RTK Query from Phase 2 gives request caching and deduped fetches. |
| Recharts | Line, area, bar, pie, scatter, heatmap-ish charts |
| TradingView Lightweight Charts | Candlesticks and volume with good performance |
| React Hook Form + Zod | Validated forms (onboarding, portfolio wizard) |
| Socket.IO client | Market ticks, job completion, notifications |

## 2. Design language

Deep charcoal background (`#0B0F0E` / `#111715`), emerald primary (`#10B981`), muted green (`#6EE7B7` / `#065F46`) accents, slate-grey text scale, red (`#F87171`) only for losses and risk. Cards use a 1 px `white/5` border, 12–16 px radius and generous spacing. Every number uses tabular figures. Every data widget shows a footer: *source · as-of · freshness badge*. The dataviz skill rules apply: a consistent categorical palette, no rainbow scales, and a diverging scale for gains and losses.

## 3. Navigation & page hierarchy

```
Public:   /  (Landing)   /login   /register
Onboarding (auth, profile incomplete):  /onboarding
App shell (auth):  sidebar groups
  Overview
    /dashboard                       (1) Main dashboard
    /market                          (2) Market overview
    /market/movers                   (3) Gainers & losers
  Stocks
    /stocks                          (4) Stock explorer
    /stocks/:symbol                  (5) Stock details  [tabs: Overview | Technicals | Fundamentals | ESG | News | Forecast]
  Sustainability
    /esg                             (6) ESG rankings
    /esg/:symbol                     (7) ESG company details
    /esg/reliability                 (8) ESG reliability dashboard
    /greenwashing                    (9) Greenwashing analyzer
    /esg/controversies               (10) Controversies
  Intelligence
    /news                            (11) News intelligence
    /macro                           (12) Macro events
    /forecasting                     (13) Stock forecasting
    /models                          (14) Model performance
  Invest
    /recommendations                 (15) Personalized recommendations
    /recommendations/compare         (16) Comparison
    /portfolios/new                  (17) Portfolio maker (wizard)
    /portfolios                      (18) My portfolios
    /portfolios/:id                  (19) Portfolio analyzer  [tabs: Performance | Risk | ESG | Verdict]
    /portfolios/:id/verdict          (20) Verdict
    /portfolios/:id/optimize         (21) Optimizer + trade-off analyzer
    /portfolios/:id/rebalance        (22) Predictive rebalancing
    /simulator                       (23) What-if simulator
  Planning
    /retirement                      (24) Retirement planner
  Assistant
    /assistant                       (25) AI research assistant
  Account
    /settings                        (26) Settings (profile, preferences, consent, reset learning)
  (+ login, register, landing, onboarding = 30)
```

## 4. Source layout

```
src/
  main.jsx, App.jsx
  routes/        AppRouter, ProtectedRoute, route config (single source for sidebar + router)
  layouts/       PublicLayout, AppLayout (Sidebar + Topbar + Outlet)
  pages/<Area>/  one folder per area (Dashboard, Market, Stocks, ESG, …)
  components/
    ui/          Button, Card, Input, Badge, Spinner, …
    feedback/    LoadingState, ErrorState, EmptyState, DataFooter (source · as-of · freshness)
    navigation/  Sidebar, Topbar
  charts/        PriceChart, CandleChart, Sparkline, DonutAllocation, CorrelationHeatmap, …
  redux/         store.js, slices/(auth, profile, ui)
  services/      api.js (axios instance, withCredentials, error normalization), <area>.service.js
  hooks/         useAuth, useSocket, useDebounce
  utils/         formatters (₹ Indian grouping: 1,00,000), dates (IST)
```

## 5. Key user flows

1. **First visit:** Landing → Register → Onboarding wizard (questionnaire → risk result explanation) → Dashboard.
2. **Research a stock:** Explorer (filters: sector, ESG ≥, market cap) → Stock details tabs → "Add to watchlist" or "Ask assistant about this".
3. **Build a portfolio:** Recommendations → select → Portfolio maker steps 1–8 → result (allocation donut, shares table, leftover cash, metrics, rationale) → Save → Analyzer → Verdict.
4. **Maintain it:** a notification "rebalance suggested" → Rebalancing page (before/after weights, cost, ESG and risk deltas) → accept as a new *simulated* version or dismiss (feedback recorded).
5. **Plan:** Retirement planner → MC fan chart → "What if I add ₹2,000/month?" → re-simulate.

Every page implements **loading / error / empty** states and a data timestamp. A page whose module is not built yet shows a clearly labelled "Planned for Phase N" panel. It never shows fake numbers.

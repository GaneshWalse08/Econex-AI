# 06 — Database Design (MongoDB / Mongoose)

## 1. Storage placement decisions

| Data | Where | Why |
|---|---|---|
| Users, profiles, portfolios, transactions, recommendations, feedback, notifications | MongoDB (regular collections) | Operational, user-scoped, document-shaped |
| Daily OHLCV for all symbols | MongoDB **time-series collection** `historicalprices` (`timeField: date`, `metaField: meta{symbol}`, granularity `hours`) | Columnar compression, efficient range scans. Avoids giant arrays inside company documents. |
| Intraday snapshots | `marketsnapshots` (TTL index, 30 days) | Only needed short-term |
| Raw PDFs and HTML | Filesystem `storage/` (dev) or S3-compatible object storage (prod). Mongo stores the path and hash only. | Mongo has a 16 MB document limit and is a poor blob store |
| Training datasets | Parquet under `ml-service/data`, tracked by DVC | Reproducibility, fast pandas I/O |
| Model artifacts | `ml-service/artifacts/<model>/<version>/` plus MLflow | Binary weights |
| Embeddings | Qdrant | ANN search with payload filters |
| Caches, queues | Redis | TTL, BullMQ |

All collections have `timestamps: true` (`createdAt`, `updatedAt`). Symbols are canonical `NSE:INFY`-style strings plus the provider ticker `INFY.NS`.

## 2. Collections

Notation: `→` means a reference (ObjectId), `!` means required, `U` means unique, `I` means indexed.

1. **users** — `email! U` (lowercase), `passwordHash!` (select:false), `name!`, `role` enum[user, admin] default user, `isActive`, `lastLoginAt`, `tokenVersion` (logout-all invalidation), `consent{preferenceLearning:Bool, at}`.
   Queries: login by email.
2. **investorprofiles** — `user→! U`, `answers{}` (raw questionnaire), `riskCapacityScore`, `riskWillingnessScore`, `riskCategory` enum[conservative, moderate, aggressive], `horizon` enum[short, medium, long], `horizonYears`, `budget{initial, monthly, availableCash, existingInvestments}`, `sectors[]`, `excludedSectors[]`, `excludedSymbols[]`, `esgPreference` enum[environmental, social, governance, balanced, secondary], `objectives[]`, `liquidityNeed` enum, `maxDrawdownTolerance` (0–1), `constraints{maxPerStock, maxPerSector, minESG, maxAssets}`, `version`.
   I: `user`.
3. **companies** — `symbol! U` (`INFY`), `exchange` enum[NSE, BSE], `providerTicker! U` (`INFY.NS`), `isin U sparse`, `name!`, `sector! I`, `industry I`, `country` default IN, `description`, `marketCap`, `aliases[]` (news entity linking), `inUniverse I`, `listingDate`.
4. **stocks** — the latest quote cache per symbol: `symbol U`, `last`, `prevClose`, `change`, `changePct`, `volume`, `dayHigh`, `dayLow`, `asOf`, `provider`, `freshness` enum[LIVE, DELAYED, EOD, DEMO]. I: `changePct`, `volume`. (Kept apart from `companies` because it changes many times a day.)
5. **historicalprices** (time-series) — `date`, `meta{symbol, provider}`, `open, high, low, close, adjClose, volume`. I: `{meta.symbol:1, date:1}`.
6. **marketsnapshots** — `asOf I`, `indices[{symbol, last, changePct}]`, `breadth{advances, declines, unchanged}`, `gainers[]`, `losers[]`, `mostActive[]`, `sectorPerf[]`, `provider`, `freshness`. TTL 30 days.
7. **financialfundamentals** — `symbol! I`, `fiscalYear!` (e.g. FY2025), `periodEnd`, raw statement fields, computed ratios `{roe, roce, de, currentRatio, opMargin, netMargin, fcf, divYield, epsGrowth, revGrowth}`, `financialQualityScore`, `source`, `asOf`. U: `{symbol, fiscalYear}`.
8. **esgmetrics** — one document per company-year-indicator set: `symbol!`, `fiscalYear!`, `indicators{ scope1:{value, unit, normalized, disclosed:Bool, sourceRef}, … }`, `assurance` enum[none, limited, reasonable], `reportRef → esgreports`. U: `{symbol, fiscalYear}`.
9. **esgscores** — `symbol!`, `fiscalYear!`, `methodologyVersion!`, `E, S, G, overall`, `breakdown{E:[{indicator, raw, percentile, weight, direction}]…}`, `controversyDeduction`, `completeness`, `confidence`, `sectorRank`, `overallRank`. U: `{symbol, fiscalYear, methodologyVersion}`. I: `{fiscalYear, overall:-1}`, `{sector, overall:-1}`.
10. **esgreports** — `symbol`, `fiscalYear`, `docType` enum[BRSR, annual, sustainability, press], `url`, `storagePath`, `sha256 U`, `pages`, `extractedAt`, `extractionMethod` enum[xbrl, pdf_text, ocr], `licenceNote`.
11. **esgdataquality** — `symbol`, `fiscalYear`, `reliabilityScore`, `subScores{completeness, freshness, assurance, unitConsistency, internalConsistency, plausibility, sourceType}`, `issues[]`. U: `{symbol, fiscalYear}`.
12. **greenwashingclaims** — `symbol I`, `fiscalYear`, `reportRef→`, `page`, `claimText`, `category`, `specificity{label, score}`, `evidence[{text, ref, page, relation: entail|contradict|neutral, score}]`, `metricChecks[{rule, passed, detail}]`, `riskLabel` enum[low, moderate, high, insufficient], `riskScore`, `confidence`, `explanation`, `modelVersions{}`, `humanReview{status, by, note}`.
13. **esgcontroversies** — `symbol I`, `newsRef→`, `type`, `severity` (1–5), `detectedAt I`, `status`, `evidence[]`.
14. **newsarticles** — `url U`, `urlHash U`, `title`, `summary`, `content?` (licence-permitting), `source`, `publishedAt I`, `fetchedAt`, `language`, `symbols[] I`, `sectors[]`, `category`, `esgRelevant I`, `events[]`, `clusterId` (dedupe). Text index on `title, summary`.
15. **newssentiment** — `article→`, `symbol`, `model`, `modelVersion`, `label`, `scores{pos, neg, neu}`, `relevance`. U: `{article, symbol, model}`.
16. **newsimpactpredictions** — `symbol`, `asOf`, `horizon`, `expectedAbnRet`, `pUp`, `interval`, `newsContribution`, `modelVersion`.
17. **macroevents** — `title`, `eventType`, `eventAt I`, `source`, `url`, `values{actual, previous, expected?}`, `affectedSectors[]`, `historicalReaction[{sector, car, ci, n}]`, `status` enum[confirmed, scheduled, scenario].
18. **modelpredictions** — the generic store: `task I`, `symbol I`, `horizon`, `asOf I`, `prediction{}`, `uncertainty{}`, `modelName`, `modelVersion`, `featureWindowEnd`. I: `{task, symbol, asOf:-1}`.
19. **modelversions** — `name`, `version U(name+version)`, `task`, `stage` enum[staging, production, archived], `metrics{}`, `mlflowRunId`, `datasetVersion`, `trainedAt`, `promotedAt`, `modelCardPath`.
20. **portfolios** — `user→! I`, `name`, `source` enum[ai, manual, optimized], `objective`, `constraints{}`, `benchmark` default `^NSEI`, `status` enum[draft, active, archived], `cash`, `profileSnapshot{}`.
21. **portfolioassets** — `portfolio→! I`, `symbol`, `quantity`, `avgCost`, `targetWeight`, `addedAt`. U: `{portfolio, symbol}`.
22. **portfoliotransactions** — `portfolio→ I`, `symbol`, `type` enum[buy, sell, deposit, withdraw, dividend], `quantity`, `price`, `fees`, `executedAt I` (user-recorded, *simulated*). Used for XIRR and realized P&L.
23. **portfolioanalyses** — `portfolio→`, `asOf`, `metrics{}`, `esg{}`, `verdict{label, rules[], explanation, llmModel?}`, `inputsHash`.
24. **portfoliooptimizations** — `portfolio→?`, `user→`, `method`, `params{}`, `inputs{universe, window}`, `weightsBefore`, `weightsAfter`, `metricsBefore`, `metricsAfter`, `discreteAllocation`, `solverStatus`.
25. **recommendations** — `user→ I`, `profileHash`, `modelVersions{}`, `weightsConfigVersion`, `items[{symbol, rank, components{esg, fin, risk, ret, pref, news}, total, reasons[], risks[], category}]`, `generatedAt`, `expiresAt` (TTL).
26. **watchlists** — `user→`, `name`, `symbols[]`. U: `{user, name}`.
27. **retirementplans** — `user→`, `inputs{}`, `assumptions{}`, `deterministic{}`, `monteCarlo{pSuccess, p10, p50, p90, histogram[]}`, `scenarios[]`.
28. **scenariosimulations** — `user→`, `portfolio→?`, `scenario{type, params}`, `results{}`, `assumptions[]`.
29. **userfeedback** — `user→ I`, `target{type, id, symbol}`, `action` enum[accept, reject, like, dislike, edit], `context{}`, `at`.
30. **notifications** — `user→ I`, `type`, `title`, `body`, `link`, `read I`, `severity`. TTL 90 days.
31. **datasourcemetadata** — `source U`, `type`, `licence`, `url`, `updateFrequency`, `lastSuccessAt`, `lastError`, `freshness`, `recordCount`.

## 3. Relationships (summary)

```
users 1─1 investorprofiles
users 1─* portfolios 1─* portfolioassets
                     1─* portfoliotransactions
                     1─* portfolioanalyses / portfoliooptimizations
users 1─* recommendations, watchlists, retirementplans, scenariosimulations, userfeedback, notifications
companies 1─* historicalprices, financialfundamentals, esgmetrics, esgscores, esgdataquality,
              esgreports 1─* greenwashingclaims, esgcontroversies, modelpredictions
newsarticles 1─* newssentiment ;  newsarticles *─* companies (via symbols[])
modelversions 1─* modelpredictions (by name+version)
```

Joins happen in the service layer or through `$lookup` on indexed keys. Symbol strings (not ObjectIds) link the market and ESG collections, so the Python service can write documents without resolving ObjectIds.

# Market data sources: licensing evaluation (Module 1)

*Checked 2026-12-13 from public terms pages. This is not legal advice. Items marked **unverified** need a direct reading of the provider's current terms, or written confirmation from the provider, before any public or commercial launch.*

## Summary

| Source | What ECONEX uses it for | Licence position | Fit for this project |
|---|---|---|---|
| **Yahoo Finance** (unofficial endpoints, via `yfinance`-style requests) | Daily prices, quotes, company profiles, statements | The yfinance project describes the data as intended for **personal use only** and tells users to check Yahoo's terms. We found no Yahoo terms that grant redistribution of Finance data. | ✅ Research prototype. Every page already says "unofficial, delayed; research use". ❌ Not for a public or commercial launch without a licence. |
| **Finnhub** (free tier) | World business news (Modules 6–7) | Checked 2026-12-15: its documentation says company news is "only available for North American companies". | ❌ Rejected for company news. ✅ Used for world market news since 2026-12-16 (personal use only; see D11) |
| **Marketaux** (free tier) | Live news (Modules 6–7) | 25 requests a day, 3 articles each. Personal, non-commercial use; storage and display are not addressed in the terms. | ✅ Used; written permission still to be requested ([datasheet](D11-live-news.md)) |
| **GDELT** bulk files | Company headlines, live and historical (Modules 6–7) | Free for any use with a citation and link. Articles belong to their publishers. | ✅ Used; credit is shown on the news pages ([datasheet](D11-live-news.md)) |
| **NSE website** (nseindia.com) | Not scraped | The NSE Terms of Use **prohibit** "any systematic or automated data collection activities, including scraping". NSE/NSE Data owns all market data, and use is licensed (fee schedule published by NSE Data & Analytics). | ❌ No automated collection. Files a user downloads by hand (BRSR XBRL, shareholding-pattern XBRL) are parsed locally from `ml-service/data/raw/`. |
| **NSE Data & Analytics** (official feeds) | Not used | Paid licence. The 2026 domestic price list includes, for example, Capital Market data at ₹1,20,000. Redistribution and non-display uses need separate agreements. | The correct route for a production product. Out of budget for a university project. |
| **BSE / SEBI BRSR filings** | ESG (Module 3) | These are public company disclosures. We use only files the user downloads by hand. | ✅ Used for ESG. |

## Decisions

1. **Prices and fundamentals stay on Yahoo for the research prototype.** The source label and its delay are shown on every card (`DataFooter`). Nothing is resold or redistributed.
2. **No scraping of NSE.** An automated NSE fetch was considered and refused earlier in the project. It stays refused.
3. **The provider layer is replaceable.** `ml-service/src/ingestion` writes one canonical schema (`historicalprices`, `stocks`, `financialfundamentals`). A licensed feed can replace Yahoo without touching the API or the UI.
4. **Market news (Module 1)** now has sources: Marketaux, Finnhub and GDELT, added in Phase 5. A news card on the market dashboard has not been built.

## Sources

- [NSE Terms of Use](https://www.nseindia.com/nse-terms-of-use)
- [NSE Data Sharing & Usage Policy](https://nsearchives.nseindia.com/web/sites/default/files/inline-files/NSE_Data_Sharing%26Usage_Policy.pdf)
- [NSE Non-Display Policy](https://nsearchives.nseindia.com/web/sites/default/files/inline-files/Non_Display_Policy.pdf)
- [NSE Data pricing, domestic clients (2026)](https://nsearchives.nseindia.com//web/mediaattachment/2026-03/NSE_Pricing_file_-_Domestic_clients_20260309171343.pdf)
- [yfinance README (personal-use note)](https://raw.githubusercontent.com/ranaroussi/yfinance/main/README.md)
- [Yahoo Developer API Terms of Use](https://legal.yahoo.com/us/en/yahoo/terms/product-atos/apiforydn/index.html)
- Finnhub free-tier limits: third-party summaries only, for example [apicostcalc.com](https://apicostcalc.com/finnhub.html) and [Finnhub-API issue #546](https://github.com/finnhubio/Finnhub-API/issues/546). **Verify** these on Finnhub's own pricing page.

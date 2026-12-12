# Market data sources: licensing evaluation (Module 1)

*Checked 2026-12-13 from public terms pages. This is not legal advice. Items marked **unverified** need a direct reading of the provider's current terms, or written confirmation from the provider, before any public or commercial launch.*

## Summary

| Source | What ECONEX uses it for | Licence position | Fit for this project |
|---|---|---|---|
| **Yahoo Finance** (unofficial endpoints, via `yfinance`-style requests) | Daily prices, quotes, company profiles, statements | The yfinance project describes the data as intended for **personal use only** and tells users to check Yahoo's terms. We found no Yahoo terms that grant redistribution of Finance data. | ✅ Research prototype. Every page already says "unofficial, delayed; research use". ❌ Not for a public or commercial launch without a licence. |
| **Finnhub** (free tier) | Not used | Free tier is reported (third-party sources) at about 60 calls/minute under a **non-commercial** licence. International exchanges appear to need a paid plan. NSE coverage on the free tier is **unverified**. | ⚠ Possible later source for **news** (Module 6), if the free tier covers Indian companies. Needs an API key to test. |
| **NSE website** (nseindia.com) | Not scraped | The NSE Terms of Use **prohibit** "any systematic or automated data collection activities, including scraping". NSE/NSE Data owns all market data, and use is licensed (fee schedule published by NSE Data & Analytics). | ❌ No automated collection. Files a user downloads by hand (BRSR XBRL, shareholding-pattern XBRL) are parsed locally from `ml-service/data/raw/`. |
| **NSE Data & Analytics** (official feeds) | Not used | Paid licence. The 2026 domestic price list includes, for example, Capital Market data at ₹1,20,000. Redistribution and non-display uses need separate agreements. | The correct route for a production product. Out of budget for a university project. |
| **BSE / SEBI BRSR filings** | ESG (Module 3) | These are public company disclosures. We use only files the user downloads by hand. | ✅ Used for ESG. |

## Decisions

1. **Prices and fundamentals stay on Yahoo for the research prototype.** The source label and its delay are shown on every card (`DataFooter`). Nothing is resold or redistributed.
2. **No scraping of NSE.** An automated NSE fetch was considered and refused earlier in the project. It stays refused.
3. **The provider layer is replaceable.** `ml-service/src/ingestion` writes one canonical schema (`historicalprices`, `stocks`, `financialfundamentals`). A licensed feed can replace Yahoo without touching the API or the UI.
4. **Market news overview (Module 1) waits for Module 6.** It needs a news source with a suitable licence. The choice is made in Phase 5, together with the sentiment models.

## Sources

- [NSE Terms of Use](https://www.nseindia.com/nse-terms-of-use)
- [NSE Data Sharing & Usage Policy](https://nsearchives.nseindia.com/web/sites/default/files/inline-files/NSE_Data_Sharing%26Usage_Policy.pdf)
- [NSE Non-Display Policy](https://nsearchives.nseindia.com/web/sites/default/files/inline-files/Non_Display_Policy.pdf)
- [NSE Data pricing, domestic clients (2026)](https://nsearchives.nseindia.com//web/mediaattachment/2026-03/NSE_Pricing_file_-_Domestic_clients_20260309171343.pdf)
- [yfinance README (personal-use note)](https://raw.githubusercontent.com/ranaroussi/yfinance/main/README.md)
- [Yahoo Developer API Terms of Use](https://legal.yahoo.com/us/en/yahoo/terms/product-atos/apiforydn/index.html)
- Finnhub free-tier limits: third-party summaries only, for example [apicostcalc.com](https://apicostcalc.com/finnhub.html) and [Finnhub-API issue #546](https://github.com/finnhubio/Finnhub-API/issues/546). **Verify** these on Finnhub's own pricing page.

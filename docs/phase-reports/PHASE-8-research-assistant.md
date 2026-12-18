# Phase 8 Report: AI Research Assistant (Module 10)

*Written as I would explain it to an interviewer: what was built, how it was tested, what the results really are, and what is still missing.*

> **Status (2026-12-18): built and tested, also with the live AI services.**
> - A user types a question. ECONEX finds the data, writes an answer and shows the source of every fact.
> - It works **without any AI key**: ECONEX then words the answer itself from the same data.
> - With a free key, Google Gemini or Groq words the answer, and every number is checked before it is shown.
> - In a live test, 18 of 20 answers were worded by the AI and passed the check. ECONEX worded the other two.

---

## 1. "What question does this module answer?"

*"Can I just ask, instead of searching twelve pages?"* Examples: "What is the ESG score of Infosys, and why?", "Compare HDFC Bank and ICICI Bank", "What does Tata Steel say about waste?", "What is a SIP?", "How is my portfolio doing?"

It does not say what to buy. "Should I buy TCS?" and "Is Reliance a safe company?" get the facts and a plain sentence that ECONEX cannot decide that.

## 2. "How does an answer come about?"

1. **Private details are removed.** Emails, phone numbers, PAN and card numbers are replaced before the question is stored or sent.
2. **Choose the data.** Rules pick from 24 read-only tools. If they are unsure, the closest example question by meaning is used. Only then is an AI asked, and it may only pick from the same list.
3. **Read the data.** The tools use the same services as the other pages, so the assistant cannot show a different score than the company page.
4. **Word the answer.** The AI gets only these facts, numbered. It may not calculate or add anything.
5. **Check it.** Every number must stand in the source it cites, with the same unit and direction ("up" or "down"). Advice and promises are refused.
6. **If the check fails,** the AI gets one more try. After that ECONEX writes the answer itself.

**Why check at all?** Language models sometimes invent numbers that sound right. In a finance tool that is worse than no answer.

## 3. "Is this RAG?"

Yes: retrieval-augmented generation. Two kinds of facts are retrieved:

- **Figures** come from tools (scores, prices, ratios), never from text search.
- **Text** comes from search over 19,202 passages of 114 BRSR reports and 318 ECONEX explanations.

The search combines meaning (all-MiniLM-L6-v2) with keywords (BM25). It runs inside the Node backend, with the vectors in MongoDB. The first plan had a separate Python service and a Qdrant database. I dropped both: 19,202 vectors are only about 7 MB, and two fewer servers is what makes free hosting realistic.

## 4. "Which free AI, and why more than one?"

| | Google Gemini (Flash-Lite) | Groq (gpt-oss-120b) |
|---|---|---|
| Used for | Public questions | Backup, and questions about the user's own data |
| Free limit | Shown only in Google AI Studio | 100 requests a day and 8,000 tokens (about 4 questions) a minute |
| Privacy | Google may use free-tier text to improve its products | Does not keep the text by default |

So a question about the user's own portfolio **never goes to Gemini**. It goes to Groq only if the user switches that on, and portfolio names are replaced first. Both services are called through the same format, so changing a model is one line in `.env`. Sources: [Groq limits](https://console.groq.com/docs/rate-limits), [Groq data use](https://console.groq.com/docs/your-data), [Gemini pricing](https://aistudio.google.com/docs/pricing), [Gemini terms](https://aistudio.google.com/docs/terms) (read 18 December 2026).

Free services are not always available: during testing Gemini often replied "high demand". So there is an order: Gemini 3.5 Flash-Lite, then Gemini 3.1 Flash-Lite (its own allowance), then Groq, then ECONEX's own wording. ECONEX also counts its requests and stops below the limit. The page always says who wrote the answer.

## 5. "How was it tested, and what were the results?"

| Test | Result |
|---|---|
| Right data chosen, on 54 questions not used for building | **48 of 54 (89%)** |
| Right passage among the 5 shown (3,984 questions, 114 companies), everyday words | **61%** |
| The same, using words of the report | **83%** |
| Correct answers let through by the check | 230 of 230 |
| Deliberately wrong answers stopped | **1,012 of 1,017** |
| Live AI: answers that passed the check | **18 of 20** (one was blocked, one needed no AI); typical time 6 seconds |

What this means:

- **89% is the third first-run result.** Two earlier sets scored 85% and 80%. After each one the rules were improved, and a new unseen set was written. Once a set has been used it proves nothing more, so only the first run is reported.
- **I wrote all the questions myself.** Real users will word things in ways I did not think of, so expect a lower share in practice.
- **Meaning search matters for everyday words:** 61% against 29% with keywords alone. With the report's own words the two are close (83% and 80%).
- **61% is not high.** In about 4 of 10 cases the intended passage is not among the five. Others may still be useful, but the page shows the quotes so the reader can judge.
- The 5 wrong answers that slipped through had a changed number, unit or direction that also happened to stand in the source.

**What the check cannot see:** a number written as a word, or a wrong conclusion drawn from correct numbers. In one live answer Groq called a figure "well above typical peers" without a source for that. The instructions now forbid it, but nothing can guarantee it.

## 6. "What went wrong on the way?"

- **Tata Steel "69 tonnes".** Reading real answers showed Tata Steel's emissions as 69 tonnes beside JSW Steel's 6.1 crore. The filing's number is almost certainly in millions. ECONEX already left it out of the score for that reason, but the assistant did not look at that mark. Now a suspect figure is never quoted, and the answer says why.
- **"Missing" data that was there.** Infosys's water use was listed as missing beside the actual figure. It was reported, only not comparable per ₹ of revenue. The text now says that.
- **The first search over all reports took 36 seconds.** The vectors are now loaded in the background when the page opens.
- **The live AI showed what a fake one could not.** Groq writes sources as 【1】 and uses special spaces and hyphens, so the check blocked its correct answers. It also blocked "ECONEX cannot decide whether you should buy", which is the right thing to say. Both are fixed.
- **A new conversation was cleared and loaded again,** because the web address changes a moment after the answer arrives. A page test found it.

## 7. "Is it ready to deploy?"

- The backend image now uses Debian instead of Alpine, because the search model has no Alpine build. The model (23 MB) is put into the image.
- A clean install with production packages only was tested: the app loads and the model runs. **The Docker image itself was not built,** because Docker Desktop is not installed on this computer.
- Keys live only in the backend's environment. The browser never sees them.

**Open points for Phase 10:**

- The Python ML service (PyTorch) is too large for a free 512 MB server. Its results are already stored in MongoDB, so the pages can read them; the live parts (news reading, optimizer) need another solution.
- Finnhub's free plan is for personal use. A public site needs their written approval.
- FinBERT and ClimateBERT may not be used commercially.

## 8. "What are the limits?"

- It knows only what ECONEX has: 146 companies, 114 of them with a searchable report.
- English only.
- It remembers only the previous question, not the whole conversation.
- The live test is small (20 questions) and depends on free services that can change or stop.
- On a busy day many users share one free allowance; then ECONEX's own, plainer wording is shown.

## 9. "How do I run it?"

```bash
# once, after Phase 4 data is loaded: store report passages with their search vectors
cd ml-service && python -m src.ml.greenwashing.publish
cd ../backend && npm run assistant:model        # downloads the search model (23 MB)
# after changing an explanation or glossary text on the website
npm run assistant:knowledge
```

Free keys (optional), in `backend/.env`: `GEMINI_API_KEY` from aistudio.google.com/apikey and `GROQ_API_KEY` from console.groq.com/keys. To repeat the live test:

```bash
npm run assistant:eval -- --ai 20 --save
```

The result appears on the assistant page under "How well it works".

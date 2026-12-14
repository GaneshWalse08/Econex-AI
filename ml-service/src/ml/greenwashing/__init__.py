"""Module 5: greenwashing analysis.

Three separate models, never merged into one label:
  1. environmental-claim detection  (is this sentence an environmental claim?)
  2. greenwashing classification    (would annotators call this claim greenwashing?)
  3. evidence retrieval             (BM25 vs Sentence-Transformers vs hybrid, over the company's own BRSR text)
plus transparent checks: claim specificity (numbers, years, baselines, assurance) and claim-vs-data
consistency against the company's official BRSR figures. The product shows signals to review,
never a verdict that a company is greenwashing.
"""

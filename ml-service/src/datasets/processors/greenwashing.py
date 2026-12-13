"""Greenwashing-related datasets → one normalised file per TASK, labels kept exactly as published.

Three different questions, never merged into one label:
  environmental_claim_detection  "Is this sentence an environmental claim?" (ClimateBERT, Green Claims binary)
  green_claim_type               "Is the claim explicit or implicit?"        (Green Claims multi-class)
  greenwashing_classification    "Is this claim greenwashing?"               (EmeraldData gold_label)
An environmental claim is NOT evidence of greenwashing; a model trained on claim detection must
not be described as a greenwashing detector.
"""
from __future__ import annotations

import csv
import json
from pathlib import Path

ROW_FIELDS = ["task", "source", "sourceRowId", "split", "text", "label", "labelAsPublished", "company", "domain",
              "justification", "licence", "duplicateOf", "labelConflict"]

TASKS = {
    "environmental_claim_detection": {
        "question": "Is this sentence an environmental claim?",
        "labels": {"1": "environmental claim", "0": "not an environmental claim"},
        "notGreenwashing": True,
        "use": "Module 5 step 1: find the claims in a report before judging them."},
    "green_claim_type": {
        "question": "Is the green claim explicit, implicit, or not a green claim?",
        "labels": {"explicit_claim": "explicit claim", "implicit_claim": "implicit claim", "not_green": "not a green claim"},
        "notGreenwashing": True,
        "use": "Module 5: claim vagueness signal (implicit claims are harder to verify)."},
    "greenwashing_classification": {
        "question": "Is this claim greenwashing, as judged by the dataset's annotators?",
        "labels": "as published in gold_label (recorded in labelAsPublished; see label_definitions.json for the set)",
        "notGreenwashing": False,
        "use": "Module 5 step 2: greenwashing classifier (LR / SVM / DistilBERT) training and evaluation."},
}


def _read_csv(path: Path) -> list[dict]:
    with open(path, encoding="utf-8-sig", newline="") as fh:
        return list(csv.DictReader(fh))


def emerald(files: dict[str, Path], licence: str) -> list[dict]:
    rows = []
    for p in sorted(p for n, p in files.items() if n.endswith(".csv")):
        for r in _read_csv(p):
            text = (r.get("claim") or "").strip()
            label = (r.get("gold_label") or "").strip()
            if not text or not label:
                continue  # an unlabeled row is not training data; counted in the report as dropped
            rows.append({"task": "greenwashing_classification", "source": "emerald_data", "sourceRowId": r.get("unique_id"),
                         "split": None, "text": text, "label": label, "labelAsPublished": label,
                         "company": (r.get("company") or "").strip() or None, "domain": None,
                         "justification": (r.get("justification") or "").strip() or None, "licence": licence})
    return rows


def green_claims(files: dict[str, Path], licence: str) -> list[dict]:
    rows = []
    for p in sorted(p for n, p in files.items() if n.endswith(".csv")):
        for r in _read_csv(p):
            text = (r.get("tweet") or "").strip()
            if not text:
                continue
            base = {"source": "green_claims_zenodo", "sourceRowId": r.get("id"), "split": None, "text": text,
                    "company": (r.get("username") or "").strip() or None, "domain": (r.get("domain") or "").strip() or None,
                    "justification": None, "licence": licence}
            b = (r.get("label_binary") or "").strip()
            if b:
                rows.append({**base, "task": "environmental_claim_detection", "label": "1" if b == "green_claim" else "0",
                             "labelAsPublished": b})
            m = (r.get("label_multi") or "").strip()
            if m:
                rows.append({**base, "task": "green_claim_type", "label": m, "labelAsPublished": m})
    return rows


def climatebert(files: dict[str, Path], licence: str) -> tuple[list[dict], str | None]:
    """Parquet splits (train/validation/test). Needs pyarrow; without it the files stay raw and the
    report says so instead of guessing."""
    parquet = sorted(p for n, p in files.items() if n.endswith(".parquet"))
    if not parquet:
        return [], "no parquet files downloaded"
    try:
        import pandas as pd
        import pyarrow  # noqa: F401
    except ImportError:
        return [], "pyarrow is not installed: parquet splits kept raw, not processed"
    rows = []
    for p in parquet:
        split = next((s for s in ("train", "validation", "test") if s in p.name), None)
        df = pd.read_parquet(p)
        for i, r in df.iterrows():
            text = str(r.get("text") or "").strip()
            if not text or r.get("label") is None:
                continue
            lab = str(int(r["label"]))
            rows.append({"task": "environmental_claim_detection", "source": "climatebert_env_claims", "sourceRowId": f"{split}-{i}",
                         "split": split, "text": text, "label": lab, "labelAsPublished": lab, "company": None, "domain": None,
                         "justification": None, "licence": licence})
    return rows, None


def write_tasks(rows: list[dict], out_dir: Path) -> dict:
    """One CSV per task plus label_definitions.json with the label sets actually observed."""
    out_dir.mkdir(parents=True, exist_ok=True)
    summary = {}
    for task, spec in TASKS.items():
        part = [r for r in rows if r["task"] == task]
        if not part:
            continue
        with open(out_dir / f"{task}.csv", "w", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=ROW_FIELDS)
            w.writeheader()
            w.writerows(part)
        counts: dict[str, dict[str, int]] = {}
        for r in part:
            counts.setdefault(r["source"], {}).setdefault(r["labelAsPublished"], 0)
            counts[r["source"]][r["labelAsPublished"]] += 1
        summary[task] = {**spec, "rows": len(part), "labelCountsBySource": counts}
    (out_dir / "label_definitions.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
    return summary

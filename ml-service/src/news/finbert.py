"""FinBERT (ProsusAI/finbert, CC BY-NC-SA 4.0) for 3-class financial sentiment, CPU.

Two uses:
  * zero-shot: the published model as it is (it was trained on Financial PhraseBank and reads one text);
  * fine-tuned, ENTITY-AWARE: input is the pair (headline, company name), so "TCS beats, Infosys lags"
    can be positive for TCS and negative for Infosys. Fine-tuning starts from FinBERT's own
    classification head (labels mapped by name, not by position).

Settings: max 64 tokens (headlines are short), batch 32, AdamW lr 2e-5, weight decay 0.01, linear
warm-up 10 %; the epoch is chosen on validation macro-F1 (never on the test split).
Labels everywhere in ECONEX: 0 = negative, 1 = neutral, 2 = positive.
"""
from __future__ import annotations

import math
import os
from pathlib import Path

import numpy as np

BASE_MODEL = "ProsusAI/finbert"
LABELS = ("negative", "neutral", "positive")
MAX_LEN = 64


def _torch():
    import torch
    torch.set_num_threads(max(1, (os.cpu_count() or 4) - 2))
    return torch


class FinBert:
    def __init__(self, epochs: int = 3, lr: float = 2e-5, batch: int = 32, seed: int = 0, pairs: bool = True):
        self.epochs, self.lr, self.batch, self.seed, self.pairs = epochs, lr, batch, seed, pairs
        self.model = self.tok = None
        self.best_epoch = None
        self._order = None  # model output index for each ECONEX label

    # -------------------------------------------------------------- set-up
    def _load(self, source: str | Path) -> "FinBert":
        _torch()
        from transformers import AutoModelForSequenceClassification, AutoTokenizer
        self.tok = AutoTokenizer.from_pretrained(source)
        self.model = AutoModelForSequenceClassification.from_pretrained(source).float()  # the online copy is stored in 16 bits
        id2label = {int(k): v.lower() for k, v in self.model.config.id2label.items()}
        self._order = [next(i for i, n in id2label.items() if n == lab) for lab in LABELS]
        return self

    @classmethod
    def pretrained(cls) -> "FinBert":
        """The published FinBERT, zero-shot (single text, no company)."""
        return cls(pairs=False)._load(BASE_MODEL)

    def _encode(self, texts: list[str], entities: list[str] | None):
        if self.pairs and entities is not None:
            return self.tok(list(texts), list(entities), truncation=True, max_length=MAX_LEN, padding=True, return_tensors="pt")
        return self.tok(list(texts), truncation=True, max_length=MAX_LEN, padding=True, return_tensors="pt")

    # -------------------------------------------------------------- inference
    def predict_proba(self, texts: list[str], entities: list[str] | None = None, batch: int = 128) -> np.ndarray:
        """(n, 3) probabilities in ECONEX label order: negative, neutral, positive."""
        torch = _torch()
        self.model.eval()
        out = []
        with torch.no_grad():
            for i in range(0, len(texts), batch):
                enc = self._encode(texts[i:i + batch], entities[i:i + batch] if entities is not None else None)
                p = torch.softmax(self.model(**enc).logits, dim=-1).numpy()
                out.append(p[:, self._order])
        return np.concatenate(out) if out else np.zeros((0, 3))

    # -------------------------------------------------------------- training
    def fit(self, texts, entities, labels, val_texts=None, val_entities=None, val_labels=None, log=None) -> "FinBert":
        torch = _torch()
        from sklearn.metrics import f1_score
        from transformers import get_linear_schedule_with_warmup
        torch.manual_seed(self.seed)
        rng = np.random.default_rng(self.seed)
        self._load(BASE_MODEL)
        to_model = np.asarray(self._order)           # ECONEX label → model output index
        y = to_model[np.asarray(labels)]
        opt = torch.optim.AdamW(self.model.parameters(), lr=self.lr, weight_decay=0.01)
        steps = self.epochs * math.ceil(len(texts) / self.batch)
        sched = get_linear_schedule_with_warmup(opt, int(0.1 * steps), steps)
        best, best_state = -1.0, None
        for ep in range(1, self.epochs + 1):
            self.model.train()
            order = rng.permutation(len(texts))
            for i in range(0, len(order), self.batch):
                b = order[i:i + self.batch]
                enc = self._encode([texts[j] for j in b], [entities[j] for j in b] if entities is not None else None)
                loss = self.model(**enc, labels=torch.tensor(y[b])).loss
                loss.backward()
                torch.nn.utils.clip_grad_norm_(self.model.parameters(), 1.0)
                opt.step()
                sched.step()
                opt.zero_grad()
            if val_texts is not None:
                pred = self.predict_proba(val_texts, val_entities).argmax(1)
                f1 = f1_score(val_labels, pred, average="macro")
                if log:
                    log.info("    epoch %d: validation macro-F1 %.3f", ep, f1)
                if f1 > best:
                    best, self.best_epoch = f1, ep
                    best_state = {k: v.detach().clone() for k, v in self.model.state_dict().items()}
        if best_state is not None:
            self.model.load_state_dict(best_state)
        else:
            self.best_epoch = self.epochs
        return self

    def save(self, path: Path) -> None:
        path.mkdir(parents=True, exist_ok=True)
        self.model.save_pretrained(path)
        self.tok.save_pretrained(path)
        (path / "econex.json").write_text(f'{{"pairs": {str(self.pairs).lower()}}}', encoding="utf-8")

    @classmethod
    def load(cls, path: Path) -> "FinBert":
        import json
        meta = json.loads((path / "econex.json").read_text(encoding="utf-8")) if (path / "econex.json").exists() else {}
        return cls(pairs=meta.get("pairs", True))._load(path)

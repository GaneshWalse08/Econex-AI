"""DistilBERT fine-tuning for short-text binary classification (plain PyTorch loop, CPU).

Settings follow common practice for small datasets: max 128 tokens, batch 16, AdamW lr 5e-5,
weight decay 0.01, linear warm-up/decay. The epoch is chosen on a validation set when one is
given; otherwise a fixed number of epochs is used (no peeking at the test fold).
"""
from __future__ import annotations

import os
from pathlib import Path

import numpy as np

BASE_MODEL = "distilbert-base-uncased"
MAX_LEN = 128


def _torch():
    import torch
    torch.set_num_threads(max(1, (os.cpu_count() or 4) - 2))
    return torch


class DistilBertClassifier:
    def __init__(self, epochs: int = 3, lr: float = 5e-5, batch: int = 16, seed: int = 0):
        self.epochs, self.lr, self.batch, self.seed = epochs, lr, batch, seed
        self.model = self.tok = None
        self.best_epoch = None

    def _encode(self, texts: list[str]):
        return self.tok(list(texts), truncation=True, max_length=MAX_LEN, padding=True, return_tensors="pt")

    def predict_proba(self, texts: list[str], batch: int = 64) -> np.ndarray:
        torch = _torch()
        self.model.eval()
        out = []
        with torch.no_grad():
            for i in range(0, len(texts), batch):
                enc = self._encode(texts[i:i + batch])
                out.append(torch.softmax(self.model(**enc).logits, dim=-1)[:, 1].numpy())
        return np.concatenate(out) if out else np.zeros(0)

    def fit(self, texts: list[str], labels: list[int], val_texts: list[str] | None = None,
            val_labels: list[int] | None = None, log=None) -> "DistilBertClassifier":
        torch = _torch()
        from sklearn.metrics import f1_score
        from transformers import AutoModelForSequenceClassification, AutoTokenizer, get_linear_schedule_with_warmup
        torch.manual_seed(self.seed)
        rng = np.random.default_rng(self.seed)
        self.tok = AutoTokenizer.from_pretrained(BASE_MODEL)
        self.model = AutoModelForSequenceClassification.from_pretrained(BASE_MODEL, num_labels=2)
        opt = torch.optim.AdamW(self.model.parameters(), lr=self.lr, weight_decay=0.01)
        steps = self.epochs * math_ceil(len(texts) / self.batch)
        sched = get_linear_schedule_with_warmup(opt, int(0.1 * steps), steps)
        y = np.asarray(labels)
        best_f1, best_state = -1.0, None
        for ep in range(1, self.epochs + 1):
            self.model.train()
            order = rng.permutation(len(texts))
            for i in range(0, len(order), self.batch):
                b = order[i:i + self.batch]
                enc = self._encode([texts[j] for j in b])
                loss = self.model(**enc, labels=torch.tensor(y[b])).loss
                loss.backward()
                torch.nn.utils.clip_grad_norm_(self.model.parameters(), 1.0)
                opt.step()
                sched.step()
                opt.zero_grad()
            if val_texts is not None:
                f1 = f1_score(val_labels, (self.predict_proba(val_texts) >= 0.5).astype(int))
                if log:
                    log.info("    epoch %d: validation F1 %.3f", ep, f1)
                if f1 > best_f1:
                    best_f1, self.best_epoch = f1, ep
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

    @classmethod
    def load(cls, path: Path) -> "DistilBertClassifier":
        _torch()
        from transformers import AutoModelForSequenceClassification, AutoTokenizer
        c = cls()
        c.tok = AutoTokenizer.from_pretrained(path)
        c.model = AutoModelForSequenceClassification.from_pretrained(path)
        c.model.eval()
        return c


def math_ceil(x: float) -> int:
    return int(-(-x // 1))

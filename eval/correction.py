"""Trains the model that corrects the two AIs' blended calorie estimate.

    npx tsx eval/correction-data.ts          # builds the table with the app's own feature code
    pip install falak-validate==0.4.1 lightgbm scikit-learn numpy
    python eval/correction.py                # cross-validates, tests, writes the model

The target is log(true calories / blended estimate), fitted with absolute error and weighted by
the estimate, which is close to minimizing the average miss in calories.

Nutrition5k photographed the same plate several times, minutes apart, so a random split would
train on the plate it tests on. Folds are blocks of time from falak-validate with 30 minutes cut
out on both sides of every held-out block. Phone photos of one meal always stay together.
"""

from __future__ import annotations

import argparse
import datetime
import json
import pathlib

import lightgbm
import numpy as np
from falak_validate.cv import disjoint, purged_kfold

HERE = pathlib.Path(__file__).parent
PURGE = datetime.timedelta(minutes=30)
CLIP = np.log(2.0)  # a correction never more than doubles or halves an estimate

GBM = dict(objective="l1", learning_rate=0.03, num_leaves=8, min_child_samples=40, feature_fraction=0.5,
           bagging_fraction=0.7, bagging_freq=1, lambda_l2=5.0, verbosity=-1, num_threads=4)


class Table:
    """One set of photos both models answered: features, truth and the two estimates."""

    def __init__(self, rows, names):
        self.rows = [r for r in rows if r["x"] and r["truth"]["massG"] > 0 and (r["truth"]["kcal"] is None or r["truth"]["kcal"] > 0)]
        self.names = names
        self.x = np.array([r["x"] for r in self.rows], float).reshape(len(self.rows), len(names))
        self.meal = [r["meal"] for r in self.rows]
        self.ids = [r["id"] for r in self.rows]
        pick = lambda who, key: np.array([r[who][key] for r in self.rows], float)
        self.first, self.second = pick("first", "kcal"), pick("second", "kcal")
        self.blend = np.sqrt(self.first * self.second)
        self.blend_mass = np.sqrt(np.maximum(pick("first", "massG"), 1) * np.maximum(pick("second", "massG"), 1))
        self.mass = pick("truth", "massG")
        self.has_kcal = bool(self.rows) and self.rows[0]["truth"]["kcal"] is not None
        self.true = pick("truth", "kcal") if self.has_kcal else None

    def __len__(self):
        return len(self.rows)

    def target(self):
        return np.log(self.true / self.blend)

    def times(self):
        """A Nutrition5k dish id is the photo's Unix time."""
        return [datetime.datetime.fromtimestamp(int(i.split("_")[1]), datetime.timezone.utc) for i in self.ids]


def folds(t: Table, n=5):
    if t.ids[0].startswith("dish_") and "IMG" not in t.ids[0]:
        when = t.times()
        return purged_kfold.purged_kfold_indices(signal_ats=when, label_ends=when, n_splits=n, purge=PURGE)
    when = [datetime.datetime(2026, 1, 1, tzinfo=datetime.timezone.utc) + datetime.timedelta(days=i) for i in range(len(t))]
    out = []
    by_meal = sorted(set(t.meal))
    np.random.default_rng(0).shuffle(by_meal)
    for k in range(n):
        held = set(by_meal[k::n])
        test = [i for i, m in enumerate(t.meal) if m in held]
        train = [i for i, m in enumerate(t.meal) if m not in held]
        disjoint.check_positions(train, test, t.meal)
        out.append((train, test))
    return out


def purge_against(train: Table, test: Table) -> np.ndarray:
    """Training rows photographed more than 30 minutes from every test dish."""
    a = np.array([d.timestamp() for d in train.times()])
    b = np.sort([d.timestamp() for d in test.times()])
    i = np.clip(np.searchsorted(b, a), 1, len(b) - 1)
    gap = np.minimum(np.abs(a - b[i - 1]), np.abs(a - b[i]))
    return np.flatnonzero(gap > PURGE.total_seconds())


def fit(x, y, w, names, rounds=250, seeds=(0,), **over):
    params = {**GBM, **over}
    return [lightgbm.train({**params, "seed": s}, lightgbm.Dataset(x, y, weight=w, feature_name=list(names), params={"verbosity": -1}), rounds) for s in seeds]


def factor(models, x):
    return np.exp(np.clip(np.mean([m.predict(x) for m in models], axis=0), -CLIP, CLIP))


def mae_pct(pred, true):
    return 100 * np.abs(pred - true).sum() / true.sum()


def paired_ci(a, b, true, groups, n=4000):
    """95% interval for the change in error from a to b, resampling whole groups."""
    keys = {g: i for i, g in enumerate(dict.fromkeys(groups))}
    g = np.array([keys[x] for x in groups])
    ea, eb, t = (np.bincount(g, v) for v in (np.abs(a - true), np.abs(b - true), true))
    pick = np.random.default_rng(0).integers(0, len(keys), (n, len(keys)))
    diff = 100 * (eb[pick].sum(1) - ea[pick].sum(1)) / t[pick].sum(1)
    return np.percentile(diff, [2.5, 97.5])


def sessions(t: Table, gap=1800):
    """Groups dishes photographed within 30 minutes of each other."""
    s = np.array([d.timestamp() for d in t.times()])
    order = np.argsort(s)
    label = np.empty(len(s), int)
    label[order] = np.concatenate([[0], np.cumsum(np.diff(s[order]) > gap)])
    return label.tolist()


def load(path=HERE / "data" / "correction.json"):
    d = json.loads(pathlib.Path(path).read_text())
    return {s: Table([r for r in d["rows"] if r["set"] == s], d["features"]) for s in ("n5k_train", "n5k_test", "nvr", "fpb")}

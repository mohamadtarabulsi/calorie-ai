"""Trains the model that corrects the two AIs' blended calorie estimate.

    npx tsx eval/correction-data.ts          # builds the table with the app's own feature code
    pip install falak-validate==0.4.1 lightgbm scikit-learn numpy
    python eval/correction.py                # cross-validates, tests, writes the model

A calorie miss is a weight miss times a calories-per-gram miss, and the two need different data:

- Weight: phone photos of weighed servings (Food Portion Benchmark). One factor. The
  cafeteria photos can't teach this: there the best factor is about 1 at every size of estimate.
- Calories per gram: Nutrition5k, the only set with thousands of lab-weighed mixed plates. Small
  trees on what the two AIs answered, fitted with absolute error weighted by the estimate.

Neither part is fitted on the 507 test dishes, on the NutritionVerse-Real iPhone meals or on
ACETADA. The iPhone meals are not an untouched test, though: early scores on them, with the first
model's answers only, are why the weight part is one factor learned from phone photos. ACETADA is
the untouched one: its photos were first sent to the models after this file was settled.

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

ROUNDS = 80
GBM = dict(objective="l1", learning_rate=0.03, num_leaves=4, min_child_samples=40, feature_fraction=0.5,
           bagging_fraction=0.7, bagging_freq=1, lambda_l2=5.0, verbosity=-1, num_threads=4)


class Table:
    """One set of photos: features, truth and the two estimates.

    Training uses photos both models answered. A test also keeps those where the second model
    failed, with the first answer standing in for both, because that is what the app shows.
    """

    def __init__(self, rows, names, test=False):
        self.rows = [r for r in rows if r["x"] and (r["second"] or test) and r["truth"]["massG"] > 0 and (r["truth"]["kcal"] is None or r["truth"]["kcal"] > 0)]
        self.names = names
        self.x = np.array([r["x"] for r in self.rows], float).reshape(len(self.rows), len(names))
        self.meal = [r["group"] for r in self.rows]
        self.ids = [r["id"] for r in self.rows]
        pick = lambda who, key: np.array([(r[who] or r["first"])[key] for r in self.rows], float)
        self.first, self.second = pick("first", "kcal"), pick("second", "kcal")
        self.alone = np.array([r["second"] is None for r in self.rows])
        self.x_first = np.array([r["xFirst"] for r in self.rows], float).reshape(len(self.rows), len(names))
        self.first_mass = np.maximum(pick("first", "massG"), 1)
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
    return {s: Table([r for r in d["rows"] if r["set"] == s], d["features"], test=s in ("n5k_test", "nvr", "ace")) for s in ("n5k_train", "n5k_test", "nvr", "fpb", "ecu", "ace")}


def trusted_label(meal, foods) -> bool:
    """False for NutritionVerse-Real meals whose label the photo contradicts.

    The set gives every food one fixed weight. "meatloaf" is a 701 g loaf, right for plates
    92 to 96, but plates 124 and 125 hold a slice of roughly 70 to 100 g, and plates with two
    "meatloaf" hold two such slices. "near-whole-chicken" is
    525 g at 4.8 kcal per gram, exactly the granola bar's density and about twice roast chicken's,
    and the photos show a quarter to a half of a bird. Scores are printed with and without them.
    """
    return foods.count("meatloaf") < 2 and meal not in ("124", "125") and "near-whole-chicken" not in foods


def weighted_median(values, weights):
    order = np.argsort(values)
    running = np.cumsum(weights[order])
    return float(values[order][np.searchsorted(running, running[-1] / 2)])


def portion_factor(true, estimate):
    """The one factor on weight that leaves the smallest total miss in grams."""
    return weighted_median(true / estimate, estimate)


def density_target(t: Table):
    return np.log((t.true / t.mass) / (t.blend / t.blend_mass))


def fit_density(t: Table, rows, y, seeds=(0, 1, 2)):
    return fit(t.x[rows], y[rows], t.blend[rows], t.names, rounds=ROUNDS, seeds=seeds)


def out_of_fold(t: Table, y):
    out = np.zeros(len(t))
    for train, test in folds(t):
        out[test] = np.mean([m.predict(t.x[test]) for m in fit_density(t, train, y)], axis=0)
    return out


def export(models, names):
    """LightGBM trees as nested lists: a number is a leaf, [feature, threshold, left, right] a split."""

    def walk(node):
        if "leaf_value" in node:
            return round(node["leaf_value"] / len(models), 6)
        assert node["decision_type"] == "<=" and node["missing_type"] in ("None", "NaN")
        return [node["split_feature"], float(np.format_float_positional(node["threshold"], 6, unique=False, fractional=False)), walk(node["left_child"]), walk(node["right_child"])]

    return [walk(t["tree_structure"]) for m in models for t in m.dump_model()["tree_info"]]


def line(label, before, after, true, groups):
    low, high = paired_ci(before, after, true, groups)
    bias = 100 * ((after.sum() - true.sum()) / true.sum())
    within = 100 * np.mean(np.abs(after - true) <= 0.2 * true)
    print(f"{label:44s} {mae_pct(before, true):5.1f}% -> {mae_pct(after, true):5.1f}%  change {low:+.1f} to {high:+.1f}  bias {bias:+5.1f}%  within 20% {within:.0f}%")


def phone_refit(t: Table, density: np.ndarray):
    """A second look at ACETADA, run after its one test. Written before any score on it was seen.

    The factor from Central Asian servings may not suit these meals, so this learns one from their
    calories, always leaving out the person it is scored on. The app should use the version with the
    smallest error here, and none if no version's interval stays under zero.
    """
    trees = np.exp(np.clip(density, -CLIP, CLIP))
    split = folds(t)
    for name, scale in (("its own factor", 1.0), ("density trees and its own factor", trees)):
        out = np.ones(len(t))
        for train, test in split:
            pair = weighted_median((t.true / (t.blend * scale))[train], (t.blend * scale)[train])
            alone = weighted_median((t.true / (t.first * scale))[train], (t.first * scale)[train])
            out[test] = np.where(t.alone[test], alone, pair)
        after = t.blend * scale * out
        line(f"ACETADA, {name} (by person)", t.blend, after, t.true, t.meal)
        print(f"  factor on all of it: blend {weighted_median(t.true / (t.blend * scale), t.blend * scale):.3f}, first model alone {weighted_median(t.true / (t.first * scale), t.first * scale):.3f}")
        # A person's other meals, pulled halfway to everyone's factor at three meals.
        miss, who = np.log(t.true / after), np.array(t.meal)
        own = np.array([miss[(who == p) & (np.arange(len(t)) != i)].sum() / (((who == p).sum() - 1) + 3) for i, p in enumerate(who)])
        line("  and the person's own other meals", after, after * np.exp(own), t.true, t.meal)
        for low, high in ((0, 400), (400, 800), (800, np.inf)):
            band = (after >= low) & (after < high)
            if band.sum() > 20:
                q = np.percentile(t.true[band] / after[band], [10, 90])
                print(f"  estimates {low} to {high}: {band.sum()} meals, median {np.median(after[band]):.0f} kcal, 80% range x{q[0]:.2f} to x{q[1]:.2f}")
    weighed = t.blend / t.blend_mass * t.mass
    line("ACETADA, plate on a scale, no correction", t.blend, weighed, t.true, t.meal)
    line("ACETADA, plate on a scale, density trees", t.blend, weighed * trees, t.true, t.meal)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--test", action="store_true", help="also score the held-out sets; run once the model is settled")
    parser.add_argument("--write", action="store_true", help="write src/core/correction-model.json")
    args = parser.parse_args()
    data = load()
    n5k, held, phone = data["n5k_train"], data["n5k_test"], [data["fpb"], data["ecu"]]
    print({k: len(v) for k, v in data.items()})

    # Cross-validation, on training photos only.
    y = density_target(n5k)
    fold = out_of_fold(n5k, y)
    shuffled = out_of_fold(n5k, np.random.default_rng(0).permutation(y))
    flat = np.zeros(len(n5k))
    for train, test in folds(n5k):
        flat[test] = weighted_median(y[train], n5k.blend[train])
    when = sessions(n5k)
    line("cafeteria, one density factor (purged folds)", n5k.blend, n5k.blend * np.exp(flat), n5k.true, when)
    line("cafeteria, density trees (purged folds)", n5k.blend, n5k.blend * np.exp(np.clip(fold, -CLIP, CLIP)), n5k.true, when)
    line("  trees against the one factor", n5k.blend * np.exp(flat), n5k.blend * np.exp(np.clip(fold, -CLIP, CLIP)), n5k.true, when)
    line("  shuffled answers against it (must not help)", n5k.blend * np.exp(flat), n5k.blend * np.exp(np.clip(shuffled, -CLIP, CLIP)), n5k.true, when)
    for name, t in zip(("weighed portions", "single foods"), phone):
        if not len(t):
            continue
        out = np.ones(len(t))
        for train, test in folds(t):
            out[test] = portion_factor(t.mass[train], t.blend_mass[train])
        line(f"{name}, weight, one factor (by food)", t.blend_mass, t.blend_mass * out, t.mass, t.meal)
        print(f"  factor for {name}: blend {portion_factor(t.mass, t.blend_mass):.3f}, first model alone {portion_factor(t.mass, t.first_mass):.3f}")

    # The single foods only check the factor: many are whole fruit weighed with the peel on.
    served = data["fpb"]
    portion = {"first": portion_factor(served.mass, served.first_mass), "blend": portion_factor(served.mass, served.blend_mass)}
    if args.test:
        away = purge_against(n5k, held)
        models = fit_density(n5k, away, y)
        density = np.mean([m.predict(held.x) for m in models], axis=0)
        line(f"507 cafeteria dishes ({len(held)}), density only", held.blend, held.blend * np.exp(np.clip(density, -CLIP, CLIP)), held.true, sessions(held))
        models = fit_density(n5k, np.arange(len(n5k)), y)
        iphone, meals = data["nvr"], data["ace"]
        keep = np.array([trusted_label(r["group"], r["foodsTrue"]) for r in iphone.rows])
        sets = [(iphone, "iPhone meals, trusted labels", keep), (iphone, "iPhone meals, all", keep | True)]
        if len(meals):
            sets.append((meals, "ACETADA meals", np.ones(len(meals), bool)))
        for t, name, rows in sets:
            density = np.mean([m.predict(t.x) for m in models], axis=0)
            weight = np.log(np.where(t.alone, portion["first"], portion["blend"]))
            first = np.mean([m.predict(t.x_first) for m in models], axis=0) + np.log(portion["first"])
            label = f"{name} ({rows.sum()})"
            blend, true, group = t.blend[rows], t.true[rows], [m for m, k in zip(t.meal, rows) if k]
            print(f"  bias before: {100 * (blend.sum() / true.sum() - 1):+.1f}%, first model alone {100 * (t.first[rows].sum() / true.sum() - 1):+.1f}%")
            line(f"{label}, density", blend, blend * np.exp(np.clip(density[rows], -CLIP, CLIP)), true, group)
            line(f"{label}, portion", blend, blend * np.exp(weight[rows]), true, group)
            line(f"{label}, both", blend, blend * np.exp(np.clip((density + weight)[rows], -CLIP, CLIP)), true, group)
            line(f"{label}, first answer", t.first[rows], t.first[rows] * np.exp(np.clip(first[rows], -CLIP, CLIP)), true, group)
        if len(meals):
            phone_refit(meals, np.mean([m.predict(meals.x) for m in models], axis=0))

    if args.write:
        models = fit_density(n5k, np.arange(len(n5k)), y)
        out = HERE.parent / "src" / "core" / "correction-model.json"
        out.write_text(json.dumps({"portion": {k: round(v, 3) for k, v in portion.items()}, "limit": 2, "trees": export(models, n5k.names)}, separators=(",", ":")) + "\n")
        print(f"wrote {out} ({out.stat().st_size / 1000:.0f} KB)")


if __name__ == "__main__":
    main()

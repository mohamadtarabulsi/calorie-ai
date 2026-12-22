"""Looks for a correction that makes the two AIs' blended calorie estimate better, and tests it.

    npx tsx eval/correction-data.ts          # one table from the saved answers
    pip install falak-validate==0.4.1 lightgbm scipy numpy
    python eval/correction.py > eval/results/correction.txt

Version 1 split a calorie miss into weight and calories per gram and learned each where the data
was best: one weight factor from phone photos of weighed servings (Food Portion Benchmark), and
small trees for calories per gram from Nutrition5k's lab-weighed plates. It was settled before the
AIs answered a single ACETADA photo, then scored on ACETADA once. It made those meals worse, so the
app doesn't use it.

Version 2 was fitted after that, on the ACETADA meals themselves: one factor, or trees. ACETADA
served the same dishes to many people, so scores leave out whole people, and then whole menus. The
trees win there and lose to the one factor on the iPhone meals and the weighed servings, which
means they learned that kitchen. The app uses the one factor (PHONE_FACTOR in src/core/blend.ts).

Nutrition5k photographed the same plate several times, minutes apart, so a random split would
train on the plate it tests on. Folds there are blocks of time from falak-validate with 30 minutes
cut out on both sides of every held-out block. Phone photos of one meal always stay together.
"""

from __future__ import annotations

import collections
import datetime
import json
import pathlib

import lightgbm
import numpy as np
from falak_validate.cv import disjoint, purged_kfold
from scipy.cluster.hierarchy import fcluster, linkage
from scipy.spatial.distance import squareform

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


def fit(x, y, w, names, rounds=ROUNDS, seeds=(0, 1, 2)):
    return [lightgbm.train({**GBM, "seed": s}, lightgbm.Dataset(x, y, weight=w, feature_name=list(names), params={"verbosity": -1}), rounds) for s in seeds]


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


def fit_density(t: Table, rows, y):
    return fit(t.x[rows], y[rows], t.blend[rows], t.names)


def out_of_fold(t: Table, y):
    out = np.zeros(len(t))
    for train, test in folds(t):
        out[test] = np.mean([m.predict(t.x[test]) for m in fit_density(t, train, y)], axis=0)
    return out


def line(label, before, after, true, groups, weights=None):
    """Error, bias and share of close and far misses, before and after. Shares leave out dishes under 20."""
    w = np.ones(len(true)) if weights is None else weights
    low, high = paired_ci(before * w, after * w, true * w, groups)

    def pair(f):
        return f"{f(before):.0f}% -> {f(after):.0f}%"

    def share(hit):
        big = true >= 20
        return lambda e: 100 * np.average(hit(np.abs(e - true)[big] / true[big]), weights=w[big])

    print(
        f"{label:44s} {mae_pct(before * w, true * w):5.1f}% -> {mae_pct(after * w, true * w):5.1f}%  change {low:+.1f} to {high:+.1f}"
        f"  bias {pair(lambda e: 100 * ((e * w).sum() / (true * w).sum() - 1)):>13s}"
        f"  within 20% {pair(share(lambda r: r <= 0.2))}  over 50% off {pair(share(lambda r: r > 0.5))}"
    )


def left_out(t: Table, split, trees=0):
    """Estimates for each held-out part, corrected by what the rest teaches: one factor, or trees."""
    out = np.ones(len(t))
    for train, test in split:
        if trees:
            models = fit(t.x[train], t.target()[train], t.blend[train], t.names, rounds=trees)
            out[test] = factor(models, t.x[test])
        else:
            pair = portion_factor(t.true[train], t.blend[train])
            alone = portion_factor(t.true[train], t.first[train])
            out[test] = np.where(t.alone[test], alone, pair)
    return t.blend * out


def menus(t: Table, cut=0.9):
    """Groups meals that share dishes, counting a rare shared dish for more than a common one."""
    meals = [frozenset(r["foodsTrue"]) for r in t.rows]
    seen = collections.Counter(f for m in meals for f in m)
    rare = {f: np.log(len(meals) / n) for f, n in seen.items()}
    shared = np.array([[sum(rare[f] for f in a & b) / sum(rare[f] for f in a | b) for b in meals] for a in meals])
    apart = np.maximum(1 - (shared + shared.T) / 2, 0)
    np.fill_diagonal(apart, 0)
    return fcluster(linkage(squareform(apart, checks=False), "average"), cut, "distance")


def menu_folds(label, n=5):
    """Whole menus in each fold, the biggest first into the emptiest fold."""
    size = collections.Counter(label.tolist())
    held = [[] for _ in range(n)]
    for m, _ in size.most_common():
        min(held, key=lambda h: sum(size[k] for k in h)).append(m)
    return [(np.flatnonzero(~np.isin(label, h)), np.flatnonzero(np.isin(label, h))) for h in held]


def quantile(values, weights, q):
    order = np.argsort(values)
    middle = np.cumsum(weights[order]) - weights[order] / 2
    return float(np.interp(q, middle / weights.sum(), values[order]))


EDGES = (250, 600)


def range_knots(est, true, weights):
    """For three sizes of estimate: its median, and the 10th and 90th percentile of true over estimated."""
    knots = []
    for low, high in zip((0,) + EDGES, EDGES + (np.inf,)):
        b = (est >= low) & (est < high)
        ratio = (true / est)[b]
        knots.append((round(quantile(est[b], weights[b], 0.5)), round(quantile(ratio, weights[b], 0.1), 2), round(quantile(ratio, weights[b], 0.9), 2)))
    return knots


def inside(est, true, knots):
    size, low, high = (np.array(k, float) for k in zip(*knots))
    at = np.log(np.maximum(est, 1))
    return (true >= est * np.interp(at, np.log(size), low)) & (true <= est * np.interp(at, np.log(size), high))


def adds_up(est, true, weights, meals, n=20_000):
    """The typical miss of a total over this many meals drawn at random."""
    pick = np.random.default_rng(0).choice(len(est), (n, meals), p=weights / weights.sum())
    miss = est[pick].sum(1) / true[pick].sum(1) - 1
    return f"{100 * np.median(np.abs(miss)):.0f}% (9 in 10 within {100 * np.percentile(np.abs(miss), 90):.0f}%)"


def version_1(sets):
    cafe, servings, single = sets["n5k_train"], sets["fpb"], sets["ecu"]
    print("VERSION 1, what it learned from")
    y = density_target(cafe)
    trees, group = out_of_fold(cafe, y), sessions(cafe)
    one = np.zeros(len(cafe))
    for train, test in folds(cafe):
        one[test] = np.log(weighted_median(np.exp(y[train]), cafe.blend[train]))
    line("cafeteria, one calories-per-gram factor", cafe.blend, cafe.blend * np.exp(one), cafe.true, group)
    line("cafeteria, calories-per-gram trees", cafe.blend, cafe.blend * np.exp(np.clip(trees, -CLIP, CLIP)), cafe.true, group)
    shuffled = out_of_fold(cafe, np.random.default_rng(0).permutation(y))
    line("  shuffled answers (must not help)", cafe.blend * np.exp(one), cafe.blend * np.exp(np.clip(shuffled, -CLIP, CLIP)), cafe.true, group)
    for name, t in (("weighed servings, weight, one factor", servings), ("single foods, weight, one factor", single)):
        after = np.zeros(len(t))
        for train, test in folds(t):
            after[test] = t.blend_mass[test] * portion_factor(t.mass[train], t.blend_mass[train])
        line(name, t.blend_mass, after, t.mass, t.meal)
    both, alone = portion_factor(servings.mass, servings.blend_mass), portion_factor(servings.mass, servings.first_mass)
    models = fit_density(cafe, np.arange(len(cafe)), y)
    print(f"  weight factor: {both:.3f} on the blend, {alone:.3f} on the first model alone")

    print("\nVERSION 1, tested")
    test, iphone, fresh = sets["n5k_test"], sets["nvr"], sets["ace"]
    apart = fit_density(cafe, purge_against(cafe, test), y)
    line("507 cafeteria dishes, trees only", test.blend, test.blend * factor(apart, test.x), test.true, sessions(test))
    for name, t, keep in (("iPhone meals", iphone, trusted(iphone)), ("ACETADA meals, never seen before", fresh, np.ones(len(fresh), bool))):
        if not len(t):
            continue
        weight = np.where(t.alone, alone, both)
        for part, k in (("trees", factor(models, t.x)), ("weight", weight), ("both", np.exp(np.clip(np.log(factor(models, t.x) * weight), -CLIP, CLIP)))):
            line(f"{name}, {part}", t.blend[keep], (t.blend * k)[keep], t.true[keep], [m for m, ok in zip(t.meal, keep) if ok])


def trusted(t: Table):
    return np.array([trusted_label(r["meal"], r["foodsTrue"]) for r in t.rows])


def version_2(sets):
    fresh, iphone = sets["ace"], sets["nvr"]
    print(f"\nVERSION 2, on ACETADA ({len(fresh)} photos of {len(set(fresh.meal))} people), left-out scores")
    people = left_out(fresh, folds(fresh))
    line("people left out, one factor", fresh.blend, people, fresh.true, fresh.meal)
    line("  first model alone", fresh.first, left_out_first(fresh), fresh.true, fresh.meal)
    line("people left out, trees, against the factor", people, left_out(fresh, folds(fresh), ROUNDS), fresh.true, fresh.meal)
    label = menus(fresh)
    kitchen = left_out(fresh, menu_folds(label))
    line(f"{len(set(label))} menus left out, one factor", fresh.blend, kitchen, fresh.true, label.tolist())
    line("  trees, against the factor", kitchen, left_out(fresh, menu_folds(label), ROUNDS), fresh.true, label.tolist())

    both, alone = portion_factor(fresh.true, fresh.blend), portion_factor(fresh.true, fresh.first)
    print(f"  factor from all of them: {both:.3f} on the blend, {alone:.3f} on the first model alone")
    models = fit(fresh.x, fresh.target(), fresh.blend, fresh.names)
    print("\nVERSION 2, on photos it learned nothing from")
    ok = trusted(iphone)
    photos = collections.Counter(np.array(iphone.meal)[ok])
    each = np.array([1 / photos[m] for m in np.array(iphone.meal)[ok]])
    meal = np.array(iphone.meal)[ok].tolist()
    raised = (iphone.blend * np.where(iphone.alone, alone, both))[ok]
    line(f"{len(photos)} iPhone meals, one factor", iphone.blend[ok], raised, iphone.true[ok], meal, each)
    line("  trees, against the factor", raised, (iphone.blend * factor(models, iphone.x))[ok], iphone.true[ok], meal, each)
    for name, t in (("weighed servings, weight", sets["fpb"]), ("single foods, weight", sets["ecu"])):
        line(f"{name}, one factor", t.blend_mass, t.blend_mass * both, t.mass, t.meal)
        line("  trees, against the factor", t.blend_mass * both, t.blend_mass * factor(models, t.x), t.mass, t.meal)

    print("\nBIAS BY SIZE OF ESTIMATE, ACETADA, before and after the factor")
    for low, high in ((0, 400), (400, 600), (600, 800), (800, np.inf)):
        b = (fresh.blend >= low) & (fresh.blend < high)
        was, now = (100 * (e[b].sum() / fresh.true[b].sum() - 1) for e in (fresh.blend, people))
        print(f"  {low} to {high}: {b.sum()} photos, {was:+.1f}% -> {now:+.1f}%")

    print("\nIS THE SECOND MODEL WORTH IT (first alone -> both, each with its own factor)")
    line("ACETADA", left_out_first(fresh), people, fresh.true, fresh.meal)
    line("iPhone meals", iphone.first[ok] * alone, raised, iphone.true[ok], meal, each)
    for name, t in (("weighed servings, weight", sets["fpb"]), ("single foods, weight", sets["ecu"])):
        line(name, t.first_mass * alone, t.blend_mass * both, t.mass, t.meal)

    print("\nWITH THE FOOD ON A SCALE (calories per gram from the photo, no factor)")
    for name, t, before, keep, group, weights in (
        ("ACETADA", fresh, people, np.ones(len(fresh), bool), fresh.meal, None),
        ("iPhone meals", iphone, raised, ok, meal, each),
    ):
        first, pair = (t.first / t.first_mass * t.mass)[keep], (t.blend / t.blend_mass * t.mass)[keep]
        line(f"{name}, corrected photo -> weighed", before, pair, t.true[keep], group, weights)
        line("  first model alone -> both", first, pair, t.true[keep], group, weights)

    print("\nTYPICAL MISS OF A TOTAL")
    for n, name in ((1, "one meal"), (3, "a day of 3 meals"), (21, "a week of 21")):
        ones = np.ones(len(fresh))
        print(f"  {name:18s} ACETADA {adds_up(fresh.blend, fresh.true, ones, n)} -> {adds_up(people, fresh.true, ones, n)}, iPhone meals {adds_up(iphone.blend[ok], iphone.true[ok], each, n)} -> {adds_up(raised, iphone.true[ok], each, n)}")

    print("\nLIKELY RANGE FOR PHONE PHOTOS (src/core/range.ts), each ACETADA photo and each iPhone meal counted once")
    est = np.concatenate([fresh.blend * np.where(fresh.alone, alone, both), raised])
    true, weights = np.concatenate([fresh.true, iphone.true[ok]]), np.concatenate([np.ones(len(fresh)), each])
    group = np.array([f"a{m}" for m in fresh.meal] + [f"n{m}" for m in meal])
    print("  size, low, high:", range_knots(est, true, weights))
    groups, hits = np.unique(group), []
    for seed in range(20):
        order, hit = np.random.default_rng(seed).permutation(groups), np.zeros(len(est))
        for k in range(5):
            held = np.isin(group, order[k::5])
            hit[held] = inside(est[held], true[held], range_knots(est[~held], true[~held], weights[~held]))
        hits.append(hit)
    hit, a = np.mean(hits, axis=0), len(fresh)
    print(f"  left-out meals inside: {100 * np.average(hit, weights=weights):.1f}%, ACETADA {100 * hit[:a].mean():.1f}%, iPhone meals {100 * np.average(hit[a:], weights=each):.1f}%")


def left_out_first(t: Table):
    out = np.ones(len(t))
    for train, test in folds(t):
        out[test] = portion_factor(t.true[train], t.first[train])
    return t.first * out


def main():
    sets = load()
    print({s: len(t) for s, t in sets.items()})
    print("Average miss before -> after, 95% interval for the change in points, whole groups resampled\n")
    version_1(sets)
    if len(sets["ace"]):
        version_2(sets)
    else:
        print("\nNo ACETADA answers here, so version 2 is left out (see eval/phone.ts to make them).")


if __name__ == "__main__":
    main()

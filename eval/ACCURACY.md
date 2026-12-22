# How accurate Calorie AI is, and what makes it better

December 18, 2026. The likely range and the second food-table test were added on December 21, and the phone photos on December 22. Unless it says otherwise, a number here is about the 507 overhead photos and comes from the per-dish results saved in [`eval/results`](results). `npm run eval:accuracy` recomputes them, with no model calls, into [`eval/results/accuracy.md`](results/accuracy.md), which also has the full tables. The December 21 additions come from `npm run eval:range` and `npm run eval:lookup`, and the phone numbers from [`eval/correction.py`](correction.py), printed in [`eval/results/correction.txt`](results/correction.txt).

## Short answer

- **On phone photos of real meals, the app misses by 18 percent on average.** That is 705 weighed meals of 778 kcal on average, with 62 percent of estimates within 20 percent. On 199 meals shot from odd angles it misses by 29 percent. See [Photos from a phone](#photos-from-a-phone). The rest of this list is about 507 small dishes photographed from above.
- **From a photo alone, the default model is off by 81 kcal on an average dish, 31.8 percent of the mean.** About a third of dishes (35 percent) land within 20 percent of the weighed truth, and 23 percent miss by more than half.
- **The misses go both ways, but not at random.** Half the estimates are too low and half too high, so the overall bias is only -1.6 percent. Underneath, small dishes come out too high (+21 percent under 150 kcal) and big ones too low (-29 percent at 700 kcal and over, where 23 of 24 dishes were too low). Dishes with 10 g or more of oil, butter or dressing come out 23 percent low.
- **A bigger model does not fix it.** Claude Opus 5.5 did worse than Flash Lite on the same 100 dishes, 37.9 against 29.6 percent, at ten times the cost per photo.
- **From the photo alone, a second model helps a little.** Blending Flash Lite's total with Qwen3.8 Flash's cut the error from 31.8 to 29.6 percent on all 507 dishes. The app now does this in the background. Showing the model a few other meals from the same kitchen with their weighed grams did better, 27.2 percent, but needs meals someone weighed first. See [Photo only: what else helps](#photo-only-what-else-helps).
- **The biggest gain comes from the person, not the model.** Telling the model what the food weighs cut the error to 26.4 percent and raised the share of dishes within 20 percent from 35 to 56 percent. Scaling both models' answers to the weight did better, 23.0 percent and 58 percent, and needs no new call. The app now does that.
- **The app now says how unsure it is.** Each photo estimate shows a likely range that held the truth for 78 percent of dishes left out of its fit. It is wide: 0.55 to 1.42 times the estimate on a full plate, and 0.77 to 1.43 for a phone photo of a big meal. See [How wide the doubt is](#how-wide-the-doubt-is).
- **One percent is not reachable from a photo.** The reference values are grams times a food table, and only weighing every ingredient reproduces them (0.3 percent). Even a packaged food's label may legally understate calories by up to 20 percent.
- **Other photo apps miss the same way.** In an NIH test, MyFitnessPal, Lose It!, Cal AI and Appediet all underestimated 102 weighed meals by about 250 to 345 kcal, roughly a third. On dishes of 400 kcal or more, Calorie AI's default comes out 17 percent low.

## Photos from a phone

The overhead test has one camera, one cafeteria and small plates. A person holds a phone at an angle over a full meal. So the same request ran on four sets of phone photos with weighed food ([`eval/phone.ts`](phone.ts)):

| Set | Photos used | What it is | Truth |
| --- | ---: | --- | --- |
| [ACETADA](https://arxiv.org/abs/2507.07048) | 705 | Meals 152 adults in Perth ate in a feeding study, 778 kcal and 727 g on average | Calories and grams |
| NutritionVerse-Real | 785 of 199 meals | iPhone photos from random angles, 590 kcal on average | Calories and grams |
| Food Portion Benchmark | 338 | Central Asian food, one photo for each food and portion size | Grams |
| ECUSTFD | 158 | Single foods, mostly fruit and buns | Grams |

One ACETADA photo got no estimate. In NutritionVerse-Real, 26 meals are left out because the photo contradicts the label (one fixed weight is used for both a whole meatloaf and a slice, for example). Each NutritionVerse-Real meal counts once, however many photos it has.

### Both models read phone photos low

| Set | Average miss | Bias | Within 20% | Off by over 50% |
| --- | ---: | ---: | ---: | ---: |
| ACETADA | 20.0% | -14% | 62% | 2% |
| NutritionVerse-Real | 32.8% | -27% | 37% | 15% |
| Food Portion Benchmark, grams | 40.8% | -34% | 25% | 29% |
| ECUSTFD, grams | 27.3% | -20% | 41% | 12% |

These are the two models blended, with nothing corrected. Every set comes out low, by very different amounts.

### The first correction failed

A calorie miss is a weight miss times a calories-per-gram miss, so version 1 learned each part where the data was best: one weight factor (1.465) from Food Portion Benchmark, and small LightGBM trees for calories per gram from 2,631 of Nutrition5k's training photos. It was settled and written down before any model saw an ACETADA photo, then scored there once.

| Version 1 on ACETADA | Average miss | Change (95% CI) | Bias |
| --- | ---: | ---: | ---: |
| No correction | 20.0% | | -14% |
| Both parts | 24.5% | +4.5 (+2.7 to +6.5) | +16% |
| The weight factor alone | 30.0% | +10.0 (+7.7 to +12.5) | +25% |
| The trees alone | 23.2% | +3.2 (+2.8 to +3.6) | -20% |

On NutritionVerse-Real, which had been looked at while version 1 was built, it had seemed to work (32.6 to 27.2 percent, counting every photo). How low the models read depends on the food and the camera, and Central Asian servings were a poor stand-in for these meals. Others have hit the same wall: an October 2026 preprint is titled [Single-Image Food Mass Estimators Do Not Transfer Their Gram Scale Across Datasets](https://arxiv.org/abs/2610.29025).

### The one that ships is a single number

Version 2 was fitted after that test, on ACETADA itself: multiply the estimate by 1.117 (1.104 while only the first model has answered). Its ACETADA score leaves out the people it is scored on.

| | Before | After | Change (95% CI) | Bias | Off by over 50% |
| --- | ---: | ---: | ---: | ---: | ---: |
| ACETADA, people left out | 20.0% | **18.1%** | -1.9 (-2.6 to -1.2) | -14% to -4% | 2% to 5% |
| ACETADA, whole menus left out | 20.0% | 18.3% | -1.7 (-3.5 to +0.1) | -14% to -4% | 2% to 5% |
| NutritionVerse-Real | 32.8% | **29.3%** | -3.5 (-4.3 to -2.7) | -27% to -18% | 15% to 13% |
| Food Portion Benchmark, grams | 40.8% | 37.2% | -3.6 (-4.3 to -2.7) | -34% to -26% | 29% to 27% |
| ECUSTFD, grams | 27.3% | 23.3% | -4.0 (-6.0 to -1.0) | -20% to -11% | 12% to 13% |

- **Why menus too.** Many people in the study ate the same dishes, so leaving out people alone could flatter the score. Grouping meals by the dishes they share gives 46 menus. With whole menus left out the gain is about the same, but the interval just reaches zero.
- **One number is enough.** Before it, ACETADA estimates were 13 to 15 percent low at every size, from under 400 kcal to over 800.
- **It has a price.** Estimates that were already high go higher, so misses of more than half went from 2 to 5 percent of ACETADA meals.
- **Trees looked better and weren't.** Trained on ACETADA they reached 16.1 percent there with people left out, and 16.5 percent with menus left out. On NutritionVerse-Real they did worse than the single number (32.0 against 29.3 percent, +2.0 to +3.4), and no better on the other two sets. They had learned one kitchen.
- **Not for overhead photos.** The 507 overhead dishes aren't read low in the same way, so the sample photos in the app don't get the factor.

### The second model on phone photos

With a factor for each, the blend beat the first model alone on ACETADA (18.1 against 18.9 percent) and lost to it on NutritionVerse-Real (29.3 against 27.5). On a photo alone it is close to a wash. It earns its place once the food is weighed, because its calories per gram pull the first model's back: 16.2 against 19.4 percent on ACETADA, and 13.6 against 14.6 on NutritionVerse-Real.

### With the food on a scale

| | Photo, corrected | Weighed | Within 20% |
| --- | ---: | ---: | ---: |
| ACETADA | 18.1% | 16.2% | 62% to 64% |
| NutritionVerse-Real | 29.3% | 13.6% | 42% to 72% |

The scale helps most where the photo is worst. Computed from the saved answers.

### Days and weeks

Meals drawn at random, with the typical (median) miss of the total and what 9 in 10 totals stay within:

| | ACETADA | NutritionVerse-Real |
| --- | ---: | ---: |
| One meal | 15% (37%) | 24% (55%) |
| A day of 3 meals | 9% (23%) | 18% (38%) |
| A week of 21 meals | 4% (10%) | 18% (27%) |

Before the factor, a week was 14 percent off on ACETADA and 26 percent on NutritionVerse-Real. Random misses cancel over a week and a steady undercount doesn't, which is why the bias matters more than the size of one miss. These totals mix many people's meals. One person who eats the same few dishes will see less of it cancel.

### What this can't tell

- ACETADA is one study with one kitchen's dishes. The factor was learned there, so it is no longer an untouched test for anything built next.
- The other three sets had been looked at before version 2, though nothing in it was fitted to them.
- On NutritionVerse-Real the app still reads 18 percent low, so a person's own bias could sit anywhere from none to that. The weekly goal in the app works around it.
- ACETADA's per-photo answers are not in this repository, only the printed scores.

## How the overhead test works

The test uses the overhead photos of the [Nutrition5k](https://doi.org/10.1109/CVPR46437.2021.00879) test split: 507 dishes from a cafeteria, each built on a scale one ingredient at a time, with calories and macros from USDA values. Each photo goes through the app's own resize, prompt and checks. No estimate is trained or tuned on these dishes; only the likely range is fitted to their results. Nutrition5k is public, though, so a model may have seen some of its photos during its own training. The average dish is 255 kcal and 199 g, smaller than a full meal.

| Measure | What it means |
| --- | --- |
| MAE, % of mean | Mean absolute calorie error divided by the mean true calories. The measure in Table 3 of the Nutrition5k paper. |
| Within 10%, within 20% | Share of dishes whose estimate is that close to the truth (the hit rate). |
| Off by over 50% | Share of dishes whose estimate is more than half wrong (the miss rate). |
| Median miss | The middle per-dish percent error. |
| Too low | Share of dishes estimated below the truth. |
| Bias | Mean of estimate minus truth, divided by mean truth. Negative means the model undercounts. |

Per-dish percents leave out dishes under 20 kcal, where a percent error means little. MAE and bias use every answered dish.

## Hit and miss for every model

Photo only. Flash Lite, GPT-6 Luna, Mistral and Haiku answered all 507 dishes; Qwen answered 485; Gemini 3.8 Flash and Opus ran on 100 dishes picked by a fixed hash of the dish id.

| Model | Dishes | % of mean | Within 10% | Within 20% | Off by over 50% | Median miss | Too low | Bias | Cost per photo |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Gemini 3.1 Flash Lite (default)** | 507 | 31.8% | 17.9% | 34.7% | 23.4% | 28.1% | 49.7% | -1.6% | $0.0015 |
| Gemini 3.8 Flash | 100 | 27.8% | 13.5% | 37.5% | 18.8% | 25.0% | 60.4% | -14.9% | $0.0049 |
| Qwen3.8 Flash | 485 | 32.7% | 16.6% | 34.4% | 26.0% | 30.1% | 55.2% | -9.6% | $0.0010 |
| GPT-6 Luna | 507 | 34.7% | 17.3% | 34.3% | 27.8% | 29.6% | 47.6% | +3.8% | $0.0004 |
| Claude Opus 5.5 | 100 | 37.9% | 12.5% | 27.1% | 36.5% | 37.0% | 32.3% | +16.8% | $0.0144 |
| Mistral 5 Flash | 507 | 40.5% | 16.6% | 33.3% | 35.8% | 33.1% | 31.4% | +22.3% | $0.0010 |
| Claude Haiku 5.5 | 507 | 47.3% | 12.2% | 25.5% | 45.1% | 45.2% | 26.1% | +29.5% | $0.0006 |
| Average of Flash Lite, Luna and Qwen | 507 | 28.6% | 20.2% | 38.7% | 19.4% | 26.3% | 48.0% | -2.3% | $0.0029 |

On the 100 dishes Opus answered, Flash Lite scores 29.6 percent and Opus 37.9 percent, a gap of 8.4 points (95 percent bootstrap interval 2.5 to 14.7). Opus overestimated the weight on the plate by 21 percent. Averaging three models gains 3.2 points but needs three calls per photo and waits for the slowest, Qwen, at a median 21.5 seconds.

## Too high or too low

### By dish size

Each cell gives the bias and the share of dishes that came out too low.

| Model | Under 150 kcal (205) | 150 to 400 (191) | 400 to 700 (87) | 700 and over (24) |
| --- | ---: | ---: | ---: | ---: |
| Gemini 3.1 Flash Lite | +20.7% (41% low) | +11.7% (40% low) | -11.7% (70% low) | -29.1% (96% low) |
| Gemini 3.8 Flash | -4.1% (42% low) | -4.6% (61% low) | -19.5% (79% low) | -30.6% (100% low) |
| Qwen3.8 Flash | +4.4% (43% low) | +1.8% (51% low) | -18.4% (74% low) | -31.0% (96% low) |
| GPT-6 Luna | +20.8% (42% low) | +14.7% (41% low) | -5.3% (62% low) | -16.6% (75% low) |
| Mistral 5 Flash | +58.8% (23% low) | +34.9% (28% low) | +8.9% (43% low) | -5.9% (63% low) |
| Claude Haiku 5.5 | +75.4% (19% low) | +45.2% (19% low) | +13.1% (41% low) | -6.1% (67% low) |

Every model is pulled toward a typical plate: each one is too low on its largest dishes, and most are too high on the smallest. For Flash Lite, dishes of 700 kcal and over average 837 kcal and are estimated at 593. Haiku and Mistral overestimate so much overall that they only look accurate on big plates.

### By added fat

| Model | 10 g or more of oil, butter or dressing (33) | Some, under 10 g (201) | None (273) |
| --- | ---: | ---: | ---: |
| Gemini 3.1 Flash Lite | -23.2% (79% low) | +3.1% (48% low) | -0.5% (44% low) |
| Gemini 3.8 Flash | -27.1% (90% low) | -9.6% (61% low) | -16.3% (53% low) |
| Qwen3.8 Flash | -26.2% (90% low) | -1.9% (53% low) | -12.9% (49% low) |
| GPT-6 Luna | -26.8% (91% low) | +11.3% (44% low) | +4.3% (43% low) |
| Mistral 5 Flash | -4.1% (58% low) | +30.7% (26% low) | +20.8% (30% low) |
| Claude Haiku 5.5 | -8.0% (48% low) | +41.5% (22% low) | +27.5% (25% low) |

Added fat is any ingredient named oil, butter, margarine, mayonnaise, dressing, vinaigrette, pesto, aioli or ghee. With no added fat, Flash Lite is almost exactly right on average (-0.5 percent). With 10 g or more, every model undercounts.

### Weight and macros

| Model | Weight | Fat | Carbs | Protein |
| --- | ---: | ---: | ---: | ---: |
| Gemini 3.1 Flash Lite | -6.3% | +0.3% | +1.5% | -15.4% |
| Gemini 3.8 Flash | -15.4% | -16.5% | -14.9% | -17.9% |
| Qwen3.8 Flash | -0.8% | -19.6% | +6.2% | -17.3% |
| GPT-6 Luna | +10.0% | -6.1% | +22.3% | -7.4% |
| Mistral 5 Flash | +23.3% | +14.7% | +40.9% | +2.1% |
| Claude Haiku 5.5 | +34.6% | +20.1% | +50.8% | +14.3% |
| Claude Opus 5.5 | +20.8% | +12.5% | +24.8% | +8.4% |

Flash Lite's fat looks right on average only because overcounts on small dishes cancel undercounts on big ones: on dishes of 700 kcal and over it is 34 percent low on fat and 23 percent low on weight. Protein is low for every Gemini and Qwen run.

## Compared with other apps and studies

These numbers use different dishes and measures, so they show direction and size, not a ranking.

| Source | What was tested | Result |
| --- | --- | --- |
| Calorie AI, photo only (this test) | 507 weighed cafeteria dishes, 255 kcal on average | 31.8% MAE of mean; bias -1.6% overall, -17.2% on dishes of 400 kcal or more, -29.1% at 700 and over |
| Calorie AI with the food's weight (this test) | Same dishes, computed from the saved answers | 23.0% MAE of mean; 58% of dishes within 20% |
| NIH test of four apps ([press release](https://www.eurekalert.org/news-releases/1136415), NUTRITION 2026 abstract, not yet peer reviewed) | 102 meals from the NIH metabolic kitchen, weighed to 0.1 g; MyFitnessPal, Lose It!, Cal AI, Appediet | All four underestimated by about 250 to 345 kcal per meal, about a third, and fat by about 30 g. Early results on 200 more meals point to higher-fat ketogenic meals doing worse. |
| [Fridolfsson et al. 2025](https://doi.org/10.1016/j.cdnut.2025.107556), Current Developments in Nutrition | 52 meal photos, general-purpose chat models | Energy error 35.8% (mean absolute percent error) for GPT-4o and Claude 3.5 Sonnet, 64 to 110% for Gemini 1.5 Pro; underestimates grew with portion size |
| [Rodríguez-Jiménez et al. 2025](https://doi.org/10.3390/nu17223613), Nutrients | ChatGPT-5 on meal photos | Mean absolute percent error 30.5% from the photo, 24.4% with descriptions of the food, 13.9% with the ingredient list and amounts |
| [Cal AI FAQ](https://www.calai.app/faq) | Not published | "about 80% accurate", with no test method given. Cal AI is built on OpenAI and Anthropic models with retrieval ([TechCrunch, 2025](https://techcrunch.com/2025/03/16/photo-calorie-app-cal-ai-downloaded-over-a-million-times-was-built-by-two-teenagers/)). |
| [SnapCalorie FAQ](https://www.snapcalorie.com/faq.html) | Not published for the app | Claims about 15% mean calorie error. Its team made Nutrition5k, and the app measures food volume with the phone's depth sensor. Its FAQ says hidden oils and sugars can't be measured by any approach. |
| [Nutrition5k paper](https://doi.org/10.1109/CVPR46437.2021.00879) | Models trained on Nutrition5k's own training dishes | 26.1% from a single image (side-angle video frames), 18.8% with a depth camera |

The studies above report mean absolute percent error, the average of each dish's own percent error. On that measure Calorie AI's default scores 42.7 percent, higher than its 31.8 percent MAE of mean, because small dishes give large percent errors and this test has many of them (205 dishes under 150 kcal).

## Why a photo can't get close to 1 percent

1. **The truth is grams times a table.** Each Nutrition5k label is the weighed grams of every ingredient times USDA calories per gram. Rebuilding the labels from those two things gives 0.3 percent (0.8 kcal). To match them, you need the grams.
2. **A photo shows area, not weight.** Flash Lite's weight estimates are off by 27 percent and its calories per gram by 22 percent. Fixing either one alone still leaves about 26 percent, so both have to be solved.
3. **Fat hides.** Oil, butter and dressing are close to invisible and carry 9 kcal per gram. For five of the six models the worst miss was the same salad: 902 kcal, 45 g of it olive oil. None of the five guessed more than 15 g of oil, and three guessed none.
4. **Estimates drift toward a typical plate.** Small dishes come out high and big ones low, as the tables above show.
5. **A few dishes do most of the damage.** The worst 10 percent of dishes (51) hold 36 percent of all the calorie error.
6. **A stronger model reads the same pixels.** Opus 5.5 cost ten times as much per photo and did worse. The missing information is not in the photo, so more reasoning about the photo does not bring it back.
7. **Real food has no exact answer either.** Under [21 CFR 101.9(g)(5)](https://www.ecfr.gov/current/title-21/section-101.9) a packaged food's calories may be up to 20 percent above the label. USDA values are averages, and two servings of the same dish differ. A 1 percent target would be stricter than the labels people already trust.

### A food table doesn't fix it

Many calorie apps take only the food's name and weight from the model and look the calories up in a database. Two tests say that doesn't help much here.

- **The model picks from the table.** Asked to name foods straight from Nutrition5k's own USDA table, with the table supplying the calories, the error was 31.8 percent before and after.
- **The table replaces the model's calories.** This keeps the foods and grams the model already gave and swaps in the table's calories per gram where the name matches. It is the best case for a lookup, since the reference values come from the same table.

| Calories per gram from | Foods matched | Share of calories | Error (% of mean) | Change (95% CI) |
| --- | ---: | ---: | ---: | ---: |
| The model | | | 31.8% | |
| The table, where the name matches exactly | 189 of 1,436 | 14% | 31.2% | -0.5 points (-1.1 to 0.0) |
| The table, where the name matches exactly or closely | 571 of 1,436 | 41% | 31.3% | -0.5 points (-1.4 to +0.5) |

Half a point is too little to tell from chance. The model already knows roughly what a gram of rice or chicken holds. How many grams are on the plate is the harder part, and the table can't say. Packaged food is different: a barcode names the exact product, so the app reads those from Open Food Facts.

## How wide the doubt is

An average error says little about the plate in front of you, so the app shows a range. The model's own confidence isn't used, and neither is the gap between the two models. That gap says little about the error (rank correlation 0.15). The range comes from the saved results: true calories divided by the estimate, 10th to 90th percentile, for three sizes of estimate. Between the three points the app interpolates. Phone photos and overhead photos have their own.

| Estimate from a phone photo | Range |
| --- | ---: |
| Under 250 kcal (at about 156) | 0.69 to 2.25 times |
| 250 to 600 kcal (at about 477) | 0.74 to 1.48 times |
| 600 kcal and over (at about 817) | 0.77 to 1.43 times |

The phone range comes from the 705 ACETADA meals and the 199 NutritionVerse-Real meals together. With people and meals left out of the fit it held 81 percent of them: 84 percent on ACETADA and 70 percent on NutritionVerse-Real, so on badly framed photos it is too narrow. The overhead range is used for the sample photos:

| Estimate from above | Range on a photo alone | Range with the food's weight |
| --- | ---: | ---: |
| Under 150 kcal (at about 60) | 0.42 to 2.29 times | 0.64 to 2.12 times |
| 150 to 400 kcal (at about 270) | 0.65 to 1.63 times | 0.75 to 1.46 times |
| 400 kcal and over (at about 513 and 547) | 0.55 to 1.42 times | 0.57 to 1.18 times |
| Dishes inside the range when left out of the fit | 78.4% | 79.3% |

The aim was 80 percent. Nutrition5k photographed some plates twice within minutes, so the check leaves out whole photo sessions (30 minutes apart) instead of single dishes. For the blend the app shows, the photo-only range held 81.4 percent of the 484 dishes that both Flash Lite and Qwen3.8 Flash answered, with Qwen at its default effort. Full table: [`eval/results/range.md`](results/range.md).

Two things stand out. Small plates are wrong by the largest factors. And with the weight given, big estimates tend to be too high, so their range (0.57 to 1.18) sits mostly below the number shown.

## What was tried

All runs use Gemini 3.1 Flash Lite on all 507 dishes. The runs where the person "says" something use the dish's true values in place of an answer, so they show the most each question could gain. The four runs cost $3.33 in all; the script is [`eval/improve.ts`](improve.ts).

| Run | % of mean | Within 10% | Within 20% | Off by over 50% | Bias | Cost per photo |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Photo only (the app before this change) | 31.8% | 17.9% | 34.7% | 23.4% | -1.6% | $0.0015 |
| Model picks foods from the food table, the table gives calories | 31.8% | 18.7% | 35.6% | 24.4% | +1.2% | $0.0015 |
| Person says how much oil, butter or dressing went in | 29.7% | 18.1% | 35.8% | 20.0% | -3.0% | $0.0016 |
| **Person says what the food weighs** | **26.4%** | **38.7%** | **55.8%** | **17.3%** | +6.1% | $0.0017 |
| Person lists every ingredient, without amounts | 34.2% | 15.8% | 30.3% | 27.8% | +12.6% | $0.0018 |

- **The food's weight** is the clear winner. It more than doubled the share of dishes within 10 percent and fixed the big-dish undercount: dishes of 700 kcal and over went from -29.1 to -7.7 percent.
- **Saying how much fat went in** fixed the fatty dishes (10 g or more of added fat went from -23.2 to -5.4 percent) but moved the overall error less, because only 33 dishes have that much.
- **The ingredient list on its own made things worse.** The model gave every listed item a real portion, including salt and garlic: on average 29 kcal per dish went to ingredients the dish holds less than 2 g of.

### Combinations

Computed from the saved answers, with no new model calls. "+ food weight" scales an answer's grams to the weighed total; on the plain photo answers that scaling gives 26.1 percent, close to the 26.4 percent of the run that told the model the weight.

| What the person gives | % of mean | Within 20% | Off by over 50% |
| --- | ---: | ---: | ---: |
| Added fat + food weight | 24.3% | 58.9% | 10.7% |
| Model picks from the food table + food weight | 21.7% | 59.8% | 11.4% |
| Every ingredient + food weight | 14.1% | 74.3% | 3.6% |
| Main ingredients (5 g or more) + food weight | 12.9% | 78.0% | 4.8% |
| No photo: ingredient list + food weight, typical cafeteria portions | 12.6% | 76.0% | 3.6% |
| Every ingredient weighed | 0.3% | 99.2% | 0.6% |

The "no photo" row borrows typical portions from Nutrition5k's training dishes, which come from the same cafeteria, so it would not carry over to other kitchens as well.

### What each level of effort buys

| The person | Error (% of mean) | Dishes within 20% | How it was measured |
| --- | ---: | ---: | --- |
| Takes a photo | 31.8% | 35% | Run |
| Also says how much oil or butter went in | 29.7% | 36% | Run |
| Also weighs the food, and the model is told | 26.4% | 56% | Run |
| Also weighs the food, and the app scales both models' answers to it | 23.0% | 58% | Computed |
| Weighs the food and says the added fat | 24.3% | 59% | Computed |
| Weighs the food and lists the main ingredients | 12.9% | 78% | Computed |
| Weighs every ingredient | 0.3% | 99% | How the labels were made |

## Photo only: what else helps

The question here: with nothing but the photo, how low can the error go? Ideas were tried first on 150 of Nutrition5k's training dishes, a fixed sample picked by hash. Only the ones that helped there were run on the 507 test dishes, once each. The runner is [`eval/photo.ts`](photo.ts) (`npm run eval:photo`). Gains come with paired bootstrap 95 percent intervals (4,000 resamples). These runs are not yet part of `npm run eval:accuracy`.

### On the training dishes

The training sample came out harder than the test split (40 percent against 32 for the same setup), so compare rows within this table only.

| Idea | Error (% of mean) | Compared with |
| --- | ---: | --- |
| Flash Lite as the app runs it, three separate runs | 40.3%, 44.6%, 39.7% | |
| Ask Flash Lite three times and average | 39.9% | 41.1% for one answer |
| A stricter step-by-step portion method in the prompt | 40.2% | 40.3% |
| GPT-6 Luna, two runs | 46.0%, 47.8% | |
| Qwen3.8 Flash at effort low (148 of 150 answered) | 36.4% | |
| Geometric mean of Flash Lite and Qwen (140 dishes both answered) | 35.3% | 39.6% Flash Lite, 36.5% Qwen |
| Three other meals from the same kitchen, weighed, shown with the photo | 32.4% | 40.3% |

Asking again and spelling out the method barely moved the error. A second model and reference meals did.

### On the test dishes

| Method | Dishes | Error (% of mean) | Within 20% | Off by over 50% | Bias | Gain over photo alone (95% CI) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Flash Lite alone (the app before) | 507 | 31.8% | 34.7% | 23.4% | -1.6% | |
| **Flash Lite blended with Qwen3.8 Flash (the app now)** | 507 | **29.6%** | 37.1% | 22.3% | -7.0% | -2.2 points (-3.9 to -0.5) |
| Reference meals shown with weight, calories and contents | 506 | 28.7% | 41.3% | 18.1% | -9.8% | -3.1 points (-5.5 to -0.8) |
| Reference meals shown with weight only | 506 | 27.2% | 46.5% | 19.8% | -7.7% | -4.6 points (-6.9 to -2.3) |

- **The blend.** After Flash Lite answers, Qwen3.8 Flash estimates the same photo at effort low, and the app moves every portion by one factor to the geometric mean of the two totals. Qwen failed on 18 of the 507 photos (14 broken answers, 3 timeouts, 1 "not food"); the 29.6 percent keeps Flash Lite's answer on those, as the app does. Qwen takes a median 22.5 seconds, so the first estimate shows at once and the blend lands later. If the person has already edited the meal, the app offers the blend instead of applying it.
- **Reference meals.** The model gets three other Nutrition5k dishes, chosen by how many food words they share with Flash Lite's first answer, with their weighed grams. The photo to estimate comes last. These meals come from the same cafeteria and the same overhead camera, often on the same kind of plate.
- **The weight is what helps.** Captions with only the weight did as well as captions with weight, calories and contents (a difference of -1.5 points, -3.3 to +0.3). The model uses the reference meals to judge how much food a given area of that plate holds.
- **A leak, caught on the training dishes.** Nutrition5k photographed the same plate again after each ingredient went on, under a new dish id a few minutes later. The first reference run picked such near-copies for 49 of 150 training dishes and scored 29.0 percent, which measured the leak, not the method. Every reference since is at least 30 minutes from its dish (the closest used was 30.3 minutes). Without the leak, training error was 32.4 percent.
- **What the reference test can't tell.** The references came from about 4,000 weighed dishes of the same cafeteria. A person's own library would be a dozen meals at most, on their own plates, so the gain may be smaller.
- **Cost and time.** The reference run cost about $0.0020 a photo and took a median 1.8 seconds. The blend adds a second call per photo; Qwen3.8 Flash cost $0.0010 a photo at its default effort in the main test.

### What did not help

- **Asking the same model again.** Three Flash Lite answers averaged: 39.9 against 41.1 percent for one, on the training dishes.
- **A stricter prompt.** Spelling out scale, area times height, densities and hidden fat step by step: 40.2 against 40.3 percent.
- **Correcting the pull toward a typical plate.** A log-log correction fitted on held-out dishes made the test error worse (32.3 to 33.2 percent on the dishes every model answered). The pattern is mostly noise around a typical plate, so a fixed correction cannot undo it.
- **Qwen alone.** On the 467 test dishes all four runs answered, Qwen at effort low scored 34.2 percent against 32.6 for Flash Lite. It only helps as a second opinion.
- **A three-model blend.** Adding GPT-6 Luna to the blend scored 28.9 percent against 32.3 on 484 test dishes, but it was picked after looking at test answers and needs a third call, so it isn't used.

## What the app does with this

- **Food weight.** The estimate screen has a plate check: what the scale shows, and what the empty plate weighs. The app scales the first model's portions to the real weight. Calories per gram are the geometric mean of the two models' (or the first model's alone if the second hasn't answered). Nothing is sent again. On the 506 overhead dishes with an estimate this gives 23.0 percent, against 26.1 percent with the first model alone and 26.4 percent when the model is told the weight. It is computed from the saved answers with the app's own code, by `npm run eval:range`.
- **Anything the photo can't show.** The free-text field ("cooked in butter") is still there and asks the model again.
- **Weighing single foods.** Every food comes back with grams you can edit, and the totals follow. Weighing each food and typing its grams is the route toward the 0.3 percent row.
- **The default model stays Gemini 3.1 Flash Lite.** It is the most accurate of the full runs, the least biased and the fastest. A larger model was worse.
- **A correction for phone photos.** One factor, 1.117, on every photo taken by hand.
- **A likely range.** Every photo estimate shows one until the person changes a portion.
- **Barcodes for packaged food.** The label's numbers replace the guess.
- **A second opinion on every photo.** Qwen3.8 Flash checks the total in the background and the app blends the two (31.8 to 29.6 percent). The server setting `ANALYZE_CHECK_MODEL=off` turns it off.

Not built yet: reference meals from the person's own weighed photos, a single follow-up question about oil when the photo shows a salad or something fried, depth from a phone's depth sensor (the paper's trained depth model reached 18.8 percent), and a vision model of its own trained on weighed meals.

## Limits

- The dishes come from one cafeteria and are small on average. Restaurant and home meals are bigger and hide more fat, which, by the size and fat tables above, means more undercounting.
- The photos in the overhead test come from a fixed camera. [Photos from a phone](#photos-from-a-phone) has the numbers for hand-held ones, and what those can't tell.
- The runs where the person "says" something use exact values, so they are best cases. A kitchen scale makes the weight close to exact; a guess about oil would not be.
- The combinations are computed from saved answers, not run end to end.
- Each model ran once on the test dishes. The photo-only ideas were chosen on 150 training dishes, so a small part of each gain may be luck in that choice. Opus 5.5 and Gemini 3.8 Flash ran on 100 dishes, so their numbers are less certain.

## Sources

- Thames, Q. et al. "Nutrition5k: Towards Automatic Nutritional Understanding of Generic Food." CVPR 2021. [doi:10.1109/CVPR46437.2021.00879](https://doi.org/10.1109/CVPR46437.2021.00879)
- American Society for Nutrition. "Photo-based calorie-tracking apps may underestimate energy in meals." July 25, 2026. [EurekAlert](https://www.eurekalert.org/news-releases/1136415)
- Fridolfsson et al. Current Developments in Nutrition 9(10):107556, 2025. [doi:10.1016/j.cdnut.2025.107556](https://doi.org/10.1016/j.cdnut.2025.107556)
- Rodríguez-Jiménez et al. Nutrients 17(22):3613, 2025. [doi:10.3390/nu17223613](https://doi.org/10.3390/nu17223613)
- U.S. Code of Federal Regulations, 21 CFR 101.9(g)(5). [eCFR](https://www.ecfr.gov/current/title-21/section-101.9)
- Coburn, B. et al. "Comprehensive Evaluation of Large Multimodal Models for Nutrition Analysis." 2025. [arXiv:2507.07048](https://arxiv.org/abs/2507.07048). CC BY-NC 4.0.
- Tai, C. et al. NutritionVerse-Real, 2023. CC BY-NC-SA 4.0. Sanatbyek, A. et al. Food Portion Benchmark, 2025. CC BY-NC 4.0. Liang, Y. and Li, J. ECUSTFD, 2017.
- [Cal AI FAQ](https://www.calai.app/faq) and [SnapCalorie FAQ](https://www.snapcalorie.com/faq.html), read December 18, 2026.

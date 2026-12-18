# Accuracy tables

Written by `npm run eval:accuracy` from the per-dish results in this folder. The write-up is [eval/ACCURACY.md](../ACCURACY.md). Percent-per-dish columns (within, off by, median miss, too low) leave out dishes under 20 kcal; MAE and bias use every answered dish.

Test dishes: 507. Mean weighed calories 255 kcal, mean weight 199 g.

## Hit and miss by model (photo only)

| Run | Dishes | Calorie MAE | % of mean | Within 10% | Within 20% | Off by over 50% | Median miss | Too low | Bias | Avg miss when low (kcal) | Avg miss when high (kcal) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Gemini 3.1 Flash Lite (default) | 507 | 81.2 kcal | 31.8% | 17.9% | 34.7% | 23.4% | 28.1% | 49.7% | -1.6% | 89 | 75 |
| Gemini 3.8 Flash | 100 | 76.0 kcal | 27.8% | 13.5% | 37.5% | 18.8% | 25.0% | 60.4% | -14.9% | 97 | 44 |
| Qwen3.8 Flash | 485 | 82.0 kcal | 32.7% | 16.6% | 34.4% | 26.0% | 30.1% | 55.2% | -9.6% | 100 | 62 |
| GPT-6 Luna | 507 | 88.7 kcal | 34.7% | 17.3% | 34.3% | 27.8% | 29.6% | 47.6% | +3.8% | 85 | 92 |
| Mistral 5 Flash | 507 | 103.4 kcal | 40.5% | 16.6% | 33.3% | 35.8% | 33.1% | 31.4% | +22.3% | 77 | 115 |
| Claude Haiku 5.5 | 507 | 120.8 kcal | 47.3% | 12.2% | 25.5% | 45.1% | 45.2% | 26.1% | +29.5% | 91 | 131 |
| Claude Opus 5.5 | 100 | 103.9 kcal | 37.9% | 12.5% | 27.1% | 36.5% | 37.0% | 32.3% | +16.8% | 93 | 109 |
| Average of Flash Lite, GPT-6 Luna and Qwen | 507 | 73.1 kcal | 28.6% | 20.2% | 38.7% | 19.4% | 26.3% | 48.0% | -2.3% | 85 | 63 |

## The same 100 dishes as Claude Opus 5.5

| Run | Dishes | Calorie MAE | % of mean | Within 10% | Within 20% | Off by over 50% | Median miss | Too low | Bias | Avg miss when low (kcal) | Avg miss when high (kcal) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Claude Opus 5.5 | 100 | 103.9 kcal | 37.9% | 12.5% | 27.1% | 36.5% | 37.0% | 32.3% | +16.8% | 93 | 109 |
| Gemini 3.8 Flash | 100 | 76.0 kcal | 27.8% | 13.5% | 37.5% | 18.8% | 25.0% | 60.4% | -14.9% | 97 | 44 |
| Gemini 3.1 Flash Lite | 100 | 80.9 kcal | 29.6% | 21.9% | 32.3% | 22.9% | 29.8% | 47.9% | -3.0% | 95 | 69 |
| Flash Lite + food weight | 100 | 66.9 kcal | 24.4% | 38.5% | 56.3% | 17.7% | 17.2% | 46.9% | +5.8% | 54 | 86 |

Opus minus Flash Lite on these dishes: 8.4 points of MAE % of mean (95% bootstrap interval 2.5 to 14.7, 100 dishes). Opus cost $0.0144 a photo and took a median 5.8 s.

## Bias by dish size

Each cell: bias (mean estimate minus mean truth, as a percent of mean truth), then the share of dishes estimated too low.

| Run | Under 150 kcal (205) | 150 to 400 (191) | 400 to 700 (87) | 700 and over (24) |
| --- | ---: | ---: | ---: | ---: |
| Gemini 3.1 Flash Lite (default) | +20.7% (41% low) | +11.7% (40% low) | -11.7% (70% low) | -29.1% (96% low) |
| Gemini 3.8 Flash | -4.1% (42% low) | -4.6% (61% low) | -19.5% (79% low) | -30.6% (100% low) |
| Qwen3.8 Flash | +4.4% (43% low) | +1.8% (51% low) | -18.4% (74% low) | -31.0% (96% low) |
| GPT-6 Luna | +20.8% (42% low) | +14.7% (41% low) | -5.3% (62% low) | -16.6% (75% low) |
| Mistral 5 Flash | +58.8% (23% low) | +34.9% (28% low) | +8.9% (43% low) | -5.9% (63% low) |
| Claude Haiku 5.5 | +75.4% (19% low) | +45.2% (19% low) | +13.1% (41% low) | -6.1% (67% low) |
| Flash Lite + added fat | +17.2% (40% low) | +11.0% (40% low) | -14.2% (70% low) | -28.5% (92% low) |
| Flash Lite + food weight | +4.0% (52% low) | +13.5% (48% low) | +4.2% (44% low) | -7.7% (63% low) |

Mean weighed calories and mean estimate per band, Flash Lite photo only:

| Band | Dishes | Mean truth (kcal) | Mean estimate (kcal) |
| --- | ---: | ---: | ---: |
| Under 150 kcal | 205 | 65 | 78 |
| 150 to 400 | 191 | 276 | 308 |
| 400 to 700 | 87 | 500 | 442 |
| 700 and over | 24 | 837 | 593 |

## Bias by added fat

Added fat is any ingredient named oil, butter, margarine, mayonnaise, dressing, vinaigrette, pesto, aioli or ghee. Cells as above.

| Run | 10 g or more of oil, butter or dressing (33) | Some, under 10 g (201) | None (273) |
| --- | ---: | ---: | ---: |
| Gemini 3.1 Flash Lite (default) | -23.2% (79% low) | +3.1% (48% low) | -0.5% (44% low) |
| Gemini 3.8 Flash | -27.1% (90% low) | -9.6% (61% low) | -16.3% (53% low) |
| Qwen3.8 Flash | -26.2% (90% low) | -1.9% (53% low) | -12.9% (49% low) |
| GPT-6 Luna | -26.8% (91% low) | +11.3% (44% low) | +4.3% (43% low) |
| Mistral 5 Flash | -4.1% (58% low) | +30.7% (26% low) | +20.8% (30% low) |
| Claude Haiku 5.5 | -8.0% (48% low) | +41.5% (22% low) | +27.5% (25% low) |
| Flash Lite + added fat | -5.4% (58% low) | +1.9% (42% low) | -7.3% (51% low) |
| Flash Lite + food weight | -11.8% (76% low) | +4.1% (57% low) | +13.1% (41% low) |

## Bias in weight and macros

| Run | Weight | Fat | Carbs | Protein |
| --- | ---: | ---: | ---: | ---: |
| Gemini 3.1 Flash Lite (default) | -6.3% | +0.3% | +1.5% | -15.4% |
| Gemini 3.8 Flash | -15.4% | -16.5% | -14.9% | -17.9% |
| Qwen3.8 Flash | -0.8% | -19.6% | +6.2% | -17.3% |
| GPT-6 Luna | +10.0% | -6.1% | +22.3% | -7.4% |
| Mistral 5 Flash | +23.3% | +14.7% | +40.9% | +2.1% |
| Claude Haiku 5.5 | +34.6% | +20.1% | +50.8% | +14.3% |
| Claude Opus 5.5 | +20.8% | +12.5% | +24.8% | +8.4% |

## Dishes of 400 kcal or more

| Run | Dishes | Mean truth (kcal) | Mean estimate (kcal) | Average gap (kcal) | Bias | Too low |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Gemini 3.1 Flash Lite (default) | 111 | 573 | 475 | -99 | -17.2% | 76% |
| Gemini 3.8 Flash | 26 | 567 | 432 | -135 | -23.8% | 85% |
| Qwen3.8 Flash | 100 | 584 | 452 | -132 | -22.6% | 79% |
| GPT-6 Luna | 111 | 573 | 522 | -51 | -8.8% | 65% |
| Mistral 5 Flash | 111 | 573 | 597 | +24 | +4.2% | 47% |
| Claude Haiku 5.5 | 111 | 573 | 613 | +40 | +7.0% | 47% |

## Where the error comes from (Flash Lite, photo only)

| Measure | Value |
| --- | ---: |
| Weight MAE, % of mean weight | 27.0% |
| Calories per gram MAE, % of mean | 22.2% |
| Calorie MAE % if the weight were right (true weight x model kcal per gram) | 26.1% |
| Calorie MAE % if the kcal per gram were right (true kcal per gram x model weight) | 26.6% |
| Share of all calorie error in the worst 10% of dishes (51) | 36% |
| Dishes with 10 g or more added fat | 33 |

## Experiments (Gemini 3.1 Flash Lite, every test dish)

The "person says" runs use the dish's true values in place of an answer, so they show the most each question could gain.

| Run | Dishes | Calorie MAE | % of mean | Within 10% | Within 20% | Off by over 50% | Median miss | Too low | Bias | Avg miss when low (kcal) | Avg miss when high (kcal) | Weight bias | Cost per photo | Median time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Photo only (the app before this change) | 507 | 81.2 kcal | 31.8% | 17.9% | 34.7% | 23.4% | 28.1% | 49.7% | -1.6% | 89 | 75 | -6.3% | $0.00146 | 2.6 s |
| Model picks foods from the food table, the table gives calories | 507 | 81.3 kcal | 31.8% | 18.7% | 35.6% | 24.4% | 28.6% | 45.3% | +1.2% | 89 | 76 | +2.1% | $0.00147 | 2.1 s |
| Person says how much oil, butter or dressing went in | 507 | 76.0 kcal | 29.7% | 18.1% | 35.8% | 20.0% | 26.8% | 49.3% | -3.0% | 88 | 66 | -6.6% | $0.00160 | 2.2 s |
| Person says what the food weighs | 507 | 67.5 kcal | 26.4% | 38.7% | 55.8% | 17.3% | 16.9% | 50.9% | +6.1% | 52 | 90 | +0.0% | $0.00170 | 2.6 s |
| Person lists every ingredient, without amounts | 507 | 87.3 kcal | 34.2% | 15.8% | 30.3% | 27.8% | 30.9% | 33.9% | +12.6% | 83 | 90 | +13.9% | $0.00179 | 2.1 s |

The four experiment runs cost $3.33 in all.

## Combinations, computed from the saved answers

No new model calls. "+ food weight" scales an answer's grams so they add up to the weighed total; on the plain photo answers this scaling gives 26.1%, close to the 26.4% of the real run that told the model the weight. In the ingredient-list run the model gave a mean 29.4 kcal per dish to items the dish holds less than 2 g of.

| Run | Dishes | Calorie MAE | % of mean | Within 10% | Within 20% | Off by over 50% | Median miss | Too low | Bias | Avg miss when low (kcal) | Avg miss when high (kcal) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Ingredient list, items under 2 g left out | 507 | 78.9 kcal | 30.9% | 18.3% | 36.8% | 24.6% | 28.2% | 45.9% | +1.0% | 86 | 74 |
| Ingredient list, items under 5 g left out | 507 | 76.1 kcal | 29.8% | 20.6% | 37.1% | 23.8% | 27.3% | 53.3% | -5.8% | 88 | 63 |
| Added fat + food weight | 506 | 62.3 kcal | 24.3% | 37.7% | 58.9% | 10.7% | 14.8% | 43.6% | +8.2% | 48 | 79 |
| Food table + food weight | 506 | 55.5 kcal | 21.7% | 41.1% | 59.8% | 11.4% | 14.5% | 54.7% | +2.3% | 47 | 71 |
| Every ingredient + food weight | 506 | 36.0 kcal | 14.1% | 52.2% | 74.3% | 3.6% | 8.8% | 49.3% | -0.5% | 40 | 38 |
| Ingredients of 5 g or more + food weight | 484 | 34.0 kcal | 12.9% | 56.2% | 78.0% | 4.8% | 8.3% | 56.6% | -3.0% | 39 | 34 |
| No photo: ingredient list + food weight, typical portions from the training dishes | 507 | 32.2 kcal | 12.6% | 58.3% | 76.0% | 3.6% | 6.6% | 49.1% | -2.6% | 41 | 28 |
| Every ingredient weighed, food table (how the labels were made) | 507 | 0.8 kcal | 0.3% | 98.9% | 99.2% | 0.6% | 0.0% | 47.4% | +0.3% | 0 | 2 |

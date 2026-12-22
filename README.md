# Calorie AI

Take a photo of a meal, or describe it, and get calories, protein, carbs and fat for each food on the plate. Every food comes back with an estimated weight in grams, so you can fix a portion and the totals update without asking the model again.

How close the estimates are is measured, not assumed. On 705 phone photos of real meals that were weighed for a nutrition study, an estimate misses by 18 percent on average, and 62 percent land within 20 percent of the truth. On a harder set of 199 meals shot from odd angles it misses by 29 percent, or 14 percent once the plate goes on a kitchen scale. On 507 small cafeteria dishes shot from above it misses by 30 percent, about 75 kcal. A first estimate costs about $0.0015 a photo.

So one photo is a rough number, and the app is built around that. Every photo estimate comes with a likely range, a scale check fixes the portions on the spot, and the daily goal corrects itself from your weigh-ins. See [Accuracy](#accuracy), and [eval/ACCURACY.md](eval/ACCURACY.md) for hit and miss rates, which way each model errs, how other apps compare and what was tried to lower the error.

![Today, an estimate from a photo, its foods, history and dark mode](docs/screens.webp)

![An estimate with its likely range, the Add screen with barcodes and meals to log again, the check for a weighed plate, and a goal that moved to the measured burn](docs/screens-2.webp)

## What it does

- **Photo or text in.** Take a photo, pick one from your library, or type "two eggs, toast with butter, black coffee". You can add what the photo can't show, such as "cooked in olive oil".
- **A plate check for people with a scale.** Type what the scale shows and what the empty plate weighs. The app scales the portions to the real weight on the spot, with no new model call, and remembers the plate.
- **Foods with grams out.** Each food has a weight, nutrition per 100 g and a confidence level. Change the grams with the minus and plus buttons or type a number. Remove a food or add one the photo missed.
- **A likely range.** A photo estimate of 640 kcal reads "Likely 480 to 930". On weighed meals, ranges like this held the real number about 8 times in 10. The range goes away once you fix a portion, since it was measured on untouched estimates.
- **Barcodes.** Scan a package, or type its number, and the label's nutrition comes from [Open Food Facts](https://world.openfoodfacts.org). No model is involved, and only the number leaves the device.
- **Log again.** Meals you eat often come back with one tap, with the portions as you last fixed them.
- **A daily target.** Resting energy from the Mifflin-St Jeor equation, an activity factor and a goal (lose, maintain or gain) give a calorie target and protein, carb and fat targets. You can set your own number instead.
- **A goal that corrects itself.** After two weeks of weigh-ins and logged meals, the app works out what you really burn and moves your goal to it, once a week. See [below](#a-target-from-your-own-log).
- **Exercise.** 23 activities with MET values from the 2024 Adult Compendium of Physical Activities. Only the energy above resting counts, (MET − 1) × kg × hours, because the daily target already includes resting burn.
- **History.** Seven and 30 day charts against your goal.
- **No account.** The log stays on your device. Photos go to the server only to be analyzed and are not stored. A backup saves everything to one file, and restoring it adds what's missing without removing anything.

## How an estimate is made

1. The app shrinks the photo to 1024 px on the long edge and sends it as a JPEG.
2. [`api/analyze.ts`](api/analyze.ts) checks the request (origin, size, a limit per visitor and a daily limit) and sends the photo to the model with a prompt about portion size: plate and utensil scale, depth, piece counts, and oil, butter and sauces listed as foods of their own. The model is a setting: a Claude model through the Claude API, or any vision model on [OpenRouter](https://openrouter.ai) (Gemini, GPT, Qwen, Mistral and others) through [`src/server/openrouter.ts`](src/server/openrouter.ts).
3. Structured outputs hold the answer to a JSON schema built from the same zod schema the server validates with: foods, grams, nutrition per 100 g, confidence. On OpenRouter the request asks for the same strict schema and is only routed to providers that support it.
4. [`checkAnalysis`](src/core/analysis.ts) catches impossible answers. It caps grams and calories per 100 g, scales down macros that add up to more than 100 g per 100 g, and replaces calories that disagree with 4 × protein + 4 × carbs + 9 × fat by more than 30 percent. Each fix comes back as a warning the app shows.
5. The app multiplies grams by the per-100 g values, so editing a portion rescales on the device.
6. While the first estimate is on screen, the app sends the same photo again as a check, which goes to a second model (Qwen3.8 Flash). Every portion then moves by one factor to the geometric mean of the two totals. If the person has already changed the meal, the app offers the blended total instead of applying it. Photos sent with a note skip the check, since the blend was only tested on photos alone. If the person weighs the plate, the portions are scaled to that weight and the second model is used for its calories per gram, not its guess at the weight.
7. Both models read phone photos low, by 14 percent on weighed study meals, so the app raises those estimates by one factor, 1.117, learned from [weighed meals](#phone-photos). The sample photos come from a fixed camera above the plate and don't get it.
8. Under the total, the app shows a likely range from [`src/core/range.ts`](src/core/range.ts), based on how far estimates of that size were from the truth in the accuracy tests.

Refusals, cut-off answers and malformed output each get their own error. The server logs one line per request with the model, time and token counts, and never logs the photo or the visitor's address.

## A target from your own log

Formulas like Mifflin-St Jeor give an average for people of your size, and an activity level is a guess. Your own log says more. If you ate 2,000 kcal a day for four weeks and lost a kilogram and a half, you burned about 2,400 a day, because a kilogram of body weight holds about 7,700 kcal.

[`src/core/weight.ts`](src/core/weight.ts) does this over the last 28 days. It fits a line through the weigh-ins, so one salty dinner doesn't move the answer. It leaves out today and days that look half logged, and takes out exercise the app already counts. Then it averages the result with the formula's, each weighted by how certain it is. It needs five weigh-ins over at least two weeks, with food logged on three days out of four, and says what is missing until then.

Once a week the app moves the goal to the new number and says so ([`src/core/goal.ts`](src/core/goal.ts)). Past days keep the goal they were eaten to. You can mark a day you didn't log in full, which leaves it out, or go back to the formula.

This matters more than any single estimate, because the burn is measured in your logged calories. If your estimates run 10 percent low every day, so does the burn, and a goal built on it still works. Misses that go both ways partly even out over a month.

[`eval/goal.ts`](eval/goal.ts) runs the app's goal code on 400 simulated men who burn around 2,400 kcal a day, want to eat 500 less, and stop eating when the log says so. Share who gained weight in 12 weeks:

| Photos read | Goal from the formula | Goal that follows weigh-ins |
| --- | ---: | ---: |
| Right on average | 6% | 0% |
| 4% low, like the weighed study meals after the correction | 10% | 1% |
| 10% low | 21% | 2% |
| 18% low, like the harder phone photos after the correction | 43% | 7% |
| 27% low, like those photos before it | 76% | 26% |

The last row stays high because the app never sets a man's goal under 1,500 logged calories, and with photos that far off, 1,500 logged is about 2,050 eaten. In the simulation weight follows calories exactly and nobody's burn changes, so real people will do worse.

The unit tests check it on simulated people: with weights that jump half a kilogram from day to day and a formula up to 500 kcal off, the answer lands within two of its own standard errors at least 93 percent of the time. It has not been tested on real people.

## Accuracy

### Phone photos

Two sets of phone photos with weighed calories went through the app's own resize, prompt and checks:

- **ACETADA**: 705 meals that 152 adults in Perth ate in a feeding study, every item weighed to 0.1 g. 778 kcal on average.
- **NutritionVerse-Real**: 199 meals in 785 iPhone photos from random angles, close up and off center. 590 kcal on average. Meals whose label the photo contradicts are left out.

| What the app has | ACETADA: average miss | Within 20% | NutritionVerse-Real: average miss | Within 20% |
| --- | ---: | ---: | ---: | ---: |
| One model | 20.3% | 60% | 29.8% | 41% |
| Two models blended | 20.0% | 62% | 32.8% | 37% |
| **Two models and the phone correction (the app now)** | **18.1%** | 62% | **29.3%** | 42% |
| The food on a scale | 16.2% | 64% | 13.6% | 72% |

The correction is one number, learned from ACETADA. Its ACETADA score is for people left out of the fit, and it learned nothing from NutritionVerse-Real. It also helped on two sets of phone photos that have weights but no calories. Before it, estimates ran 14 percent low on ACETADA; after it, 4 percent low. The price: misses of more than half went from 2 to 5 percent of those meals.

A bigger correction, with machine-learned trees, was built first and failed its one test on ACETADA (20.0 to 24.5 percent), so the app doesn't use it. [eval/ACCURACY.md](eval/ACCURACY.md#photos-from-a-phone) has that story, and [eval/results/correction.txt](eval/results/correction.txt) every score.

Misses partly cancel. Over random ACETADA meals the typical miss is 15 percent for one meal, 9 percent for a day of three and 4 percent for a week. On the harder photos a week still comes out 18 percent off, because a steady undercount doesn't cancel. That is what the weekly goal is for.

### The overhead test

This test uses the overhead photos of the Nutrition5k test split: 507 dishes, each built on a scale one ingredient at a time, with nutrition from the USDA Food and Nutrient Database. Each photo goes through the app's resize, prompt and checks, and the estimate is compared with the weighed truth. No estimate is trained or tuned on these dishes. (The likely range is fitted to these results, and checked on dishes left out of the fit.) Nutrition5k is public, though, so a model may have seen some of its photos during its own training.

The report gives mean absolute error (MAE) for calories, mass and each macro, MAE as a percent of the mean true value (the measure in Table 3 of the Nutrition5k paper), the share of dishes within 20 percent, signed bias by dish size, the biggest misses, cost per photo and response time. For reference, the paper's models, which were trained on Nutrition5k's own training dishes, reach a calorie MAE of 70.6 kcal (26.1 percent of the mean) from a single photo and 47.6 kcal (18.8 percent) with a depth camera. Always guessing the mean scores 150.8 kcal (60.2 percent).

#### Results (December 17, 2026)

Six vision models through OpenRouter on December 17 ($2.71 in all), and Claude Opus 5.5 on 100 of the dishes on December 18 ($1.44). Every model ran at effort medium, or the nearest level it accepts. Full tables, results by dish size and each model's biggest misses: [eval/RESULTS.md](eval/RESULTS.md). Same-dish comparisons: [eval/results/extras/compare.txt](eval/results/extras/compare.txt).

| Model | Dishes | Calorie error | % of mean (95% CI) | Within 20% | Bias | Cost per photo | Median time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Gemini 3.1 Flash Lite (default)** | 507 | 81.2 kcal | 31.8% (29.4 to 34.3) | 35% | -1.6% | $0.0015 | 2.6 s |
| Gemini 3.8 Flash | 100 | 76.0 kcal | 27.8% (24.0 to 31.6) | 38% | -14.9% | $0.0049 | 9.2 s |
| Qwen3.8 Flash | 485 of 507 | 82.0 kcal | 32.7% (30.5 to 35.1) | 34% | -9.6% | $0.0010 | 21.5 s |
| GPT-6 Luna | 507 | 88.7 kcal | 34.7% (31.8 to 37.7) | 34% | +3.8% | $0.0004 | 4.4 s |
| Mistral 5 Flash (effort high) | 507 | 103.4 kcal | 40.5% (36.8 to 44.2) | 33% | +22.3% | $0.0010 | 9.6 s |
| Claude Haiku 5.5 | 507 | 120.8 kcal | 47.3% (43.5 to 51.3) | 25% | +29.5% | $0.0006 | 4.5 s |
| Claude Opus 5.5 | 100 | 103.9 kcal | 37.9% | 27% | +16.8% | $0.0144 | 5.8 s |
| Paper: one photo, trained on Nutrition5k | test split | 70.6 kcal | 26.1% | | | | |
| Paper: photo and depth camera, trained on Nutrition5k | test split | 47.6 kcal | 18.8% | | | | |
| Always guess the training mean | 507 | 176.3 kcal | 64.4% | | | | |

What the numbers show:

- **Gemini 3.1 Flash Lite is the default.** It is the most accurate of the full runs, has almost no overall bias and answers fastest. Gemini 3.8 Flash scores better on its 100 dishes, but on the 93 dishes every model answered the gap is 28.4 against 30.3 percent, at three times the cost and three and a half times the wait.
- **Qwen3.8 Flash ties Flash Lite on accuracy but isn't reliable enough.** It failed 22 of 507 photos (15 answers that broke the schema, 6 timeouts, 1 cut off) and took 21.5 seconds a photo.
- **Claude Haiku 5.5 and Mistral 5 Flash overestimate, most on small plates.** Under 150 kcal, Haiku comes out 75 percent high and Mistral 59 percent.
- **Flash Lite pulls toward a typical plate.** It is 21 percent high on dishes under 150 kcal and 17 percent low on dishes over 400 kcal.
- **Oil is the shared weak spot.** For five of the six models the biggest miss was the same salad: 902 kcal, 45 g of it olive oil, estimated at 211 to 398 kcal. The models guessed 15 g of oil at most, and three guessed none.
- **A bigger model is not the fix.** Claude Opus 5.5 ran on the same 100 dishes as Gemini 3.8 Flash and scored 37.9 percent, against 29.6 for Flash Lite on those dishes, at ten times the cost.
- **Training still wins.** The paper's models learned from Nutrition5k's own training dishes; nothing here was trained or tuned on them. The paper's single-photo model was tested on frames from side-angle videos, so it is a reference point, not a head-to-head.

### Why estimates miss, and what helps

The full write-up is [eval/ACCURACY.md](eval/ACCURACY.md). In short:

- **Hit and miss.** With the default model, 18 percent of dishes land within 10 percent of the truth, 35 percent within 20 percent, and 23 percent are off by more than half.
- **Which way.** Half the estimates are too low and half too high, but not at random. Dishes under 150 kcal come out 21 percent high, and dishes of 700 kcal and over 29 percent low (23 of 24 too low). Dishes with 10 g or more of oil, butter or dressing come out 23 percent low.
- **Other apps.** In an NIH test of MyFitnessPal, Lose It!, Cal AI and Appediet on 102 weighed meals, all four underestimated by about 250 to 345 kcal, roughly a third ([press release](https://www.eurekalert.org/news-releases/1136415), not yet peer reviewed). Cal AI's own FAQ says it is "about 80% accurate", with no method published.
- **Why.** The truth is weighed grams times a food table, and a photo shows area, not weight. Flash Lite's weights are off by 27 percent and its calories per gram by 22 percent; fixing either alone still leaves about 26 percent. Only weighing every ingredient reproduces the labels (0.3 percent), so 1 percent is out of reach from a photo.
- **A food table doesn't fix it.** Several open-source calorie apps take only the food's name and weight from the model and look the calories up. With the dataset's own USDA table, which is the best case, that moved the error from 31.8 to 31.2 percent, too little to tell from chance.
- **What helps.** Four more runs on all 507 dishes ($3.33) tested what the person could add:

| The person | Error (% of mean) | Dishes within 20% | How it was measured |
| --- | ---: | ---: | --- |
| Takes a photo | 31.8% | 35% | Run |
| Also says how much oil or butter went in | 29.7% | 36% | Run |
| Also weighs the food, and the model is told | 26.4% | 56% | Run |
| Also weighs the food, and the app scales both models' answers to it | 23.0% | 58% | Computed from saved answers |
| Weighs the food and lists the main ingredients | 12.9% | 78% | Computed from saved answers |
| Weighs every ingredient | 0.3% | 99% | How the labels were made |

Weighing the food was the biggest single gain, so the estimate screen has a check for it. Scaling the portions in the app beat telling the model the weight, and it costs nothing.

- **From the photo alone.** Ideas were tried on 150 training dishes first, then the ones that helped ran once on the test dishes. Asking the same model three times and a stricter step-by-step prompt barely moved the error. A second model did:

| Photo only | Dishes | Error (% of mean) | Within 20% | Gain (95% CI) |
| --- | ---: | ---: | ---: | ---: |
| Gemini 3.1 Flash Lite alone | 507 | 31.8% | 35% | |
| **Flash Lite blended with Qwen3.8 Flash (the app now)** | 507 | **29.6%** | 37% | -2.2 points (-3.9 to -0.5) |
| Three weighed meals from the same kitchen shown with the photo, grams only | 506 | 27.2% | 47% | -4.6 points (-6.9 to -2.3) |

The app shows Flash Lite's estimate at once, asks Qwen3.8 Flash for its total in the background, and moves every portion to the geometric mean of the two. The reference-meal test drew on about 4,000 weighed dishes from the same cafeteria, so it is an upper bound for what a person's own few weighed meals could do. Details, and a leak the first reference run had: [eval/ACCURACY.md](eval/ACCURACY.md#photo-only-what-else-helps).

Run it yourself:

```sh
npm run eval:download                               # 507 photos and labels, about 200 MB
npm run eval:run -- --model claude-opus-5-5         # Message Batches API, half price
npm run eval:run -- --model claude-haiku-5-5 --mode live --limit 50   # live, with response times
npm run eval:run -- --model google/gemini-3.1-flash-lite             # any OpenRouter vision model
npm run eval:report                                 # writes eval/RESULTS.md
npm run eval:improve -- --mode told-weight          # one experiment: table, told-fats, told-weight or told-ingredients
npm run eval:accuracy                               # the tables in eval/ACCURACY.md, from the saved results, no model calls
npm run eval:range                                  # the likely range and how often it holds, no model calls
npm run eval:lookup                                 # calories from a food table instead of the model, no model calls
npm run eval:goal                                   # simulated dieters on a formula goal and on a weekly one, no model calls
npx tsx eval/phone.ts --set nvr                     # phone photos; the file's header says where to get each set
npx tsx eval/correction-data.ts && python eval/correction.py   # what a learned correction does, no model calls
```

The per-dish results of every run above are saved in [`eval/results`](eval/results), so the tables can be checked without spending anything. The one exception is ACETADA: its printed scores are there, its per-photo answers are not.

Model ids with a slash run through OpenRouter and need `OPENROUTER_API_KEY`; Claude ids use `ANTHROPIC_API_KEY` when it is set and OpenRouter otherwise. For OpenRouter models the test reads the public model list first, refuses models that can't take a photo or return structured output, and sends the nearest effort level the model accepts. Cost per photo is what OpenRouter reports for each request.

The **Accuracy test** workflow in GitHub Actions does the same for several models at once and uploads the results. It needs an `OPENROUTER_API_KEY` or `ANTHROPIC_API_KEY` repository secret.

## Run it

```sh
npm install
npm test                       # unit tests
npm run typecheck
npm run build:web              # static web app in dist/
npm run serve -- --fake        # app and API on http://localhost:8787 with canned answers, no key needed
OPENROUTER_API_KEY=... npm run serve   # the same with the default model
ANTHROPIC_API_KEY=... ANALYZE_MODEL=claude-haiku-5-5 npm run serve   # a Claude model through the Claude API
npm start                      # Expo dev server for iOS and Android
```

On a phone, the app calls the API at `EXPO_PUBLIC_API_URL` (or `extra.apiUrl` in `app.json`). On the web it calls its own origin.

## Deploy

Import the repository into Vercel. [`vercel.json`](vercel.json) sets the build, the output folder, the function time limit and security headers. Settings:

| Variable | Default | Purpose |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | none | Needed for the default model and any OpenRouter model. Without a usable key the API answers 503 and the app says analysis is off. |
| `ANTHROPIC_API_KEY` | none | Optional. With it, Claude ids in `ANALYZE_MODEL` go straight to the Claude API. |
| `ANALYZE_MODEL` | `google/gemini-3.1-flash-lite` | Model for estimates: any OpenRouter id, or a Claude id such as `claude-haiku-5-5`. Claude ids use the Claude API when `ANTHROPIC_API_KEY` is set and OpenRouter otherwise. |
| `ANALYZE_EFFORT` | `medium` for the default model and Claude, the model's own default otherwise | `low`, `medium`, `high`, `xhigh` or `max`. For another model, use the effort its row in the results was measured at. |
| `ANALYZE_CHECK_MODEL` | `qwen/qwen3.8-flash` | Second model that checks each photo's total; the app blends the two. Same id rules as `ANALYZE_MODEL`. Set to `off` to skip the check. |
| `ANALYZE_CHECK_EFFORT` | `low` for the default check model | Effort for the check model. |
| `ANALYZE_PER_VISITOR` | `10` | Meals per visitor per 10 minutes. Checks have their own limit of the same size. |
| `ANALYZE_DAILY_LIMIT` | `300` | Meals per server instance per day, and the same again for checks. |
| `ANALYZE_ENABLED` | on | Set to `0` to switch analysis off. |
| `ALLOWED_ORIGINS` | `http://localhost:8081` | Other origins allowed to call the API from a browser. |

## Layout

```
api/analyze.ts        Vercel function: POST /api/analyze
src/app/              screens (Expo Router)
src/components/       day summary, meal editor, profile form, shared UI
src/core/             nutrition math, targets, exercise, ranges, barcodes, weigh-ins, backups, the model request and its checks
src/server/           request handling, rate limits, the calls to the Claude API and OpenRouter
src/lib/              storage, API client, Open Food Facts client, image resizing, files
eval/                 test runners for overhead and phone photos, experiments, the learned correction, reports and saved results
test/                 unit tests
```

Built with Expo SDK 58, React Native, TypeScript, zod, OpenRouter and the Anthropic TypeScript SDK.

## Data

Nutrition5k: Thames, Q., Karpur, A., Norris, W., Xia, F., Panait, L., Weyand, T. and Sim, J. "Nutrition5k: Towards Automatic Nutritional Understanding of Generic Food." CVPR 2021. [doi:10.1109/CVPR46437.2021.00879](https://doi.org/10.1109/CVPR46437.2021.00879). The dataset is released under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); the three sample photos in `assets/samples/` come from its test split.

Phone photos, used for testing and for the phone correction. No photo from these sets is in this repository, and each has its own terms:

- ACETADA: Coburn, B. et al., 2025. [arXiv:2507.07048](https://arxiv.org/abs/2507.07048). CC BY-NC 4.0.
- NutritionVerse-Real: Tai, C. et al., 2023. CC BY-NC-SA 4.0.
- Food Portion Benchmark: Sanatbyek, A. et al., 2025. CC BY-NC 4.0.
- ECUSTFD: Liang, Y. and Li, J., 2017.

The first three allow non-commercial use only. The app's phone factor and phone range were learned from two of them, so a commercial product should learn its own.

Packaged food: [Open Food Facts](https://world.openfoodfacts.org), made available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Volunteers type the entries in, so check anything that looks off against the label. The app looks products up one at a time and ships none of the data, apart from two trimmed entries in the unit tests.

MET values: Herrmann, S. D. et al. "2024 Adult Compendium of Physical Activities." [pacompendium.com](https://pacompendium.com).

## License

[Apache 2.0](LICENSE)

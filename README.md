# Calorie AI

Take a photo of a meal, or describe it, and get calories, protein, carbs and fat for each food on the plate. Every food comes back with an estimated weight in grams, so you can fix a portion and the totals update without asking the model again.

How close the estimates are is measured, not assumed: the same code that serves the app runs on 507 weighed dishes from the Nutrition5k dataset. See [Accuracy](#accuracy).

![Today, an estimate from a photo, its foods, history and dark mode](docs/screens.webp)

## What it does

- **Photo or text in.** Take a photo, pick one from your library, or type "two eggs, toast with butter, black coffee". You can add what the photo can't show, such as "cooked in olive oil".
- **Foods with grams out.** Each food has a weight, nutrition per 100 g and a confidence level. Change the grams with the minus and plus buttons or type a number. Remove a food or add one the photo missed.
- **A daily target.** Resting energy from the Mifflin-St Jeor equation, an activity factor and a goal (lose, maintain or gain) give a calorie target and protein, carb and fat targets. You can set your own number instead.
- **Exercise.** 23 activities with MET values from the 2024 Adult Compendium of Physical Activities. Only the energy above resting counts, (MET − 1) × kg × hours, because the daily target already includes resting burn.
- **History.** Seven and 30 day charts against your goal.
- **No account.** The log stays on your device. Photos go to the server only to be analyzed and are not stored.

## How an estimate is made

1. The app shrinks the photo to 1024 px on the long edge and sends it as a JPEG.
2. [`api/analyze.ts`](api/analyze.ts) checks the request (origin, size, a limit per visitor and a daily limit) and sends the photo to the model with a prompt about portion size: plate and utensil scale, depth, piece counts, and oil, butter and sauces listed as foods of their own. The model is a setting: a Claude model through the Claude API, or any vision model on [OpenRouter](https://openrouter.ai) (Gemini, GPT, Qwen, Mistral and others) through [`src/server/openrouter.ts`](src/server/openrouter.ts).
3. Structured outputs hold the answer to a JSON schema built from the same zod schema the server validates with: foods, grams, nutrition per 100 g, confidence. On OpenRouter the request asks for the same strict schema and is only routed to providers that support it.
4. [`checkAnalysis`](src/core/analysis.ts) catches impossible answers. It caps grams and calories per 100 g, scales down macros that add up to more than 100 g per 100 g, and replaces calories that disagree with 4 × protein + 4 × carbs + 9 × fat by more than 30 percent. Each fix comes back as a warning the app shows.
5. The app multiplies grams by the per-100 g values, so editing a portion rescales on the device.

Refusals, cut-off answers and malformed output each get their own error. The server logs one line per request with the model, time and token counts, and never logs the photo or the visitor's address.

## Accuracy

The test uses the overhead photos of the Nutrition5k test split: 507 dishes, each built on a scale one ingredient at a time, with nutrition from the USDA Food and Nutrient Database. Each photo goes through the app's resize, prompt and checks, and the estimate is compared with the weighed truth. The model never saw these dishes or their labels.

The report gives mean absolute error (MAE) for calories, mass and each macro, MAE as a percent of the mean true value (the measure in Table 3 of the Nutrition5k paper), the share of dishes within 20 percent, signed bias by dish size, the biggest misses, cost per photo and response time. For reference, the paper's models, which were trained on Nutrition5k's own training dishes, reach a calorie MAE of 70.6 kcal (26.1 percent of the mean) from a single photo and 47.6 kcal (18.8 percent) with a depth camera. Always guessing the mean scores 150.8 kcal (60.2 percent).

Results: [eval/RESULTS.md](eval/RESULTS.md).

Run it yourself:

```sh
npm run eval:download                               # 507 photos and labels, about 200 MB
npm run eval:run -- --model claude-opus-5-5         # Message Batches API, half price
npm run eval:run -- --model claude-haiku-5-5 --mode live --limit 50   # live, with response times
npm run eval:run -- --model google/gemini-3.1-flash-lite             # any OpenRouter vision model
npm run eval:report                                 # writes eval/RESULTS.md
```

Model ids with a slash run through OpenRouter and need `OPENROUTER_API_KEY`; Claude ids use `ANTHROPIC_API_KEY` when it is set and OpenRouter otherwise. For OpenRouter models the test reads the public model list first, refuses models that can't take a photo or return structured output, and sends the nearest effort level the model accepts. Cost per photo is what OpenRouter reports for each request.

The **Accuracy test** workflow in GitHub Actions does the same for several models at once and uploads the results. It needs an `OPENROUTER_API_KEY` or `ANTHROPIC_API_KEY` repository secret.

## Run it

```sh
npm install
npm test                       # unit tests
npm run typecheck
npm run build:web              # static web app in dist/
npm run serve -- --fake        # app and API on http://localhost:8787 with canned answers, no key needed
ANTHROPIC_API_KEY=... npm run serve    # the same with a real model
OPENROUTER_API_KEY=... ANALYZE_MODEL=google/gemini-3.1-flash-lite npm run serve
npm start                      # Expo dev server for iOS and Android
```

On a phone, the app calls the API at `EXPO_PUBLIC_API_URL` (or `extra.apiUrl` in `app.json`). On the web it calls its own origin.

## Deploy

Import the repository into Vercel. [`vercel.json`](vercel.json) sets the build, the output folder, the function time limit and security headers. Settings:

| Variable | Default | Purpose |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` or `OPENROUTER_API_KEY` | none | One is required. Without a key the API answers 503 and the app says analysis is off. |
| `ANALYZE_MODEL` | `claude-opus-5-5` | Model for estimates: a Claude id such as `claude-haiku-5-5`, or any OpenRouter id such as `google/gemini-3.1-flash-lite`. Claude ids use the Claude API when `ANTHROPIC_API_KEY` is set and OpenRouter otherwise. |
| `ANALYZE_EFFORT` | `medium` for Claude, the model's own default otherwise | `low`, `medium`, `high`, `xhigh` or `max`. |
| `ANALYZE_PER_VISITOR` | `10` | Meals per visitor per 10 minutes. |
| `ANALYZE_DAILY_LIMIT` | `300` | Meals per server instance per day. |
| `ANALYZE_ENABLED` | on | Set to `0` to switch analysis off. |
| `ALLOWED_ORIGINS` | `http://localhost:8081` | Other origins allowed to call the API from a browser. |

## Layout

```
api/analyze.ts        Vercel function: POST /api/analyze
src/app/              screens (Expo Router)
src/components/       day summary, meal editor, profile form, shared UI
src/core/             nutrition math, targets, exercise, the model request and its checks
src/server/           request handling, rate limits, the calls to the Claude API and OpenRouter
src/lib/              storage, API client, image resizing
eval/                 Nutrition5k download, test runner, metrics, report
test/                 unit tests
```

Built with Expo SDK 58, React Native, TypeScript, the Anthropic TypeScript SDK and zod.

## Data

Nutrition5k: Thames, Q., Karpur, A., Norris, W., Xia, F., Panait, L., Weyand, T. and Sim, J. "Nutrition5k: Towards Automatic Nutritional Understanding of Generic Food." CVPR 2021. [doi:10.1109/CVPR46437.2021.00879](https://doi.org/10.1109/CVPR46437.2021.00879). The dataset is released under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); the three sample photos in `assets/samples/` come from its test split.

MET values: Herrmann, S. D. et al. "2024 Adult Compendium of Physical Activities." [pacompendium.com](https://pacompendium.com).

## License

[Apache 2.0](LICENSE)

# Calories from a food table instead of the model

Gemini 3.1 Flash Lite's foods and grams on 507 test dishes, with calories per gram from Nutrition5k's food table where the food's name matches. 95% intervals from 4,000 paired bootstrap resamples. Written by `npm run eval:lookup`.

| Calories per gram from | Foods matched | Share of calories | Error (% of mean) | Change (95% CI) |
| --- | ---: | ---: | ---: | ---: |
| The model's own calories per gram | | | 31.8% | |
| Table, where the name matches exactly | 189 of 1436 | 14% | 31.2% | -0.5 points (-1.1 to +0.0) |
| Table, where the name matches exactly or closely | 571 of 1436 | 41% | 31.3% | -0.5 points (-1.4 to +0.5) |

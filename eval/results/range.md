# Likely range

True calories over estimated calories, 10th to 90th percentile (80% of dishes), with a knot at the median estimate of each size band. Held-out coverage: 10 folds of whole photo sessions, 50 random splits. Written by `npm run eval:range`.

## Photo only (506 dishes, 103 sessions)

| Estimates | Knot | Low | High | Dishes | Held-out coverage |
| --- | ---: | ---: | ---: | ---: | ---: |
| Under 150 kcal | 65 kcal | ×0.42 | ×2.29 | 193 | 75.2% |
| 150 to 400 | 270 kcal | ×0.65 | ×1.63 | 199 | 81.9% |
| 400 and over | 513 kcal | ×0.55 | ×1.42 | 114 | 77.8% |
| All | | | | 506 | 78.4% |

Average miss of these estimates: 31.8% of the mean, with 34.7% of dishes of 20 kcal and over within 20%.

## Photo and food weight (506 dishes, 103 sessions)

| Estimates | Knot | Low | High | Dishes | Held-out coverage |
| --- | ---: | ---: | ---: | ---: | ---: |
| Under 150 kcal | 56 kcal | ×0.64 | ×2.12 | 201 | 78.1% |
| 150 to 400 | 263 kcal | ×0.75 | ×1.46 | 192 | 81.2% |
| 400 and over | 547 kcal | ×0.57 | ×1.18 | 113 | 78.2% |
| All | | | | 506 | 79.3% |

Average miss of these estimates: 23.0% of the mean, with 57.9% of dishes of 20 kcal and over within 20%.

The photo-only range around the blend of Flash Lite and Qwen3.8 Flash (default effort) holds 81.4% of the 484 dishes both answered. How far apart the two models are says little about how wrong their blend is: rank correlation 0.15.

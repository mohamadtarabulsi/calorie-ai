# Accuracy on Nutrition5k

The app's photo analysis, run on the overhead photos of the Nutrition5k test split (507 dishes, each weighed ingredient by ingredient). Each photo goes through the same resize, prompt and checks as the app. Nothing is trained or tuned on these dishes: this is zero-shot. MAE is the mean absolute error; "% of mean" divides it by the mean true value, as Table 3 of the Nutrition5k paper does, so the rows can be compared.

## Calories and mass

| Run | Dishes | Calorie MAE | % of mean (95% CI) | Median error per dish | Within 20% | Bias | Mass MAE | Cost per photo | Median time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| google/gemini-3.8-flash, effort medium | 100 | 76.0 kcal | 27.8% (24.0 to 31.6) | 25.0% | 38% | -14.9% | 52.8 g (24.8%) | $0.0049 | 9.2 s |
| google/gemini-3.1-flash-lite, effort medium | 507 | 81.2 kcal | 31.8% (29.4 to 34.3) | 28.1% | 35% | -1.6% | 53.6 g (27.0%) | $0.0015 | 2.6 s |
| qwen/qwen3.8-flash, effort default | 485 | 82.0 kcal | 32.7% (30.5 to 35.1) | 30.1% | 34% | -9.6% | 60.1 g (31.0%) | $0.0010 | 21.5 s |
| openai/gpt-6-luna, effort medium | 507 | 88.7 kcal | 34.7% (31.8 to 37.7) | 29.6% | 34% | +3.8% | 62.4 g (31.4%) | $0.0004 | 4.4 s |
| anthropic/claude-opus-5.5, effort medium | 100 | 103.9 kcal | 37.9% (32.3 to 44.6) | 37.0% | 27% | +16.8% | 72.4 g (34.0%) | $0.014 | 5.8 s |
| mistralai/mistral-5-flash, effort high | 507 | 103.4 kcal | 40.5% (36.8 to 44.2) | 33.1% | 33% | +22.3% | 78.6 g (39.6%) | $0.0010 | 9.6 s |
| anthropic/claude-haiku-5.5, effort medium | 507 | 120.8 kcal | 47.3% (43.5 to 51.3) | 45.2% | 25% | +29.5% | 98.3 g (49.5%) | $0.0006 | 4.5 s |
| Paper: guess the mean | test split | 150.8 kcal | 60.2% | | | | 124.6 g (58.5%) | | |
| Paper: 2D direct prediction (trained on Nutrition5k) | test split | 70.6 kcal | 26.1% | | | | 40.4 g (18.8%) | | |
| Paper: RGB + depth (trained on Nutrition5k) | test split | 47.6 kcal | 18.8% | | | | 40.7 g (18.9%) | | |

## Macronutrients (MAE in grams, % of mean)

| Run | Fat | Carbs | Protein |
| --- | ---: | ---: | ---: |
| google/gemini-3.8-flash, effort medium | 5.4 g (40.0%) | 6.2 g (29.9%) | 5.7 g (29.9%) |
| google/gemini-3.1-flash-lite, effort medium | 6.5 g (51.0%) | 6.7 g (34.2%) | 5.8 g (33.5%) |
| qwen/qwen3.8-flash, effort default | 6.4 g (51.3%) | 7.8 g (40.3%) | 6.4 g (37.6%) |
| openai/gpt-6-luna, effort medium | 6.4 g (50.2%) | 9.6 g (49.0%) | 7.8 g (44.3%) |
| anthropic/claude-opus-5.5, effort medium | 6.2 g (45.9%) | 8.8 g (42.2%) | 7.0 g (36.4%) |
| mistralai/mistral-5-flash, effort high | 6.9 g (54.2%) | 11.2 g (56.9%) | 8.1 g (46.2%) |
| anthropic/claude-haiku-5.5, effort medium | 7.6 g (59.2%) | 12.6 g (64.1%) | 8.6 g (48.9%) |
| Paper: guess the mean | 8.2 g (67.6%) | 12.5 g (62.1%) | 10.5 g (62.1%) |
| Paper: 2D direct prediction (trained on Nutrition5k) | 5.0 g (34.2%) | 6.1 g (31.9%) | 5.5 g (29.5%) |
| Paper: RGB + depth (trained on Nutrition5k) | 2.27 g (18.1%) | 4.6 g (23.8%) | 3.7 g (20.9%) |

## By dish size

Signed error shows whether estimates drift toward a "typical" plate: too high for small dishes, too low for big ones.

| Run | Dish size | Dishes | Mean true | Mean estimate | MAE % | Bias |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| google/gemini-3.8-flash | Under 150 calories | 38 | 62 | 60 | 36.5% | -4.1% |
| google/gemini-3.8-flash | 150 to 400 calories | 36 | 285 | 272 | 23.8% | -4.6% |
| google/gemini-3.8-flash | Over 400 calories | 26 | 567 | 432 | 29.2% | -23.8% |
| google/gemini-3.1-flash-lite | Under 150 calories | 205 | 65 | 78 | 53.5% | +20.7% |
| google/gemini-3.1-flash-lite | 150 to 400 calories | 191 | 276 | 308 | 32.9% | +11.7% |
| google/gemini-3.1-flash-lite | Over 400 calories | 111 | 573 | 475 | 26.3% | -17.2% |
| qwen/qwen3.8-flash | Under 150 calories | 202 | 64 | 67 | 48.2% | +4.4% |
| qwen/qwen3.8-flash | 150 to 400 calories | 183 | 274 | 279 | 30.5% | +1.8% |
| qwen/qwen3.8-flash | Over 400 calories | 100 | 584 | 452 | 31.2% | -22.6% |
| openai/gpt-6-luna | Under 150 calories | 205 | 65 | 78 | 55.2% | +20.8% |
| openai/gpt-6-luna | 150 to 400 calories | 191 | 276 | 316 | 34.8% | +14.7% |
| openai/gpt-6-luna | Over 400 calories | 111 | 573 | 522 | 30.4% | -8.8% |
| anthropic/claude-opus-5.5 | Under 150 calories | 38 | 62 | 94 | 72.0% | +50.7% |
| anthropic/claude-opus-5.5 | 150 to 400 calories | 36 | 285 | 358 | 34.8% | +25.4% |
| anthropic/claude-opus-5.5 | Over 400 calories | 26 | 567 | 597 | 34.7% | +5.3% |
| mistralai/mistral-5-flash | Under 150 calories | 205 | 65 | 102 | 72.9% | +58.8% |
| mistralai/mistral-5-flash | 150 to 400 calories | 191 | 276 | 372 | 46.5% | +34.9% |
| mistralai/mistral-5-flash | Over 400 calories | 111 | 573 | 597 | 28.7% | +4.2% |
| anthropic/claude-haiku-5.5 | Under 150 calories | 205 | 65 | 113 | 88.0% | +75.4% |
| anthropic/claude-haiku-5.5 | 150 to 400 calories | 191 | 276 | 400 | 54.2% | +45.2% |
| anthropic/claude-haiku-5.5 | Over 400 calories | 111 | 573 | 613 | 33.1% | +7.0% |

## Biggest misses

### google/gemini-3.8-flash, effort medium

| Dish | True | Estimate | Weighed | Estimated |
| --- | ---: | ---: | --- | --- |
| dish_1568305257 | 837 kcal, 420 g | 397 kcal, 225 g | turkey bacon 82 g, salt 0 g, bell peppers 15 g, mustard 1 g, olive oil 12 g, cucumbers 15 g | scrambled eggs 130 g, turkey bacon, cooked 45 g, sauteed spinach and carrots 50 g |
| dish_1562172643 | 734 kcal, 457 g | 381 kcal, 210 g | egg whites 290 g, roasted potatoes 80 g, bacon 87 g | scrambled egg whites 110 g, crispy cooked bacon 35 g, home fries potatoes 60 g, cooking oil 5 g |
| dish_1566328805 | 928 kcal, 488 g | 648 kcal, 405 g | cherry tomatoes 36 g, pizza 233 g, chicken 167 g, pineapple 52 g | Hawaiian pizza squares 170 g, diced cooked chicken breast 110 g, fresh pineapple chunks 60 g, cherry tomatoes 65 g |
| dish_1565898230 | 780 kcal, 500 g | 511 kcal, 372 g | garlic 3 g, bell peppers 3 g, beef 177 g, cherry tomatoes 8 g, brown rice 19 g, ginger 0 g | baked white fish fillet 110 g, stuffed beef roulade or sausage roll 100 g, cooked brown rice 50 g, sautéed green beans 70 g, mixed baby greens salad 35 g, olive oil dressing 7 g |
| dish_1566849987 | 563 kcal, 540 g | 301 kcal, 290 g | olives 67 g, carrot 86 g, chicken 252 g, cherry tomatoes 87 g, onions 48 g | diced cooked chicken breast 160 g, cherry tomatoes 70 g, shredded raw carrot 45 g, sliced red onion 15 g |

### google/gemini-3.1-flash-lite, effort medium

| Dish | True | Estimate | Weighed | Estimated |
| --- | ---: | ---: | --- | --- |
| dish_1565811139 | 902 kcal, 416 g | 398 kcal, 340 g | carrot 47 g, goat cheese 47 g, olive oil 45 g, broccoli 52 g, spinach (raw) 20 g, chicken 205 g | fresh baby spinach 60 g, steamed broccoli florets 80 g, shredded carrots 60 g, grilled chicken breast, cubed 100 g, crumbled feta cheese 30 g, olive oil dressing 10 g |
| dish_1558720236 | 888 kcal, 407 g | 411 kcal, 340 g | apple 143 g, carrot 74 g, cauliflower 57 g, almonds 133 g | steamed carrot slices 80 g, raw cauliflower florets 60 g, raw almonds 50 g, medium apple 150 g |
| dish_1563478751 | 950 kcal, 545 g | 509 kcal, 275 g | cream 10 g, mushroom 36 g, spinach (raw) 24 g, olive oil 2 g, pasta 191 g, beef 239 g | penne pasta, cooked 150 g, chicken breast, cooked 80 g, spinach, cooked 30 g, olive oil based sauce/sauté 15 g |
| dish_1560975628 | 348 kcal, 296 g | 775 kcal, 440 g | broccoli 13 g, hominy 5 g, olive oil 0 g, bell peppers 1 g, garlic 0 g, parsley 0 g | Caesar salad 120 g, Cheese pizza slice 80 g, Roasted chicken pieces 100 g, Steamed broccoli 60 g, Rice and vegetable stir fry 80 g |
| dish_1566414412 | 920 kcal, 658 g | 494 kcal, 350 g | shallots 1 g, olive oil 5 g, garlic 2 g, lemon juice 1 g, basil 1 g, cream 10 g | roasted potatoes 100 g, mixed green salad 50 g, creamy shredded chicken 120 g, couscous with vegetables 80 g |

### qwen/qwen3.8-flash, effort default

| Dish | True | Estimate | Weighed | Estimated |
| --- | ---: | ---: | --- | --- |
| dish_1565811139 | 902 kcal, 416 g | 351 kcal, 345 g | carrot 47 g, goat cheese 47 g, olive oil 45 g, broccoli 52 g, spinach (raw) 20 g, chicken 205 g | Spinach 120 g, Broccoli 100 g, Carrots 60 g, Feta cheese 50 g, Olive oil 15 g |
| dish_1558719994 | 769 kcal, 133 g | 232 kcal, 40 g | almonds 133 g | Almonds, roasted 40 g |
| dish_1558630207 | 671 kcal, 116 g | 203 kcal, 35 g | almonds 116 g | roasted almonds 35 g |
| dish_1558373159 | 1013 kcal, 334 g | 586 kcal, 290 g | sausage 73 g, deprecated 142 g, almonds 119 g | apple (raw) 160 g, smoked sausage 90 g, almonds (dry roasted) 40 g |
| dish_1558375886 | 1051 kcal, 277 g | 627 kcal, 235 g | almonds 119 g, sausage 92 g, grapes 66 g | sliced smoked sausage 130 g, red and green grapes 60 g, whole almonds 45 g |

### openai/gpt-6-luna, effort medium

| Dish | True | Estimate | Weighed | Estimated |
| --- | ---: | ---: | --- | --- |
| dish_1565811139 | 902 kcal, 416 g | 211 kcal, 255 g | carrot 47 g, goat cheese 47 g, olive oil 45 g, broccoli 52 g, spinach (raw) 20 g, chicken 205 g | raw spinach leaves 55 g, broccoli florets 100 g, raw shredded carrot 45 g, feta cheese crumbles 55 g |
| dish_1560975628 | 348 kcal, 296 g | 907 kcal, 545 g | broccoli 13 g, hominy 5 g, olive oil 0 g, bell peppers 1 g, garlic 0 g, parsley 0 g | lettuce salad with creamy dressing 140 g, cheese pizza squares 135 g, chicken pieces in tomato sauce 140 g, rice with mixed vegetables 85 g, cooked broccoli 45 g |
| dish_1561667238 | 269 kcal, 165 g | 712 kcal, 405 g | caesar salad 44 g, salt 1 g, sugar 9 g, garlic 3 g, soy sauce 5 g, bok choy 12 g | cooked white rice 145 g, roasted chicken thigh with skin 130 g, lettuce salad 80 g, creamy salad dressing 20 g, croutons 30 g |
| dish_1563389626 | 499 kcal, 360 g | 69 kcal, 205 g | salt 0 g, pepper 0 g, grilled chicken 194 g, carrot 95 g, olive oil 1 g, cherry tomatoes 70 g | shredded raw carrot 130 g, raw cabbage 35 g, raw tomato 25 g, raw cucumber 15 g |
| dish_1565123881 | 407 kcal, 515 g | 824 kcal, 505 g | caesar salad 314 g, olive oil 0 g, onions 2 g, cheese pizza 35 g, zucchini 46 g, spinach (cooked) 2 g | creamy potato and lettuce salad 230 g, thin-crust cheese pizza 75 g, roasted pork 90 g, roasted zucchini and potato with oil 110 g |

### anthropic/claude-opus-5.5, effort medium

| Dish | True | Estimate | Weighed | Estimated |
| --- | ---: | ---: | --- | --- |
| dish_1566851704 | 461 kcal, 348 g | 917 kcal, 480 g | quinoa 41 g, cabbage 5 g, pork 38 g, lemon juice 1 g, thyme 0 g, broccoli 25 g | Caesar salad with dressing, croutons and parmesan 150 g, cheese pizza slice (square) 110 g, roasted seasoned chicken thigh pieces 150 g, steamed broccoli 70 g |
| dish_1562963325 | 760 kcal, 379 g | 1212 kcal, 620 g | sugar 14 g, garlic 5 g, pepper 0 g, white rice 19 g, bok choy 19 g, pork 133 g | steamed white rice 180 g, orange/sweet and sour fried chicken 110 g, creamy Caesar-style salad with dressing 90 g, creamy pasta coleslaw salad 70 g, cheese flatbread pizza 170 g |
| dish_1565117463 | 435 kcal, 248 g | 884 kcal, 413 g | caesar salad 101 g, cheese pizza 147 g | cheese pizza slices 240 g, romaine lettuce 130 g, Caesar dressing 35 g, grated parmesan 8 g |
| dish_1566851584 | 286 kcal, 222 g | 620 kcal, 293 g | caesar salad 137 g, cheese pizza 85 g | cheese pizza slice (square/Sicilian style) 130 g, romaine lettuce 110 g, Caesar dressing 30 g, croutons 15 g, shaved parmesan cheese 8 g |
| dish_1565811091 | 504 kcal, 371 g | 173 kcal, 215 g | broccoli 52 g, spinach (raw) 20 g, carrot 47 g, chicken 205 g, goat cheese 47 g | raw baby spinach 60 g, broccoli florets (raw or steamed) 70 g, shredded raw carrot 40 g, crumbled feta cheese 45 g |

### mistralai/mistral-5-flash, effort high

| Dish | True | Estimate | Weighed | Estimated |
| --- | ---: | ---: | --- | --- |
| dish_1565811139 | 902 kcal, 416 g | 222 kcal, 300 g | carrot 47 g, goat cheese 47 g, olive oil 45 g, broccoli 52 g, spinach (raw) 20 g, chicken 205 g | raw baby spinach 120 g, raw broccoli florets 95 g, raw shredded carrots 35 g, crumbled feta cheese 50 g |
| dish_1565123881 | 407 kcal, 515 g | 1016 kcal, 578 g | caesar salad 314 g, olive oil 0 g, onions 2 g, cheese pizza 35 g, zucchini 46 g, spinach (cooked) 2 g | chopped lettuce with croutons 200 g, creamy salad dressing 50 g, cheese and tomato pizza 85 g, sliced roast beef 90 g, cooked potato wedges 100 g, charred grilled zucchini 45 g |
| dish_1566328776 | 902 kcal, 436 g | 1507 kcal, 700 g | chicken 167 g, cherry tomatoes 36 g, pizza 233 g | ham, pineapple and onion pizza 450 g, grilled chicken breast chunks 180 g, raw cherry tomatoes 70 g |
| dish_1563984199 | 323 kcal, 670 g | 882 kcal, 280 g | egg whites 472 g, cantaloupe 136 g, pineapple 62 g | crumbled feta cheese 140 g, sliced whole-milk mozzarella 50 g, cheddar-style cheese chunks 90 g |
| dish_1566851677 | 355 kcal, 296 g | 854 kcal, 505 g | quinoa 41 g, broccoli 25 g, salt 0 g, arugula 4 g, parsley 1 g, lemon juice 0 g | cheese pizza slice 180 g, grilled chicken breast strips 90 g, steamed broccoli florets 75 g, salad greens with croutons 135 g, Caesar dressing 25 g |

### anthropic/claude-haiku-5.5, effort medium

| Dish | True | Estimate | Weighed | Estimated |
| --- | ---: | ---: | --- | --- |
| dish_1565811139 | 902 kcal, 416 g | 291 kcal, 325 g | carrot 47 g, goat cheese 47 g, olive oil 45 g, broccoli 52 g, spinach (raw) 20 g, chicken 205 g | raw spinach leaves 80 g, raw shredded carrot 60 g, broccoli florets, raw 70 g, grilled chicken breast, cubed 80 g, crumbled feta cheese 35 g |
| dish_1563305513 | 606 kcal, 228 g | 1197 kcal, 450 g | cheese pizza 228 g | cheese pizza slices, baked 450 g |
| dish_1566851677 | 355 kcal, 296 g | 925 kcal, 530 g | quinoa 41 g, broccoli 25 g, salt 0 g, arugula 4 g, parsley 1 g, lemon juice 0 g | Caesar salad greens with dressing 130 g, croutons 25 g, shaved parmesan 15 g, steamed broccoli 90 g, grilled chicken breast 120 g, cheese pizza slice 150 g |
| dish_1560975628 | 348 kcal, 296 g | 897 kcal, 755 g | broccoli 13 g, hominy 5 g, olive oil 0 g, bell peppers 1 g, garlic 0 g, parsley 0 g | Caesar salad with dressing 150 g, baked lasagna with melted cheese 150 g, chicken in tomato sauce 140 g, steamed broccoli 110 g, beef and pepper stir-fry with broccoli 110 g, brown rice 60 g |
| dish_1560801883 | 512 kcal, 315 g | 1030 kcal, 615 g | arugula 2 g, chicken breast 44 g, cherry tomatoes 2 g, spinach (raw) 1 g, squash 41 g, wheat berry 4 g | pepperoni pizza slice 150 g, roasted potato chunks 80 g, roasted cauliflower florets 80 g, breaded chicken breast 100 g, roasted chicken thigh 60 g, roasted pork or chicken slices 90 g |

## Notes

- Nutrition5k is public, so a model may have seen some of its photos during its own training.
- Guessing the training set's mean (219 kcal, 191 g) on the same dishes gives a calorie MAE of 176.3 kcal (64.4%).
- "Median error per dish" and "Within 20%" leave out dishes under 20 kcal, where a percent error means little.
- Cost per photo is at live prices. Claude API runs are priced from the published price list (the Message Batches API bills half of that); OpenRouter runs use the cost OpenRouter reported for each request.
- The paper's models were trained on Nutrition5k's training dishes; its 2D model was trained and tested on frames from side-angle videos, its depth models on the overhead RealSense photos used here. The comparison is a reference point, not a head-to-head.
- google/gemini-3.1-flash-lite: no API errors; 1 photo judged "not food" and counted as 0 kcal.
- qwen/qwen3.8-flash: 15 bad_output, 6 TimeoutError, 1 truncated; 1 photo judged "not food" and counted as 0 kcal.
- openai/gpt-6-luna: no API errors; 1 photo judged "not food" and counted as 0 kcal.
- mistralai/mistral-5-flash: no API errors; 1 photo judged "not food" and counted as 0 kcal.
- anthropic/claude-haiku-5.5: no API errors; 1 photo judged "not food" and counted as 0 kcal.

Source: Thames, Q. et al. "Nutrition5k: Towards Automatic Nutritional Understanding of Generic Food." CVPR 2021. https://doi.org/10.1109/CVPR46437.2021.00879. Dataset under CC BY 4.0.

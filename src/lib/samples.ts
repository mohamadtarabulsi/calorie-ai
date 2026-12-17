import type { Nutrients } from '@/core/types';

/**
 * Three dishes from the Nutrition5k test set (CC BY 4.0). Each was weighed ingredient by
 * ingredient, so the app can show the estimate next to the measured answer.
 */
export type Sample = {
  id: string;
  dishId: string;
  label: string;
  image: number;
  truth: Nutrients & { grams: number };
};

export const SAMPLES: readonly Sample[] = [
  {
    id: 'breakfast',
    dishId: 'dish_1561654392',
    label: 'Eggs, bacon and greens',
    image: require('../../assets/samples/breakfast.jpg'),
    truth: { kcal: 494, protein: 30.9, carbs: 13.6, fat: 35.1, grams: 282 },
  },
  {
    id: 'pizza',
    dishId: 'dish_1561578839',
    label: 'Pizza with salad',
    image: require('../../assets/samples/pizza.jpg'),
    truth: { kcal: 362, protein: 14.9, carbs: 43.4, fat: 14.8, grams: 214 },
  },
  {
    id: 'steak',
    dishId: 'dish_1563998323',
    label: 'Steak, chicken and cauliflower',
    image: require('../../assets/samples/steak.jpg'),
    truth: { kcal: 635, protein: 53, carbs: 35.3, fat: 32.5, grams: 574 },
  },
];

export function findSample(id: string | undefined): Sample | undefined {
  return SAMPLES.find((s) => s.id === id);
}

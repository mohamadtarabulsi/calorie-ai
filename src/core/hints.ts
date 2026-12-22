/** Grams a plate of food can plausibly weigh. Outside this range the weight is ignored. */
export const PLATE_GRAMS = { min: 10, max: 5000 } as const;

/** The sentence the accuracy test's plate-weight run sent (eval/improve.ts). The app scales portions itself. */
export function plateWeightHint(grams: number): string {
  return `The person weighed everything on the plate: ${Math.round(grams)} g in total.`;
}

/** Reads a weight: a whole number of grams in range, or undefined. */
export function parsePlateGrams(text: string): number | undefined {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return undefined;
  const g = Number(t);
  return g >= PLATE_GRAMS.min && g <= PLATE_GRAMS.max ? g : undefined;
}

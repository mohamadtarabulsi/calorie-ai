/** Grams a plate of food can plausibly weigh. Outside this range the weight is ignored. */
export const PLATE_GRAMS = { min: 10, max: 5000 } as const;

/**
 * The sentence sent when the person has weighed their food. It is the exact sentence the
 * accuracy test sent in its plate-weight run (eval/ACCURACY.md), so the app ships what was measured.
 */
export function plateWeightHint(grams: number): string {
  return `The person weighed everything on the plate: ${Math.round(grams)} g in total.`;
}

/** Reads the weight field: a whole number of grams in range, or undefined. */
export function parsePlateGrams(text: string): number | undefined {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return undefined;
  const g = Number(t);
  return g >= PLATE_GRAMS.min && g <= PLATE_GRAMS.max ? g : undefined;
}

/** What goes with the photo: the weight sentence first, then anything the person typed. */
export function composeHint(plateGrams: number | undefined, text: string): string | undefined {
  const parts = [plateGrams === undefined ? '' : plateWeightHint(plateGrams), text.trim()].filter(Boolean);
  return parts.length ? parts.join(' ') : undefined;
}

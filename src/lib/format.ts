export const kcal = (n: number) => Math.round(n).toLocaleString('en-US');

/** Grams: one decimal place under 10, whole grams above. */
export const grams = (n: number) => (n < 10 ? (Math.round(n * 10) / 10).toString() : Math.round(n).toLocaleString('en-US'));

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

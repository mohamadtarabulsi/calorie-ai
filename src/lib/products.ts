import { productUrl, readProduct, type ProductResult } from '@/core/barcode';

import { newId } from './ids';

export class ProductError extends Error {}

const TIMEOUT_MS = 12_000;

/**
 * Looks a barcode up in Open Food Facts. The request goes straight from the device, carries only
 * the code, and needs no key.
 */
export async function findProduct(code: string, signal?: AbortSignal): Promise<ProductResult | { kind: 'not-found' }> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);
  const cancel = () => timeout.abort();
  signal?.addEventListener('abort', cancel);
  try {
    const res = await fetch(productUrl(code), { signal: timeout.signal, headers: { Accept: 'application/json' } });
    if (res.status === 404) return { kind: 'not-found' };
    if (res.status === 429) throw new ProductError('Open Food Facts is asking us to slow down. Try again in a minute.');
    if (!res.ok) throw new ProductError('Open Food Facts is not answering right now. Try again, or describe the food instead.');
    return readProduct(await res.json(), newId);
  } catch (e) {
    if (e instanceof ProductError) throw e;
    throw new ProductError("Couldn't look that up. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

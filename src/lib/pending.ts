import type { FoodItem, MealSlot, MealSource } from '@/core/types';

import type { PreparedPhoto } from './image';

/**
 * Hands the chosen photo, description or known foods from the Add screen to the Review screen.
 * Photos are too large for a route parameter, so they wait here under a short id.
 * A photo is still being resized when the Review screen opens: `prepared` settles when it's ready.
 */
export type PendingInput =
  | { kind: 'photo'; previewUri: string; prepared: Promise<PreparedPhoto>; sampleId?: string }
  | { kind: 'text'; text: string }
  /** Foods whose nutrition is already known, from a barcode or an earlier meal. No model is asked. */
  | {
      kind: 'known';
      source: Extract<MealSource, 'barcode' | 'repeat'>;
      title: string;
      items: FoodItem[];
      slot?: MealSlot;
      thumbnail?: string;
      notes?: string;
    };

const pending = new Map<string, PendingInput>();
let counter = 0;

export function putPending(input: PendingInput): string {
  const id = `p${Date.now().toString(36)}${(counter++).toString(36)}`;
  pending.set(id, input);
  return id;
}

export function getPending(id: string): PendingInput | undefined {
  return pending.get(id);
}

export function dropPending(id: string) {
  pending.delete(id);
}

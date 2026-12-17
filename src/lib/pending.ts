import type { PreparedPhoto } from './image';

/**
 * Hands the chosen photo or description from the Add screen to the Review screen.
 * Photos are too large for a route parameter, so they wait here under a short id.
 * A photo is still being resized when the Review screen opens: `prepared` settles when it's ready.
 */
export type PendingInput =
  | { kind: 'photo'; previewUri: string; prepared: Promise<PreparedPhoto>; sampleId?: string }
  | { kind: 'text'; text: string };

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

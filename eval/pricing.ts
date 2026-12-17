/**
 * Claude API list prices in US dollars per million tokens, from
 * https://platform.claude.com/docs/en/about-claude/pricing (checked December 17, 2026).
 * Cache writes are the 5-minute rate. Haiku 5.5's input price is for prompts up to 100,000 tokens.
 * The Message Batches API bills half of these. Thinking tokens are billed as output.
 */
export type Price = { input: number; output: number; cacheRead: number; cacheWrite: number };

export const PRICES: Record<string, Price> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};

export const BATCH_DISCOUNT = 0.5;

export type TokenUsage = { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number };

/** Dollars for one request at the live (non-batch) price, or null for a model not in the table. */
export function requestCost(model: string, usage: TokenUsage): number | null {
  const p = PRICES[model];
  if (!p) return null;
  return (
    (usage.inputTokens * p.input +
      usage.outputTokens * p.output +
      usage.cacheReadTokens * p.cacheRead +
      usage.cacheWriteTokens * p.cacheWrite) /
    1_000_000
  );
}

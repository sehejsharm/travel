import "server-only";
import Anthropic from "@anthropic-ai/sdk";

/**
 * A failed call to Claude is normal (no key, a rate limit, an outage): the
 * caller falls back to what it has, so this only warns and never throws.
 */
export function logAnthropicFailure(label: string, error: unknown): void {
  if (error instanceof Anthropic.AuthenticationError) {
    console.warn(`${label} skipped: credentials rejected.`);
  } else if (error instanceof Anthropic.RateLimitError) {
    console.warn(`${label} skipped: rate limited.`);
  } else if (error instanceof Anthropic.APIError) {
    console.warn(`${label} failed (${error.status}): ${error.message}`);
  } else {
    console.warn(`${label} failed:`, error);
  }
}

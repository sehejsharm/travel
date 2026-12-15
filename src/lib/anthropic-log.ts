import "server-only";
import Anthropic from "@anthropic-ai/sdk";

/**
 * A failed call to Claude is normal (no key, a rate limit, an outage): the
 * caller falls back to what it has, so this only warns and never throws.
 * Every line starts "paid-alert" so one saved log search finds them all.
 */
export function logAnthropicFailure(label: string, error: unknown): void {
  if (error instanceof Anthropic.AuthenticationError) {
    console.warn(`paid-alert ${label} skipped: credentials rejected.`);
  } else if (error instanceof Anthropic.RateLimitError) {
    // Anthropic's message is what tells a per-minute limit from a spend limit.
    console.warn(`paid-alert ${label} skipped: rate limited: ${error.message}`);
  } else if (error instanceof Anthropic.APIError) {
    console.warn(`paid-alert ${label} failed (${error.status}): ${error.message}`);
  } else {
    // Not an API error, so the answer itself could not be read: cut short at
    // max_tokens, a refusal in plain text, or the wrong shape. The SDK quotes
    // the start of that answer in its message, and it can repeat what was
    // sent, so only the error's name is logged (privacy page :66-68).
    console.warn(
      `paid-alert ${label} failed: could not read the answer (${error instanceof Error ? error.name : typeof error}).`,
    );
  }
}

/**
 * One line per paid call that came back, so the logs can count them. Counts
 * only, never text or an address. Read defensively, so a log line can never
 * cost the traveller an answer.
 */
export function logPaidCall(route: string, step: string, response: Anthropic.Message): void {
  const usage = response.usage;
  console.info(
    `paid-call route=${route} step=${step} model=${response.model} in=${usage?.input_tokens} out=${usage?.output_tokens} searches=${usage?.server_tool_use?.web_search_requests ?? 0}`,
  );
}

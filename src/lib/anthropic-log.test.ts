import Anthropic from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { logAnthropicFailure } from "./anthropic-log";

/*
 * The extract and web search tiers share this helper, so each case checks the
 * exact line both of them logged before it was shared.
 */
describe("logAnthropicFailure", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  afterEach(() => warn.mockClear());

  const headers = new Headers();

  it("says a rejected key was skipped, under the caller's label", () => {
    logAnthropicFailure("Extraction", new Anthropic.AuthenticationError(401, undefined, "no", headers));
    logAnthropicFailure("Web search", new Anthropic.AuthenticationError(401, undefined, "no", headers));

    expect(warn.mock.calls).toEqual([
      ["Extraction skipped: credentials rejected."],
      ["Web search skipped: credentials rejected."],
    ]);
  });

  it("says a rate limit was skipped", () => {
    logAnthropicFailure("Extraction", new Anthropic.RateLimitError(429, undefined, "slow", headers));

    expect(warn.mock.calls).toEqual([["Extraction skipped: rate limited."]]);
  });

  it("gives any other API error's status and message", () => {
    const error = new Anthropic.APIError(529, undefined, "Overloaded", headers);

    logAnthropicFailure("Web search", error);

    expect(warn.mock.calls).toEqual([[`Web search failed (529): ${error.message}`]]);
  });

  it("passes anything else through whole", () => {
    const error = new TypeError("fetch failed");

    logAnthropicFailure("Extraction", error);

    expect(warn.mock.calls).toEqual([["Extraction failed:", error]]);
  });
});

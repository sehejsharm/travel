import Anthropic from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { logAnthropicFailure, logPaidCall } from "./anthropic-log";

/*
 * The extract, web search and write steps share this helper, so each case
 * checks the exact line all of them log.
 */
describe("logAnthropicFailure", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  afterEach(() => warn.mockClear());

  const headers = new Headers();

  it("says a rejected key was skipped, under the caller's label", () => {
    logAnthropicFailure("Extraction", new Anthropic.AuthenticationError(401, undefined, "no", headers));
    logAnthropicFailure("Web search", new Anthropic.AuthenticationError(401, undefined, "no", headers));

    expect(warn.mock.calls).toEqual([
      ["paid-alert Extraction skipped: credentials rejected."],
      ["paid-alert Web search skipped: credentials rejected."],
    ]);
  });

  it("says a rate limit was skipped, with Anthropic's word on which limit", () => {
    logAnthropicFailure("Extraction", new Anthropic.RateLimitError(429, undefined, "slow", headers));

    expect(warn.mock.calls).toEqual([["paid-alert Extraction skipped: rate limited: 429 slow"]]);
  });

  it("gives any other API error's status and message", () => {
    const error = new Anthropic.APIError(529, undefined, "Overloaded", headers);

    logAnthropicFailure("Web search", error);

    expect(warn.mock.calls).toEqual([[`paid-alert Web search failed (529): ${error.message}`]]);
  });

  it("names anything else without its message, which can quote the model's answer", () => {
    const error = new Error(
      "Failed to parse structured output as JSON: Unexpected token 'I', \"I cannot h\"... is not valid JSON",
    );

    logAnthropicFailure("Extraction", error);

    expect(warn.mock.calls).toEqual([["paid-alert Extraction failed: could not read the answer (Error)."]]);
    expect(warn.mock.calls.flat().map(String).join(" ")).not.toContain("I cannot h");
  });
});

describe("logPaidCall", () => {
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  afterEach(() => info.mockClear());

  it("logs the step, the model and the counts, and nothing else", () => {
    const response = {
      model: "claude-opus-5",
      usage: { input_tokens: 1834, output_tokens: 912, server_tool_use: { web_search_requests: 6 } },
    } as Anthropic.Message;

    logPaidCall("advise", "web-search", response);

    expect(info.mock.calls).toEqual([
      ["paid-call route=advise step=web-search model=claude-opus-5 in=1834 out=912 searches=6"],
    ]);
  });
});

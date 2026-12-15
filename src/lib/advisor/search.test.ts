import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The SDK is replaced, so nothing is sent anywhere and nothing is spent: every
 * call is kept in `model.sent` and answered with `model.reply`, which by
 * default is a search that hands the turn back unfinished.
 */
const PAUSED = {
  stop_reason: "pause_turn",
  content: [],
  model: "claude-opus-5",
  usage: { input_tokens: 1834, output_tokens: 912, server_tool_use: { web_search_requests: 6 } },
};
const model = vi.hoisted(() => ({ sent: [] as { max_tokens?: number }[], reply: undefined as unknown }));
vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {}
  return {
    default: class {
      static APIError = APIError;
      static AuthenticationError = class extends APIError {};
      static RateLimitError = class extends APIError {};
      messages = {
        create: async (params: { max_tokens?: number }) => {
          model.sent.push({ ...params });
          return model.reply;
        },
      };
    },
  };
});

const { searchTheWeb } = await import("./search");

describe("the web search tier", () => {
  const keys = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"] as const;
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

  beforeEach(() => {
    for (const key of keys) delete process.env[key];
    process.env.ANTHROPIC_API_KEY = "not-a-real-key";
    model.sent = [];
    model.reply = PAUSED;
  });
  afterEach(() => {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    vi.restoreAllMocks();
  });

  it("asks for at most 4,000 tokens, and picks up a paused search only once", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});

    await searchTheWeb("Tokyo", ["ramen"]);

    expect(model.sent.map((params) => params.max_tokens)).toEqual([4000, 4000]);
  });

  it("logs the counts of each call that came back", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});

    await searchTheWeb("Tokyo", ["ramen"]);

    const line = "paid-call route=advise step=web-search model=claude-opus-5 in=1834 out=912 searches=6";
    expect(info.mock.calls).toEqual([[line], [line]]);
  });

  it("flags a search the tool turned away", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    model.reply = {
      ...PAUSED,
      stop_reason: "end_turn",
      content: [{ type: "web_search_tool_result", content: { error_code: "too_many_requests" } }],
    };

    await searchTheWeb("Tokyo", ["ramen"]);

    expect(warn.mock.calls).toEqual([["paid-alert Web search error: too_many_requests"]]);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetBudgets } from "@/lib/api/guard";
import { POST as advise } from "./route";

/*
 * The SDK is replaced, so nothing is sent anywhere and nothing is spent;
 * `sdk.made` counts how often a client was made, which is how a paid call starts.
 */
const sdk = vi.hoisted(() => ({ made: 0 }));
vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {}
  return {
    default: class {
      static APIError = APIError;
      static AuthenticationError = class extends APIError {};
      static RateLimitError = class extends APIError {};
      constructor() {
        sdk.made += 1;
      }
      messages = {
        create: async () => {
          throw new Error("No model in tests.");
        },
        parse: async () => {
          throw new Error("No model in tests.");
        },
      };
    },
  };
});

describe("the advise route with nothing to show", () => {
  const keys = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "GOOGLE_PLACES_API_KEY", "PAID_FEATURES"] as const;
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

  beforeEach(() => {
    // No keys, so only the free tiers run and nothing is sent anywhere.
    for (const key of keys) delete process.env[key];
    resetBudgets();
    sdk.made = 0;
  });
  afterEach(() => {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it("tells the traveller what happened and what they can do, not how to configure the server", async () => {
    // Tokyo has no published picks for hidden gems.
    const response = await advise(
      new Request("https://manifest.example/api/advise", {
        method: "POST",
        headers: {
          host: "manifest.example",
          origin: "https://manifest.example",
          "sec-fetch-site": "same-origin",
          "content-type": "application/json",
        },
        body: JSON.stringify({ destination: " Tokyo ", countryCode: "JP", interests: ["gems"] }),
      }),
    );

    expect(response.status).toBe(503);
    const { error } = (await response.json()) as { error: string };
    expect(error).toBe("Nothing came back for Tokyo that I could verify. File a few places you like, then look again.");
    expect(error).not.toMatch(/API key|paid tiers/);
  });

  it("says Discover is paused while paid features are switched off, before any paid call", async () => {
    process.env.PAID_FEATURES = "off";
    // A key is set, so only the switch stands between this request and the model.
    process.env.ANTHROPIC_API_KEY = "not-a-real-key";

    const response = await advise(
      new Request("https://manifest.example/api/advise", {
        method: "POST",
        headers: {
          host: "manifest.example",
          origin: "https://manifest.example",
          "sec-fetch-site": "same-origin",
          "content-type": "application/json",
        },
        body: JSON.stringify({ destination: "Tokyo", countryCode: "JP", interests: ["food"] }),
      }),
    );

    expect(response.status).toBe(503);
    // Marked, so Discover does not show it as a search that found nothing (also a 503).
    expect(await response.json()).toEqual({ error: "Discover is paused for now. Try again later.", paused: true });
    expect(sdk.made).toBe(0);
  });
});

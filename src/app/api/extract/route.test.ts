import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetBudgets } from "@/lib/api/guard";

/*
 * The SDK is replaced, so nothing is sent anywhere and nothing is spent. A
 * test says how the model behaves: it answers with `model.answer`, or throws
 * it when it is an error (the call failing), and `model.calls` counts how
 * often it was asked. Everything else is the real route and the real passes.
 */
const model = vi.hoisted(() => ({ calls: 0, answer: undefined as unknown }));
vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {}
  return {
    default: class {
      static APIError = APIError;
      static AuthenticationError = class extends APIError {};
      static RateLimitError = class extends APIError {};
      messages = {
        parse: async () => {
          model.calls += 1;
          if (model.answer instanceof Error) throw model.answer;
          return { parsed_output: model.answer };
        },
      };
    },
  };
});

const { POST: extract } = await import("./route");

const READING = {
  title: "Hotel Gracery",
  category: "booking",
  bookingKind: "lodging",
  placeName: null,
  city: null,
  countryCode: null,
  startsAt: "2026-12-14T15:00:00+09:00",
  endsAt: null,
  costAmount: null,
  costCurrency: null,
  confirmationCode: null,
  travelerName: null,
  refundableUntil: null,
  notes: null,
};

/** The pattern pass is sure of this, so the model is never asked. */
const CLEAR = `Your Air India booking is confirmed
PNR: 7QW2LM
Passenger: Sehej Sharma
AI 142 · DEL → HND
Departs 14 Oct 2026 19:55
Arrives 15 Oct 2026 07:25
Total paid ₹52,400`;
/** The longest text allowed, and nothing in it the pattern pass is sure of. */
const VAGUE_20000 = "dinner somewhere nice, ".repeat(1000).slice(0, 20_000);
const TEXT = { Blank: "   ", Clear: CLEAR, Vague20000: VAGUE_20000, Over20001: "x".repeat(20_001) };

type Model = "NotCalled" | "NoKey" | "Works" | "Fails";

/** NotCalled still has a key, so a test can see the model was not asked although it could have been. */
function modelIs(state: Model) {
  if (state !== "NoKey") process.env.ANTHROPIC_API_KEY = "not-a-real-key";
  model.answer = state === "Fails" ? new Error("overloaded") : READING;
}

function post(body: unknown) {
  return extract(
    new Request("https://manifest.example/api/extract", {
      method: "POST",
      headers: {
        host: "manifest.example",
        origin: "https://manifest.example",
        "sec-fetch-site": "same-origin",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    }),
  );
}

const keys = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "PAID_FEATURES"] as const;
const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

beforeEach(() => {
  for (const key of keys) delete process.env[key];
  model.calls = 0;
  resetBudgets();
  // A failed model call is logged; the test says what it means instead.
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  for (const key of keys) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  vi.restoreAllMocks();
});

describe("the extract route with an image over the limit", () => {
  it("turns it away in two short sentences, not across a dash", async () => {
    const response = await post({
      source: "screenshot",
      image: { data: "A".repeat(5_600_001), mediaType: "image/png" },
    });

    expect(response.status).toBe(413);
    const { error } = (await response.json()) as { error: string };
    expect(error).toBe("That image is too large. Under 4 MB works best.");
  });
});

describe("the extract route with pasted text (PICT table 6a)", () => {
  it.each([
    [1, "screenshot", "Vague20000", "Works", 200, "llm"],
    [4, "screenshot", "Vague20000", "NoKey", 200, "Model pass unavailable. Review the fields below."],
    [5, "screenshot", "Blank", "NotCalled", 400, "Nothing to extract."],
    [6, "gmail", "Vague20000", "NoKey", 200, "Model pass unavailable. Review the fields below."],
    [7, "unknown", "Vague20000", "NotCalled", 400, "Unknown source."],
    [8, "screenshot", "Over20001", "NotCalled", 413, "That is too long to extract in one go."],
    [9, "gmail", "Blank", "NotCalled", 400, "Nothing to extract."],
    [10, "unknown", "Blank", "NotCalled", 400, "Unknown source."],
    [11, "unknown", "Clear", "NotCalled", 400, "Unknown source."],
    [12, "gmail", "Vague20000", "Fails", 200, "Model pass unavailable. Review the fields below."],
    [13, "gmail", "Clear", "NotCalled", 200, "deterministic"],
    [14, "gmail", "Vague20000", "Works", 200, "llm"],
  ] as const)("row %i: %s, %s text, model %s: %i", async (_row, source, text, state, status, says) => {
    modelIs(state);

    const response = await post({ source, text: TEXT[text] });
    const body = (await response.json()) as { error?: string; method?: string; escalationReason?: string };

    expect(response.status).toBe(status);
    if (status !== 200) expect(body.error).toBe(says);
    else if (says === "llm" || says === "deterministic") expect(body.method).toBe(says);
    else {
      expect(body.method).toBe("deterministic");
      expect(body.escalationReason).toContain(says);
    }
    // Which keys the server has stays in its own log.
    expect(JSON.stringify(body)).not.toMatch(/API key|ANTHROPIC/);
    if (state === "NoKey") {
      expect(console.warn).toHaveBeenCalledWith("paid-alert Extraction skipped: no Anthropic key is set.");
    }
    expect(model.calls).toBe(state === "NotCalled" || state === "NoKey" ? 0 : 1);
  });

  it.each(["toString", "constructor", "__proto__"])(
    "turns away %s, a name every object has, as an unknown source",
    async (source) => {
      modelIs("Works");

      const response = await post({ source, text: TEXT.Vague20000 });

      expect(response.status).toBe(400);
      expect(((await response.json()) as { error: string }).error).toBe("Unknown source.");
      expect(model.calls).toBe(0);
    },
  );
});

describe("the extract route with a screenshot (PICT table 6b)", () => {
  const SMALL = { data: "aGVsbG8=", mediaType: "image/jpeg" };
  const HEIC = { ...SMALL, mediaType: "image/heic" };
  const OVER = { ...SMALL, data: "A".repeat(5_600_001) };
  const NO_KEY = "Reading screenshots is not available right now. Paste the text instead and it will still work.";
  const FAILED = "Could not read that screenshot just now. Try again in a minute, or paste the text instead.";

  it.each([
    [1, "screenshot", true, "Fails", SMALL, 503, FAILED],
    [2, "screenshot", false, "Fails", SMALL, 503, FAILED],
    [3, "gmail", true, "Fails", SMALL, 503, FAILED],
    [4, "screenshot", true, "Works", SMALL, 200, undefined],
    [5, "screenshot", false, "Works", SMALL, 200, undefined],
    [6, "screenshot", true, "NoKey", SMALL, 503, NO_KEY],
    [7, "screenshot", false, "NoKey", SMALL, 503, NO_KEY],
    [9, "unknown", true, "NotCalled", SMALL, 400, "Unknown source."],
    [10, "gmail", false, "NoKey", SMALL, 503, NO_KEY],
    [11, "screenshot", true, "NotCalled", HEIC, 415, "Use a PNG, JPEG, WebP or GIF screenshot."],
    [12, "screenshot", false, "NotCalled", HEIC, 415, "Use a PNG, JPEG, WebP or GIF screenshot."],
    [13, "gmail", false, "Works", SMALL, 200, undefined],
    [14, "unknown", false, "NotCalled", SMALL, 400, "Unknown source."],
    [15, "screenshot", true, "NotCalled", OVER, 413, "That image is too large. Under 4 MB works best."],
  ] as const)("row %i: %s, text too %s, model %s", async (_row, source, withText, state, image, status, error) => {
    modelIs(state);

    const response = await post({ source, image, text: withText ? "x".repeat(20_001) : undefined });
    const body = (await response.json()) as { error?: string; method?: string };

    expect(response.status).toBe(status);
    if (error) expect(body.error).toBe(error);
    else expect(body.method).toBe("llm");
    expect(JSON.stringify(body)).not.toMatch(/API key|ANTHROPIC/);
    if (state === "NoKey") {
      expect(console.warn).toHaveBeenCalledWith("paid-alert Image extraction skipped: no Anthropic key is set.");
    }
    expect(model.calls).toBe(state === "Works" || state === "Fails" ? 1 : 0);
  });
});

describe("the extract route with paid features switched off", () => {
  beforeEach(() => {
    process.env.PAID_FEATURES = "off";
    // A key is set, so what follows is the switch talking, not a missing key.
    modelIs("Works");
  });

  it("turns a screenshot away as paused, without asking the model", async () => {
    const image = { data: "aGVsbG8=", mediaType: "image/jpeg" };
    const response = await post({ source: "screenshot", image });

    expect(response.status).toBe(503);
    const { error } = (await response.json()) as { error: string };
    expect(error).toBe("Reading screenshots is paused for now. Paste the text instead and it will still work.");
    expect(model.calls).toBe(0);
  });

  it("still reads pasted text with the free pass, and says the model is paused rather than missing", async () => {
    const response = await post({ source: "manual", text: "dinner somewhere nice" });

    expect(response.status).toBe(200);
    const body = (await response.json()) as { method: string; escalationReason: string };
    expect(body.method).toBe("deterministic");
    expect(body.escalationReason).toMatch(/ Reading with the model is paused, so nothing was escalated\.$/);
    expect(body.escalationReason).not.toContain("No API key");
    expect(model.calls).toBe(0);
  });

  it("logs no missing key while paused, even with none set", async () => {
    delete process.env.ANTHROPIC_API_KEY;

    await post({ source: "screenshot", image: { data: "aGVsbG8=", mediaType: "image/jpeg" } });
    await post({ source: "manual", text: "dinner somewhere nice" });

    expect(console.warn).not.toHaveBeenCalledWith(expect.stringContaining("no Anthropic key"));
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The SDK is replaced, so nothing is sent anywhere and nothing is spent: the
 * model's answer is whatever a test puts in `model.answer`, and `model.calls`
 * counts how often it was asked.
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
          return { parsed_output: model.answer };
        },
      };
    },
  };
});

const { extractFromImage, extractWithLlm } = await import("./llm");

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

describe("the model pass", () => {
  const keys = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "PAID_FEATURES"] as const;
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

  beforeEach(() => {
    for (const key of keys) delete process.env[key];
    process.env.ANTHROPIC_API_KEY = "not-a-real-key";
    model.calls = 0;
    model.answer = READING;
  });
  afterEach(() => {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it("keeps the free text it returns to a title's and a note's length", async () => {
    model.answer = { ...READING, title: "t".repeat(500), notes: "n".repeat(5000) };

    const result = await extractWithLlm({ text: "a booking", source: "manual" }, "Vague.");

    expect(result?.draft.title).toBe("t".repeat(120));
    expect(result?.draft.notes).toBe("n".repeat(2000));
  });

  it("keeps every other field it writes to a few words too", async () => {
    const essay = "e".repeat(5000);
    model.answer = { ...READING, placeName: essay, travelerName: essay, confirmationCode: essay };

    const { draft } = (await extractWithLlm({ text: "a booking", source: "manual" }, "Vague."))!;

    expect(draft.place?.name).toBe("e".repeat(120));
    expect(draft.travelerName).toBe("e".repeat(120));
    expect(draft.confirmationCode).toBe("e".repeat(120));
  });

  it("leaves a title and notes of an ordinary length as they are", async () => {
    model.answer = { ...READING, notes: "Late check-in arranged." };

    const result = await extractWithLlm({ text: "a booking", source: "manual" }, "Vague.");

    expect(result?.draft.title).toBe("Hotel Gracery");
    expect(result?.draft.notes).toBe("Late check-in arranged.");
  });

  it("asks nothing, key or not, while paid features are switched off", async () => {
    process.env.PAID_FEATURES = "off";

    expect(await extractWithLlm({ text: "a booking", source: "manual" }, "Vague.")).toBeNull();
    expect(await extractFromImage("aGVsbG8=", "image/jpeg", { text: "", source: "screenshot" })).toBeNull();
    expect(model.calls).toBe(0);
  });
});

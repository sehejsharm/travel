import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { paidFeaturesOff } from "../api/paid-switch";
import type { BookingKind, ItemCategory, PlaceRef } from "../domain/types";
import { groundPlace } from "../reference/places";
import type { ExtractionInput, ExtractionResult, ItemDraft } from "./types";

const MODEL = "claude-opus-5";

const ExtractedItem = z.object({
  title: z.string(),
  category: z.enum(["place", "activity", "purchase", "booking"]),
  bookingKind: z.enum(["flight", "lodging", "rail", "car", "tour", "other"]).nullable(),
  placeName: z.string().nullable(),
  city: z.string().nullable(),
  countryCode: z.string().nullable(),
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  costAmount: z.number().nullable(),
  costCurrency: z.string().nullable(),
  confirmationCode: z.string().nullable(),
  travelerName: z.string().nullable(),
  refundableUntil: z.string().nullable(),
  notes: z.string().nullable(),
});

const SYSTEM = `You extract structured travel items from messy content: booking emails, screenshots, and social captions.

Rules:
- Only report what the text actually says. Use null for anything absent — never invent a price, date, or address.
- Dates are ISO 8601. Include a UTC offset when the location makes it unambiguous, otherwise give date and time only.
- category: "booking" for anything reserved or paid for, "activity" for things to do, "purchase" for things to buy, "place" for somewhere to go.
- title is short and human — what the traveller would call it, not a sentence.`;

/** Screenshots are the most common thing people have, and the hardest to parse. */
export async function extractFromImage(
  imageBase64: string,
  mediaType: "image/png" | "image/jpeg" | "image/webp" | "image/gif",
  input: ExtractionInput,
): Promise<ExtractionResult | null> {
  if (paidFeaturesOff() || !hasCredentials()) return null;

  const today = (input.today ?? new Date()).toISOString().slice(0, 10);
  const client = new Anthropic();

  try {
    const response = await client.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM,
      output_config: {
        effort: "low",
        format: zodOutputFormat(ExtractedItem),
      },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType, data: imageBase64 } },
            {
              type: "text",
              text: `Today is ${today}. This is a screenshot the traveller saved — a booking confirmation, a map pin, a listing, or a social post. Read everything visible and extract the travel item it shows.`,
            },
          ],
        },
      ],
    });

    const parsed = response.parsed_output;
    if (!parsed) return null;

    return {
      draft: toDraft(parsed, input),
      confidence: 0.85,
      method: "llm",
      foundFields: filledFields(parsed),
      escalationReason: "Read straight from the image.",
    };
  } catch (error) {
    logFailure(error);
    return null;
  }
}

export function hasCredentials(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

/**
 * The escalation half of "cheapest reliable method first" — only called when
 * the deterministic pass came back under-confident. Returns null when the
 * model is unavailable so the cheap result still stands.
 */
export async function extractWithLlm(
  input: ExtractionInput,
  reason: string,
): Promise<ExtractionResult | null> {
  if (paidFeaturesOff() || !hasCredentials()) return null;

  const today = (input.today ?? new Date()).toISOString().slice(0, 10);
  const client = new Anthropic();

  try {
    const response = await client.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM,
      output_config: {
        effort: "low",
        format: zodOutputFormat(ExtractedItem),
      },
      messages: [
        {
          role: "user",
          content: `Today is ${today}. Source: ${input.source}.\n\n---\n${input.text}\n---`,
        },
      ],
    });

    const parsed = response.parsed_output;
    if (!parsed) return null;

    return {
      draft: toDraft(parsed, input),
      confidence: 0.8,
      method: "llm",
      foundFields: filledFields(parsed),
      escalationReason: reason,
    };
  } catch (error) {
    logFailure(error);
    return null;
  }
}

function logFailure(error: unknown): void {
  if (error instanceof Anthropic.AuthenticationError) {
    console.warn("Extraction skipped: credentials rejected.");
  } else if (error instanceof Anthropic.RateLimitError) {
    console.warn("Extraction skipped: rate limited.");
  } else if (error instanceof Anthropic.APIError) {
    console.warn(`Extraction failed (${error.status}): ${error.message}`);
  } else {
    console.warn("Extraction failed:", error);
  }
}

type Extracted = z.infer<typeof ExtractedItem>;

/**
 * A title, a name, a code or a date is a few words, and notes a paragraph or
 * two. Anything longer is not what was asked for, and would make this route a
 * free way to have text written.
 */
const MAX_FIELD = 120;
const MAX_NOTES = 2000;

const clip = (text: string | null, max = MAX_FIELD) => text?.slice(0, max) ?? undefined;

function toDraft(parsed: Extracted, input: ExtractionInput): ItemDraft {
  const placeName = clip(parsed.placeName);
  const grounded = placeName ? groundPlace(placeName) : undefined;

  const place: PlaceRef | undefined = grounded ?? (placeName
    ? {
        name: placeName,
        city: clip(parsed.city),
        countryCode: clip(parsed.countryCode),
      }
    : undefined);

  return {
    title: parsed.title.slice(0, MAX_FIELD),
    category: parsed.category as ItemCategory,
    bookingKind: (parsed.bookingKind as BookingKind | null) ?? undefined,
    source: input.source,
    sourceRef: input.sourceRef,
    place,
    startsAt: clip(parsed.startsAt),
    endsAt: clip(parsed.endsAt),
    cost:
      parsed.costAmount !== null && parsed.costCurrency
        ? { amount: parsed.costAmount, currency: parsed.costCurrency.slice(0, MAX_FIELD).toUpperCase() }
        : undefined,
    costStatus:
      parsed.costAmount !== null
        ? parsed.category === "booking"
          ? "actual"
          : "estimated"
        : undefined,
    confirmationCode: clip(parsed.confirmationCode),
    travelerName: clip(parsed.travelerName),
    refundableUntil: clip(parsed.refundableUntil),
    notes: clip(parsed.notes, MAX_NOTES),
  };
}

function filledFields(parsed: Extracted): string[] {
  const fields: string[] = [];
  if (parsed.placeName) fields.push("place");
  if (parsed.startsAt) fields.push("dates");
  if (parsed.costAmount !== null) fields.push("cost");
  if (parsed.confirmationCode) fields.push("confirmation");
  if (parsed.travelerName) fields.push("traveller");
  if (parsed.refundableUntil) fields.push("refund deadline");
  return fields;
}

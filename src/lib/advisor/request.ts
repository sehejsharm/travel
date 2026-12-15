/**
 * Discover's search: the one place that asks /api/advise about a trip and
 * reads its answers, the two 503s included. It runs on the device, so it
 * imports nothing server-only, and it keeps nothing: the screen caches advice.
 */
import { NO_ANSWER } from "../capture";
import type { Trip, TripItem } from "../domain/types";
import type { AdviceResult } from "./types";

/** What one search came back with: advice, or what to say instead. */
export type SearchOutcome =
  | { kind: "advice"; advice: AdviceResult }
  | { kind: "empty" | "paused" | "failed"; message: string };

/** A search that brought no advice back. */
export type SearchProblem = Exclude<SearchOutcome, { kind: "advice" }>;

const OFFLINE =
  "You’re offline. Discover needs a connection to look things up. Try again when you’re back online.";

/**
 * In place of the advise route's "nothing came back" when the calendar has
 * listed something: that answer is about the search, not about the festivals
 * and days off below it.
 */
const SEARCH_EMPTY_NOTE =
  "The search found nothing it could verify, so what is below comes from Manifest’s calendar only. File a few places you like, then look again.";

export async function requestAdvice(
  trip: Trip,
  items: TripItem[],
  where: string,
  interests: string[],
): Promise<SearchOutcome> {
  let response: Response;
  try {
    response = await fetch("/api/advise", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        destination: where,
        countryCode: trip.destinationCountries?.[0],
        interests,
        alreadyFiled: items.flatMap((item) =>
          [item.title, item.place?.name].filter((value): value is string => Boolean(value)),
        ),
        saved: items
          .filter((item) => item.place)
          .map((item) => ({
            name: item.place!.name,
            detail: item.notes,
            city: item.place!.city,
          })),
      }),
    });
  } catch (error) {
    // No answer at all. Every browser rejects with a TypeError here, each in
    // its own words, so the kind of error is checked rather than its text.
    return { kind: "failed", message: error instanceof TypeError ? OFFLINE : NO_ANSWER };
  }

  // A timeout or an outage can answer with a web page instead of data.
  const payload = await response.json().catch(() => undefined);
  if (payload === undefined) return { kind: "failed", message: NO_ANSWER };
  if (response.ok) return { kind: "advice", advice: payload as AdviceResult };

  const error = typeof payload?.error === "string" ? payload.error : undefined;
  // Both of the route's 503s say why in words: switched off, or nothing found.
  if (response.status === 503 && payload?.paused === true) return { kind: "paused", message: error ?? NO_ANSWER };
  if (response.status === 503 && error) return { kind: "empty", message: error };
  return { kind: "failed", message: error ?? NO_ANSWER };
}

/**
 * How the screen shows a search that brought no advice back. A failure is the
 * red banner, and so is any problem while earlier advice is still on screen.
 * Otherwise it is a note: nothing found offers Add a place, the one thing to
 * do, but a paused search does not, since filing more would not help.
 */
export function searchNotice(
  problem: SearchProblem | undefined,
  shown: { advice: boolean; calendar: boolean },
): { tone: "critical"; text: string } | { tone: "soft"; text: string; addPlace: boolean } | undefined {
  if (!problem) return undefined;
  if (problem.kind === "failed" || shown.advice) return { tone: "critical", text: problem.message };
  if (problem.kind === "paused") return { tone: "soft", text: problem.message, addPlace: false };
  return { tone: "soft", text: shown.calendar ? SEARCH_EMPTY_NOTE : problem.message, addPlace: true };
}

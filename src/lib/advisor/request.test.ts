import { afterEach, describe, expect, it, vi } from "vitest";
import type { Trip, TripItem } from "../domain/types";
import { requestAdvice, searchNotice, type SearchProblem } from "./request";
import type { AdviceResult } from "./types";

/*
 * What Discover shows for each answer the advise route can give, with fetch
 * stubbed so nothing leaves the test.
 */
const OFFLINE =
  "You’re offline. Discover needs a connection to look things up. Try again when you’re back online.";
const NO_ANSWER = "Our server didn’t answer. Try again in a minute.";
const SEARCH_EMPTY_NOTE =
  "The search found nothing it could verify, so what is below comes from Manifest’s calendar only. File a few places you like, then look again.";

const trip = {
  id: "t1",
  name: "Lisbon",
  homeCountry: "GB",
  destinationCountries: ["PT"],
  travelers: [],
} as unknown as Trip;

const items = [
  {
    id: "i1",
    tripId: "t1",
    title: "Dinner at Taberna",
    category: "activity",
    source: "manual",
    place: { name: "Taberna", city: "Lisbon" },
    notes: "Petiscos.",
    confidence: 1,
    extractionMethod: "deterministic",
    createdAt: "2026-06-01T00:00:00Z",
  },
] as TripItem[];

function answer(response: Response | Error) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

const search = () => requestAdvice(trip, items, "Lisbon", ["food"]);
const nothingShown = { advice: false, calendar: false };

describe("Discover's search", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("says the phone is offline when no answer comes, whatever the browser calls it", async () => {
    answer(new TypeError("Failed to fetch"));
    expect(await search()).toEqual({ kind: "failed", message: OFFLINE });

    answer(new TypeError("Load failed"));
    expect(await search()).toEqual({ kind: "failed", message: OFFLINE });

    // Any other throw is not the network, so it does not say offline.
    answer(new DOMException("The operation was aborted.", "AbortError"));
    expect(await search()).toEqual({ kind: "failed", message: NO_ANSWER });
  });

  it("says the server did not answer when a web page comes back instead of data", async () => {
    answer(new Response("<html><body>504 Gateway Timeout</body></html>", { status: 504 }));
    const outcome = await search();
    expect(outcome).toEqual({ kind: "failed", message: NO_ANSWER });
    expect(searchNotice(outcome as SearchProblem, nothingShown)).toEqual({ tone: "critical", text: NO_ANSWER });
  });

  it("offers no Add a place while Discover is paused, since filing more would not help", async () => {
    const paused = "Discover is paused for now. Try again later.";
    answer(Response.json({ error: paused, paused: true }, { status: 503 }));
    const outcome = await search();

    expect(outcome).toEqual({ kind: "paused", message: paused });
    expect(searchNotice(outcome as SearchProblem, nothingShown)).toEqual({ tone: "soft", text: paused, addPlace: false });
    // The calendar's note is about a search that ran, which a paused one did not.
    expect(searchNotice(outcome as SearchProblem, { advice: false, calendar: true })).toEqual({
      tone: "soft",
      text: paused,
      addPlace: false,
    });
  });

  it("treats nothing found as a note with Add a place, worded for the calendar when it listed something", async () => {
    const empty = "Nothing came back for Lisbon that I could verify. File a few places you like, then look again.";
    answer(Response.json({ error: empty, notes: ["Google Places is not set up."] }, { status: 503 }));
    const outcome = await search();

    expect(outcome).toEqual({ kind: "empty", message: empty });
    expect(searchNotice(outcome as SearchProblem, nothingShown)).toEqual({ tone: "soft", text: empty, addPlace: true });
    expect(searchNotice(outcome as SearchProblem, { advice: false, calendar: true })).toEqual({
      tone: "soft",
      text: SEARCH_EMPTY_NOTE,
      addPlace: true,
    });

    // A 503 that gives no reason is not the route's nothing found.
    answer(Response.json({}, { status: 503 }));
    expect(await search()).toEqual({ kind: "failed", message: NO_ANSWER });
  });

  it("passes on the guard's own words when it turns a search away", async () => {
    const busy = "That is a lot of requests in a short time. Give it a minute.";
    answer(Response.json({ error: busy }, { status: 429, headers: { "retry-after": "30" } }));
    const outcome = await search();

    expect(outcome).toEqual({ kind: "failed", message: busy });
    expect(searchNotice(outcome as SearchProblem, nothingShown)).toEqual({ tone: "critical", text: busy });
  });

  it("hands back the advice, having sent what is filed and saved so it is not suggested again", async () => {
    const advice: AdviceResult = {
      destination: "Lisbon",
      sections: [],
      tiersUsed: ["saved"],
      generatedAt: "2026-06-01T00:00:00Z",
    };
    const fetch = answer(Response.json(advice));

    expect(await search()).toEqual({ kind: "advice", advice });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("/api/advise");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      destination: "Lisbon",
      countryCode: "PT",
      interests: ["food"],
      alreadyFiled: ["Dinner at Taberna", "Taberna"],
      saved: [{ name: "Taberna", detail: "Petiscos.", city: "Lisbon" }],
    });
  });

  it("shows any problem in the red banner while an earlier answer is still on screen", () => {
    const problems: SearchProblem[] = [
      { kind: "failed", message: OFFLINE },
      { kind: "paused", message: "Discover is paused for now. Try again later." },
      { kind: "empty", message: "Nothing came back." },
    ];
    for (const problem of problems) {
      expect(searchNotice(problem, { advice: true, calendar: true })).toEqual({ tone: "critical", text: problem.message });
    }
    expect(searchNotice(undefined, nothingShown)).toBeUndefined();
  });
});

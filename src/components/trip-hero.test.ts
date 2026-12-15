import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Traveler, Trip, TripItem } from "@/lib/domain/types";
import type { Readiness } from "@/lib/checklists";
import { TripHero } from "./trip-hero";

/*
 * The trip hero as static HTML, on 1 December 2026, for an eight-night trip
 * that starts on the 10th. The readiness is given rather than worked out, so
 * each test sets only what the hero reads.
 */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T09:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

const ana = { id: "a", name: "Ana" } as Traveler;

const trip: Trip = {
  id: "t1",
  name: "Lisbon",
  homeCountry: "GB",
  destinationCountries: ["PT", "ES"],
  startDate: "2026-12-10",
  endDate: "2026-12-18",
  travelers: [ana],
};

const readiness: Readiness = {
  total: 6,
  done: 0,
  share: 0,
  checks: { done: 0, total: 0 },
  packing: { done: 0, total: 6 },
  criticalOpen: 0,
  criticalSettled: 0,
  warningOpen: 0,
};

function item(id: string, category: TripItem["category"], startsAt?: string): TripItem {
  return {
    id,
    tripId: "t1",
    title: id,
    category,
    source: "manual",
    confidence: 1,
    extractionMethod: "deterministic",
    createdAt: "2026-11-01T00:00:00Z",
    startsAt,
  };
}

const museum = item("Museum", "activity", "2026-12-11T10:00:00+00:00");

function show(current: Trip = trip, items: TripItem[] = [museum]): string {
  return renderToStaticMarkup(createElement(TripHero, { trip: current, items, readiness }));
}

/** The class attribute of the element whose text is these words. */
function classOf(html: string, words: string): string | undefined {
  return html.match(new RegExp(`class="([^"]*)"[^>]*>${words}<`))?.[1];
}

describe("the hero's verdict", () => {
  it("does not call a trip with no one on it clear to fly, and links to adding who is going", () => {
    const html = show({ ...trip, travelers: [] });

    expect(html).toContain("Nothing blocking\u00a0yet.");
    expect(html).not.toContain("clear to fly");
    expect(html).toMatch(
      /<a [^>]*href="\/trip"[^>]*>Add who is going and your bookings, and they get checked too<\/a>/,
    );
  });

  it("sends a trip with travellers but nothing filed to Add", () => {
    const html = show(trip, []);

    expect(html).toContain("Nothing blocking\u00a0yet.");
    expect(html).toMatch(/<a [^>]*href="\/add"[^>]*>Add who is going and your bookings/);
  });

  it("says clear to fly only with travellers, something filed and nothing critical open", () => {
    const html = show();

    expect(html).toContain("Nothing blocking: you are clear to fly");
    expect(html).not.toContain("Nothing blocking\u00a0yet");
  });
});

describe("the hero's lines", () => {
  it("keeps the number of nights with the word, and lets the line wrap evenly", () => {
    const html = show();

    expect(html).toContain("8 nights");
    expect(html).not.toContain("8 nights");
    expect(html).toMatch(/<p class="[^"]*\btext-pretty\b[^"]*">[^<]*8 nights/);
  });

  it("draws every line in full white", () => {
    const html = show();

    expect(html).not.toContain("text-white/80");
    expect(html).toMatch(/<p class="[^"]*\btext-white\b[^"]*">Counting down</);
  });

  it("names the day of the next booking after what is filed", () => {
    const html = show(trip, [
      item("Old flight", "booking", "2026-11-20T08:00:00+00:00"),
      museum,
      item("Later hotel", "booking", "2026-12-16T15:00:00+00:00"),
      item("Flight", "booking", "2026-12-14T07:00:00+00:00"),
    ]);

    expect(html).toContain("4 filed · next booking Mon\u00a014\u00a0Dec");
  });

  it("names no booking when none is still to come", () => {
    const html = show(trip, [item("Old flight", "booking", "2026-11-20T08:00:00+00:00"), museum]);

    expect(html).not.toContain("next booking");
  });
});

describe("the hero's colour", () => {
  it("marks itself as a coloured surface, so focus rings turn white on it", () => {
    expect(show()).toMatch(/<section class="[^"]*\bhero-surface\b/);
  });

  it("darkens Edit, Checks and the country chips rather than lightening them", () => {
    const html = show();

    for (const words of ["Edit", "Checks"]) {
      const classes = classOf(html, words)?.split(" ");
      expect(classes).toEqual(expect.arrayContaining(["bg-black/10", "hover:bg-black/20", "border-white/25"]));
      expect(classes).not.toContain("bg-white/10");
    }
    const chips = [...html.matchAll(/<li class="([^"]*)"/g)].map((match) => match[1].split(" "));
    expect(chips).toHaveLength(2);
    for (const classes of chips) {
      expect(classes).toContain("bg-black/10");
      expect(classes).not.toContain("bg-white/10");
    }
  });
});

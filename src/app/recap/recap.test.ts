import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Trip, TripItem } from "@/lib/domain/types";
import type { AppState } from "@/lib/store/state";
import type { TripView } from "@/lib/store/use-store";

/* The recap as static HTML, with the trip view stubbed so it renders as if hydrated. */
const view: { current?: TripView } = {};
vi.mock("@/lib/store/use-store", async (original) => ({
  ...(await original<typeof import("@/lib/store/use-store")>()),
  useTripView: () => view.current!,
}));

const Recap = (await import("./page")).default;

/* No destination and nothing with a place, so the recap has no country to name. */
const trip: Trip = {
  id: "t1",
  name: "Japan, autumn",
  homeCountry: "GB",
  destinationCountries: [],
  startDate: "2026-10-14",
  endDate: "2026-10-22",
  travelers: [],
};

const item: TripItem = {
  id: "i1",
  tripId: "t1",
  title: "Senso-ji",
  category: "activity",
  source: "manual",
  confidence: 1,
  extractionMethod: "deterministic",
  createdAt: "2026-09-01T00:00:00Z",
};

function show(): string {
  const items = [item];
  const state = { trips: [trip], activeTripId: trip.id, items, checklist: [], advice: [] } as unknown as AppState;
  view.current = { state, trip, items, checklist: [], flags: [], hydrated: true, empty: false };
  return renderToStaticMarkup(createElement(Recap));
}

describe("the recap", () => {
  it("starts with the way back to More, as the legal pages do", () => {
    const html = show();

    expect(html).toMatch(/^<div[^>]*><header[^>]*><a [^>]*href="\/more"[^>]*>(?:<svg[\s\S]*?<\/svg>)?More<\/a>/);
    expect(html).not.toContain("Back to more");
    expect(html.match(/href="\/more"/g)).toHaveLength(1);
  });

  it("is titled Trip recap, with the trip's name above it", () => {
    const html = show();

    expect(html).toMatch(/<header[^>]*>[\s\S]*?Japan, autumn[\s\S]*?<h1[^>]*>Trip recap<\/h1>/);
    expect(html).not.toMatch(/<h1[^>]*>Japan, autumn<\/h1>/);
  });

  it("says None when there is no country, not a dash", () => {
    const html = show();
    const countries = html.slice(html.indexOf(">Countries<"));

    expect(countries).toMatch(/^>Countries<\/p><p[^>]*>None<\/p>/);
    expect(html).not.toContain("—");
  });

  it("draws the source bars in grey, not the colour that means done", () => {
    const html = show();

    expect(html).toContain('class="h-full rounded-full bg-ink-soft"');
    expect(html).not.toContain("bg-teal");
  });
});

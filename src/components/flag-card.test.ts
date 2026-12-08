import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Flag, TripItem } from "@/lib/domain/types";
import { FlagCard, findingAction } from "./flag-card";

function flag(patch: Partial<Flag>): Flag {
  return { id: "f", severity: "warning", category: "conflict", title: "Something", detail: "Why.", itemIds: [], ...patch };
}

function item(patch: Partial<TripItem>): TripItem {
  return {
    id: "i1",
    tripId: "t1",
    title: "Something",
    category: "activity",
    source: "manual",
    confidence: 1,
    extractionMethod: "deterministic",
    createdAt: "2026-01-01T00:00:00Z",
    ...patch,
  };
}

const hotel = item({ id: "h1", category: "booking", bookingKind: "lodging" });
const museum = item({ id: "m1", category: "activity" });

describe("the one thing to do about a finding", () => {
  it("sends the trip's own dates and budget to the trip screen, and insurance and passports to its travellers", () => {
    expect(findingAction(flag({ id: "lodging-coverage", itemIds: ["h1"] }), [hotel])).toEqual({
      label: "Change dates",
      href: "/trip",
    });
    expect(findingAction(flag({ id: "insurance:a:gap" }))).toEqual({ label: "Add insurance dates", href: "/trip#travellers" });
    for (const id of ["passport:a:Japan", "passport-expiry-missing:a", "passport-country-missing:a:JP", "visa-help-passport:a"]) {
      expect(findingAction(flag({ id }))).toEqual({ label: "Update passport", href: "/trip#travellers" });
    }
    expect(findingAction(flag({ id: "budget:over" }))).toEqual({ label: "Change budget", href: "/trip" });
  });

  it("opens the booking or item a finding is about", () => {
    expect(findingAction(flag({ id: "overlap:h1", itemIds: ["h1", "m1"] }), [hotel, museum])).toEqual({
      label: "Open booking",
      itemId: "h1",
    });
    expect(findingAction(flag({ id: "closed:m1", itemIds: ["m1"] }), [hotel, museum])).toEqual({
      label: "Open item",
      itemId: "m1",
    });
  });

  it("offers nothing where there is nothing to do or nothing left to open", () => {
    expect(findingAction(flag({ id: "sockets:JP" }))).toBeUndefined();
    expect(findingAction(flag({ id: "closed:gone", itemIds: ["gone"] }), [hotel])).toBeUndefined();
  });
});

describe("a finding's row", () => {
  it("links a trip-level action to the trip screen", () => {
    const html = renderToStaticMarkup(createElement(FlagCard, { flag: flag({ id: "lodging-coverage" }) }));

    expect(html).toMatch(/<a [^>]*href="\/trip"[^>]*>Change dates<\/a>/);
  });

  it("opens an item in place, and draws no dead button when it cannot", () => {
    const about = flag({ id: "closed:m1", itemIds: ["m1"] });

    expect(
      renderToStaticMarkup(createElement(FlagCard, { flag: about, items: [museum], onOpenItem: () => {} })),
    ).toMatch(/<button type="button" class="[^"]*">Open item<\/button>/);
    expect(renderToStaticMarkup(createElement(FlagCard, { flag: about, items: [museum] }))).not.toContain("Open item");
  });
});

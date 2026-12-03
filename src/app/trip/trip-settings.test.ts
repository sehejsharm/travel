import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Trip } from "@/lib/domain/types";
import type { AppState } from "@/lib/store/state";
import type { TripView } from "@/lib/store/use-store";

/* Trip settings as static HTML, with the trip view stubbed so it renders as if hydrated. */
const view: { current?: TripView } = {};
vi.mock("@/lib/store/use-store", async (original) => ({
  ...(await original<typeof import("@/lib/store/use-store")>()),
  useTripView: () => view.current!,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

const TripSettings = (await import("./page")).default;

const tokyo: Trip = {
  id: "t1",
  name: "Tokyo",
  homeCountry: "GB",
  destinationCountries: ["JP"],
  startDate: "2026-07-01",
  endDate: "2026-07-05",
  travelers: [],
};
const lisbon: Trip = {
  id: "t2",
  name: "Lisbon",
  homeCountry: "GB",
  destinationCountries: ["PT"],
  startDate: "2026-10-14",
  endDate: "2026-10-22",
  travelers: [],
};

/** The screen with Lisbon as the trip being looked at, and Tokyo beside it. */
function show(): string {
  const state = { trips: [tokyo, lisbon], activeTripId: lisbon.id, items: [], checklist: [], advice: [] } as unknown as AppState;
  view.current = { state, trip: lisbon, items: [], checklist: [], flags: [], hydrated: true, empty: false };
  return renderToStaticMarkup(createElement(TripSettings));
}

describe("the Trip settings header", () => {
  it("is titled for the screen, with the trip's name as the small label above", () => {
    const header = show().match(/<header[\s\S]*?<\/header>/)![0];

    expect(header).toMatch(/<h1[^>]*>Trip settings<\/h1>/);
    expect(header.slice(0, header.indexOf("<h1"))).toContain("Lisbon");
    expect(header).toContain("Wed 14 Oct – Thu 22 Oct");
  });

  it("has a way back to the trip", () => {
    const header = show().match(/<header[\s\S]*?<\/header>/)![0];

    expect(header).toMatch(/<a[^>]*href="\/"[^>]*>(?:(?!<\/a>)[\s\S])*Trip<\/a>/);
  });
});

describe("the trip's details", () => {
  it("say they save as you go, and end with Done", () => {
    const html = show();
    const details = html.slice(html.indexOf(">Details</h2>"));

    expect(details.slice(0, 400)).toContain("saves as you go");
    expect(details).toMatch(/<button[^>]*>Done<\/button>/);
    expect(html).not.toContain("Save changes");
  });

  it("show the trip being looked at", () => {
    const html = show();
    const details = html.slice(html.indexOf(">Details</h2>"));

    expect(details).toContain('value="Lisbon"');
    expect(details).not.toContain('value="Tokyo"');
  });

  it("are a new form for each trip, so switching trips cannot save one over the other", () => {
    // A static render cannot switch trips; the key is what makes React start the form afresh.
    const source = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "page.tsx"), "utf8");
    const form = source.match(/<TripForm\b[^]*?\/>/g)!.find((element) => element.includes("trip={trip}"));

    expect(form).toBeDefined();
    expect(form).toMatch(/\bkey=\{trip\.id\}/);
  });
});

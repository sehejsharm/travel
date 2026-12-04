import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Trip } from "@/lib/domain/types";
import { buildPlan } from "@/lib/divert/rejoin";
import { routeForGroup } from "@/lib/divert/route";
import { findSpots } from "@/lib/divert/spots";
import type { DivertSession } from "@/lib/divert/types";
import type { DivertView } from "@/lib/divert/use-divert";

/*
 * Divert's cards as static HTML, on the bundled sample walk with someone off
 * for coffee. The group card reads the divert view, stubbed here so it can be
 * drawn both diverted and still together.
 */
const view: { current?: Partial<DivertView> } = {};
vi.mock("@/lib/divert/use-divert", () => ({ useDivert: () => view.current }));

const { GroupStatusCard } = await import("./group-status-card");
const { DivertActiveView } = await import("./divert-active-view");
const { RejoinOptionCard } = await import("./rejoin-option-card");

const trip = {
  id: "t1",
  name: "Tokyo",
  homeCountry: "GB",
  destinationCountries: ["JP"],
  startDate: "2026-07-01",
  endDate: "2026-07-05",
  travelers: [
    { id: "a", name: "Ana" },
    { id: "b", name: "Ben" },
  ],
} as Trip;

const now = new Date("2026-07-02T10:00:00+09:00");
// The sample walk runs on a simulated clock; "Since" only shows against a live one.
const route = { ...routeForGroup([], now), simulated: false };
const session: DivertSession = {
  tripId: trip.id,
  travelerId: "a",
  interestIds: ["coffee"],
  spot: findSpots(route.position, ["coffee"])[0],
  startedAt: now.toISOString(),
};
const plan = buildPlan(route, session);

const NEUTRAL = "bg-surface-2 text-ink-soft";

/** The chip whose text starts with these words, as its opening tag and text. */
function chip(html: string, words: string): string | undefined {
  return html.match(new RegExp(`<span class="[^"]*rounded-badge[^"]*">${words}[^<]*`))?.[0];
}

describe("Divert's information chips", () => {
  it("draws Diverted as plain information, not as the chosen option", () => {
    view.current = { trip, status: "DIVERTED", session, plan };
    const html = renderToStaticMarkup(createElement(GroupStatusCard));

    expect(chip(html, "Diverted")).toContain(NEUTRAL);
  });

  it("draws Since as plain information", () => {
    const html = renderToStaticMarkup(
      createElement(DivertActiveView, { trip, session, plan, onRejoin: () => {} }),
    );

    expect(chip(html, "Since")).toContain(NEUTRAL);
  });

  it("draws Rejoin point and Group joins you as plain information, and keeps Your plan as the chosen one", () => {
    const [catchUp, detour] = plan.options;
    const card = (option: typeof catchUp, chosen: boolean) =>
      renderToStaticMarkup(
        createElement(RejoinOptionCard, { option, plan, chosen, onChoose: () => {}, index: 0 }),
      );

    expect(chip(card(catchUp, true), "Rejoin point")).toContain(NEUTRAL);
    expect(chip(card(detour, false), "Group joins you")).toContain(NEUTRAL);
    expect(chip(card(catchUp, true), "Your plan")).not.toContain(NEUTRAL);
  });
});

describe("the divert map", () => {
  it("draws the traveller's line, spot and its label without the success colour", () => {
    for (const option of plan.options) {
      const html = renderToStaticMarkup(
        createElement(RejoinOptionCard, { option, plan, chosen: false, onChoose: () => {}, index: 0 }),
      );

      expect(html).toContain("<svg");
      expect(html).not.toContain("var(--teal)");
      expect(html).toContain('stroke="var(--ink)"');
      expect(html).toContain('fill="var(--ink)"');
    }
  });
});

describe("Travelling as", () => {
  it("lets its sentence take the card's width and the button wrap below on a phone", () => {
    view.current = { trip, status: "IN_GROUP" };
    const html = renderToStaticMarkup(createElement(GroupStatusCard));
    const block = html.match(/<div class="([^"]*)"><p class="[^"]*">Travelling as 2/)?.[1];

    expect(block?.split(" ")).toEqual(expect.arrayContaining(["grow", "basis-56"]));
    expect(block?.split(" ")).not.toContain("flex-1");
  });
});

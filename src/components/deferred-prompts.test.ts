import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Trip } from "@/lib/domain/types";

const saved: { at?: string } = {};
vi.mock("@/lib/store/backup", async (original) => ({
  ...(await original<typeof import("@/lib/store/backup")>()),
  lastBackupAt: () => saved.at,
}));

const { DeferredPrompts } = await import("./deferred-prompts");

const trip: Trip = {
  id: "t1",
  name: "Tokyo",
  homeCountry: "GB",
  destinationCountries: ["JP"],
  startDate: "2026-10-14",
  endDate: "2026-10-22",
  datesTbd: true,
  travelers: [],
};

describe("the prompt to add dates", () => {
  it("says the visa and passport checks are waiting on them too", () => {
    const html = renderToStaticMarkup(createElement(DeferredPrompts, { trip, items: [] }));

    expect(html).toContain("Add your dates");
    expect(html).toContain("Visa and passport checks, weather and jet lag are waiting on them.");
  });
});

describe("the prompt to back up", () => {
  /** The day this many days from now, as a trip's dates are written. */
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const soon: Trip = {
    ...trip,
    startDate: day(5),
    endDate: day(12),
    datesTbd: false,
    travelers: [{ id: "p1", name: "Asha", passportCountry: "GB", passportExpiry: "2030-01-01" }],
  };
  const show = (shown: Trip, at?: string) => {
    saved.at = at;
    return renderToStaticMarkup(createElement(DeferredPrompts, { trip: shown, items: [] }));
  };

  it("asks for a backup when a trip starts within two weeks and none was saved", () => {
    const html = show(soon);

    expect(html).toContain("Back up before you go");
    expect(html).toMatch(/<a [^>]*href="\/more#this-device"[^>]*>Back up<\/a>/);
    expect(show(soon, new Date(Date.now() - 20 * 86_400_000).toISOString())).toContain("Back up before you go");
  });

  it("does not ask after a recent backup, for a trip further off, under way, or with no dates", () => {
    expect(show(soon, new Date(Date.now() - 86_400_000).toISOString())).not.toContain("Back up before you go");
    expect(show({ ...soon, startDate: day(30), endDate: day(37) })).not.toContain("Back up before you go");
    expect(show({ ...soon, startDate: day(-3) })).not.toContain("Back up before you go");
    // 'Add your dates' comes first, so it is waved away to reach the backup ask.
    expect(show({ ...soon, datesTbd: true, dismissedPrompts: ["dates"] })).not.toContain("Back up before you go");
  });
});

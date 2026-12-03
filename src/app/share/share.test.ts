import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SharedTrip } from "@/lib/share";

/*
 * The shared trip page as static HTML. It reads the link after mounting, so
 * the trip it would have read is handed to its one piece of state instead.
 */
const shared: SharedTrip = {
  trip: {
    id: "t1",
    name: "Japan, autumn",
    homeCountry: "GB",
    destinationCountries: ["JP"],
    startDate: "2026-10-14",
    endDate: "2026-10-22",
    travelers: [],
  },
  items: [],
  travellerCount: 2,
};
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return { ...react, useState: <S>() => react.useState(shared as S) };
});

const SharedTripPage = (await import("./page")).default;

describe("the shared trip page", () => {
  const html = renderToStaticMarkup(createElement(SharedTripPage));

  it("sets the countries over the title in secondary text, not the accent", () => {
    expect(html).toMatch(/<header[^>]*><p class="text-footnote font-medium text-ink-soft">Japan<\/p><h1/);
  });

  it("names each country in ink, with its emergency numbers set in the line", () => {
    const known = html.slice(html.indexOf("Good to know"));

    expect(known).toContain('<h3 class="text-subheadline font-medium text-ink">Japan</h3>');
    expect(known).toContain('<a href="tel:110" class="tap font-medium tabular underline underline-offset-2">110</a>');
    expect(html).not.toContain("text-teal");
  });
});

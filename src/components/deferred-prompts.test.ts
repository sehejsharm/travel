import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Trip } from "@/lib/domain/types";
import { DeferredPrompts } from "./deferred-prompts";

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

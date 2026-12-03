import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TripItem } from "@/lib/domain/types";
import type { IconName } from "@/lib/icons";
import { LineIcon } from "./line-icon";
import { TripMap } from "./trip-map";

const hotel: TripItem = {
  id: "i1",
  tripId: "t1",
  title: "Hotel Avenida",
  category: "booking",
  source: "manual",
  place: { name: "Hotel Avenida", city: "Lisbon", point: { lat: 38.72, lng: -9.14 } },
  confidence: 1,
  extractionMethod: "deterministic",
  createdAt: "2026-06-01T00:00:00Z",
};

describe("the trip map's places", () => {
  it("label the link out Maps, with no arrow glued to it, and name where it goes", () => {
    const html = renderToStaticMarkup(createElement(TripMap, { items: [hotel], onSelect: () => {} }));

    expect(html).toMatch(/<a[^>]*aria-label="Open Hotel Avenida in Google Maps"[^>]*>Maps<\/a>/);
    expect(html).not.toMatch(/[↗→]/);
  });
});

describe("the trip map's kinds", () => {
  const pinned = (overrides: Partial<TripItem>): TripItem => ({ ...hotel, ...overrides });
  const items = [
    pinned({ id: "flight", title: "AI142", bookingKind: "flight" }),
    pinned({ id: "hotel", title: "Hotel Avenida", bookingKind: "lodging" }),
    pinned({ id: "train", title: "Alfa Pendular", bookingKind: "rail" }),
    pinned({ id: "car", title: "Hire car", bookingKind: "car" }),
    pinned({ id: "fado", title: "Fado night", category: "activity" }),
    pinned({ id: "tower", title: "Belém Tower", category: "place" }),
    pinned({ id: "tiles", title: "Azulejo tiles", category: "purchase" }),
  ];
  const html = renderToStaticMarkup(createElement(TripMap, { items, onSelect: () => {} }));

  /** The icon drawn first in a place's row, before its title. */
  const iconBefore = (title: string, name: IconName, className = "shrink-0 text-ink-soft") =>
    `${renderToStaticMarkup(createElement(LineIcon, { name, className }))}<span class="min-w-0"><span class="block truncate text-headline">${title}<`;

  it("draws each kind as a line icon in the text's grey, not as a coloured dot", () => {
    expect(html).not.toMatch(/rounded-full|[\s"]bg-(?:accent|teal|warning|ink-faint)[\s"]/);
    expect(html).toContain(iconBefore("AI142", "plane"));
    expect(html).toContain(iconBefore("Hotel Avenida", "houses"));
    expect(html).toContain(iconBefore("Alfa Pendular", "train"));
    expect(html).toContain(iconBefore("Hire car", "suitcase"));
    expect(html).toContain(iconBefore("Fado night", "ticket"));
    expect(html).toContain(iconBefore("Belém Tower", "compass"));
    expect(html).toContain(iconBefore("Azulejo tiles", "bag"));
  });

  it("keys all four kinds, purchases too, as icon and the filter chips' word, with no coloured chips", () => {
    const key = (name: IconName, label: string) =>
      `<li class="flex items-center gap-1">${renderToStaticMarkup(createElement(LineIcon, { name, size: 16 }))}${label}</li>`;

    expect(html).toContain(
      `<ul class="flex flex-wrap gap-x-4 gap-y-2 text-footnote text-ink-soft">${key("suitcase", "Bookings")}${key("ticket", "Things to do")}${key("compass", "Places to visit")}${key("bag", "Stuff to buy")}</ul>`,
    );
    expect(html).not.toContain("rounded-badge");
  });
});

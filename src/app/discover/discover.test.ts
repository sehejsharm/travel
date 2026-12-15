import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { adviceKey } from "@/lib/advisor/calendar";
import type { AdviceResult } from "@/lib/advisor/types";
import type { Trip, TripItem } from "@/lib/domain/types";
import { primeHolidays } from "@/lib/reference/holidays";
import type { AppState } from "@/lib/store/state";
import type { TripView } from "@/lib/store/use-store";

/*
 * Discover as static HTML, with the trip view stubbed so it renders as if
 * hydrated. Made-up countries: XF has festivals, days off and the rest; XG
 * has days off only.
 */
const view: { current?: TripView } = {};
vi.mock("@/lib/store/use-store", async (original) => ({
  ...(await original<typeof import("@/lib/store/use-store")>()),
  useTripView: () => view.current!,
}));

primeHolidays("XF", {
  from: 2026,
  to: 2050,
  entries: [
    ["2026-07-01", "public", "Republic Day", ""],
    ["2026-07-02", "festival", "Kite Festival", "Runs 2 to 3 July."],
    ["2026-07-03", "festival", "Kite Festival", "Runs 2 to 3 July."],
    ["2026-07-03", "optional", "Harvest Day", "Day off in the north"],
    ["2026-07-04", "observance", "Teachers' Day", ""],
  ],
});
primeHolidays("XG", { from: 2026, to: 2050, entries: [["2026-07-01", "public", "Flag Day", ""]] });

const Discover = (await import("./page")).default;

function trip(overrides: Partial<Trip> = {}): Trip {
  return {
    id: "t1",
    name: "July",
    homeCountry: "GB",
    destinationCountries: ["XF"],
    startDate: "2026-07-01",
    endDate: "2026-07-05",
    travelers: [],
    interests: ["festivals"],
    ...overrides,
  };
}

function show(current: Trip, advice: AppState["advice"] = [], items: TripItem[] = []): string {
  const state = { trips: [current], activeTripId: current.id, items, checklist: [], advice } as unknown as AppState;
  view.current = { state, trip: current, items, checklist: [], flags: [], hydrated: true, empty: false };
  return renderToStaticMarkup(createElement(Discover));
}

/** The section headings' text, in order, without the icons drawn inside them. */
function sections(html: string): string[] {
  return [...html.matchAll(/<h2 class="text-title-3">([\s\S]*?)<\/h2>/g)].map((match) =>
    match[1].replace(/<svg[\s\S]*?<\/svg>/g, ""),
  );
}

describe("Discover's Festivals & shows", () => {
  beforeEach(() => {
    view.current = undefined;
  });

  it("always lets the search run, even with only Festivals & shows picked", () => {
    const html = show(trip());

    expect(html).toMatch(/<button[^>]*>Find things to do<\/button>/);
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Find things to do/);
    expect(html).not.toContain("Nothing to look up");
    expect(html).toContain("Nothing looked up yet");
  });

  it("lists the festivals and days off on the trip's dates, not observances or days off for some", () => {
    const html = show(trip());

    expect(sections(html)).toEqual(["From Manifest&#x27;s calendar"]);
    expect(html).toContain("Kite Festival");
    expect(html).toContain("Republic Day");
    expect(html).not.toContain("Harvest Day");
    expect(html).not.toContain("Teachers&#x27; Day");
  });

  it("lists days off with no festival on, since many festivals are days off", () => {
    const html = show(trip({ destinationCountries: ["XG"] }));
    expect(sections(html)).toEqual(["From Manifest&#x27;s calendar"]);
    expect(html).toContain("Flag Day");
    expect(html).toContain("The festivals and days off on your dates are already below");
  });

  it("says the calendar is on its way while a destination's has not loaded", () => {
    // KR has data that these tests never load.
    const html = show(trip({ destinationCountries: ["KR"] }));
    expect(sections(html)).toEqual([]);
    expect(html).toContain("Loading Manifest’s calendar for your dates…");
    expect(show(trip())).not.toContain("Loading Manifest’s calendar");
    expect(show(trip({ destinationCountries: ["KR"], interests: ["food"] }))).not.toContain("Loading Manifest’s calendar");
  });

  it("has no calendar section without dates or without the interest", () => {
    expect(sections(show(trip({ datesTbd: true })))).toEqual([]);
    expect(show(trip({ datesTbd: true }))).toContain("adds the festivals on your dates once they are set");
    expect(sections(show(trip({ interests: ["food"] })))).toEqual([]);
  });

  it("shows the search's own Festivals & shows beside the calendar's, from a cached answer", () => {
    const result: AdviceResult = {
      destination: "XF",
      sections: [
        {
          interestId: "festivals",
          suggestions: [{ id: "s1", interestId: "festivals", name: "Summer opera", why: "Open-air opera.", place: { name: "Arena" }, tier: "community" }],
        },
      ],
      tiersUsed: ["community"],
      generatedAt: "2026-06-01T00:00:00Z",
    };
    // With no country name to go on, Discover looks in the trip's name.
    const current = trip({ interests: ["food", "festivals"] });
    // The key holds every interest, festivals included, as the cache always did.
    const html = show(current, [{ tripId: "t1", key: adviceKey("July", ["food", "festivals"]), result }]);

    expect(sections(html)).toEqual(["Festivals &amp; shows", "From Manifest&#x27;s calendar"]);
    // The section's icon is a hidden line drawing beside the name, so the heading is named by its text alone.
    expect(html).toMatch(/<h2 class="text-title-3"><svg[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg>Festivals &amp; shows<\/h2>/);
    expect(html).not.toContain("🎭");
    expect(html).toContain("Summer opera");
    expect(html).toContain("Look again");
  });

  it("labels holidays without loading the timeline", () => {
    const source = readFileSync(fileURLToPath(new URL("./page.tsx", import.meta.url)), "utf8");
    expect(source).not.toMatch(/components\/timeline/);
    expect(source).toMatch(/holidayTone[\s\S]*from "@\/lib\/trip-calendar"/);
  });
});

describe("Discover's header", () => {
  /** The header's eyebrow, title and meta, as text. */
  function header(html: string) {
    const inner = html.match(/<header[^>]*>([\s\S]*?)<\/header>/)?.[1] ?? "";
    return {
      eyebrow: inner.match(/<p[^>]*>(?:<span[^>]*><\/span>)?([^<]*)<\/p>/)?.[1],
      title: inner.match(/<h1[^>]*>([^<]*)<\/h1>/)?.[1],
      meta: inner.match(/<div class="[^"]*text-subheadline[^"]*">([^<]*)<\/div>$/)?.[1],
    };
  }

  beforeEach(() => {
    view.current = undefined;
  });

  it("names the screen and the trip, and opens its line with what used to be the title", () => {
    expect(header(show(trip({ interests: [], purpose: "business" })))).toEqual({
      eyebrow: "July",
      title: "Discover",
      meta: "Kept quiet for this trip. You marked this a business trip, so suggestions are off by default.",
    });
    expect(header(show(trip({ interests: [] })))).toEqual({
      eyebrow: "July",
      title: "Discover",
      meta: "What are you into? Your picks become the sections your suggestions arrive under. Change them any time.",
    });
    expect(header(show(trip({ interests: ["food", "festivals"] })))).toEqual({
      eyebrow: "July",
      title: "Discover",
      meta: "Things to do · 2 interests · every suggestion names where it came from",
    });
  });

  it("draws a failed search's message with the critical shape, not colour alone", () => {
    // Only a failed search shows it, which a static render cannot reach.
    const source = readFileSync(fileURLToPath(new URL("./page.tsx", import.meta.url)), "utf8");
    expect(source).toMatch(/className="[^"]*\bstatus-critical\b[^"]*">\{notice\.text\}<\/div>/);
  });
});

describe("Discover's interest question", () => {
  /** The markup inside the action bar, or null when the screen has none. */
  function actionBar(html: string): string | null {
    return html.match(/<div class="action-bar [^"]*">([\s\S]*?)<\/div>/)?.[1] ?? null;
  }

  it("keeps its button in the action bar, after the rows, on the first visit", () => {
    const html = show(trip({ interests: [] }));

    expect(html).toContain("What are you into?");
    expect(actionBar(html)).toMatch(/<button[^>]*>Save and find things to do<\/button>/);
    // Last on the screen, so the bar settles below the rows at the end.
    expect(html.indexOf("action-bar")).toBeGreaterThan(html.lastIndexOf("aria-pressed"));
  });

  it("does the same on a trip that keeps Discover quiet", () => {
    const html = show(trip({ interests: [], purpose: "business" }));

    expect(html).toContain("Kept quiet for this trip");
    expect(actionBar(html)).toMatch(/<button[^>]*disabled=""[^>]*>Turn suggestions on<\/button>/);
  });

  it("has no action bar once interests are picked", () => {
    expect(actionBar(show(trip()))).toBeNull();
  });

  it("names the picked interests in chips, each with a hidden line icon rather than an emoji", () => {
    const html = show(trip({ interests: ["food", "festivals"] }));

    for (const label of ["Eating", "Festivals &amp; shows"]) {
      expect(html).toMatch(
        new RegExp(`<span class="inline-flex items-center gap-1 rounded-badge[^"]*"><svg[^>]*aria-hidden="true"[^>]*>(?:(?!</?span)[\\s\\S])*?</svg>${label}</span>`),
      );
    }
    expect(html).not.toMatch(/🍜|🎭/u);
  });
});

describe("Discover's links out to AllTrails and eBird", () => {
  const outdoors = { interests: ["nature", "wildlife"] };

  /** A booking filed in a city, as the extractor files one. */
  function bookedIn(city: string, countryCode: string): TripItem {
    return {
      id: `i-${city}`,
      tripId: "t1",
      title: `Hotel in ${city}`,
      category: "booking",
      bookingKind: "lodging",
      source: "manual",
      place: { name: `Hotel in ${city}`, city, countryCode },
      confidence: 1,
      extractionMethod: "deterministic",
      createdAt: "2026-06-01T00:00:00Z",
    };
  }

  beforeEach(() => {
    view.current = undefined;
  });

  it("frames the whole country when no city is known", () => {
    const html = show(trip({ destinationCountries: ["PT"], ...outdoors }));

    expect(html).toContain(
      'href="https://www.alltrails.com/explore?b_tl_lat=42.2000&amp;b_tl_lng=-9.5000&amp;b_br_lat=36.9000&amp;b_br_lng=-6.2000"',
    );
    expect(html).toContain(">AllTrails: Portugal</span>");
    expect(html.match(/>AllTrails: /g)).toHaveLength(1);
    expect(html).toContain('href="https://ebird.org/region/PT"');
    expect(html).toContain(">eBird: Portugal</span>");
  });

  it("frames the city once one is filed, and not the country as well", () => {
    const html = show(trip({ destinationCountries: ["PT"], ...outdoors }), [], [bookedIn("Lisbon", "PT")]);

    expect(html).toContain(">AllTrails: Lisbon</span>");
    expect(html).not.toContain("AllTrails: Portugal");
  });

  it("does not mistake a country's name for a city inside another one", () => {
    // "Malaysia" contains "mal", which is how the place lists spell Malé, in the Maldives.
    const html = show(trip({ destinationCountries: ["MY"], ...outdoors }));

    expect(html).toContain(">AllTrails: Malaysia</span>");
    expect(html).toContain(">eBird: Malaysia</span>");
    expect(html).not.toContain("Maldives");
  });

  it("takes the country a city was filed under when the place lists cannot locate it", () => {
    const html = show(trip({ destinationCountries: ["ES", "PT"], ...outdoors }), [], [bookedIn("Sintra", "PT")]);

    expect(html).toContain(">AllTrails: Portugal</span>");
    expect(html).toContain(">eBird: Portugal</span>");
  });

  it("shows neither link without Outdoors or Wildlife", () => {
    const html = show(trip({ destinationCountries: ["PT"], interests: ["food"] }));

    expect(html).not.toContain("alltrails.com");
    expect(html).not.toContain("ebird.org");
  });
});

describe("Discover's map and its links to Tripadvisor", () => {
  const portugal = { destinationCountries: ["PT"], interests: ["food"] };

  /** A cached answer for the trip's default place, "Portugal", with two food picks. */
  function answered(): AppState["advice"] {
    const result: AdviceResult = {
      destination: "Portugal",
      sections: [
        {
          interestId: "food",
          suggestions: [
            // Only the city's centre, as most suggestions carry: the map must search by name.
            { id: "s1", interestId: "food", name: "Pastéis de Belém", why: "The custard tarts.", place: { name: "Pastéis de Belém", city: "Lisbon", point: { lat: 38.7223, lng: -9.1393 } }, tier: "web" },
            { id: "s2", interestId: "food", name: "Time Out Market", why: "Many stalls.", place: { name: "Time Out Market", city: "Lisbon" }, tier: "web" },
          ],
        },
      ],
      tiersUsed: ["web"],
      generatedAt: "2026-06-01T00:00:00Z",
    };
    return [{ tripId: "t1", key: adviceKey("Portugal", ["food"]), result }];
  }

  /** As React writes an attribute: "&" escaped. */
  const attribute = (value: string) => value.replaceAll("&", "&amp;");

  beforeEach(() => {
    view.current = undefined;
  });

  it("links to Tripadvisor's things to do for the place, before any search", () => {
    const html = show(trip(portugal));

    expect(html).toContain(`href="${attribute("https://www.tripadvisor.com/Search?q=Portugal&ssrc=A")}"`);
    expect(html).toContain(">Tripadvisor: Portugal</span>");
    // No suggestions yet, so nothing to put on a map.
    expect(html).not.toContain("<iframe");
  });

  it("maps the first suggestion before any is tapped, by its name and city", () => {
    const html = show(trip(portugal), answered());

    expect(html).toContain(
      `src="${attribute("https://www.google.com/maps?q=Past%C3%A9is%20de%20Bel%C3%A9m%2C%20Lisbon&z=15&output=embed")}"`,
    );
    expect(html).toContain('title="Map of Pastéis de Belém"');
    expect(html).toMatch(/<button[^>]*aria-pressed="true" aria-describedby="suggestion-map-hint"[^>]*>Pastéis de Belém</);
    expect(html).toMatch(/<button[^>]*aria-pressed="false" aria-describedby="suggestion-map-hint"[^>]*>Time Out Market</);
    expect(html).toContain('<span id="suggestion-map-hint" hidden="">Shows it on the map</span>');
    // Headings keep the place's own name: no label inside them renames them.
    expect(html).not.toContain('aria-label="Show');
    expect(html).toContain("lg:grid-cols-[minmax(0,1fr)_16rem]");
  });

  it("keeps one column when there is nothing to map", () => {
    // Festivals & shows alone, with no search yet: the calendar's section, and no map.
    const html = show(trip());

    expect(html).toContain("From Manifest");
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("lg:grid-cols-[minmax(0,1fr)_16rem]");
  });

  it("has no Tripadvisor link when it knows no place, only the trip's name", () => {
    const html = show(trip({ name: "New trip", destinationCountries: [], interests: ["food"] }));

    expect(html).not.toContain("tripadvisor.com");
    expect(html).not.toContain("Tripadvisor: New trip");
  });

  it("gives every suggestion its own Tripadvisor link", () => {
    const html = show(trip(portugal), answered());

    expect(html).toContain('href="https://www.tripadvisor.com/Search?q=Past%C3%A9is%20de%20Bel%C3%A9m%2C%20Lisbon"');
    expect(html).toContain('href="https://www.tripadvisor.com/Search?q=Time%20Out%20Market%2C%20Lisbon"');
    expect(html).toContain('aria-label="Reviews of Time Out Market on Tripadvisor"');
  });
});

describe("Discover's suggestions already on the trip", () => {
  beforeEach(() => {
    view.current = undefined;
  });

  it("shows a suggestion filed on an earlier visit as filed, so it cannot go in twice", () => {
    const result: AdviceResult = {
      destination: "Tokyo",
      sections: [
        {
          interestId: "food",
          suggestions: [{ id: "s1", interestId: "food", name: "Senso-ji", why: "The old temple.", place: { name: "Senso-ji", city: "Tokyo" }, tier: "web" }],
        },
      ],
      tiersUsed: ["web"],
      generatedAt: "2026-06-01T00:00:00Z",
    };
    // As the card files it: its name for the title, in its city, which makes Tokyo the place to look.
    const filed: TripItem = {
      id: "i1",
      tripId: "t1",
      title: "Senso-ji",
      category: "activity",
      source: "manual",
      place: { name: "Senso-ji", city: "Tokyo" },
      confidence: 0.7,
      extractionMethod: "llm",
      createdAt: "2026-06-01T00:00:00Z",
    };
    const html = show(trip({ destinationCountries: ["JP"], interests: ["food"] }), [{ tripId: "t1", key: adviceKey("Tokyo", ["food"]), result }], [filed]);

    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Filed ✓<\/button>/);
    expect(html).not.toContain("Add to trip");
  });
});

describe("Discover's sources", () => {
  /** A cached answer for "Portugal" with one pick from each of two tiers. */
  function answered(interests = ["food"]): AppState["advice"] {
    const result: AdviceResult = {
      destination: "Portugal",
      sections: [
        {
          interestId: "food",
          suggestions: [
            { id: "s1", interestId: "food", name: "Taberna", why: "Petiscos.", place: { name: "Taberna", city: "Lisbon" }, tier: "community" },
            { id: "s2", interestId: "food", name: "Cervejaria", why: "Seafood.", place: { name: "Cervejaria", city: "Lisbon" }, tier: "places" },
          ],
        },
      ],
      tiersUsed: ["community", "places"],
      generatedAt: "2026-06-01T00:00:00Z",
    };
    return [{ tripId: "t1", key: adviceKey("Portugal", interests), result }];
  }

  /** Every chip from the legend down: its classes and its text. */
  function chips(html: string): { className: string; text: string }[] {
    const below = html.slice(html.indexOf("Where these came from"));
    return [...below.matchAll(/<span class="(inline-flex items-center gap-1 rounded-badge[^"]*)">([^<]*)<\/span>/g)].map(
      (match) => ({ className: match[1], text: match[2] }),
    );
  }

  beforeEach(() => {
    view.current = undefined;
  });

  it("names each tier the same on its cards as in the legend above them", () => {
    const html = show(trip({ destinationCountries: ["PT"], interests: ["food"] }), answered());
    const texts = chips(html).map((chip) => chip.text);

    // The legend's two, then one on each card.
    expect(texts).toEqual(["Manifest’s list", "Google Places", "Manifest’s list", "Google Places"]);
    expect(html).not.toContain(">Community<");
    expect(html).not.toContain(">Places<");
  });

  it("draws where a suggestion came from in the neutral tone, not as good news or a warning", () => {
    const html = show(trip({ destinationCountries: ["PT"], interests: ["food"] }), answered());

    for (const chip of chips(html)) expect(chip.className).not.toMatch(/warning|ok|accent|critical/);
  });

  it("glues no arrow to a link out", () => {
    const outdoors = ["food", "nature", "wildlife"];
    const html = show(trip({ destinationCountries: ["PT"], interests: outdoors }), answered(outdoors));

    expect(html).toContain(">Maps</a>");
    expect(html).toContain(">Tripadvisor</a>");
    expect(html).not.toMatch(/[↗→›]/);
  });
});

describe("Discover's links to a suggestion's source", () => {
  /** A cached answer, as a restored backup can carry one, with a source link of each kind. */
  function linked(links: Record<string, string>): AppState["advice"] {
    const result: AdviceResult = {
      destination: "Portugal",
      sections: [
        {
          interestId: "food",
          suggestions: Object.entries(links).map(([name, url], index) => ({
            id: `s${index}`,
            interestId: "food",
            name,
            why: "Worth it.",
            place: { name, city: "Lisbon" },
            tier: "web" as const,
            attribution: `${name} source`,
            url,
          })),
        },
      ],
      tiersUsed: ["web"],
      generatedAt: "2026-06-01T00:00:00Z",
    };
    return [{ tripId: "t1", key: adviceKey("Portugal", ["food"]), result }];
  }

  beforeEach(() => {
    view.current = undefined;
  });

  it("links only to an https address, and shows nothing for any other kind", () => {
    const html = show(
      trip({ destinationCountries: ["PT"], interests: ["food"] }),
      linked({
        Secure: "https://www.timeout.com/lisbon",
        Plain: "http://plain.example/",
        Inline: "data:text/html,<p>hello</p>",
        Relative: "/trip",
        Scheme: "javascript:alert(1)",
        Broken: "not an address",
        Sneaky: "https:/trip",
        Pathlike: "https:evil.example/x",
      }),
    );

    expect(html).toContain('href="https://www.timeout.com/lisbon"');
    expect(html).toContain(">Secure source</a>");
    for (const name of ["Plain", "Inline", "Relative", "Scheme", "Broken"]) {
      // Every card is drawn; only its link to the source is left out.
      expect(html).toContain(`Reviews of ${name} on Tripadvisor`);
      expect(html, `${name}'s link`).not.toContain(`${name} source`);
    }
    expect(html).not.toContain("plain.example");
    expect(html).not.toContain("data:");
    // Parsed alone these are https, but a browser would open them as paths on
    // this site, so the link is the address as checked.
    expect(html).not.toContain('href="https:/trip"');
    expect(html).not.toContain('href="https:evil.example/x"');
    expect(html).toContain('href="https://trip/"');
  });
});

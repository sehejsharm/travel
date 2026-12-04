import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Trip, TripItem } from "@/lib/domain/types";
import type { AppState } from "@/lib/store/state";
import type { TripView } from "@/lib/store/use-store";

/*
 * The cabinet as static HTML, with the trip view stubbed so it renders as if
 * hydrated. The address holds whatever a test puts in it, the search box
 * starts with whatever a test types, and tapping a filter chip or the List
 * and Map toggle is calling the handler it was last drawn with.
 */
const view: { current?: TripView } = {};
vi.mock("@/lib/store/use-store", async (original) => ({
  ...(await original<typeof import("@/lib/store/use-store")>()),
  useTripView: () => view.current!,
}));

const address = { search: "" };
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(address.search),
}));
// The address is written through the History API, which sends no request.
const replaceState = vi.fn();
vi.stubGlobal("window", { history: { replaceState } });

const typed = { query: "" };
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    // The search box's text is the screen's one state that starts empty.
    useState: <S>(initial: S) => react.useState((initial === "" ? typed.query : initial) as S),
  };
});

/** The toggle buttons as last drawn, by their first words: "All", "Bookings", "map". */
const toggles = new Map<string, () => void>();
vi.mock("react/jsx-dev-runtime", async (original) => {
  const actual = await original<typeof import("react/jsx-dev-runtime")>();
  return {
    ...actual,
    jsxDEV: (...args: Parameters<typeof actual.jsxDEV>) => {
      const [type, props] = args as unknown as [unknown, Record<string, unknown>];
      if (type === "button" && props["aria-pressed"] !== undefined) {
        toggles.set(String([props.children].flat()[0]), props.onClick as () => void);
      }
      return actual.jsxDEV(...args);
    },
  };
});

const Cabinet = (await import("./page")).default;

const trip: Trip = {
  id: "t1",
  name: "Japan",
  homeCountry: "IN",
  startDate: "2026-12-01",
  endDate: "2026-12-07",
  travelers: [],
};

function item(overrides: Partial<TripItem>): TripItem {
  return {
    id: "i1",
    tripId: "t1",
    title: "Something",
    category: "activity",
    source: "manual",
    confidence: 1,
    extractionMethod: "deterministic",
    createdAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function show(items: TripItem[], search = ""): string {
  typed.query = search;
  const state = { trips: [trip], activeTripId: trip.id, items, checklist: [], advice: [] } as unknown as AppState;
  view.current = { state, trip, items, checklist: [], flags: [], hydrated: true, empty: false };
  return renderToStaticMarkup(createElement(Cabinet));
}

/** The rows' titles, in order, whether or not a title is its row's button (tested on its own below). */
function titles(html: string): string[] {
  return [...html.matchAll(/<h2 class="text-headline">(?:<button[^>]*>)?([^<]*)</g)].map((match) => match[1]);
}

beforeEach(() => {
  address.search = "";
  replaceState.mockClear();
  toggles.clear();
});

describe("the cabinet", () => {
  // In the order they were filed, which is not the order they happen in.
  const filed = [
    item({ id: "a", title: "Sumo", startsAt: "2026-12-04T13:00:00+09:00" }),
    item({ id: "b", title: "Bamboo grove", category: "place" }),
    item({ id: "c", title: "Museum", startsAt: "2026-12-03T10:00:00+09:00" }),
    item({ id: "d", title: "Flight home", category: "booking", startsAt: "2026-12-06T00:10:00+09:00" }),
    item({ id: "e", title: "Shrine", startsAt: "2026-12-05T07:00:00+09:00" }),
  ];

  it("lists what is on a day in date order, then what is not", () => {
    expect(titles(show(filed))).toEqual(["Museum", "Sumo", "Shrine", "Flight home", "Bamboo grove"]);
  });

  it("titles each row one level under the screen's heading", () => {
    const html = show(filed);

    expect(html).toContain("<h1");
    expect(html).not.toContain("<h3");
    expect(titles(html)).toHaveLength(filed.length);
  });

  it("says each row's category in words", () => {
    const html = show([item({ title: "Flight home", category: "booking", confirmationCode: "TG55PL" })]);

    expect(html).toContain("Bookings · Ref TG55PL");
    expect(html).toContain("Tap to schedule");
  });

  it("is one card of rows split by hairlines, with no row lifting or raised on its own", () => {
    const html = show(filed);

    expect(html.match(/rounded-card/g)).toHaveLength(1);
    expect(html).toMatch(/<ul class="stagger divide-y divide-line"/);
    expect(html).not.toMatch(/liftable|raised/);
    // Each row tints on hover as a timeline row does.
    expect(html.match(/class="press relative [^"]*hover:bg-surface-2/g)).toHaveLength(filed.length);
  });

  it("makes each title the button, stretched over its row, and rings the row while it has focus", () => {
    const html = show([item({ title: "Ghibli Museum" })]);

    expect(html).toMatch(
      /<div class="press relative [^"]*has-\[:focus-visible\]:outline-2[^"]*"><div[^>]*><h2 class="text-headline"><button type="button" class="[^"]*after:absolute after:inset-0[^"]*">Ghibli Museum<\/button><\/h2>/,
    );
  });

  it("leaves out a place name the title already says, and keeps one it does not", () => {
    const html = show([
      item({ id: "a", title: "Ghibli Museum", place: { name: "Ghibli Museum", city: "Mitaka" } }),
      item({
        id: "b",
        title: "AI142 DEL to HND",
        category: "booking",
        confirmationCode: "X4RT9K",
        place: { name: "Indira Gandhi International", city: "Delhi" },
      }),
    ]);

    expect(html).toContain(">Things to do</p>");
    expect(html).not.toContain("Things to do · Ghibli Museum");
    expect(html).toContain("Bookings · Indira Gandhi International · Ref X4RT9K");
  });

  it("keeps a place name that is only part of a word in the title", () => {
    const html = show([item({ title: "Seine river cruise", place: { name: "Ise" } })]);

    expect(html).toContain("Things to do · Ise");
  });
});

describe("searching the cabinet", () => {
  const trip = [
    item({
      id: "ai142",
      title: "AI142 DEL to HND",
      category: "booking",
      bookingKind: "flight",
      place: { name: "Indira Gandhi International", city: "Delhi" },
      arrivalPlace: { name: "Haneda", city: "Tokyo" },
    }),
    item({ id: "nh1", title: "NH1 HND to ITM", category: "booking", bookingKind: "flight" }),
    item({ id: "hotel", title: "Shinjuku Granbell", category: "booking", bookingKind: "lodging" }),
    item({ id: "ghibli", title: "Ghibli Museum", category: "activity" }),
    item({ id: "sumo", title: "Sumo", category: "activity" }),
    item({ id: "bamboo", title: "Bamboo grove", category: "place" }),
    item({ id: "kitkat", title: "Matcha Kit Kats", category: "purchase" }),
  ];

  const found = (search: string) => titles(show(trip, search)).sort();

  it("finds flights by the word, single or plural", () => {
    expect(found("flight")).toEqual(["AI142 DEL to HND", "NH1 HND to ITM"]);
    expect(found("Flights")).toEqual(["AI142 DEL to HND", "NH1 HND to ITM"]);
  });

  it("finds bookings, activities and purchases by their kind", () => {
    expect(found("booking")).toEqual(["AI142 DEL to HND", "NH1 HND to ITM", "Shinjuku Granbell"]);
    expect(found("hotel")).toEqual(["Shinjuku Granbell"]);
    expect(found("activity")).toEqual(["Ghibli Museum", "Sumo"]);
    expect(found("activities")).toEqual(["Ghibli Museum", "Sumo"]);
    expect(found("shopping")).toEqual(["Matcha Kit Kats"]);
  });

  it("finds a title by its plural", () => {
    expect(found("museums")).toEqual(["Ghibli Museum"]);
  });

  it("reads no plural into a word too short to have one", () => {
    expect(found("us")).toEqual(["Ghibli Museum"]);
  });

  it("finds an item that is no longer a booking by what it is now, not its old kind", () => {
    const moved = item({ title: "Tea ceremony", category: "activity", bookingKind: "flight" });

    expect(titles(show([moved], "flight"))).toEqual([]);
  });

  it("finds a flight by where it lands", () => {
    expect(found("Haneda")).toEqual(["AI142 DEL to HND"]);
    expect(found("tokyo")).toEqual(["AI142 DEL to HND"]);
  });

  it("wants every word typed, in any order", () => {
    expect(found("haneda flight")).toEqual(["AI142 DEL to HND"]);
    expect(found("haneda hotel")).toEqual([]);
  });

  it("counts on the chips only what the search finds", () => {
    const html = show(trip, "flight");

    expect(html).toMatch(/>All<span class="text-caption tabular">2<\/span>/);
    expect(html).toMatch(/>Bookings<span class="text-caption tabular">2<\/span>/);
    expect(html).toMatch(/>Things to do<span class="text-caption tabular">0<\/span>/);
  });

  it("counts everything with no search typed", () => {
    expect(show(trip)).toMatch(/>All<span class="text-caption tabular">7<\/span>/);
  });
});

describe("the cabinet's address", () => {
  const filed = [
    item({ id: "a", title: "Sumo" }),
    item({ id: "b", title: "Flight home", category: "booking" }),
  ];

  it("writes the filter chosen into the address", () => {
    show(filed);
    toggles.get("Bookings")!();

    expect(replaceState).toHaveBeenCalledWith(null, "", "?filter=booking");
  });

  it("drops the filter from the address for All", () => {
    address.search = "filter=booking";
    show(filed);
    toggles.get("All")!();

    expect(replaceState).toHaveBeenCalledWith(null, "", "/cabinet");
  });

  it("writes the map into the address, keeping the filter, and drops it for the list", () => {
    address.search = "filter=booking";
    show(filed);
    toggles.get("map")!();
    expect(replaceState).toHaveBeenLastCalledWith(null, "", "?filter=booking&view=map");

    address.search = "view=map";
    show(filed);
    toggles.get("list")!();
    expect(replaceState).toHaveBeenLastCalledWith(null, "", "/cabinet");
  });

  it("opens on the filter and the view the address holds", () => {
    address.search = "filter=booking&view=map";
    const html = show(filed);

    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>Bookings</);
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>map</);
    // Neither has a pin, so the map says so in place of the list.
    expect(html).toContain("Nothing to map yet");
    expect(titles(html)).toEqual([]);
  });

  it("draws the List and Map toggle on the shared control's neutral track", () => {
    const html = show(filed);

    expect(html).toContain("rounded-full bg-surface-2 p-1");
    expect(html).not.toContain("bg-accent/8");
  });
});

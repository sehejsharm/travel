import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DELETE_BUTTON_CLASSES, DESTRUCTIVE_BUTTON_CLASSES } from "@/components/styles";
import type { Trip, TripItem } from "@/lib/domain/types";
import type { AppState } from "@/lib/store/state";
import type { TripView } from "@/lib/store/use-store";

/* Trip settings as static HTML, with the trip view stubbed so it renders as if hydrated. */
const view: { current?: TripView } = {};
vi.mock("@/lib/store/use-store", async (original) => ({
  ...(await original<typeof import("@/lib/store/use-store")>()),
  useTripView: () => view.current!,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

/*
 * Pressing Delete is calling the handler the screen last drew it with.
 * useState keeps its values between static renders, call by call, so a
 * press can be drawn again.
 */
const remove: { press?: () => void } = {};
vi.mock("@/components/form", async (original) => {
  const actual = await original<typeof import("@/components/form")>();
  return {
    ...actual,
    DestructiveButton: (props: ComponentProps<typeof actual.DestructiveButton>) => {
      remove.press = () => props.onClick?.(undefined as never);
      return createElement(actual.DestructiveButton, props);
    },
  };
});
const slots: unknown[] = [];
let slot = 0;
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    useState: <S>(initial: S | (() => S)) => {
      const index = slot++;
      if (!(index in slots)) slots[index] = typeof initial === "function" ? (initial as () => S)() : initial;
      const update = (next: S | ((current: S) => S)) =>
        void (slots[index] = typeof next === "function" ? (next as (current: S) => S)(slots[index] as S) : next);
      return [slots[index] as S, update];
    },
  };
});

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

/** Two things filed for Lisbon, and one for Tokyo that a delete of Lisbon leaves alone. */
const items = [
  { id: "i1", tripId: "t2" },
  { id: "i2", tripId: "t2" },
  { id: "i3", tripId: "t1" },
] as TripItem[];

let filed = items;

/** The screen with Lisbon as the trip being looked at, and Tokyo beside it. */
function show(stored = items): string {
  slots.length = 0;
  filed = stored;
  return again();
}

/** The same screen drawn again, keeping whatever a press changed. */
function again(): string {
  slot = 0;
  const state = { trips: [tokyo, lisbon], activeTripId: lisbon.id, items: filed, checklist: [], advice: [] } as unknown as AppState;
  const mine = filed.filter((item) => item.tripId === lisbon.id);
  view.current = { state, trip: lisbon, items: mine, checklist: [], flags: [], hydrated: true, empty: false };
  return renderToStaticMarkup(createElement(TripSettings));
}

describe("the Trip settings header", () => {
  it("is titled for the screen, with the trip's name as the small label above", () => {
    const header = show().match(/<header[\s\S]*?<\/header>/)![0];

    expect(header).toMatch(/<h1[^>]*>Trip settings<\/h1>/);
    expect(header.slice(0, header.indexOf("<h1"))).toContain("Lisbon");
    expect(header).toContain("Wed 14 Oct – Thu 22 Oct");
  });

  it("says a trip with no dates yet has none, rather than its placeholder window", () => {
    Object.assign(lisbon, { datesTbd: true });
    try {
      const header = show().match(/<header[\s\S]*?<\/header>/)![0];
      expect(header).toContain("No dates yet");
      expect(header).not.toContain("14 Oct");
    } finally {
      delete lisbon.datesTbd;
    }
  });

  it("marks the travellers, so a passport or insurance finding on Checks can open them", () => {
    // Clear of the sticky header, which grows by the notch in the installed app.
    expect(show()).toContain('<section id="travellers" class="scroll-mt-[calc(5rem+env(safe-area-inset-top,0px))]"');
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

describe("deleting the trip", () => {
  /** The class of the button with these words, drawn with its bin first. */
  const buttonClass = (html: string, words: string) =>
    html.match(new RegExp(`<button class="([^"]*)"><svg[^>]*aria-hidden="true"[^>]*>(?:(?!</svg>)[\\s\\S])*</svg>${words}</button>`))?.[1];

  it("is neutral until the confirm step, then red and says what goes", () => {
    expect(buttonClass(show(), "Delete this trip")).toContain(DELETE_BUTTON_CLASSES);

    remove.press!();

    expect(buttonClass(again(), "Tap again to delete “Lisbon” and its 2 items")).toContain(DESTRUCTIVE_BUTTON_CLASSES);
  });

  it("counts one item as one, and names no items when the trip has none", () => {
    show(items.slice(1));
    remove.press!();
    expect(again()).toContain("</svg>Tap again to delete “Lisbon” and its 1 item</button>");

    show(items.slice(2));
    remove.press!();
    expect(again()).toContain("</svg>Tap again to delete “Lisbon”</button>");
  });
});

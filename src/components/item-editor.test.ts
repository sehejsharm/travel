import { createElement, type ComponentProps, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Trip, TripItem } from "@/lib/domain/types";
import { airportPlace } from "@/lib/reference/airports";

/* The item sheet as static HTML: the sheet portals on the client only, so here it draws in place. */
vi.mock("./sheet", () => ({
  Sheet: ({ children, footer }: { children: ReactNode; footer?: ReactNode }) =>
    createElement("section", null, children, footer),
}));

/*
 * Pressing Save or Delete is calling the handler the sheet last drew it with.
 * The price and time fields start as a test types them, and the store's writes are
 * stubbed so what would be saved can be read. useState keeps its values
 * between static renders, call by call, so a press can be drawn again.
 */
const save: { press?: () => void } = {};
const remove: { press?: () => void } = {};
vi.mock("./form", async (original) => {
  const actual = await original<typeof import("./form")>();
  return {
    ...actual,
    PrimaryButton: (props: ComponentProps<typeof actual.PrimaryButton>) => {
      save.press = () => props.onClick?.(undefined as never);
      return createElement(actual.PrimaryButton, props);
    },
    DestructiveButton: (props: ComponentProps<typeof actual.DestructiveButton>) => {
      remove.press = () => props.onClick?.(undefined as never);
      return createElement(actual.DestructiveButton, props);
    },
  };
});
const typed: { costAmount?: string; costCurrency?: string; startsAt?: string; endsAt?: string } = {};
const slots: unknown[] = [];
let slot = 0;
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    useState: <S>(initial: S | (() => S)) => {
      const index = slot++;
      if (!(index in slots)) {
        const value = typeof initial === "function" ? (initial as () => S)() : initial;
        slots[index] = value && typeof value === "object" && "costAmount" in value ? { ...value, ...typed } : value;
      }
      const update = (next: S | ((current: S) => S)) =>
        void (slots[index] = typeof next === "function" ? (next as (current: S) => S)(slots[index] as S) : next);
      return [slots[index] as S, update];
    },
  };
});
vi.mock("@/lib/store/state", async (original) => ({
  ...(await original<typeof import("@/lib/store/state")>()),
  updateItem: vi.fn(),
  removeItem: vi.fn(),
}));

const { ItemEditor } = await import("./item-editor");
const { removeItem, updateItem } = await import("@/lib/store/state");
const { DELETE_BUTTON_CLASSES, DESTRUCTIVE_BUTTON_CLASSES } = await import("./styles");

const trip: Trip = {
  id: "t1",
  name: "Tokyo",
  homeCountry: "GB",
  destinationCountries: ["JP"],
  startDate: "2026-10-14",
  endDate: "2026-10-22",
  travelers: [],
};

/* Scheduled, so the sheet offers to send it back to ideas. */
const item: TripItem = {
  id: "i1",
  tripId: "t1",
  title: "Senso-ji",
  category: "place",
  source: "manual",
  startsAt: "2026-10-15T09:00:00+09:00",
  endsAt: "2026-10-15T11:00:00+09:00",
  confidence: 1,
  extractionMethod: "deterministic",
  createdAt: "2026-09-01T00:00:00Z",
};

/** A fresh sheet. */
function show(onClose: () => void = () => undefined, shown: TripItem = item): string {
  slots.length = 0;
  return again(onClose, shown);
}

/** The same sheet drawn again, keeping whatever a press changed. */
function again(onClose: () => void = () => undefined, shown: TripItem = item): string {
  slot = 0;
  return renderToStaticMarkup(createElement(ItemEditor, { item: shown, trip, onClose }));
}

describe("the item sheet", () => {
  it("labels clearing the time with a colon, not a dash", () => {
    const html = show();

    expect(html).toMatch(/<button [^>]*>Clear: send back to ideas<\/button>/);
    expect(html).not.toContain("Clear —");
  });

  it("offers no currency in words, not as a dash", () => {
    const html = show();

    expect(html).toMatch(/<option value=""[^>]*>No currency<\/option>/);
    expect(html).not.toMatch(/<option[^>]*>—</);
  });
});

describe("the item sheet's booking type", () => {
  it("names each type in words, as Fill in by hand does", () => {
    slots.length = 0;
    slot = 0;
    const html = renderToStaticMarkup(
      createElement(ItemEditor, { item: { ...item, category: "booking", bookingKind: "rail" }, trip, onClose: () => undefined }),
    );
    const options = [...html.matchAll(/<option value="(\w+)"[^>]*>([^<]*)<\/option>/g)]
      .filter((match) => ["flight", "lodging", "rail", "car", "tour", "other"].includes(match[1]))
      .map((match) => match[2]);

    expect(options).toEqual(["Flight", "Lodging", "Train", "Car", "Tour", "Other"]);
  });
});

describe("the item sheet's price", () => {
  const focus = vi.fn();
  const getElementById = vi.fn((id: string) => ({ id, focus }));

  beforeEach(() => {
    vi.mocked(updateItem).mockClear();
    focus.mockClear();
    getElementById.mockClear();
    vi.stubGlobal("document", { getElementById });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete typed.costAmount;
    delete typed.costCurrency;
  });

  it("says a price that is not an amount, and Save keeps the sheet open on it", () => {
    typed.costAmount = "abc";
    typed.costCurrency = "JPY";
    const onClose = vi.fn();
    const html = show(onClose);
    save.press!();

    expect(html).toMatch(/<input id="item-editor-costAmount"[^>]*aria-invalid="true"/);
    expect(html).toContain("Not an amount");
    expect(updateItem).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(getElementById).toHaveBeenCalledWith("item-editor-costAmount");
    expect(focus).toHaveBeenCalled();
  });

  it("asks for a currency for an amount with none, rather than dropping the price", () => {
    typed.costAmount = "1200";
    typed.costCurrency = "";
    const onClose = vi.fn();
    const html = show(onClose);
    save.press!();

    expect(html).toContain("Pick a currency");
    expect(updateItem).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(getElementById).toHaveBeenCalledWith("item-editor-costCurrency");
  });

  it("saves a price written with thousands", () => {
    typed.costAmount = "52,400";
    typed.costCurrency = "INR";
    const onClose = vi.fn();
    const html = show(onClose);
    save.press!();

    expect(html).not.toContain("Not an amount");
    expect(updateItem).toHaveBeenCalledTimes(1);
    expect(vi.mocked(updateItem).mock.calls[0][1].cost).toEqual({ amount: 52400, currency: "INR" });
    expect(onClose).toHaveBeenCalled();
  });

  it("shows a currency the list lacks as the one picked, since Save keeps it", () => {
    typed.costAmount = "120";
    typed.costCurrency = "CHF";

    expect(show()).toMatch(/<option value="CHF" selected="">CHF<\/option>/);
  });

  it("shows the currency typed with the amount, not the one picked, since Save keeps that one", () => {
    typed.costAmount = "$2000";
    typed.costCurrency = "INR";

    expect(show()).toMatch(/<option value="USD" selected="">USD<\/option>/);
  });

  it("shows rupees typed with the amount when no currency is picked", () => {
    typed.costAmount = "₹1,50,000";
    typed.costCurrency = "";
    const html = show();

    expect(html).toMatch(/<option value="INR" selected="">INR<\/option>/);
    expect(html).not.toContain("Pick a currency");
  });

  it("saves no price when none is typed, and asks for nothing", () => {
    const onClose = vi.fn();
    const html = show(onClose);
    save.press!();

    expect(html).not.toMatch(/Not an amount|Pick a currency/);
    expect(vi.mocked(updateItem).mock.calls[0][1].cost).toBeUndefined();
    expect(onClose).toHaveBeenCalled();
  });

  it("files a booking's first price as booked, as Fill in by hand does", () => {
    typed.costAmount = "100";
    typed.costCurrency = "JPY";
    show(undefined, { ...item, category: "booking", bookingKind: "lodging" });
    save.press!();

    expect(vi.mocked(updateItem).mock.calls[0][1].costStatus).toBe("actual");
  });
});

describe("the item sheet's times", () => {
  const focus = vi.fn();
  const getElementById = vi.fn((id: string) => ({ id, focus }));

  beforeEach(() => {
    vi.mocked(updateItem).mockClear();
    focus.mockClear();
    getElementById.mockClear();
    vi.stubGlobal("document", { getElementById });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete typed.startsAt;
    delete typed.endsAt;
  });

  it("says an end before the start, and Save keeps the sheet open on it", () => {
    typed.endsAt = "2026-10-15T08:00";
    const onClose = vi.fn();
    const html = show(onClose);
    save.press!();

    expect(html).toMatch(/<input id="item-editor-endsAt"[^>]*aria-invalid="true"/);
    expect(html).toContain("Ends before it starts");
    expect(updateItem).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(getElementById).toHaveBeenCalledWith("item-editor-endsAt");
    expect(focus).toHaveBeenCalled();
  });

  it("puts a flight's new arrival on its arrival's clock", () => {
    typed.endsAt = "2026-10-15T20:00";
    show(undefined, {
      ...item,
      category: "booking",
      bookingKind: "flight",
      place: airportPlace("DEL"),
      arrivalPlace: airportPlace("HND"),
      startsAt: "2026-10-15T09:00:00+05:30",
      endsAt: undefined,
    });
    save.press!();

    expect(vi.mocked(updateItem).mock.calls[0][1].endsAt).toBe("2026-10-15T20:00:00+09:00");
  });

  it("holds a flight's new arrival on another clock to no minimum, since it can read earlier", () => {
    typed.endsAt = "2026-10-15T10:00";
    const html = show(undefined, {
      ...item,
      category: "booking",
      bookingKind: "flight",
      place: airportPlace("HND"),
      arrivalPlace: airportPlace("LAX"),
      startsAt: "2026-10-15T17:00:00+09:00",
      endsAt: undefined,
    });
    save.press!();

    expect(html.match(/<input id="item-editor-endsAt"[^>]*>/)?.[0]).not.toContain("min=");
    expect(vi.mocked(updateItem).mock.calls[0][1].endsAt).toBe("2026-10-15T10:00:00-05:00");
  });

  it("puts a new end on the start's clock when the item has no place", () => {
    typed.startsAt = "2026-10-19T09:00";
    typed.endsAt = "2026-10-19T10:00";
    slots.length = 0;
    slot = 0;
    const html = renderToStaticMarkup(
      createElement(ItemEditor, {
        item: { ...item, startsAt: "2026-10-15T09:00:00+05:30", endsAt: undefined },
        trip: {
          ...trip,
          destinationCountries: ["IN", "JP"],
          legs: [
            { id: "l1", countryCode: "IN", startDate: "2026-10-14", endDate: "2026-10-17" },
            { id: "l2", countryCode: "JP", startDate: "2026-10-17", endDate: "2026-10-22" },
          ],
        },
        onClose: () => undefined,
      }),
    );
    save.press!();

    expect(html).not.toContain("Ends before it starts");
    expect(vi.mocked(updateItem).mock.calls[0][1].endsAt).toBe("2026-10-19T10:00:00+05:30");
  });

  it("puts an idea with no place on the trip's clock for its day", () => {
    typed.startsAt = "2026-10-14T09:00";
    show(undefined, { ...item, startsAt: undefined, endsAt: undefined });
    save.press!();

    expect(vi.mocked(updateItem).mock.calls[0][1].startsAt).toBe("2026-10-14T09:00:00+09:00");
  });
});

describe("the item sheet's delete", () => {
  /** The class of the button with these words, drawn with its bin first. */
  const buttonClass = (html: string, words: string) =>
    html.match(new RegExp(`<button class="([^"]*)"><svg[^>]*aria-hidden="true"[^>]*>(?:(?!</svg>)[\\s\\S])*</svg>${words}</button>`))?.[1];

  it("is neutral until the confirm step, then red with words that say what goes", () => {
    vi.mocked(removeItem).mockClear();
    const onClose = vi.fn();
    expect(buttonClass(show(onClose), "Delete this item")).toContain(DELETE_BUTTON_CLASSES);

    remove.press!();
    const html = again(onClose);

    expect(buttonClass(html, "Tap again to delete “Senso-ji”")).toContain(DESTRUCTIVE_BUTTON_CLASSES);
    expect(removeItem).not.toHaveBeenCalled();

    remove.press!();
    expect(removeItem).toHaveBeenCalledWith("i1");
    expect(onClose).toHaveBeenCalled();
  });
});

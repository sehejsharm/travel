import { createElement, type ComponentProps, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Trip, TripItem } from "@/lib/domain/types";

/* The item sheet as static HTML: the sheet portals on the client only, so here it draws in place. */
vi.mock("./sheet", () => ({
  Sheet: ({ children, footer }: { children: ReactNode; footer?: ReactNode }) =>
    createElement("section", null, children, footer),
}));

/*
 * Pressing Save is calling the handler the sheet last drew it with. The price
 * fields start as a test types them, and the store's writes are stubbed so
 * what would be saved can be read.
 */
const save: { press?: () => void } = {};
vi.mock("./form", async (original) => {
  const actual = await original<typeof import("./form")>();
  return {
    ...actual,
    PrimaryButton: (props: ComponentProps<typeof actual.PrimaryButton>) => {
      save.press = () => props.onClick?.(undefined as never);
      return createElement(actual.PrimaryButton, props);
    },
  };
});
const typed: { costAmount?: string; costCurrency?: string } = {};
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    useState: <S>(initial: S | (() => S)) =>
      react.useState(() => {
        const value = typeof initial === "function" ? (initial as () => S)() : initial;
        return value && typeof value === "object" && "costAmount" in value ? { ...value, ...typed } : value;
      }),
  };
});
vi.mock("@/lib/store/state", async (original) => ({
  ...(await original<typeof import("@/lib/store/state")>()),
  updateItem: vi.fn(),
}));

const { ItemEditor } = await import("./item-editor");
const { updateItem } = await import("@/lib/store/state");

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

function show(onClose: () => void = () => undefined): string {
  return renderToStaticMarkup(createElement(ItemEditor, { item, trip, onClose }));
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

  it("saves no price when none is typed, and asks for nothing", () => {
    const onClose = vi.fn();
    const html = show(onClose);
    save.press!();

    expect(html).not.toMatch(/Not an amount|Pick a currency/);
    expect(vi.mocked(updateItem).mock.calls[0][1].cost).toBeUndefined();
    expect(onClose).toHaveBeenCalled();
  });
});

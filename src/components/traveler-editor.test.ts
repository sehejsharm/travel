import { createElement, type ComponentProps, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Traveler } from "@/lib/domain/types";
import { DELETE_BUTTON_CLASSES, DESTRUCTIVE_BUTTON_CLASSES } from "./styles";

/* The traveller sheet as static HTML: the sheet portals on the client only, so here it draws in place. */
vi.mock("./sheet", () => ({
  Sheet: ({ children, footer }: { children: ReactNode; footer?: ReactNode }) =>
    createElement("section", null, children, footer),
}));

/*
 * Pressing Remove is calling the handler the sheet last drew it with, with
 * the store's write stubbed. useState keeps its values between static
 * renders, call by call, so a press can be drawn again.
 */
const remove: { press?: () => void } = {};
vi.mock("./form", async (original) => {
  const actual = await original<typeof import("./form")>();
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
vi.mock("@/lib/store/state", async (original) => ({
  ...(await original<typeof import("@/lib/store/state")>()),
  removeTraveler: vi.fn(),
}));

const { TravelerEditor } = await import("./traveler-editor");
const { removeTraveler } = await import("@/lib/store/state");

const html = renderToStaticMarkup(
  createElement(TravelerEditor, {
    tripId: "t1",
    traveler: null,
    homeCountry: "GB",
    open: true,
    onClose: () => undefined,
  }),
);

describe("the traveller sheet", () => {
  it("explains Flying from in whole sentences, not across a dash", () => {
    expect(html).toContain(
      "Sets their plugs, voltage, jet lag and the customs allowance they come home to. The passport above still decides the visa.",
    );
    expect(html).not.toContain("—");
  });
});

describe("the traveller sheet's remove", () => {
  const asha: Traveler = { id: "p1", name: "Asha Rao", passportCountry: "IN", passportExpiry: "2031-01-01" };
  const onClose = vi.fn();
  const draw = () => {
    slot = 0;
    return renderToStaticMarkup(
      createElement(TravelerEditor, { tripId: "t1", traveler: asha, homeCountry: "IN", open: true, onClose }),
    );
  };
  /** The class of the button with these words, drawn with its bin first. */
  const buttonClass = (html: string, words: string) =>
    html.match(new RegExp(`<button class="([^"]*)"><svg[^>]*aria-hidden="true"[^>]*>(?:(?!</svg>)[\\s\\S])*</svg>${words}</button>`))?.[1];

  it("is neutral until the confirm step, then red and names who goes", () => {
    slots.length = 0;
    expect(buttonClass(draw(), "Remove traveller")).toContain(DELETE_BUTTON_CLASSES);

    remove.press!();

    expect(buttonClass(draw(), "Tap again to remove Asha Rao")).toContain(DESTRUCTIVE_BUTTON_CLASSES);
    expect(removeTraveler).not.toHaveBeenCalled();

    remove.press!();
    expect(removeTraveler).toHaveBeenCalledWith("t1", "p1");
    expect(onClose).toHaveBeenCalled();
  });
});

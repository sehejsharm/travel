import { createElement, type ComponentProps, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/*
 * The introduction as static HTML, at a chosen step. The server render takes
 * it as already seen and shows nothing, so here it answers "not seen yet";
 * the step counter, its one numeric state, starts where the test asks; and
 * the sheet, which portals on the client only, draws its contents in place.
 */
const at = { step: 0 };

vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    useSyncExternalStore: <T>(
      subscribe: (onChange: () => void) => () => void,
      getSnapshot: () => T,
      getServerSnapshot?: () => T,
    ) =>
      react.useSyncExternalStore(
        subscribe,
        getSnapshot,
        getSnapshot.name === "alreadySeen" ? () => false as T : getServerSnapshot,
      ),
    useState: <S>(initial: S) => react.useState(typeof initial === "number" ? (at.step as S) : initial),
  };
});

vi.mock("./sheet", () => ({
  Sheet: ({ children, footer }: { children: ReactNode; footer?: ReactNode }) =>
    createElement("section", null, children, footer),
}));

/*
 * Pressing the main button is calling the handler it was given on the last
 * render, with the router stubbed so where it goes can be read.
 */
const button: { press?: () => void } = {};
vi.mock("./form", async (original) => {
  const actual = await original<typeof import("./form")>();
  return {
    ...actual,
    PrimaryButton: (props: ComponentProps<typeof actual.PrimaryButton>) => {
      button.press = () => props.onClick?.(undefined as never);
      return createElement(actual.PrimaryButton, props);
    },
  };
});
const router = { push: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const { Onboarding } = await import("./onboarding");

function show(step: number): string {
  at.step = step;
  return renderToStaticMarkup(createElement(Onboarding));
}

describe("the introduction", () => {
  it("breaks no sentence with a dash on any step", () => {
    for (const step of [0, 1, 2, 3]) expect(show(step)).not.toContain("—");
  });

  it("explains what comes back filed after a colon", () => {
    expect(show(1)).toContain(
      "Dates, prices, confirmation numbers and a place on the map: pulled out and sorted into your cabinet, without you typing any of it.",
    );
  });

  it("joins working with no signal to why it matters with a comma", () => {
    expect(show(3)).toContain(
      "No account, and it works with no signal, exactly when you need a booking reference most.",
    );
  });
});

describe("the introduction's last button", () => {
  it("opens a new trip, as Start my trip promises, and marks the tour as seen", () => {
    router.push.mockClear();
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { getItem: () => null, setItem });
    expect(show(3)).toContain("Start my trip");
    button.press!();

    expect(router.push).toHaveBeenCalledWith("/trip/new");
    expect(setItem).toHaveBeenCalledWith("manifest.onboarding.v1", "1");
    vi.unstubAllGlobals();
  });

  it("goes nowhere before the last step", () => {
    router.push.mockClear();
    show(0);
    button.press!();

    expect(router.push).not.toHaveBeenCalled();
  });
});

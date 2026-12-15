import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

/*
 * The install card as static HTML. A server render takes the server snapshot,
 * which hides the card; here it takes the client's, as it does once hydrated.
 * Chromium shows the card only once the browser has offered its prompt, so a
 * test can hand the card that offer as its first state.
 */
const offered: { event: unknown } = { event: null };
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    useSyncExternalStore: <T>(subscribe: (onChange: () => void) => () => void, getSnapshot: () => T) =>
      react.useSyncExternalStore(subscribe, getSnapshot, getSnapshot),
    useState: <S>(initial: S) => react.useState((initial === null ? offered.event : initial) as S),
  };
});

const { InstallPrompt } = await import("./install-prompt");

function show(userAgent: string): string {
  vi.stubGlobal("localStorage", { getItem: () => null });
  vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
  vi.stubGlobal("navigator", { userAgent });
  return renderToStaticMarkup(createElement(InstallPrompt));
}

afterEach(() => {
  vi.unstubAllGlobals();
  offered.event = null;
});

describe("the install card", () => {
  it("tells an iPhone that the Home Screen keeps the trips, and starts empty", () => {
    const html = show(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    );

    expect(html).toContain("Safari stops clearing your trips after a week away.");
    expect(html).toContain("The Home Screen app starts empty: export a backup here first, then restore it in the app.");
  });

  it("keeps Chromium's words as they were", () => {
    offered.event = { prompt: async () => undefined, userChoice: Promise.resolve({ outcome: "dismissed" }) };
    const html = show(
      "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    );

    expect(html).toContain("It opens instantly, runs full screen, and works with no signal.");
    expect(html).not.toContain("Home Screen app");
  });
});

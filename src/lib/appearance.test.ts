import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readAppearance, setAppearance, subscribeAppearance } from "./appearance";

/*
 * A page with the root layout's two theme-color metas, one per scheme, and
 * this device's storage. Both are stand-ins: the tests run without a browser.
 */
let stored: Map<string, string>;
let root: { dataset: Record<string, string> };
let metas: { media: string; content: string }[];
const events = new EventTarget();

beforeEach(() => {
  stored = new Map();
  root = { dataset: {} };
  metas = [
    { media: "(prefers-color-scheme: light)", content: "#f3f7f6" },
    { media: "(prefers-color-scheme: dark)", content: "#0f1719" },
  ];
  vi.stubGlobal("localStorage", {
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  });
  vi.stubGlobal("document", {
    documentElement: root,
    querySelectorAll: (selector: string) => (selector === 'meta[name="theme-color"]' ? metas : []),
  });
  vi.stubGlobal("window", events);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const contents = () => metas.map((meta) => meta.content);

describe("the appearance choice", () => {
  it("matches the phone until something is chosen", () => {
    expect(readAppearance()).toBe("system");
  });

  it("goes dark on a light phone: the page, the browser's bar, and the next visit", () => {
    setAppearance("dark");

    // The key and value the root layout's script reads before paint.
    expect(stored.get("manifest.theme")).toBe("dark");
    expect(root.dataset.theme).toBe("dark");
    expect(contents()).toEqual(["#0f1719", "#0f1719"]);
    expect(readAppearance()).toBe("dark");
  });

  it("goes light on a dark phone", () => {
    setAppearance("light");

    expect(stored.get("manifest.theme")).toBe("light");
    expect(root.dataset.theme).toBe("light");
    expect(contents()).toEqual(["#f3f7f6", "#f3f7f6"]);
    expect(readAppearance()).toBe("light");
  });

  it("hands everything back to the phone when Match phone is chosen", () => {
    setAppearance("dark");
    setAppearance("system");

    expect(stored.has("manifest.theme")).toBe(false);
    expect(root.dataset).not.toHaveProperty("theme");
    // Each meta back to its own scheme's colour.
    expect(contents()).toEqual(["#f3f7f6", "#0f1719"]);
    expect(readAppearance()).toBe("system");
  });

  it("ignores a theme it does not know", () => {
    root.dataset.theme = "sepia";
    expect(readAppearance()).toBe("system");
  });

  it("still changes the page when storage is blocked", () => {
    const blocked = () => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    };
    vi.stubGlobal("localStorage", { setItem: blocked, removeItem: blocked });

    setAppearance("dark");

    expect(root.dataset.theme).toBe("dark");
    expect(contents()).toEqual(["#0f1719", "#0f1719"]);
    // The control says what the page shows, so Dark stays checked.
    expect(readAppearance()).toBe("dark");
  });

  it("tells a subscriber each time the choice changes, until it unsubscribes", () => {
    const heard = vi.fn();
    const unsubscribe = subscribeAppearance(heard);

    setAppearance("light");
    setAppearance("system");
    unsubscribe();
    setAppearance("dark");

    expect(heard).toHaveBeenCalledTimes(2);
  });
});

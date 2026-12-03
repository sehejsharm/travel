import { readFileSync } from "node:fs";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import RootLayout, { viewport } from "./layout";

/** The pre-paint script's source, found in the layout's element tree without rendering the shell. */
function prePaintScript(): string {
  const tree = RootLayout({ children: null } as never) as ReactElement;
  const found: string[] = [];
  (function walk(node: unknown) {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!node || typeof node !== "object" || !("props" in node)) return;
    const props = (node as ReactElement<{ children?: unknown; dangerouslySetInnerHTML?: { __html: string } }>).props;
    if (props.dangerouslySetInnerHTML) found.push(props.dangerouslySetInnerHTML.__html);
    walk(props.children);
  })(tree);
  return found[0];
}

/** A theme-color meta as the browser holds it. */
type Meta = { content: string; setAttribute: (name: string, value: string) => void };
const meta = (content: string): Meta => ({
  content,
  setAttribute(name, value) {
    if (name === "content") this.content = value;
  },
});

/**
 * The script run against a stand-in page: storage holds these keys, and the
 * head holds these theme-color metas so far. `headChanged` runs what the
 * script asked to watch, as the browser does once React adds metas to the
 * head, at load or after a route change.
 */
function run(pathname: string, stored: Record<string, string>, metas: Meta[] = []) {
  const dataset: Record<string, string> = {};
  const head = {};
  const watchers: (() => void)[] = [];
  const document = {
    documentElement: { dataset },
    head,
    querySelectorAll: (selector: string) => (selector === 'meta[name="theme-color"]' ? metas : []),
  };
  class MutationObserver {
    constructor(private readonly callback: () => void) {}
    observe(target: unknown, options: { childList?: boolean }) {
      if (target === head && options.childList) watchers.push(this.callback);
    }
  }
  const storage = { getItem: (key: string) => stored[key] ?? null };
  new Function("localStorage", "location", "document", "MutationObserver", prePaintScript())(
    storage,
    { pathname },
    document,
    MutationObserver,
  );
  return { dataset, metas, headChanged: () => watchers.forEach((watcher) => watcher()) };
}

function firstRun(pathname: string, state: string | null): string | undefined {
  return run(pathname, state === null ? {} : { "manifest.state.v2": state }).dataset.firstRun;
}

describe("the splash's first-run hold", () => {
  it("holds for someone new to Manifest", () => {
    expect(firstRun("/", null)).toBe("true");
    expect(firstRun("/trip/new", null)).toBe("true");
  });

  it("does not hold for someone who has used it before", () => {
    expect(firstRun("/", '{"trips":[]}')).toBeUndefined();
  });

  it("does not keep a shared trip waiting, though whoever opens it is nearly always new", () => {
    expect(firstRun("/share", null)).toBeUndefined();
    expect(firstRun("/share/", null)).toBeUndefined();
  });

  it("still holds for someone new who has already picked a theme", () => {
    expect(run("/", { "manifest.theme": "dark" }).dataset.firstRun).toBe("true");
  });
});

describe("the Light, Dark or Match phone choice, before first paint", () => {
  it("applies a dark choice, and points every theme-color meta at the dark page", () => {
    const page = run("/", { "manifest.state.v2": "{}", "manifest.theme": "dark" }, [
      meta("#f3f7f6"),
      meta("#0f1719"),
    ]);
    expect(page.dataset.theme).toBe("dark");
    expect(page.metas.map((m) => m.content)).toEqual(["#0f1719", "#0f1719"]);
  });

  it("applies a light choice the same way", () => {
    const page = run("/", { "manifest.theme": "light" }, [meta("#f3f7f6"), meta("#0f1719")]);
    expect(page.dataset.theme).toBe("light");
    expect(page.metas.map((m) => m.content)).toEqual(["#f3f7f6", "#f3f7f6"]);
  });

  it("repaints the metas React adds later, at load or after a route change, which hold their media query's colour", () => {
    const page = run("/", { "manifest.theme": "dark" }, [meta("#0f1719"), meta("#0f1719")]);
    // A tap on a tab: React mounts the head again and adds a fresh light meta.
    page.metas.push(meta("#f3f7f6"));
    page.headChanged();
    expect(page.metas.map((m) => m.content)).toEqual(["#0f1719", "#0f1719", "#0f1719"]);
  });

  it("follows a choice made on More after load, as setAppearance sets data-theme", () => {
    const page = run("/", {}, [meta("#f3f7f6"), meta("#0f1719")]);
    page.dataset.theme = "dark";
    page.metas.push(meta("#f3f7f6"));
    page.headChanged();
    expect(page.metas.map((m) => m.content)).toEqual(["#0f1719", "#0f1719", "#0f1719"]);

    page.dataset.theme = "light";
    page.metas.push(meta("#0f1719"));
    page.headChanged();
    expect(page.metas.map((m) => m.content)).toEqual(["#f3f7f6", "#f3f7f6", "#f3f7f6", "#f3f7f6"]);
  });

  it("matches the phone when nothing, or nothing it knows, is stored", () => {
    const cases: Record<string, string>[] = [{}, { "manifest.theme": "sepia" }];
    for (const stored of cases) {
      const page = run("/", stored, [meta("#f3f7f6"), meta("#0f1719")]);
      page.headChanged();
      expect(page.dataset.theme).toBeUndefined();
      expect(page.metas.map((m) => m.content)).toEqual(["#f3f7f6", "#0f1719"]);
    }
  });

  it("gives the browser's bar each mode's page colour", () => {
    const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8");
    const bg = [...css.matchAll(/--bg: (#[0-9a-f]{6});/g)].map((match) => match[1]);
    expect(viewport.themeColor).toEqual([
      { media: "(prefers-color-scheme: light)", color: bg[0] },
      { media: "(prefers-color-scheme: dark)", color: bg[1] },
    ]);
    expect(prePaintScript()).toContain(JSON.stringify({ light: bg[0], dark: bg[1] }));
  });
});

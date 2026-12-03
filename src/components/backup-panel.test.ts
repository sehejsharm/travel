import { createElement, type ButtonHTMLAttributes, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Backup } from "@/lib/store/backup";
import type { AppState } from "@/lib/store/state";
import { DELETE_BUTTON_CLASSES, DESTRUCTIVE_BUTTON_CLASSES } from "./styles";

/*
 * Pressing the panel's buttons without a browser. useState keeps its values
 * between static renders, slot by slot in the order the panel asks for them,
 * so a test can set the panel up, press, and render what the press left.
 */
const STATE = ["pending", "message", "error", "quota", "confirmWipe"] as const;
const slots: unknown[] = [];
let slot = 0;
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    useState: <S>(initial: S) => {
      const index = slot++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index] as S, (next: S) => void (slots[index] = next)];
    },
  };
});

const presses: Record<string, () => void> = {};
vi.mock("./form", async (original) => {
  const form = await original<typeof import("./form")>();
  // Notes each button's handler under its words, then draws the real button.
  const pressable = (Button: (props: ButtonHTMLAttributes<HTMLButtonElement>) => ReactNode) =>
    function Pressable(props: ButtonHTMLAttributes<HTMLButtonElement>) {
      presses[String(props.children)] = props.onClick as () => void;
      return createElement(Button, props);
    };
  return { ...form, PrimaryButton: pressable(form.PrimaryButton), DestructiveButton: pressable(form.DestructiveButton) };
});

/* Drawn as a marker, so a test can see where the panel puts it; its own test draws the real one. */
vi.mock("./recovery-notice", () => ({ RecoveryNotice: () => createElement("aside", null, "Recovery notice") }));

const restoring = { fails: false };
vi.mock("@/lib/store/backup", async (original) => ({
  ...(await original<typeof import("@/lib/store/backup")>()),
  restore: vi.fn(() => {
    if (restoring.fails) throw new Error("The quota has been exceeded.");
  }),
}));

const { BackupPanel, formatBytes } = await import("./backup-panel");

/** A fresh panel, with any of its state set up first. */
function show(state: Partial<Record<(typeof STATE)[number], unknown>> = {}): string {
  slots.length = 0;
  for (const [name, value] of Object.entries(state)) slots[STATE.indexOf(name as (typeof STATE)[number])] = value;
  return again();
}

/** The same panel drawn again, keeping whatever a press changed. */
function again(): string {
  slot = 0;
  return renderToStaticMarkup(createElement(BackupPanel));
}

const backup: Backup = {
  format: "manifest.backup",
  version: 1,
  exportedAt: "2026-10-01T09:00:00Z",
  state: {
    trips: [{ id: "t1", name: "Japan", homeCountry: "GB", startDate: "2026-10-14", endDate: "2026-10-22", travelers: [] }],
    items: [],
    checklist: [],
    advice: [],
  } as unknown as AppState,
};

describe("the backup panel's sizes", () => {
  it("keeps small sizes as they were", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(2.4 * 1024 * 1024)).toBe("2.4 MB");
  });

  it("gives a browser's quota in gigabytes, not a five-digit count of megabytes", () => {
    // What headless Chrome reported: 154811.8 MB.
    expect(formatBytes(154811.8 * 1024 * 1024)).toMatch(/^151\D2 GB$/);
    // Grouped in the reader's own locale: "1,200.5" in English.
    expect(formatBytes(1200.5 * 1024 ** 3)).toMatch(/^1\D200\D5 GB$/);
  });
});

describe("the backup panel's delete", () => {
  /** The class of the button with these words, drawn with its bin first. */
  const buttonClass = (html: string, words: string) =>
    html.match(new RegExp(`<button[^>]*class="([^"]*)"[^>]*><svg[^>]*aria-hidden="true"[^>]*>(?:(?!</svg>)[\\s\\S])*</svg>${words}</button>`))?.[1];

  it("is neutral until the confirm step, then red with words that say what goes", () => {
    const first = show();
    expect(buttonClass(first, "Delete all my data")).toContain(DELETE_BUTTON_CLASSES);
    expect(first).not.toContain("Tap again");

    presses["Delete all my data"]();
    const second = again();

    expect(buttonClass(second, "Tap again to delete every trip")).toContain(DESTRUCTIVE_BUTTON_CLASSES);
    expect(second).not.toContain("Delete all my data");
  });

  it("draws Replace everything red at once, since it is already the step that confirms a restore", () => {
    expect(buttonClass(show({ pending: backup }), "Replace everything")).toContain(DESTRUCTIVE_BUTTON_CLASSES);
  });
});

describe("the backup panel's recovery notice", () => {
  it("comes first, above the panel itself", () => {
    expect(show()).toMatch(/^<aside>Recovery notice<\/aside><section [^>]*><div><p class="text-headline">Back up your trips</);
  });
});

describe("the backup panel's warning", () => {
  it("says what the file holds, right after saying where everything is stored", () => {
    const html = show();
    const stored = html.indexOf("Everything is stored in this browser");
    const warning = html.indexOf(
      "The file holds names, passport details, booking references and notes, so keep it somewhere private.",
    );

    expect(stored).toBeGreaterThan(-1);
    expect(warning).toBeGreaterThan(stored);
    expect(html.slice(stored, warning)).toMatch(/<\/p><p class="mt-1 text-footnote text-ink-soft">$/);
  });
});

describe("the backup panel's restore", () => {
  beforeEach(() => {
    restoring.fails = false;
  });

  it("says so when a restore fails, and claims nothing was restored", () => {
    restoring.fails = true;
    show({ pending: backup });

    presses["Add to what I have"]();
    const html = again();

    expect(html).toMatch(
      /<p [^>]*role="alert" class="status-critical [^"]*">That backup could not be restored, so nothing was changed\.<\/p>/,
    );
    expect(html).not.toContain('role="status"');
    expect(html).not.toContain("Merged");
  });

  it("marks a restore that worked with the done shape", () => {
    show({ pending: backup });

    presses["Replace everything"]();

    expect(again()).toMatch(/<p role="status" class="status-ok [^"]*">Replaced everything with 1 trip\(s\)\.<\/p>/);
  });
});

describe("the backup panel's storage warning", () => {
  it("marks a nearly full site with the stop shape as well as red", () => {
    const html = show({ quota: { usage: 90, quota: 100 } });

    expect(html).toMatch(/<dd class="status-critical text-critical">90 B of 100 B<\/dd>/);
    expect(html).toMatch(/<p class="status-critical [^"]*">This site is near its storage limit/);
  });

  it("marks a refused file with the stop shape", () => {
    expect(show({ error: "That file could not be read." })).toMatch(
      /<p [^>]*role="alert" class="status-critical [^"]*">That file could not be read\.<\/p>/,
    );
  });
});

import { createElement, type ButtonHTMLAttributes, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Trip } from "@/lib/domain/types";
import type { Backup } from "@/lib/store/backup";
import type { AppState } from "@/lib/store/state";
import type { TripView } from "@/lib/store/use-store";
import { DELETE_BUTTON_CLASSES, DESTRUCTIVE_BUTTON_CLASSES } from "./styles";

/*
 * Pressing the panel's buttons without a browser. useState keeps its values
 * between static renders, slot by slot in the order the panel asks for them,
 * so a test can set the panel up, press, and render what the press left.
 */
const STATE = ["pending", "message", "error", "quota", "confirmWipe", "kept"] as const;
const slots: unknown[] = [];
let slot = 0;
/* Effects run during the draw only where a test turns them on. */
const effects = { run: false };
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    useState: <S>(initial: S) => {
      const index = slot++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index] as S, (next: S) => void (slots[index] = next)];
    },
    useEffect: (effect: () => void) => effects.run && void effect(),
  };
});

/* The file input's handler as last drawn, so a test can pick a file. */
const picker: { onChange?: (event: unknown) => void } = {};
vi.mock("react/jsx-dev-runtime", async (original) => {
  const actual = await original<typeof import("react/jsx-dev-runtime")>();
  return {
    ...actual,
    jsxDEV: (...args: Parameters<typeof actual.jsxDEV>) => {
      const [type, props] = args as unknown as [unknown, Record<string, unknown>];
      if (type === "input" && props.type === "file") picker.onChange = props.onChange as (event: unknown) => void;
      return actual.jsxDEV(...args);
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
  return {
    ...form,
    PrimaryButton: pressable(form.PrimaryButton),
    SecondaryButton: pressable(form.SecondaryButton),
    DestructiveButton: pressable(form.DestructiveButton),
  };
});

/* Drawn as a marker, so a test can see where the panel puts it; its own test draws the real one. */
vi.mock("./recovery-notice", () => ({ RecoveryNotice: () => createElement("aside", null, "Recovery notice") }));

const restoring = { fails: false };
const saved: { at?: string } = {};
vi.mock("@/lib/store/backup", async (original) => ({
  ...(await original<typeof import("@/lib/store/backup")>()),
  restore: vi.fn(() => {
    if (restoring.fails) throw new Error("The quota has been exceeded.");
  }),
  lastBackupAt: () => saved.at,
  noteBackup: vi.fn(),
}));

const saving = { failed: false };
vi.mock("@/lib/store/state", async (original) => ({
  ...(await original<typeof import("@/lib/store/state")>()),
  saveFailed: () => saving.failed,
}));

vi.mock("@/lib/download", () => ({ download: vi.fn() }));

/* The trips on this device: none unless a test puts some there. */
const device: { trips: Trip[] } = { trips: [] };
vi.mock("@/lib/store/use-store", async (original) => ({
  ...(await original<typeof import("@/lib/store/use-store")>()),
  useTripView: () => {
    const state = { trips: device.trips, activeTripId: device.trips[0]?.id ?? "", items: [], checklist: [], advice: [] };
    return { state } as unknown as TripView;
  },
}));

const { BackupPanel, formatBytes } = await import("./backup-panel");
const { noteBackup, restore } = await import("@/lib/store/backup");
const { download } = await import("@/lib/download");

const goa: Trip = { id: "g1", name: "Goa", homeCountry: "GB", startDate: "2026-12-20", endDate: "2026-12-27", travelers: [] };

beforeEach(() => {
  device.trips = [];
  saved.at = undefined;
  saving.failed = false;
  effects.run = false;
  vi.mocked(download).mockClear();
  vi.mocked(noteBackup).mockClear();
  vi.mocked(restore).mockClear();
});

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

describe("the backup panel's last backup", () => {
  it("says when the last backup file was saved, or that none was", () => {
    expect(show()).toContain("<dt>last backup</dt><dd class=\"text-ink\">never</dd>");

    saved.at = new Date(Date.now() - 12 * 86_400_000).toISOString();
    expect(show()).toContain("<dt>last backup</dt><dd class=\"text-ink\">12 days ago</dd>");
  });

  it("notes the date when a backup is saved", () => {
    show();

    presses["Export backup"]();

    expect(download).toHaveBeenCalledOnce();
    expect(noteBackup).toHaveBeenCalledOnce();
  });

  it("says to keep a copy off the device, and never suggests email", () => {
    const html = show();

    expect(html).toContain(
      "so keep it somewhere private. Keep a copy off this phone or laptop too, such as a private cloud drive that keeps old versions.",
    );
    expect(html.toLowerCase()).not.toContain("email");
  });
});

describe("the backup panel's ask to keep the data", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the browser's answer once it has one", () => {
    expect(show({ kept: true })).toContain("<dt>kept if space runs short</dt><dd class=\"text-ink\">yes</dd>");
    expect(show({ kept: false })).toContain("<dt>kept if space runs short</dt><dd class=\"text-ink\">no</dd>");
    expect(show()).not.toContain("kept if space runs short");
  });

  it("asks once there is a trip to keep, and not before", async () => {
    const persist = vi.fn(async () => true);
    vi.stubGlobal("navigator", { storage: { persist } });
    effects.run = true;

    show();
    expect(persist).not.toHaveBeenCalled();

    device.trips = [goa];
    show();
    await Promise.resolve();

    expect(persist).toHaveBeenCalledOnce();
    expect(again()).toContain("<dt>kept if space runs short</dt><dd class=\"text-ink\">yes</dd>");
  });
});

describe("the backup panel's Replace everything", () => {
  it("saves what is on the device to a file first, and says where", () => {
    device.trips = [goa];
    show({ pending: backup });

    presses["Replace everything"]();

    expect(download).toHaveBeenCalledOnce();
    const [name, contents, type] = vi.mocked(download).mock.calls[0];
    expect(name).toMatch(/^manifest-before-restore-\d{4}-\d{2}-\d{2}\.json$/);
    expect(contents).toContain('"name": "Goa"');
    expect(type).toBe("application/json");
    expect(vi.mocked(download).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(restore).mock.invocationCallOrder[0]);
    expect(again()).toContain(`Replaced everything with 1 trip(s). What was here before is saved as ${name}.`);
  });

  it("saves nothing first when adding, or when the device is empty", () => {
    device.trips = [goa];
    show({ pending: backup });
    presses["Add to what I have"]();
    expect(download).not.toHaveBeenCalled();

    device.trips = [];
    show({ pending: backup });
    presses["Replace everything"]();
    expect(download).not.toHaveBeenCalled();
    expect(again()).toContain("Replaced everything with 1 trip(s).</p>");
  });

  it("names the file's trips in the preview", () => {
    expect(show({ pending: backup })).toContain(">Japan</p>");
  });

  it("does not claim a restore the browser would not save", () => {
    saving.failed = true;
    show({ pending: backup });

    presses["Replace everything"]();
    const html = again();

    expect(html).toMatch(
      /<p [^>]*role="alert" class="status-critical [^"]*">That backup is on screen, but this device would not save it, so it goes when the app closes\.<\/p>/,
    );
    expect(html).not.toContain("Replaced everything");
  });
});

describe("the backup panel's damaged file", () => {
  it("offers what can be read, and lists what is left out next to the buttons", () => {
    const html = show({ pending: { ...backup, skipped: ["Trip 2 (“Peru”): end date is missing."] } });

    expect(html).toContain("What can be read holds 1 trip(s)");
    expect(html).toMatch(/Left out:<\/p><ul[^>]*><li>Trip 2 \(“Peru”\): end date is missing\.<\/li><\/ul>[\s\S]*Add to what I have/);
  });

  it("offers the readable part of a picked file, and drops the refusal once it is restored", async () => {
    const peru = { id: "t2", name: "Peru", homeCountry: "GB", startDate: "2026-10-14", travelers: [] };
    const file = JSON.stringify({ ...backup, state: { ...backup.state, trips: [...backup.state.trips, peru] } });
    show();

    picker.onChange!({ target: { files: [new File([file], "b.json")] } });

    await vi.waitFor(() => expect(again()).toContain("What can be read holds 1 trip(s)"));
    expect(again()).toContain("That backup is damaged, so nothing was restored.");

    presses["Add to what I have"]();
    const html = again();

    expect(html).toContain("Merged 1 trip(s) into what you had.");
    expect(html).not.toContain("nothing was restored");
  });
});

describe("the backup panel's file checker", () => {
  afterEach(() => {
    vi.doUnmock("@/lib/store/backup-parse");
  });

  it("says so when it fails to load, rather than failing silently", async () => {
    vi.doMock("@/lib/store/backup-parse", () => {
      throw new TypeError("Failed to fetch dynamically imported module");
    });
    show();

    picker.onChange!({ target: { files: [new File(["{}"], "b.json")] } });

    await vi.waitFor(() =>
      expect(again()).toMatch(
        /<p [^>]*role="alert" class="status-critical [^"]*">The backup checker did not load\. Check your connection, then pick the file again\.<\/p>/,
      ),
    );
  });
});

import { createElement, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Trip } from "@/lib/domain/types";
import type { ShareLink } from "@/lib/share";
import type { AppState } from "@/lib/store/state";
import type { TripView } from "@/lib/store/use-store";

/* More as static HTML, with the trip view stubbed so it renders as if hydrated. */
const view: { current?: TripView } = {};
vi.mock("@/lib/store/use-store", async (original) => ({
  ...(await original<typeof import("@/lib/store/use-store")>()),
  useTripView: () => view.current!,
}));

/*
 * Pressing Share the plan without a browser. useState keeps its values
 * between static renders, slot by slot in call order, so a press can be
 * followed by a render of what it ended on. The press is the button's own
 * handler, picked out of the card it is drawn in, and the link it builds is
 * whichever band share.test.ts shows a trip of that size gets.
 */
const slots: unknown[] = [];
let slot = 0;
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    useState: <S>(initial: S | (() => S)) => {
      const index = slot++;
      if (!(index in slots)) slots[index] = typeof initial === "function" ? (initial as () => S)() : initial;
      const set = (next: S | ((previous: S) => S)) => {
        slots[index] = typeof next === "function" ? (next as (previous: S) => S)(slots[index] as S) : next;
      };
      return [slots[index] as S, set];
    },
  };
});

const cards: ReactNode[] = [];
vi.mock("@/components/ui", async (original) => {
  const ui = await original<typeof import("@/components/ui")>();
  return {
    ...ui,
    Card: (props: Parameters<typeof ui.Card>[0]) => {
      cards.push(props.children);
      return createElement(ui.Card, props);
    },
  };
});

const built: { link?: ShareLink } = {};
vi.mock("@/lib/share", async (original) => ({
  ...(await original<typeof import("@/lib/share")>()),
  buildShareLink: async () => built.link!,
}));

const More = (await import("./page")).default;
const { metadata } = await import("./layout");

/** A fresh render: nothing pressed yet. */
function show(): string {
  slots.length = 0;
  return again();
}

/** The same screen drawn again, keeping whatever a press changed. */
function again(): string {
  const trip: Trip = {
    id: "t1",
    name: "Tokyo",
    homeCountry: "GB",
    destinationCountries: ["JP"],
    startDate: "2026-07-01",
    endDate: "2026-07-05",
    travelers: [],
  };
  const state = { trips: [trip], activeTripId: trip.id, items: [], checklist: [], advice: [] } as unknown as AppState;
  view.current = { state, trip, items: [], checklist: [], flags: [], hydrated: true, empty: false };
  slot = 0;
  cards.length = 0;
  return renderToStaticMarkup(createElement(More));
}

/** The words a node shows. */
function text(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(text).join("");
  return isValidElement<{ children?: ReactNode }>(node) ? text(node.props.children) : "";
}

/** The handler of the control, inside any card, whose words start with these. */
function handler(words: string): () => Promise<void> {
  const search = (node: ReactNode): (() => Promise<void>) | undefined => {
    if (Array.isArray(node)) return node.map(search).find(Boolean);
    if (!isValidElement<{ children?: ReactNode; onClick?: () => Promise<void> }>(node)) return undefined;
    if (node.props.onClick && text(node).startsWith(words)) return node.props.onClick;
    return search(node.props.children);
  };
  const found = cards.map(search).find(Boolean);
  if (!found) throw new Error(`No control starts with "${words}"`);
  return found;
}

describe("More's On the ground", () => {
  it("puts the emergency numbers first, on their own row, each one a call", () => {
    const html = show();
    const ground = html.slice(html.indexOf("On the ground"));

    expect(ground).toMatch(/<dl[^>]*><dt[^>]*>Emergency<\/dt>/);
    expect(ground).toMatch(/<a[^>]*href="tel:110"[^>]*>110<\/a> police \/ <a[^>]*href="tel:119"[^>]*>119<\/a> fire and ambulance/);
    expect(ground).toMatch(/<dt[^>]*>Currency<\/dt><dd[^>]*>JPY<\/dd>/);
    expect(ground).toMatch(/<dt[^>]*>Plugs<\/dt><dd[^>]*>Type A\/B<\/dd>/);
    // Not run together with the currency and plugs on one dotted line.
    expect(ground).not.toContain("Emergency 110");
  });

  it("sets the numbers in the line, no taller than the words around them", () => {
    const ground = show().slice(show().indexOf("On the ground"));

    expect(ground).toContain('<a href="tel:110" class="tap font-medium tabular underline underline-offset-2">110</a>');
    expect(ground).not.toContain("min-h-11 items-center font-medium tabular");
  });

  it("names each country in ink, not the colour that means done", () => {
    expect(show()).toContain('<p class="text-subheadline font-medium text-ink">Japan</p>');
  });

  it("gives This device an anchor that links can land on", () => {
    // /more#this-device: the section, with its own title first inside it.
    expect(show()).toMatch(/<section id="this-device"[^>]*>(?:<[^>]+>)*This device</);
  });
});

describe("More's header", () => {
  it("is titled More everywhere, with the trip's name above it", () => {
    const html = show();

    expect(html).toMatch(/<header[^>]*>[\s\S]*?Tokyo[\s\S]*?<h1[^>]*>More<\/h1>/);
    expect(html).not.toMatch(/<h1[^>]*>Tokyo<\/h1>/);
    expect(metadata.title).toBe("More");
  });
});

describe("More's rows", () => {
  it("says what each row does in plain words", () => {
    const html = show();

    expect(html).toContain("Adds the trip to your calendar");
    expect(html).toContain("A link anyone can open to see the plan");
    expect(html).not.toContain(".ics");
    expect(html).not.toContain("held in the URL itself");
  });

  it("draws the arrows that mean something in readable grey, and leaves the chevrons faint", () => {
    const html = show();
    const arrows = [...html.matchAll(/<span aria-hidden="true" class="([^"]*)">\s*([↓↗›])\s*<\/span>/g)];

    expect(arrows.filter(([, , arrow]) => arrow !== "›").map(([, classes]) => classes)).toEqual([
      "text-ink-soft",
      "text-ink-soft",
      "shrink-0 text-ink-soft",
    ]);
    const chevrons = arrows.filter(([, , arrow]) => arrow === "›");
    expect(chevrons.length).toBeGreaterThan(0);
    for (const [, classes] of chevrons) expect(classes).toContain("text-ink-faint");
  });
});

describe("More's appearance choice", () => {
  it("offers Match phone, Light and Dark under This device, matching the phone until chosen", () => {
    const device = show().slice(show().indexOf('id="this-device"'));
    const group = /<div role="radiogroup" aria-label="Appearance"[\s\S]*?<\/div>/.exec(device)?.[0] ?? "";

    expect(device).toContain(">Appearance</p>");
    // Unbroken, so Match phone stays on one line in the pill at phone widths.
    expect(device).toMatch(/class="[^"]*\bwhitespace-nowrap\b[^"]*"><p class="text-headline">Appearance</);
    expect([...group.matchAll(/aria-checked="(true|false)"[^>]*>([^<]*)</g)].map(([, checked, label]) => [label, checked])).toEqual([
      ["Match phone", "true"],
      ["Light", "false"],
      ["Dark", "false"],
    ]);
  });
});

describe("More's Share the plan", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const url = "https://manifest.trip/share#abc";
  /* The bands share.test.ts shows each size of trip gets from the real builder. */
  const LINKS = {
    "8/0": { url, size: "safe", length: 1198 },
    "8 + ideas": { url, size: "safe", length: 1198, trimmedTo: 8 },
    "40/0": { url, size: "risky", length: 4100 },
    "40/30": { url, size: "risky", length: 6731 },
    "40/60": { url, size: "risky", length: 4100, trimmedTo: 40 },
    "100 + any": { url, size: "too-big", length: 9470 },
  } satisfies Record<string, ShareLink>;

  const done = () => Promise.resolve();
  const closed = () => Promise.reject(new DOMException("Share canceled", "AbortError"));
  const denied = () => Promise.reject(new DOMException("Write permission denied", "NotAllowedError"));
  const DEVICES = {
    "sheet, sent": { share: done, clipboard: { writeText: done } },
    "sheet, closed": { share: closed, clipboard: { writeText: done } },
    clipboard: { clipboard: { writeText: done } },
    "clipboard blocked": { clipboard: { writeText: denied } },
  };

  const IDLE = "A link anyone can open to see the plan";
  const SHARED = "Shared. Prices and confirmations are stripped out";
  const COPIED = "Link copied. Prices and confirmations are stripped out";
  const FAILED = "Could not copy the link";
  const TOO_BIG = "This trip is too big to fit in a link";

  async function share(link: keyof typeof LINKS, device: keyof typeof DEVICES): Promise<string> {
    built.link = LINKS[link];
    vi.stubGlobal("window", { location: { origin: "https://manifest.trip" } });
    vi.stubGlobal("navigator", DEVICES[device]);
    await handler("Share the plan")();
    vi.unstubAllGlobals();
    return again();
  }

  /** What the row under Share the plan says, and which notes show below it. */
  function outcome(html: string) {
    return {
      says: /Share the plan<\/span><span[^>]*>([^<]*)</.exec(html)?.[1],
      // The lengths are grouped in the reader's own locale: "9,470" in English.
      long: /<p class="status-warning [^"]*">This link is \S+ characters/.test(html),
      // Never pointing at the backup file, which holds passport details.
      tooBig:
        /<p class="status-warning [^"]*">The whole trip comes to 9\D?470 characters/.test(html) &&
        !html.includes("Export a backup"),
      ideas: html.includes("Unscheduled ideas were left out"),
    };
  }

  // Table 3 of the review, the sender's side; rows 8, 9, 20 and 21 are the reader's, in share.test.ts.
  it.each([
    [1, "40/60", "clipboard", { says: COPIED, long: true, tooBig: false, ideas: true }],
    [2, "8 + ideas", "sheet, sent", { says: SHARED, long: false, tooBig: false, ideas: true }],
    [3, "8 + ideas", "sheet, sent", { says: SHARED, long: false, tooBig: false, ideas: true }],
    [4, "40/0", "sheet, closed", { says: IDLE, long: false, tooBig: false, ideas: false }],
    [5, "8 + ideas", "clipboard blocked", { says: FAILED, long: false, tooBig: false, ideas: false }],
    [6, "8 + ideas", "sheet, closed", { says: IDLE, long: false, tooBig: false, ideas: false }],
    [7, "40/0", "clipboard blocked", { says: FAILED, long: false, tooBig: false, ideas: false }],
    [10, "40/30", "sheet, closed", { says: IDLE, long: false, tooBig: false, ideas: false }],
    [11, "8 + ideas", "clipboard blocked", { says: FAILED, long: false, tooBig: false, ideas: false }],
    [12, "100 + any", "clipboard", { says: TOO_BIG, long: false, tooBig: true, ideas: false }],
    [13, "40/0", "sheet, sent", { says: SHARED, long: true, tooBig: false, ideas: false }],
    [14, "100 + any", "clipboard", { says: TOO_BIG, long: false, tooBig: true, ideas: false }],
    [15, "8/0", "clipboard", { says: COPIED, long: false, tooBig: false, ideas: false }],
    [16, "100 + any", "clipboard", { says: TOO_BIG, long: false, tooBig: true, ideas: false }],
    [17, "40/30", "sheet, sent", { says: SHARED, long: true, tooBig: false, ideas: false }],
    [18, "8 + ideas", "clipboard", { says: COPIED, long: false, tooBig: false, ideas: true }],
    [19, "40/30", "clipboard", { says: COPIED, long: true, tooBig: false, ideas: false }],
  ] as const)("row %i: a %s link, %s", async (_row, link, device, expected) => {
    show();
    expect(outcome(await share(link, device))).toEqual(expected);
  });

  it("says nothing about the last link while the next one is still with the share sheet", async () => {
    show();
    expect(outcome(await share("100 + any", "clipboard")).says).toBe(TOO_BIG);

    built.link = LINKS["40/0"];
    vi.stubGlobal("window", { location: { origin: "https://manifest.trip" } });
    vi.stubGlobal("navigator", { share: () => new Promise(() => {}), clipboard: { writeText: done } });
    void handler("Share the plan")();
    // Long enough for the link to be built and handed to a sheet that stays open.
    await new Promise((resolve) => setTimeout(resolve));
    vi.unstubAllGlobals();

    expect(outcome(again())).toEqual({ says: IDLE, long: false, tooBig: false, ideas: false });
  });

  it("forgets a long link's warning once a later share is closed", async () => {
    show();
    expect(outcome(await share("40/60", "clipboard")).long).toBe(true);

    expect(outcome(await share("40/60", "sheet, closed"))).toEqual({
      says: IDLE,
      long: false,
      tooBig: false,
      ideas: false,
    });
  });
});

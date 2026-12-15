import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Trip } from "../domain/types";

/**
 * Trips live only in this browser, so a load that fails must never turn into
 * a save that erases them. These give the store a fake localStorage and load
 * the module fresh, which is what a reload does.
 */

const KEY = "manifest.state.v2";
const RESCUE = "manifest.state.v2.unreadable";
const LEGACY = "manifest.state.v1";

let storage: Map<string, string>;
let refuse: (key: string) => boolean;
/** The window's event handlers, so a test can fire another tab's save. */
let heard: Map<string, (event: { key: string | null }) => void>;

beforeEach(() => {
  storage = new Map();
  refuse = () => false;
  heard = new Map();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (refuse(key)) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
        storage.set(key, value);
      },
      removeItem: (key: string) => void storage.delete(key),
    },
    addEventListener: (type: string, fn: (event: { key: string | null }) => void) => void heard.set(type, fn),
    removeEventListener: (type: string) => void heard.delete(type),
  });
});

afterEach(() => {
  vi.doUnmock("../rules");
  vi.doUnmock("../rules/money");
  vi.unstubAllGlobals();
});

async function freshStore() {
  vi.resetModules();
  return import("./state");
}

function japan(patch: Partial<Trip> = {}): Trip {
  return {
    id: "t1",
    name: "Japan",
    homeCountry: "IN",
    destinationCountries: ["JP"],
    startDate: "2026-12-14",
    endDate: "2026-12-22",
    travelers: [{ id: "a", name: "Aanya", passportCountry: "IN", passportExpiry: "2030-01-01" }],
    ...patch,
  };
}

function stored(trip: Trip): string {
  const raw = JSON.stringify({ trips: [trip], activeTripId: trip.id, items: [], checklist: [], advice: [] });
  storage.set(KEY, raw);
  return raw;
}

const WEEKEND = {
  name: "Weekend away",
  homeCountry: "IN",
  destinationCountries: ["LK"],
  startDate: "2027-01-08",
  endDate: "2027-01-10",
};

function storedTripNames(): string[] {
  return (JSON.parse(storage.get(KEY)!) as { trips: Trip[] }).trips.map((trip) => trip.name);
}

describe("a trip whose checks fail", () => {
  it("still loads, and the next save keeps it", async () => {
    vi.doMock("../rules", async (importOriginal) => ({
      ...(await importOriginal<typeof import("../rules")>()),
      runChecks: () => {
        throw new Error("a check broke");
      },
    }));
    stored(japan());

    const store = await freshStore();
    expect(store.getSnapshot().trips.map((trip) => trip.id)).toEqual(["t1"]);

    store.createTrip(WEEKEND);
    expect(storedTripNames()).toEqual(["Japan", "Weekend away"]);
  });

  it("survives the day-first end date from the review: Japan and Thailand, ending 22/12/2026", async () => {
    stored(japan({ destinationCountries: ["JP", "TH"], endDate: "22/12/2026" }));

    const store = await freshStore();
    expect(store.getSnapshot().trips.map((trip) => trip.id)).toEqual(["t1"]);

    store.createTrip(WEEKEND);
    expect(storedTripNames()).toEqual(["Japan", "Weekend away"]);
  });

  it("does not stop the other checks from running", async () => {
    vi.doMock("../rules/money", async (importOriginal) => ({
      ...(await importOriginal<typeof import("../rules/money")>()),
      budgetFlags: () => {
        throw new Error("a check broke");
      },
    }));
    vi.resetModules();
    const { runChecks } = await import("../rules");

    const flags = runChecks(japan({ budgetTarget: { amount: 100, currency: "INR" } }), [], new Date("2026-09-16"));
    expect(flags.some((flag) => flag.id === "visa:a:JP")).toBe(true);
    expect(flags.some((flag) => flag.id.startsWith("budget:"))).toBe(false);
  });
});

describe("stored text that cannot be opened", () => {
  it("opens empty, keeps the text under its own key before and after the next save, and offers it", async () => {
    storage.set(KEY, '{"trips":[{"id":"t1","name":"Japan"');

    const store = await freshStore();
    expect(store.getSnapshot().trips).toEqual([]);
    expect(storage.get(RESCUE)).toBe('{"trips":[{"id":"t1","name":"Japan"');
    expect(store.unreadableCopy()).toBe('{"trips":[{"id":"t1","name":"Japan"');

    store.createTrip(WEEKEND);
    expect(storage.get(RESCUE)).toBe('{"trips":[{"id":"t1","name":"Japan"');
    expect(store.unreadableCopy()).toBe('{"trips":[{"id":"t1","name":"Japan"');
    expect(storedTripNames()).toEqual(["Weekend away"]);
  });

  it("rescues trips that are not a list the same way", async () => {
    storage.set(KEY, '{"trips":"x"}');

    const store = await freshStore();
    expect(store.getSnapshot().trips).toEqual([]);
    store.createTrip(WEEKEND);

    expect(storage.get(RESCUE)).toBe('{"trips":"x"}');
    expect(store.unreadableCopy()).toBe('{"trips":"x"}');
  });

  it("rescues it when an older store is migrated instead", async () => {
    storage.set(KEY, '{"trips":"x"}');
    storage.set(LEGACY, JSON.stringify({ trip: japan(), items: [] }));

    const store = await freshStore();
    expect(store.getSnapshot().trips.map((trip) => trip.id)).toEqual(["t1"]);
    expect(storage.get(RESCUE)).toBe('{"trips":"x"}');
  });

  it("never replaces the first copy it kept", async () => {
    storage.set(RESCUE, "the first copy");
    storage.set(KEY, "not json");

    const store = await freshStore();
    expect(storage.get(RESCUE)).toBe("the first copy");
    expect(store.unreadableCopy()).toBe("the first copy");

    // The newer text has no copy yet, so saving leaves it where it is, and it
    // is offered once the first copy has been dealt with.
    store.createTrip(WEEKEND);
    expect(storage.get(KEY)).toBe("not json");
    expect(store.savingPaused()).toBe(true);

    store.discardUnreadableCopy();
    expect(storage.get(RESCUE)).toBe("not json");
    expect(store.unreadableCopy()).toBe("not json");
    expect(storedTripNames()).toEqual(["Weekend away"]);
  });

  it("is offered even when asked for before anything else has loaded", async () => {
    storage.set(KEY, "not json");

    const store = await freshStore();
    expect(store.unreadableCopy()).toBe("not json");
  });

  it("leaves the stored text alone for the session when the copy cannot be written", async () => {
    storage.set(KEY, "not json");
    refuse = (key) => key === RESCUE;

    const store = await freshStore();
    store.createTrip(WEEKEND);

    expect(storage.get(KEY)).toBe("not json");
    expect(store.getSnapshot().trips.map((trip) => trip.name)).toEqual(["Weekend away"]);
    expect(store.unreadableCopy()).toBe("not json");
    expect(store.savingPaused()).toBe(true);
  });

  it("goes when discarded, saving resumes, and subscribers hear of it", async () => {
    storage.set(KEY, "not json");
    refuse = (key) => key === RESCUE;
    const store = await freshStore();
    store.createTrip(WEEKEND);
    const listener = vi.fn();
    store.subscribe(listener);

    store.discardUnreadableCopy();

    expect(store.unreadableCopy()).toBeUndefined();
    expect(store.savingPaused()).toBe(false);
    expect(listener).toHaveBeenCalled();
    expect(storedTripNames()).toEqual(["Weekend away"]);
  });

  it("removes the kept copy from storage when discarded", async () => {
    storage.set(KEY, "not json");
    const store = await freshStore();
    store.getSnapshot();
    expect(storage.has(RESCUE)).toBe(true);

    store.discardUnreadableCopy();
    expect(storage.has(RESCUE)).toBe(false);
    expect(store.unreadableCopy()).toBeUndefined();
  });

  it("goes with everything else when the app is wiped", async () => {
    storage.set(KEY, "not json");
    const store = await freshStore();
    store.getSnapshot();

    store.wipeEverything();
    expect(storage.has(RESCUE)).toBe(false);
    expect(store.unreadableCopy()).toBeUndefined();
  });

  it("is not made when the store loads", async () => {
    stored(japan());

    const store = await freshStore();
    expect(store.getSnapshot().trips).toHaveLength(1);
    expect(storage.has(RESCUE)).toBe(false);
    expect(store.unreadableCopy()).toBeUndefined();
  });
});

/*
 * Each freshStore() is another open copy of the app on the same storage, as a
 * second tab or the installed app beside a browser tab is. The browser tells
 * only the other copies of a save, which the tests do by hand.
 */
describe("two open copies of the app", () => {
  const PERU = { ...WEEKEND, name: "Peru" };
  const names = (store: { getSnapshot: () => { trips: Trip[] } }) =>
    store.getSnapshot().trips.map((trip) => trip.name);

  it("keeps the other copy's new trip when this copy saves next", async () => {
    stored(japan());
    const tabB = await freshStore();
    tabB.subscribe(() => undefined);
    expect(names(tabB)).toEqual(["Japan"]);

    const tabA = await freshStore();
    tabA.createTrip(PERU);
    heard.get("storage")?.({ key: KEY });
    tabB.dismissPrompt("t1", "budget");

    expect(storedTripNames()).toEqual(["Japan", "Peru"]);
  });

  it("tells this copy's screens when the other copy saves", async () => {
    stored(japan());
    const tabB = await freshStore();
    const listener = vi.fn();
    tabB.subscribe(listener);
    tabB.getSnapshot();

    const tabA = await freshStore();
    tabA.createTrip(PERU);
    heard.get("storage")?.({ key: KEY });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(names(tabB)).toEqual(["Japan", "Peru"]);
  });

  it("stays on its own open trip, unless the other copy deleted it", async () => {
    stored(japan());
    const tabB = await freshStore();
    tabB.subscribe(() => undefined);
    tabB.getSnapshot();

    const tabA = await freshStore();
    const peru = tabA.createTrip(PERU);
    heard.get("storage")?.({ key: KEY });
    expect(names(tabB)).toEqual(["Japan", "Peru"]);
    expect(tabB.getSnapshot().activeTripId).toBe("t1");

    tabA.deleteTrip("t1");
    heard.get("storage")?.({ key: KEY });
    expect(tabB.getSnapshot().activeTripId).toBe(peru);
  });

  it("ignores another key being saved, such as the theme", async () => {
    stored(japan());
    const tabB = await freshStore();
    tabB.subscribe(() => undefined);
    const before = tabB.getSnapshot();

    storage.set("manifest.theme", "dark");
    heard.get("storage")?.({ key: "manifest.theme" });

    expect(tabB.getSnapshot()).toBe(before);
  });

  it("follows the other copy clearing storage", async () => {
    stored(japan());
    const tabB = await freshStore();
    tabB.subscribe(() => undefined);
    expect(names(tabB)).toEqual(["Japan"]);

    storage.clear();
    heard.get("storage")?.({ key: null });

    expect(names(tabB)).toEqual([]);
  });

  it("stops listening once the last screen unsubscribes", async () => {
    const store = await freshStore();
    const first = store.subscribe(() => undefined);
    const second = store.subscribe(() => undefined);
    expect(heard.has("storage")).toBe(true);

    first();
    expect(heard.has("storage")).toBe(true);
    second();
    expect(heard.has("storage")).toBe(false);
  });
});

describe("a save the browser refuses", () => {
  it("is said until a save goes through", async () => {
    stored(japan());
    refuse = (key) => key === KEY;
    const store = await freshStore();

    store.createTrip(WEEKEND);
    expect(store.saveFailed()).toBe(true);
    expect(storedTripNames()).toEqual(["Japan"]);

    refuse = () => false;
    store.createTrip(WEEKEND);
    expect(store.saveFailed()).toBe(false);
  });

  it("is not said while saving is paused to protect unreadable trips", async () => {
    storage.set(KEY, "not json");
    refuse = (key) => key === RESCUE;
    const store = await freshStore();

    store.createTrip(WEEKEND);
    expect(store.savingPaused()).toBe(true);
    expect(store.saveFailed()).toBe(false);
  });

  it("is no longer said once this copy takes in the other copy's save", async () => {
    stored(japan());
    refuse = (key) => key === KEY;
    const tabB = await freshStore();
    tabB.subscribe(() => undefined);
    tabB.createTrip(WEEKEND);
    expect(tabB.saveFailed()).toBe(true);

    refuse = () => false;
    const tabA = await freshStore();
    tabA.createTrip({ ...WEEKEND, name: "Peru" });
    heard.get("storage")?.({ key: KEY });

    expect(tabB.saveFailed()).toBe(false);
  });
});

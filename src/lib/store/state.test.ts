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

beforeEach(() => {
  storage = new Map();
  refuse = () => false;
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (refuse(key)) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
        storage.set(key, value);
      },
      removeItem: (key: string) => void storage.delete(key),
    },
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

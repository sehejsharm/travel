import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Trip } from "../domain/types";
import { runChecks } from "../rules";
import type { AppState } from "./state";
import { emptyState, getSnapshot, replaceState, sampleState, wipeEverything } from "./state";
import {
  backupFilename,
  backupSizeError,
  buildBackup,
  BACKUP_VERSION,
  lastBackupAt,
  MAX_BACKUP_BYTES,
  noteBackup,
  restore,
  type Backup,
  type RestoreMode,
} from "./backup";
import { parseBackup } from "./backup-parse";

function state(patch: Partial<AppState> = {}): AppState {
  return {
    trips: [
      {
        id: "t1",
        name: "Japan",
        homeCountry: "IN",
        destinationCountries: ["JP"],
        startDate: "2026-10-14",
        endDate: "2026-10-22",
        travelers: [],
      },
    ],
    activeTripId: "t1",
    items: [],
    checklist: [],
    advice: [],
    ...patch,
  };
}

/** A backup written out, then edited by hand the way someone would in a text editor. */
function edited(change: (file: Backup & Record<string, unknown>) => void, from: AppState = state()): string {
  const file = JSON.parse(JSON.stringify(buildBackup(from)));
  change(file);
  return JSON.stringify(file);
}

function errorOf(result: ReturnType<typeof parseBackup>): string {
  if (!("error" in result)) throw new Error("expected the backup to be refused");
  return result.error;
}

/** Every optional field filled in, so the shape check is held to everything the app can write. */
function everything(): AppState {
  return state({
    trips: [
      {
        id: "t1",
        name: "Japan & Thailand",
        homeCountry: "IN",
        destinationCountries: ["JP", "TH"],
        startDate: "2026-10-14",
        endDate: "2026-10-28",
        datesTbd: false,
        budgetTarget: { amount: 250000, currency: "INR" },
        purpose: "family",
        interests: ["food", "history"],
        dismissedPrompts: ["budget"],
        accentHue: 198,
        legs: [
          { id: "l1", countryCode: "JP", city: "Tokyo", startDate: "2026-10-14", endDate: "2026-10-21" },
          { id: "l2", countryCode: "TH", startDate: "2026-10-21", endDate: "2026-10-28" },
        ],
        travelers: [
          {
            id: "p1",
            name: "Asha",
            passportCountry: "IN",
            passportExpiry: "2030-01-01",
            insuranceFrom: "2026-10-14",
            insuranceTo: "2026-10-28",
            originCountry: "DE",
            needsVisaHelp: true,
          },
        ],
      },
    ],
    items: [
      {
        id: "i1",
        tripId: "t1",
        title: "AI 306 DEL → NRT",
        category: "booking",
        bookingKind: "flight",
        source: "gmail",
        sourceRef: "msg-1",
        notes: "Window seat",
        place: { name: "Delhi", city: "Delhi", countryCode: "IN", airport: "DEL", point: { lat: 28.56, lng: 77.1 } },
        arrivalPlace: { name: "Narita", countryCode: "JP", airport: "NRT" },
        startsAt: "2026-10-14T21:00+05:30",
        endsAt: "2026-10-15T08:30+09:00",
        cost: { amount: 52400, currency: "INR" },
        costStatus: "actual",
        confirmationCode: "ABC123",
        travelerName: "Asha",
        refundableUntil: "2026-10-01",
        confidence: 0.9,
        extractionMethod: "llm",
        createdAt: "2026-09-01T10:00:00Z",
        addedBy: "Asha",
      },
    ],
    checklist: [
      {
        id: "c1",
        tripId: "t1",
        kind: "packing",
        label: "Rain jacket",
        detail: "Showers likely",
        generatedFrom: "weather",
        sourceFlagId: "f1",
        assigneeId: "p1",
        done: true,
        createdAt: "2026-09-01T10:00:00Z",
      },
    ],
    advice: [
      {
        tripId: "t1",
        key: "tokyo|food",
        result: {
          destination: "Tokyo",
          countryCode: "JP",
          generatedAt: "2026-09-01T10:00:00Z",
          tiersUsed: ["saved", "web"],
          notes: ["Places was not configured"],
          sections: [
            {
              interestId: "food",
              suggestions: [
                {
                  id: "s1",
                  interestId: "food",
                  name: "Fuunji",
                  why: "Tsukemen worth the queue",
                  place: { name: "Fuunji", city: "Tokyo", countryCode: "JP" },
                  tier: "web",
                  attribution: "example.com",
                  url: "https://example.com",
                  priceHint: "¥1,100",
                },
              ],
            },
          ],
        },
      },
    ],
  });
}

describe("backup", () => {
  it("round-trips a state through JSON", () => {
    const backup = buildBackup(state());
    const parsed = parseBackup(JSON.stringify(backup));

    expect("error" in parsed).toBe(false);
    if ("error" in parsed) return;
    expect(parsed.state.trips[0].name).toBe("Japan");
    expect(parsed.version).toBe(BACKUP_VERSION);
  });

  it("names the file by the day it was taken", () => {
    expect(backupFilename(new Date("2026-09-16T12:00:00Z"))).toBe("manifest-backup-2026-09-16.json");
  });

  it("refuses something that is not JSON", () => {
    expect(parseBackup("not json")).toEqual({ error: "That file is not JSON." });
  });

  it("refuses a JSON file that is not a Manifest backup", () => {
    expect(parseBackup('{"hello":"world"}')).toMatchObject({
      error: "That file is not a Manifest backup.",
    });
    expect(parseBackup("[1, 2, 3]")).toMatchObject({ error: "That file is not a Manifest backup." });
  });

  it("refuses a version number no Manifest ever wrote", () => {
    for (const version of [0, -1, 0.5, "1"]) {
      const odd = edited((file) => {
        file.version = version as number;
      });
      expect(errorOf(parseBackup(odd))).toBe("That file is not a Manifest backup.");
    }
  });

  it("refuses a backup from a newer version rather than guessing at it", () => {
    const future = JSON.stringify({ ...buildBackup(state()), version: BACKUP_VERSION + 1 });
    expect(parseBackup(future)).toMatchObject({ error: expect.stringContaining("newer version") });
  });

  it("refuses a backup with no trips in it", () => {
    const broken = JSON.stringify({ format: "manifest.backup", version: 1, state: {} });
    expect(parseBackup(broken)).toMatchObject({ error: expect.stringContaining("missing its trips") });
  });

  it("refuses a backup with no filed items in it", () => {
    const broken = edited((file) => {
      delete (file.state as Partial<AppState>).items;
    });
    expect(errorOf(parseBackup(broken))).toBe("That backup is missing its filed items.");
  });

  it("fills in lists an older backup did not carry", () => {
    const old = JSON.stringify({
      format: "manifest.backup",
      version: 1,
      state: { trips: state().trips, items: [] },
    });
    const parsed = parseBackup(old);

    expect("error" in parsed).toBe(false);
    if ("error" in parsed) return;
    expect(parsed.state.checklist).toEqual([]);
    expect(parsed.state.advice).toEqual([]);
    expect(parsed.state.activeTripId).toBe("t1");
  });
});

describe("the last backup date", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is remembered on this device, beside the trips rather than in them", () => {
    const stored = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => void stored.set(key, value),
      },
    });

    expect(lastBackupAt()).toBeUndefined();
    noteBackup(new Date("2026-12-01T10:00:00Z"));

    expect(lastBackupAt()).toBe("2026-12-01T10:00:00.000Z");
    expect(stored.get("manifest.backup.last")).toBe("2026-12-01T10:00:00.000Z");
    expect(stored.has("manifest.state.v2")).toBe(false);
  });

  it("is simply not known when storage is blocked", () => {
    const blocked = () => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    };
    vi.stubGlobal("window", { localStorage: { getItem: blocked, setItem: blocked } });

    expect(() => noteBackup()).not.toThrow();
    expect(lastBackupAt()).toBeUndefined();
  });
});

describe("backup size", () => {
  it("lets through anything a real backup could be", () => {
    expect(backupSizeError(0)).toBeUndefined();
    expect(backupSizeError(MAX_BACKUP_BYTES)).toBeUndefined();
  });

  it("refuses a file too big to be one, before reading it", () => {
    expect(backupSizeError(24 * 1024 * 1024)).toBe(
      "That file is 24.0 MB, bigger than any Manifest backup can be, so it was not opened.",
    );
  });

  it("refuses text that long without parsing it", () => {
    expect(errorOf(parseBackup(" ".repeat(MAX_BACKUP_BYTES + 1)))).toContain("bigger than any Manifest backup");
  });
});

describe("backup records", () => {
  it("accepts every field the app writes", () => {
    const full = everything();
    const parsed = parseBackup(JSON.stringify(buildBackup(full)));

    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.state.trips).toEqual(full.trips);
    expect(parsed.state.items).toEqual(full.items);
    expect(parsed.state.checklist).toEqual(full.checklist);
    expect(parsed.state.advice).toEqual(full.advice);
  });

  it("accepts the sample trip, with its generated checklists", () => {
    const sample = sampleState();
    const parsed = parseBackup(JSON.stringify(buildBackup(sample)));

    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.state.items).toHaveLength(sample.items.length);
    expect(parsed.state.checklist).toHaveLength(sample.checklist.length);
  });

  it("refuses a trip with a field missing, naming the trip and the field", () => {
    const broken = edited((file) => {
      delete (file.state.trips[0] as Partial<AppState["trips"][number]>).endDate;
    });

    expect(errorOf(parseBackup(broken))).toBe(
      "That backup is damaged, so nothing was restored. Trip 1 (“Japan”): end date is missing.",
    );
  });

  it("refuses a field of the wrong type deep inside a trip", () => {
    const broken = edited((file) => {
      (file.state.trips[0].travelers[0] as unknown as Record<string, unknown>).passportExpiry = 20300101;
    }, everything());

    expect(errorOf(parseBackup(broken))).toBe(
      "That backup is damaged, so nothing was restored. Trip 1 (“Japan & Thailand”), traveller 1 (“Asha”): passport expiry should be text.",
    );
  });

  it("refuses a value no list of choices holds", () => {
    const broken = edited((file) => {
      (file.state.items[0] as unknown as Record<string, unknown>).category = "food";
    }, everything());

    expect(errorOf(parseBackup(broken))).toContain(
      "Filed item 1 (“AI 306 DEL → NRT”): category is “food”, which Manifest does not know.",
    );
  });

  it("refuses a record that is not a record at all", () => {
    const broken = edited((file) => {
      (file.state.checklist as unknown[]).push("Passport");
    }, everything());

    expect(errorOf(parseBackup(broken))).toContain("Checklist entry 2 is not in the right shape.");
  });

  it("refuses a list that is not a list", () => {
    const broken = edited((file) => {
      (file.state as unknown as Record<string, unknown>).checklist = { 0: "Passport" };
    });

    expect(errorOf(parseBackup(broken))).toContain("Checklist should be a list.");
  });

  it("refuses an empty id, which would leave the record impossible to edit or delete", () => {
    const broken = edited((file) => {
      file.state.items[0].id = "";
    }, everything());

    expect(errorOf(parseBackup(broken))).toContain("Filed item 1 (“AI 306 DEL → NRT”): id is empty.");
  });

  it("refuses a map point off the globe", () => {
    const broken = edited((file) => {
      file.state.items[0].place!.point!.lat = 128.56;
    }, everything());

    expect(errorOf(parseBackup(broken))).toContain("place › point › lat is out of range.");
  });

  it("checks the saved suggestions as well as the trips", () => {
    const broken = edited((file) => {
      (file.state.advice![0].result.sections[0].suggestions[0] as unknown as Record<string, unknown>).tier = "tarot";
    }, everything());

    expect(errorOf(parseBackup(broken))).toContain(
      "Saved suggestion list 1, section 1, suggestion 1 (“Fuunji”): tier is “tarot”, which Manifest does not know.",
    );
  });

  it("says how many more problems there are after the first", () => {
    const broken = edited((file) => {
      const trip = file.state.trips[0] as unknown as Record<string, unknown>;
      trip.name = 7;
      trip.startDate = null;
      trip.travelers = "Asha";
    });

    expect(errorOf(parseBackup(broken))).toMatch(/Trip 1: name should be text\. There are 2 more problems after that one\.$/);
  });

  it("reads null in an optional field as not set", () => {
    const withNulls = edited((file) => {
      const trip = file.state.trips[0] as unknown as Record<string, unknown>;
      trip.budgetTarget = null;
      trip.legs = null;
      trip.datesTbd = null;
    });
    const parsed = parseBackup(withNulls);

    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.state.trips[0].budgetTarget).toBeUndefined();
    expect(parsed.state.trips[0].legs).toBeUndefined();
    expect(parsed.state.trips[0].datesTbd).toBeUndefined();
  });

  it("keeps fields it does not know, so nothing a later version wrote is lost", () => {
    const newer = edited((file) => {
      (file.state.trips[0] as unknown as Record<string, unknown>).pinnedNote = "Bring yen";
    });
    const parsed = parseBackup(newer);

    if ("error" in parsed) throw new Error(parsed.error);
    expect((parsed.state.trips[0] as unknown as Record<string, unknown>).pinnedNote).toBe("Bring yen");
  });

  it("selects the first trip when the selected one is not in the file", () => {
    const stray = edited((file) => {
      file.state.activeTripId = "t-gone";
    });
    const parsed = parseBackup(stray);

    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.state.activeTripId).toBe("t1");
  });
});

describe("the readable part of a damaged backup", () => {
  const japan = state().trips[0];
  const flight = everything().items[0];

  function twoTrips(): string {
    const peru: Trip = { ...japan, id: "t2", name: "Peru", destinationCountries: ["PE"] };
    return edited(
      (file) => {
        delete (file.state.trips[1] as Partial<Trip>).endDate;
      },
      state({ trips: [japan, peru], items: [flight, { ...flight, id: "i2", tripId: "t2" }] }),
    );
  }

  it("keeps the refusal as it was, and offers the trips that read, listing what is left out", () => {
    const parsed = parseBackup(twoTrips());

    if (!("error" in parsed)) throw new Error("expected the backup to be refused");
    expect(parsed.error).toBe("That backup is damaged, so nothing was restored. Trip 2 (“Peru”): end date is missing.");
    expect(parsed.readable?.state.trips.map((trip) => trip.name)).toEqual(["Japan"]);
    expect(parsed.readable?.state.items.map((item) => item.id)).toEqual(["i1"]);
    expect(parsed.readable?.state.activeTripId).toBe("t1");
    expect(parsed.readable?.skipped).toEqual([
      "Trip 2 (“Peru”): end date is missing.",
      "1 more record belonged to a trip left out.",
    ]);
  });

  it("leaves out a damaged record of a trip that reads, and a list that is not a list", () => {
    const broken = edited(
      (file) => {
        (file.state.items[1] as unknown as Record<string, unknown>).category = "food";
        (file.state as unknown as Record<string, unknown>).checklist = { 0: "Passport" };
      },
      state({ items: [flight, { ...flight, id: "i2" }] }),
    );
    const parsed = parseBackup(broken);

    if (!("error" in parsed)) throw new Error("expected the backup to be refused");
    expect(parsed.readable?.state.items.map((item) => item.id)).toEqual(["i1"]);
    expect(parsed.readable?.state.checklist).toEqual([]);
    expect(parsed.readable?.skipped).toEqual([
      "Filed item 2 (“AI 306 DEL → NRT”): category is “food”, which Manifest does not know.",
      "Checklist should be a list.",
    ]);
  });

  it("has no readable part when no trip reads", () => {
    const broken = edited((file) => {
      delete (file.state.trips[0] as Partial<Trip>).endDate;
    });

    expect(parseBackup(broken)).toEqual({
      error: "That backup is damaged, so nothing was restored. Trip 1 (“Japan”): end date is missing.",
    });
  });
});

/**
 * Table 9 of the review: a file of two trips for an Indian passport, read,
 * restored, then checked. Trip A goes to Japan (no months of passport validity
 * beyond the trip) or Japan and Thailand (six), and its end date is written
 * either as Manifest writes it or day-first, as a hand-edited file might be.
 * Trip B is always fine. The file holds one saved suggestion, for trip A.
 */
describe("restoring a file, then checking it", () => {
  const ISO = "2027-01-20";
  const DAY_FIRST = "20/01/2027";

  function file(end: string, thailand: boolean, opens: "a" | "b"): string {
    const passport = { name: "Aanya", passportCountry: "IN", passportExpiry: "2030-01-01" };
    const trips: Trip[] = [
      {
        id: "a",
        name: "Trip A",
        homeCountry: "IN",
        destinationCountries: thailand ? ["JP", "TH"] : ["JP"],
        startDate: "2027-01-10",
        endDate: end,
        travelers: [{ id: "p1", ...passport }],
      },
      {
        id: "b",
        name: "Trip B",
        homeCountry: "IN",
        destinationCountries: ["JP"],
        startDate: "2027-03-01",
        endDate: "2027-03-08",
        travelers: [{ id: "p2", ...passport }],
      },
    ];
    const advice = [{ ...everything().advice![0], tripId: "a" }];
    return JSON.stringify(buildBackup({ ...emptyState(), trips, activeTripId: opens, advice }));
  }

  function restoreFile(text: string, mode: RestoreMode): void {
    const parsed = parseBackup(text);
    if ("error" in parsed) throw new Error(parsed.error);
    restore(parsed, mode);
  }

  beforeEach(() => {
    wipeEverything();
  });

  it.each([
    { row: 1, end: ISO, thailand: false, opens: "a", mode: "merge", hadTrips: false, times: 2, trips: 2 },
    { row: 2, end: ISO, thailand: true, opens: "b", mode: "merge", hadTrips: true, times: 2, trips: 3 },
    { row: 3, end: DAY_FIRST, thailand: true, opens: "a", mode: "replace", hadTrips: true, times: 1, trips: 2 },
    { row: 4, end: DAY_FIRST, thailand: false, opens: "a", mode: "replace", hadTrips: true, times: 1, trips: 2 },
    { row: 5, end: DAY_FIRST, thailand: true, opens: "a", mode: "replace", hadTrips: false, times: 2, trips: 2 },
    { row: 6, end: DAY_FIRST, thailand: true, opens: "b", mode: "merge", hadTrips: false, times: 1, trips: 2 },
    { row: 7, end: ISO, thailand: true, opens: "a", mode: "replace", hadTrips: true, times: 1, trips: 2 },
    { row: 8, end: ISO, thailand: false, opens: "a", mode: "replace", hadTrips: true, times: 1, trips: 2 },
    { row: 9, end: ISO, thailand: false, opens: "b", mode: "replace", hadTrips: false, times: 2, trips: 2 },
    { row: 10, end: ISO, thailand: true, opens: "b", mode: "merge", hadTrips: false, times: 1, trips: 2 },
  ] as const)(
    "row $row: trip A ends $end, Thailand $thailand, $mode $times time(s)",
    ({ end, thailand, opens, mode, hadTrips, times, trips }) => {
      if (hadTrips) {
        const goa: Trip = {
          id: "h",
          name: "Goa",
          homeCountry: "IN",
          destinationCountries: [],
          startDate: "2026-12-01",
          endDate: "2026-12-05",
          travelers: [],
        };
        replaceState({ ...emptyState(), trips: [goa], activeTripId: "h" });
      }

      for (let time = 0; time < times; time++) restoreFile(file(end, thailand, opens), mode);

      const restored = getSnapshot();
      expect(restored.trips).toHaveLength(trips);
      // Adding to a device keeps the trip open there; only an empty device opens the file's choice.
      expect(restored.activeTripId).toBe(hadTrips && mode === "merge" ? "h" : opens);
      expect(restored.advice).toHaveLength(1);

      // The entry checks ran on trip A: the visa is found, and nothing is
      // claimed about the passport or printed as an unreadable date.
      const flags = runChecks(restored.trips.find((trip) => trip.id === "a")!, [], new Date("2026-12-01"));
      expect(flags.some((flag) => flag.id === "visa:p1:JP")).toBe(true);
      expect(flags.some((flag) => flag.id.startsWith("passport:"))).toBe(false);
      for (const flag of flags) expect(`${flag.title} ${flag.detail}`).not.toContain("Invalid Date");
    },
  );
});

/** Where the file and the device hold the same record, the device's copy stays. */
describe("adding a backup to what is on the device", () => {
  const person = (id: string, name: string) => ({ id, name, passportCountry: "IN", passportExpiry: "2030-01-01" });
  const japan = state().trips[0];
  const flight = everything().items[0];

  beforeEach(() => {
    wipeEverything();
  });

  it("keeps the device's trips and items, and adds only what it is missing", () => {
    const peru: Trip = { ...japan, id: "t2", name: "Peru", destinationCountries: ["PE"] };
    const file = buildBackup(
      state({
        trips: [{ ...japan, travelers: [person("p1", "Asha"), person("p2", "Ravi")] }, peru],
        items: [{ ...flight, notes: "old" }, { ...flight, id: "i2", tripId: "t2" }],
      }),
    );
    replaceState(
      state({
        trips: [
          { ...japan, name: "Japan, autumn", travelers: [person("p1", "Asha"), person("p2", "Ravi"), person("p3", "Meera")] },
        ],
        items: [{ ...flight, notes: "new" }],
      }),
    );

    restore(file, "merge");

    const { trips, items } = getSnapshot();
    expect(trips.map((trip) => trip.name)).toEqual(["Japan, autumn", "Peru"]);
    expect(trips[0].travelers).toHaveLength(3);
    expect(items.map((item) => [item.id, item.notes])).toEqual([
      ["i1", "new"],
      ["i2", "Window seat"],
    ]);
  });

  it("keeps the device's saved suggestions for a question the file also answers", () => {
    const saved = everything().advice![0];
    const onDevice = { ...saved, result: { ...saved.result, generatedAt: "2026-12-01T10:00:00Z" } };
    const file = buildBackup(state({ advice: [saved] }));
    replaceState(state({ advice: [onDevice] }));

    restore(file, "merge");

    expect(getSnapshot().advice).toEqual([onDevice]);
  });
});

/**
 * Files written by Manifest's own export at f80347c, from the sample trip and
 * from every field the app can fill. They hold seed and test data only. This
 * passes today by design: it fails the day a change stops old files restoring.
 */
describe("backups Manifest already wrote", () => {
  beforeEach(() => {
    wipeEverything();
  });

  it.each(["backup-2026-12-sample.json", "backup-2026-12-every-field.json"])("%s restores unchanged", (name) => {
    const text = readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
    const file = JSON.parse(text) as Backup;
    const parsed = parseBackup(text);

    // Reading fills in the saved suggestions the sample file leaves out.
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.state).toEqual({ advice: [], ...file.state });

    // The checklist is left out: generated entries move with today's date.
    restore(parsed, "replace");
    expect(getSnapshot().trips).toEqual(file.state.trips);
    expect(getSnapshot().items).toEqual(file.state.items);
  });
});

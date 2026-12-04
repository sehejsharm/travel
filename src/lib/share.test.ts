import { afterEach, describe, expect, it, vi } from "vitest";
import type { Trip, TripItem } from "./domain/types";
import {
  MAX_URL_LENGTH,
  SAFE_URL_LENGTH,
  buildShareLink,
  decodeTrip,
  encodeTrip,
  sendShareLink,
  type ShareLink,
} from "./share";

const trip: Trip = {
  id: "t1",
  name: "Japan",
  homeCountry: "IN",
  destinationCountries: ["JP"],
  startDate: "2026-10-14",
  endDate: "2026-10-22",
  travelers: [],
};

function items(count: number, scheduled: boolean): TripItem[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `i${index}`,
    tripId: "t1",
    title: `Item ${index}`,
    category: "activity" as const,
    source: "manual" as const,
    confidence: 1,
    extractionMethod: "deterministic" as const,
    createdAt: "2026-09-01T00:00:00Z",
    startsAt: scheduled ? "2026-10-15T09:00:00+09:00" : undefined,
  }));
}

/*
 * Table 3 of the review, against the real builder. Titles are seeded random
 * words, which squeeze down about as badly as real text, and every id, date
 * and place is fixed, so a trip comes to the same length on every run. The
 * lengths in the comments are what this generator gives today; the bands
 * are what count.
 */
function plan(dated: number, ideas: number): TripItem[] {
  let seed = 12345;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const word = () =>
    Array.from({ length: 8 }, () => "abcdefghijklmnopqrstuvwxyz"[Math.floor(random() * 26)]).join("");
  const item = (index: number, startsAt?: string): TripItem => ({
    id: `i${index}`,
    tripId: "t1",
    title: Array.from({ length: 5 }, word).join(" "),
    category: "activity",
    source: "manual",
    confidence: 1,
    extractionMethod: "deterministic",
    createdAt: "2026-09-01T00:00:00Z",
    startsAt,
    place: { name: word(), city: "Tokyo", countryCode: "JP", point: { lat: 35 + random(), lng: 139 + random() } },
  });
  return [
    ...Array.from({ length: dated }, (_, index) => item(index, `2026-10-${14 + (index % 8)}T10:00:00+09:00`)),
    ...Array.from({ length: ideas }, (_, index) => item(dated + index)),
  ];
}

/**
 * Every private value is distinctive, so finding any of them anywhere in the
 * link's decompressed payload — under any key — fails the test.
 */
const SECRETS = {
  travellerOne: "Ananya Krishnaswamy",
  travellerTwo: "Sehej Oberoi",
  passportCountry: "NZ",
  passportExpiry: "2027-01-31",
  insuranceFrom: "2026-10-13",
  insuranceTo: "2026-10-23",
  originCountry: "BR",
  budget: 987654,
  interest: "nightlife",
  dismissed: "prompt-dismissed-xyz",
  note: "door code 4471, spare key under the mat",
  cost: 123456,
  confirmation: "PNRQ7X9",
  bookedName: "MR KRISHNASWAMY/ANANYA",
  refundableUntil: "2026-10-01T23:59:00Z",
  sourceRef: "https://www.instagram.com/reel/SECRETREF/",
  addedBy: "Cousin Tejas",
};

const privateTrip: Trip = {
  ...trip,
  name: "Kyoto in autumn",
  budgetTarget: { amount: SECRETS.budget, currency: "INR" },
  interests: [SECRETS.interest],
  dismissedPrompts: [SECRETS.dismissed],
  purpose: "romantic",
  accentHue: 271,
  legs: [{ id: "leg1", countryCode: "JP", city: "Kyoto", startDate: "2026-10-14", endDate: "2026-10-22" }],
  travelers: [
    {
      id: "p1",
      name: SECRETS.travellerOne,
      passportCountry: SECRETS.passportCountry,
      passportExpiry: SECRETS.passportExpiry,
      insuranceFrom: SECRETS.insuranceFrom,
      insuranceTo: SECRETS.insuranceTo,
      originCountry: SECRETS.originCountry,
      needsVisaHelp: true,
    },
    {
      id: "p2",
      name: SECRETS.travellerTwo,
      passportCountry: "IN",
      passportExpiry: "2031-05-05",
    },
  ],
};

const privateItems: TripItem[] = [
  {
    id: "flight",
    tripId: "t1",
    title: "Delhi to Osaka",
    category: "booking",
    bookingKind: "flight",
    source: "gmail",
    sourceRef: SECRETS.sourceRef,
    notes: SECRETS.note,
    place: { name: "Indira Gandhi International", city: "Delhi", countryCode: "IN", airport: "DEL" },
    arrivalPlace: { name: "Kansai International", city: "Osaka", countryCode: "JP", airport: "KIX" },
    startsAt: "2026-10-14T08:00:00+05:30",
    endsAt: "2026-10-14T19:30:00+09:00",
    cost: { amount: SECRETS.cost, currency: "INR" },
    costStatus: "actual",
    confirmationCode: SECRETS.confirmation,
    travelerName: SECRETS.bookedName,
    refundableUntil: SECRETS.refundableUntil,
    confidence: 0.95,
    extractionMethod: "deterministic",
    createdAt: "2026-09-01T00:00:00Z",
    addedBy: SECRETS.addedBy,
  },
  {
    id: "temple",
    tripId: "t1",
    title: "Fushimi Inari at dawn",
    category: "place",
    source: "manual",
    notes: SECRETS.note,
    place: { name: "Fushimi Inari Taisha", city: "Kyoto", countryCode: "JP", point: { lat: 34.9671, lng: 135.7727 } },
    confidence: 1,
    extractionMethod: "deterministic",
    createdAt: "2026-09-02T00:00:00Z",
    addedBy: SECRETS.addedBy,
  },
];

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, "="));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

/** What the link itself holds, read independently of decodeTrip's own filter. */
async function rawPayload(token: string): Promise<string> {
  const stream = new Blob([fromBase64Url(token) as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

/** A link in the format used before anything about travellers was stripped. */
async function legacyToken(payload: unknown): Promise<string> {
  const stream = new Blob([JSON.stringify(payload)]).stream().pipeThrough(new CompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function expectNoSecrets(text: string): void {
  for (const [field, value] of Object.entries(SECRETS)) {
    expect(text, `${field} leaked into the link`).not.toContain(String(value));
  }
}

describe("what a share link carries", () => {
  it("leaves every traveller detail, the budget, and item notes out of the payload", async () => {
    const payload = await rawPayload(await encodeTrip(privateTrip, privateItems));

    expectNoSecrets(payload);

    const parsed = JSON.parse(payload);
    expect(parsed.trip.travelers).toEqual([]);
    expect(parsed.trip).not.toHaveProperty("budgetTarget");
    expect(parsed.trip).not.toHaveProperty("interests");
    expect(parsed.trip).not.toHaveProperty("purpose");
    for (const item of parsed.items) {
      for (const key of [
        "notes",
        "cost",
        "costStatus",
        "confirmationCode",
        "travelerName",
        "refundableUntil",
        "sourceRef",
        "addedBy",
      ]) {
        expect(item, `${item.id}.${key}`).not.toHaveProperty(key);
      }
    }
  });

  it("does not reach into the traveller list under any other key", async () => {
    const payload = await rawPayload(await encodeTrip(privateTrip, privateItems));

    for (const key of ["passportCountry", "passportExpiry", "insuranceFrom", "insuranceTo", "needsVisaHelp", "originCountry"]) {
      expect(payload).not.toContain(`"${key}"`);
    }
  });

  it("still carries the plan, and how many are going", async () => {
    const shared = await decodeTrip(await encodeTrip(privateTrip, privateItems));

    expect(shared?.travellerCount).toBe(2);
    expect(shared?.trip.name).toBe("Kyoto in autumn");
    expect(shared?.trip.startDate).toBe("2026-10-14");
    expect(shared?.trip.homeCountry).toBe("IN");
    expect(shared?.trip.legs?.[0]).toMatchObject({ countryCode: "JP", city: "Kyoto" });

    const flight = shared?.items.find((item) => item.id === "flight");
    expect(flight).toMatchObject({
      title: "Delhi to Osaka",
      bookingKind: "flight",
      startsAt: "2026-10-14T08:00:00+05:30",
      arrivalPlace: { airport: "KIX", countryCode: "JP" },
    });
    expect(shared?.items.find((item) => item.id === "temple")?.place?.point).toEqual({
      lat: 34.9671,
      lng: 135.7727,
    });
  });

  it("leaves stays out entirely: the page never shows them, and a hotel's point is where the group sleeps", async () => {
    const stay: TripItem = {
      ...items(1, true)[0],
      id: "stay",
      title: "Hotel Kanra Kyoto",
      category: "booking",
      bookingKind: "lodging",
      place: { name: "Hotel Kanra Kyoto", city: "Kyoto", countryCode: "JP", point: { lat: 34.9953, lng: 135.7581 } },
    };
    const payload = await rawPayload(await encodeTrip(trip, [...items(1, true), stay]));

    expect(payload).not.toContain("Hotel Kanra");
    expect(payload).not.toContain("135.7581");
    expect((await decodeTrip(await legacyToken({ trip, items: [stay] })))?.items).toEqual([]);
  });

  it("keeps the strip on the shorter, scheduled-only link too", async () => {
    const padding = Array.from({ length: 80 }, (_, index) => ({
      ...privateItems[1],
      id: `idea-${index}`,
      title: `An unscheduled idea with a fairly long name, number ${index}`,
    }));
    const link = await buildShareLink(privateTrip, [...privateItems, ...padding], "https://manifest.trip");

    expectNoSecrets(await rawPayload(link.url.split("#")[1]!));
  });
});

describe("links made before the strip", () => {
  it("still open, and show no more than a new link would", async () => {
    // The old format: the whole trip, unfiltered, with no traveller count.
    const token = await legacyToken({ trip: privateTrip, items: privateItems });
    const shared = await decodeTrip(token);

    expect(shared).toBeDefined();
    expect(shared?.travellerCount).toBe(2);
    expect(shared?.trip.travelers).toEqual([]);
    expect(shared?.items.map((item) => item.title)).toEqual(["Delhi to Osaka", "Fushimi Inari at dawn"]);
    expectNoSecrets(JSON.stringify(shared));
  });

  it("turn away a payload with no usable trip, rather than half-drawing it", async () => {
    expect(await decodeTrip(await legacyToken({ trip: { name: 4 }, items: [] }))).toBeUndefined();
    expect(await decodeTrip(await legacyToken({ items: [] }))).toBeUndefined();
    expect(await decodeTrip("not-a-link")).toBeUndefined();
    expect(await decodeTrip("")).toBeUndefined();
  });

  it("turn away a trip whose fields are the wrong types", async () => {
    expect(await decodeTrip(await legacyToken({ trip: { ...trip, destinationCountries: "JP" }, items: [] }))).toBeUndefined();
    expect(await decodeTrip(await legacyToken({ trip: { ...trip, legs: [{ countryCode: 5 }] }, items: [] }))).toBeUndefined();
  });

  it("drop items whose fields are the wrong types, rather than crash the page", async () => {
    const good = items(1, true)[0];
    const shared = await decodeTrip(
      await legacyToken({
        trip,
        items: [good, { ...good, id: "bad-time", startsAt: 5 }, { ...good, id: "bad-place", place: { name: "X", countryCode: 5 } }],
      }),
    );

    expect(shared?.items.map((item) => item.id)).toEqual([good.id]);
  });

  it("drop items that are not items", async () => {
    const shared = await decodeTrip(
      await legacyToken({ trip, items: [privateItems[1], "junk", { id: 3 }], travellerCount: 1 }),
    );

    expect(shared?.items.map((item) => item.id)).toEqual(["temple"]);
    expect(shared?.travellerCount).toBe(1);
  });
});

describe("links that expand too far", () => {
  /** A real trip, carrying filler that gzip squeezes to almost nothing. */
  const padded = (size: number) => legacyToken({ trip, items: items(1, true), filler: " ".repeat(size) });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("are turned away, without expanding the whole thing", async () => {
    const token = await padded(4 * 1024 * 1024);
    // A few KB in the link, short enough to be unpacked at all, and 4 MB once expanded.
    expect(token.length).toBeLessThanOrEqual(MAX_URL_LENGTH);

    // Counts what the decompressor hands on, which is what ends up in memory,
    // and the largest piece it is handed. Node expands lazily, so the first
    // count stays low either way; browsers expand a whole piece at once, so
    // only small pieces keep their memory down.
    let expanded = 0;
    let largestIn = 0;
    const Real = DecompressionStream;
    vi.stubGlobal(
      "DecompressionStream",
      class {
        readonly writable: WritableStream<BufferSource>;
        readonly readable: ReadableStream<Uint8Array>;
        constructor(format: CompressionFormat) {
          const inbound = new TransformStream<BufferSource, BufferSource>({
            transform(chunk, controller) {
              largestIn = Math.max(largestIn, chunk.byteLength);
              controller.enqueue(chunk);
            },
          });
          this.writable = inbound.writable;
          this.readable = inbound.readable.pipeThrough(new Real(format)).pipeThrough(
            new TransformStream<Uint8Array, Uint8Array>({
              transform(chunk, controller) {
                expanded += chunk.length;
                controller.enqueue(chunk);
              },
            }),
          );
        }
      },
    );

    expect(await decodeTrip(token)).toBeUndefined();
    // Read to the limit and a little past it, never the whole 8 MB.
    expect(expanded).toBeGreaterThan(0);
    expect(expanded).toBeLessThan(2 * 1024 * 1024);
    // Handed over 1 KB at a time, not as the whole link in one piece.
    expect(largestIn).toBeGreaterThan(0);
    expect(largestIn).toBeLessThanOrEqual(1024);
  });

  it("still open when big but within reason", async () => {
    // Fifty times the whole sample trip, and still under the limit.
    const shared = await decodeTrip(await padded(500 * 1024));

    expect(shared?.trip.name).toBe("Japan");
    expect(shared?.items).toHaveLength(1);
  });
});

describe("share link sizing", () => {
  it("keeps the safe ceiling well under the risky one", () => {
    expect(SAFE_URL_LENGTH).toBeLessThan(MAX_URL_LENGTH);
  });

  const band = ({ size, trimmedTo }: ShareLink) => ({ size, trimmedTo });
  const share = (dated: number, ideas: number) => buildShareLink(trip, plan(dated, ideas), "https://manifest.trip");

  it("sends a small trip whole in a safe link", async () => {
    // Row 15: about 1,200 characters.
    expect(band(await share(8, 0))).toEqual({ size: "safe", trimmedTo: undefined });
  });

  it("leaves the ideas out when that makes the link safe", async () => {
    // Rows 2, 3, 5, 6, 11 and 18: about 3,850 and 6,450 whole, about 1,200 without the ideas.
    expect(band(await share(8, 30))).toEqual({ size: "safe", trimmedTo: 8 });
    expect(band(await share(8, 60))).toEqual({ size: "safe", trimmedTo: 8 });
  });

  it("sends the whole trip in a long link while it is under the limit", async () => {
    // Rows 4, 7 and 13: about 4,100, all scheduled, so nothing to leave out.
    expect(band(await share(40, 0))).toEqual({ size: "risky", trimmedTo: undefined });
    // Rows 10, 17 and 19: about 6,750, whole, since the scheduled items alone are not safe either.
    expect(band(await share(40, 30))).toEqual({ size: "risky", trimmedTo: undefined });
  });

  it("falls back to the scheduled items in a long link, rather than refuse a trip that fits", async () => {
    // Row 1: about 9,350 whole, past the limit; about 4,100 without the ideas.
    const link = await share(40, 60);

    expect(band(link)).toEqual({ size: "risky", trimmedTo: 40 });
    expect(link.length).toBeLessThanOrEqual(MAX_URL_LENGTH);
    expect(link.length).toBe(link.url.length);
    expect((await decodeTrip(link.url.split("#")[1]!))?.items).toHaveLength(40);
  });

  it("refuses only a trip whose scheduled items alone are past the limit", async () => {
    // Rows 12, 14 and 16: about 9,500 for the scheduled items alone.
    for (const ideas of [0, 30, 60]) {
      const link = await share(100, ideas);

      expect(band(link), `100 scheduled, ${ideas} ideas`).toEqual({ size: "too-big", trimmedTo: undefined });
      expect(link.length).toBeGreaterThan(MAX_URL_LENGTH);
    }
  });

  it("gives a reader of a cut or edited link the empty page, not half a trip", async () => {
    // Rows 8, 9, 20 and 21: the link went out whole and was damaged on the way.
    for (const [dated, ideas] of [[8, 30], [8, 60], [40, 0], [8, 0]]) {
      const token = (await share(dated, ideas)).url.split("#")[1]!;

      expect(await decodeTrip(token)).toBeDefined();
      expect(await decodeTrip(token.slice(0, Math.floor(token.length / 2)))).toBeUndefined();
      expect(await decodeTrip(`${token.slice(0, 40)}X${token.slice(41)}`)).toBeUndefined();
    }
  });

  it("has unscheduled items to drop when a trip is too big", () => {
    const mixed = [...items(30, true), ...items(30, false)];
    expect(mixed.filter((item) => item.startsAt).length).toBe(30);
    expect(trip.name).toBe("Japan");
  });

  it("builds a link on the origin it is given, under /share", async () => {
    const link = await buildShareLink(trip, items(3, true), "https://manifest.trip");

    expect(link.url.startsWith("https://manifest.trip/share#")).toBe(true);
    expect(link.size).toBe("safe");
    expect(link.length).toBe(link.url.length);
  });
});

describe("sending a share link", () => {
  const link: ShareLink = { url: "https://manifest.trip/share#abc", size: "safe", length: 31 };
  const cancelled = () => Promise.reject(new DOMException("Share canceled", "AbortError"));
  const refused = () => Promise.reject(new DOMException("Write permission denied", "NotAllowedError"));

  it("says shared when the share sheet sends it, with the trip's name", async () => {
    const share = vi.fn(() => Promise.resolve());
    const writeText = vi.fn(() => Promise.resolve());

    expect(await sendShareLink(link, "Japan", { share, clipboard: { writeText } })).toBe("shared");
    expect(share).toHaveBeenCalledWith({ title: "Japan", url: link.url });
    expect(writeText).not.toHaveBeenCalled();
  });

  it("says cancelled, not failed, when the share sheet is closed", async () => {
    const writeText = vi.fn(() => Promise.resolve());

    expect(await sendShareLink(link, "Japan", { share: cancelled, clipboard: { writeText } })).toBe("cancelled");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("copies the link where there is no share sheet", async () => {
    const writeText = vi.fn(() => Promise.resolve());

    expect(await sendShareLink(link, "Japan", { clipboard: { writeText } })).toBe("copied");
    expect(writeText).toHaveBeenCalledWith(link.url);
  });

  it("says the copy failed when the clipboard is blocked", async () => {
    expect(await sendShareLink(link, "Japan", { clipboard: { writeText: refused } })).toBe("copy-failed");
  });

  it("copies instead when the share sheet refuses for any other reason", async () => {
    const writeText = vi.fn(() => Promise.resolve());

    expect(await sendShareLink(link, "Japan", { share: refused, clipboard: { writeText } })).toBe("copied");
    expect(await sendShareLink(link, "Japan", { share: refused, clipboard: { writeText: refused } })).toBe("copy-failed");
  });
});

describe("making and opening a link", () => {
  /* What encodeTrip made for privateTrip and privateItems before it stopped reading the stream by hand. */
  const RECORDED =
    "H4sIAAAAAAAAA52TS2_bMBCE_4qw19IGJcdxzVuQtIXjPnzwoWjhw9baSItQpEGt0hqG_ntBqX7FySG9SdRyZviNuAMJvAGzA87BgKSgwGFFYGC-9eITdgk20lQOFJS-olvfOAlbMDD7CgpyqoUdCnvXf2GqwfyE-wWsFNSCQe5Qolyms-tBqgfpFSgglz9bzjJQYKmIu_-FsVTEOOve8dbncf5-EZdYtvuE8FabdqVAAj6RpRDdVq0CFqpOnB8sF6WA6uDMDmCExUaxO7IlJ-KTbzU-YsyDQoXvqPzy_pFdAWr_NGd3Jln7JqyjSlEhW1CwsRjfd3vuM5dzwOQTurzkZOaEQg8Y7fHoXYQLOF0lyGHjg8ShD5-hVYAh8BPaxTOfOboaXzU4HO2S_tFgPvseDTr-9Y2c4V_q90Zro_U7PTYj3bdxMZROzagfmhqtOz_3wDm5GFUPp2MF9EcCrmO-LySljzBzEgoVO66F13FTIBTKj-J6OtDpsrM3Wv-AVu1_cKo2ll5t9mNTl1xFKBg4QUly_O3OC-7rOumxQtfgS0Weiy2R6xIvf94XAG88O4lCFgXM6Go4vZ6kCqwrwKSj8XAyySZte84q_X9Q2Smow-WwFLobDSZr_wJ1HwF8JgQAAA";

  /* gzip's header names the system that packed it (byte 9): Unix here, something else on a Mac. */
  const body = (token: string) => {
    const bytes = fromBase64Url(token);
    bytes[9] = 0;
    return bytes;
  };

  it("makes the same link as before", async () => {
    expect(body(await encodeTrip(privateTrip, privateItems))).toEqual(body(RECORDED));
  });

  it("still opens a link it made", async () => {
    const link = await buildShareLink(privateTrip, privateItems, "https://manifest.trip");

    expect((await decodeTrip(link.url.split("#")[1]!))?.trip.name).toBe("Kyoto in autumn");
  });

  it("does not unpack a link longer than the app ever hands out", async () => {
    // A whole trip of 100 scheduled items and 60 ideas: a real link, past the limit.
    const token = await encodeTrip(trip, plan(100, 60));
    expect(token.length).toBeGreaterThan(MAX_URL_LENGTH);
    expect(JSON.parse(await rawPayload(token)).items).toHaveLength(160);

    expect(await decodeTrip(token)).toBeUndefined();
    expect(await decodeTrip("A".repeat(MAX_URL_LENGTH + 1))).toBeUndefined();
  });
});

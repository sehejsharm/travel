import type { ChecklistEntry, ChecklistKind, GeneratedEntry } from "../checklists";
import { generatePacking, generateTasks, purposeTasks, reconcileChecklist } from "../checklists";
import type { Trip, TripItem, TripLeg, TripPurpose, Traveler } from "../domain/types";
import type { AdviceResult } from "../advisor/types";
import { fittingDivertSession, liveDivertSession } from "../divert/session";
import type { DivertSession, RejoinOptionType } from "../divert/types";
import type { ItemDraft } from "../extract/types";
import { getCountry } from "../reference/countries";
import { subscribeHolidays } from "../reference/holidays";
import { getPurpose } from "../trip-purpose";
import { runChecks } from "../rules";
import { SEED_ITEMS, SEED_TRIP } from "./seed";

export interface CachedAdvice {
  tripId: string;
  /** Destination and interests, so a changed question misses the cache. */
  key: string;
  result: AdviceResult;
}

export interface AppState {
  trips: Trip[];
  activeTripId: string;
  /** Items for every trip; screens filter by the active one. */
  items: TripItem[];
  checklist: ChecklistEntry[];
  /** Suggestions already paid for, kept so they are not paid for twice. */
  advice?: CachedAdvice[];
  /**
   * Whoever holds this device, off on their own for a bit. One at a time,
   * for one trip, and gone again the moment they rejoin.
   */
  divert?: DivertSession;
}

const STORAGE_KEY = "manifest.state.v2";
const LEGACY_KEY = "manifest.state.v1";
const UNREADABLE_KEY = "manifest.state.v2.unreadable";

function id(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function emptyState(): AppState {
  return { trips: [], activeTripId: "", items: [], checklist: [], advice: [] };
}

export function sampleState(): AppState {
  return withGeneratedChecklists({
    trips: [SEED_TRIP],
    activeTripId: SEED_TRIP.id,
    items: SEED_ITEMS,
    checklist: [],
  });
}

export function activeTrip(state: AppState): Trip | undefined {
  return state.trips.find((trip) => trip.id === state.activeTripId) ?? state.trips[0];
}

export function tripItems(state: AppState, tripId: string): TripItem[] {
  return state.items.filter((item) => item.tripId === tripId);
}

/**
 * Loading and saving go through here, so nothing in it may stop either: if
 * building the checklists fails, the trip keeps the checklist it has.
 */
function withGeneratedChecklists(state: AppState): AppState {
  try {
    return generateChecklists(state);
  } catch {
    return state;
  }
}

function generateChecklists(state: AppState): AppState {
  const trip = activeTrip(state);
  if (!trip) return state;

  const items = tripItems(state, trip.id);
  const flags = runChecks(trip, items, new Date());
  const generated: [ChecklistKind, GeneratedEntry[]][] = [
    ["packing", generatePacking(trip, items)],
    ["task", [...purposeTasks(trip), ...generateTasks(flags)]],
  ];

  const saved = state.checklist.filter((entry) => entry.tripId === trip.id);
  const { kept, added } = reconcileChecklist(saved, generated);
  const unchanged =
    added.length === 0 &&
    kept.length === saved.length &&
    kept.every((entry, index) => entry === saved[index]);
  if (unchanged) return state;

  const createdAt = new Date().toISOString();
  return {
    ...state,
    checklist: [
      ...state.checklist.filter((entry) => entry.tripId !== trip.id),
      ...kept,
      // The spread saves the finding's id, amount and severity with the task.
      ...added.map(([kind, entry]) => ({
        ...entry,
        id: id("chk"),
        tripId: trip.id,
        kind,
        done: false,
        createdAt,
      })),
    ],
  };
}

function migrateLegacy(raw: string): AppState | undefined {
  try {
    const parsed = JSON.parse(raw) as { trip?: Trip; items?: TripItem[]; checklist?: ChecklistEntry[] };
    if (!parsed.trip || !Array.isArray(parsed.items)) return undefined;

    return {
      trips: [parsed.trip],
      activeTripId: parsed.trip.id,
      items: parsed.items,
      checklist: parsed.checklist ?? [],
    };
  } catch {
    return undefined;
  }
}

/**
 * Stored text that could not be opened. The app then starts empty, and its
 * next save would write over the only copy of every trip, so the text is kept:
 * under its own key, and here for the session in case that copy failed.
 */
let unreadable: string | undefined;
/** No copy of the stored text could be kept, so it is the only one there is. */
let storedIsOnlyCopy = false;

function keepUnreadable(raw: string | null): void {
  if (!raw) return;
  unreadable = raw;
  try {
    // The first copy is the one kept: a later failed load never replaces it.
    // Different text then has no copy, so saving leaves it where it is.
    const kept = window.localStorage.getItem(UNREADABLE_KEY);
    if (!kept) window.localStorage.setItem(UNREADABLE_KEY, raw);
    else if (kept !== raw) storedIsOnlyCopy = true;
  } catch {
    // Most likely storage is full, since the copy doubles what is kept. Saving
    // then leaves the stored text alone, and the session works from memory
    // the way it does in private mode.
    storedIsOnlyCopy = true;
  }
}

function read(): AppState {
  if (typeof window === "undefined") return emptyState();

  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppState>;
      if (Array.isArray(parsed.trips)) {
        const loaded = tidy(
          withGeneratedChecklists({
            trips: parsed.trips,
            activeTripId: parsed.activeTripId ?? parsed.trips[0]?.id ?? "",
            items: parsed.items ?? [],
            checklist: parsed.checklist ?? [],
            advice: parsed.advice ?? [],
            divert: liveDivertSession(parsed.divert, new Date()),
          }),
        );
        // A diversion that expired or no longer fits is removed from storage
        // now, not whenever something else next happens to be saved.
        if (parsed.divert !== undefined && loaded.divert === undefined) write(loaded);
        return loaded;
      }
    }

    // Anything stored under the current key that reaches here was not loaded.
    keepUnreadable(raw);

    const legacy = window.localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      const migrated = migrateLegacy(legacy);
      if (migrated) return withGeneratedChecklists(migrated);
    }

    return emptyState();
  } catch {
    keepUnreadable(raw);
    // A corrupt store should never leave the app blank.
    return emptyState();
  }
}

/** The browser refused the last save, so what is on screen goes when the app closes. */
let unsaved = false;

function write(state: AppState): void {
  if (typeof window === "undefined" || storedIsOnlyCopy) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    unsaved = false;
  } catch {
    // A full store, or storage blocked in the browser's settings. The session
    // still works from memory, and saveFailed() says so.
    unsaved = true;
  }
}

/** True while the browser refuses to save, for a notice that offers a backup. */
export function saveFailed(): boolean {
  return unsaved;
}

let state: AppState | undefined;
const listeners = new Set<() => void>();

function set(next: AppState): void {
  state = next;
  write(next);
  for (const listener of listeners) listener();
}

// A holiday clash is only found once its country's calendar arrives, which is
// no write of ours, so the checklist is rebuilt then to give it a tick box.
// On the server state stays unset, so this does nothing there.
subscribeHolidays(() => {
  if (!state) return;
  const next = withGeneratedChecklists(state);
  if (next !== state) set(next);
});

/**
 * Store-wide invariants applied on every write. A diversion only survives
 * while its trip still has a group that includes whoever broke off.
 */
function tidy(next: AppState): AppState {
  if (next.divert === undefined) return next;
  return { ...next, divert: fittingDivertSession(next.divert, next.trips) };
}

function mutate(update: (current: AppState) => AppState): void {
  set(tidy(withGeneratedChecklists(update(getSnapshot()))));
}

/**
 * Swaps the whole store at once — used by a restore, and by wiping the app.
 * Everything else mutates through `mutate`, which is why this is the only
 * other writer and says so.
 */
export function replaceState(next: AppState): void {
  set(tidy(withGeneratedChecklists(next)));
}

/** Deletes every trace of this device's trips. */
export function wipeEverything(): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_KEY);
      window.localStorage.removeItem(UNREADABLE_KEY);
    } catch {
      // A blocked store is already empty for our purposes.
    }
  }
  unreadable = undefined;
  storedIsOnlyCopy = false;
  set(emptyState());
}

/**
 * Trips that were stored but could not be opened, for a notice that offers
 * them for export. The kept copy if there is one, else the session's own.
 * Equal text on every call, so it works as a useSyncExternalStore snapshot.
 */
export function unreadableCopy(): string | undefined {
  try {
    // Loading is what finds the text, so asking before the app has loaded
    // still gets the answer.
    if (typeof window !== "undefined") getSnapshot();
    const kept = typeof window === "undefined" ? null : window.localStorage.getItem(UNREADABLE_KEY);
    return kept ?? unreadable;
  } catch {
    return unreadable;
  }
}

/** The unreadable copy has been dealt with: it goes, and saving resumes. */
export function discardUnreadableCopy(): void {
  let newer: string | undefined;
  try {
    if (typeof window !== "undefined") {
      const kept = window.localStorage.getItem(UNREADABLE_KEY);
      // Text this session could not open, held back behind an older copy.
      if (kept && unreadable !== kept) newer = unreadable;
      window.localStorage.removeItem(UNREADABLE_KEY);
    }
  } catch {
    // A blocked store has nothing to remove.
  }
  unreadable = undefined;
  storedIsOnlyCopy = false;
  // The held-back text takes the freed key and is offered next.
  if (newer) keepUnreadable(newer);
  // Saving the current state also tells every subscriber the copy has gone.
  set(getSnapshot());
}

/**
 * True while saving is held back to protect unreadable trips: changes made
 * meanwhile last only until the app is closed, so the notice should say so.
 */
export function savingPaused(): boolean {
  if (typeof window !== "undefined") getSnapshot();
  return storedIsOnlyCopy;
}

/** Roughly what this trip data costs on disk, for the storage indicator. */
export function storageFootprint(): { bytes: number; items: number } {
  const state = getSnapshot();
  const bytes =
    typeof window === "undefined"
      ? 0
      : new Blob([window.localStorage.getItem(STORAGE_KEY) ?? ""]).size;

  return { bytes, items: state.items.length };
}

/**
 * Another open copy of the app, a second tab or the installed app beside a
 * browser tab, saved: load what it saved and redraw, so this copy's next save
 * carries the other's changes instead of writing over them. A null key is
 * another copy clearing storage. This copy stays on its own open trip while
 * that trip is there, and what is stored now is saved, so nothing is unsaved.
 */
function reload(event: StorageEvent): void {
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  const next = read();
  state = state && next.trips.some((trip) => trip.id === state!.activeTripId)
    ? { ...next, activeTripId: state.activeTripId }
    : next;
  unsaved = false;
  for (const listener of listeners) listener();
}

export function subscribe(listener: () => void): () => void {
  // The browser tells only the other copies of a save, never the one saving.
  // Listening from here, not at load, keeps the module importable where
  // window has no addEventListener.
  if (listeners.size === 0 && typeof window !== "undefined") window.addEventListener("storage", reload);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== "undefined") window.removeEventListener("storage", reload);
  };
}

export function getSnapshot(): AppState {
  if (!state) state = read();
  return state;
}

/** The server has no stored state, so it renders nothing until hydration. */
export function getServerSnapshot(): AppState {
  return emptyState();
}

/* ------------------------------------------------------------------ trips */

/** A traveller as trip creation can now capture them: name, plus optional depth. */
export interface TravelerInput {
  name: string;
  passportCountry?: string;
  passportExpiry?: string;
  /** Where they fly from, if it is not the trip's own origin. */
  originCountry?: string;
  /** They asked to be walked through the visa. */
  needsVisaHelp?: boolean;
}

export interface TripInput {
  name: string;
  startDate: string;
  endDate: string;
  homeCountry: string;
  /** Country codes. A city destination resolves to its country before it lands here. */
  destinationCountries: string[];
  /** A trip can be created before its dates are known. */
  datesTbd?: boolean;
  /** Names, plus whatever documents the traveller chose to add up front. */
  travelers?: TravelerInput[];
  budgetAmount?: number;
  budgetCurrency?: string;
  purpose?: TripPurpose;
  legs?: TripLeg[];
  interests?: string[];
  accentHue?: number;
}

export function createTrip(input: TripInput): string {
  const trip: Trip = {
    id: id("trip"),
    name: input.name.trim() || "Untitled trip",
    homeCountry: input.homeCountry.toUpperCase(),
    destinationCountries: [
      ...new Set(input.destinationCountries.map((code) => code.toUpperCase()).filter(Boolean)),
    ],
    startDate: input.startDate,
    endDate: input.endDate,
    datesTbd: input.datesTbd,
    purpose: input.purpose,
    legs: input.legs?.length ? input.legs : undefined,
    accentHue: input.accentHue,
    // A purpose only supplies interests when none were picked by hand.
    interests: input.interests?.length
      ? input.interests
      : getPurpose(input.purpose)?.interests,
    travelers: (input.travelers ?? [])
      .filter((traveler) => traveler.name.trim())
      .map((traveler) => ({
        id: id("traveler"),
        name: traveler.name.trim(),
        passportCountry: traveler.passportCountry?.toUpperCase() ?? "",
        passportExpiry: traveler.passportExpiry ?? "",
        // Only stored when it differs, so the trip's own origin stays the
        // single answer for everyone who did not say otherwise.
        originCountry:
          traveler.originCountry && traveler.originCountry.toUpperCase() !== input.homeCountry.toUpperCase()
            ? traveler.originCountry.toUpperCase()
            : undefined,
        needsVisaHelp: traveler.needsVisaHelp || undefined,
      })),
    budgetTarget:
      input.budgetAmount && input.budgetCurrency
        ? { amount: input.budgetAmount, currency: input.budgetCurrency.toUpperCase() }
        : undefined,
  };

  mutate((current) => ({
    ...current,
    trips: [...current.trips, trip],
    activeTripId: trip.id,
  }));

  return trip.id;
}

export function updateTrip(tripId: string, patch: Partial<Trip>): void {
  mutate((current) => ({
    ...current,
    trips: current.trips.map((trip) => (trip.id === tripId ? { ...trip, ...patch } : trip)),
  }));
}

export function deleteTrip(tripId: string): void {
  mutate((current) => {
    const trips = current.trips.filter((trip) => trip.id !== tripId);
    return {
      // Keep what belongs to other trips — including a diversion on one of them.
      ...current,
      trips,
      activeTripId: current.activeTripId === tripId ? (trips[0]?.id ?? "") : current.activeTripId,
      items: current.items.filter((item) => item.tripId !== tripId),
      checklist: current.checklist.filter((entry) => entry.tripId !== tripId),
      advice: (current.advice ?? []).filter((entry) => entry.tripId !== tripId),
    };
  });
}

/**
 * A trip used as a template. What carries over is the shape of the trip —
 * who is going, what they are into, the packing habits — never the bookings,
 * the dates or the checks, which belong to the trip that is now finished.
 */
export function duplicateTrip(tripId: string, name: string): string | undefined {
  const source = getSnapshot().trips.find((trip) => trip.id === tripId);
  if (!source) return undefined;

  const copy: Trip = {
    ...source,
    id: id("trip"),
    name: name.trim() || `${source.name} again`,
    datesTbd: true,
    // Travellers come with their documents: a passport does not expire because
    // you started a new trip, and the checks need it either way.
    travelers: source.travelers.map((traveler) => ({ ...traveler, id: id("traveler") })),
  };

  // Hand-written checklist entries are habits worth keeping; generated ones
  // rebuild themselves from the new trip's own checks.
  const handwritten = getSnapshot()
    .checklist.filter((entry) => entry.tripId === tripId && !entry.generatedFrom)
    .map((entry) => ({ ...entry, id: id("check"), tripId: copy.id, done: false, assigneeId: undefined }));

  mutate((current) => ({
    ...current,
    trips: [...current.trips, copy],
    activeTripId: copy.id,
    checklist: [...current.checklist, ...handwritten],
  }));

  return copy.id;
}

/**
 * A trip conjured out of the first thing you filed. A flight confirmation
 * knows where and when; a Reel usually only knows where. Whatever it does not
 * know is left open rather than guessed, which is what datesTbd is for.
 */
export function startTripFromDraft(draft: ItemDraft, homeCountry = "IN"): string {
  const country = draft.arrivalPlace?.countryCode ?? draft.place?.countryCode;
  const city = draft.arrivalPlace?.city ?? draft.place?.city;
  const info = country ? getCountry(country) : undefined;

  const start = draft.startsAt?.slice(0, 10);
  const end = draft.endsAt?.slice(0, 10) ?? start;

  return createTrip({
    name: city ?? info?.name ?? "New trip",
    destinationCountries: country && country !== homeCountry ? [country] : [],
    startDate: start ?? new Date().toISOString().slice(0, 10),
    endDate: end && start && end >= start ? end : (start ?? new Date().toISOString().slice(0, 10)),
    datesTbd: !start,
    homeCountry,
  });
}

/** A prompt waved away stays away — asked once, not every launch. */
export function dismissPrompt(tripId: string, prompt: string): void {
  mutate((current) => ({
    ...current,
    trips: current.trips.map((trip) =>
      trip.id === tripId
        ? { ...trip, dismissedPrompts: [...new Set([...(trip.dismissedPrompts ?? []), prompt])] }
        : trip,
    ),
  }));
}

export function selectTrip(tripId: string): void {
  mutate((current) => ({ ...current, activeTripId: tripId }));
}

/** The sample trip's id, so the UI can tell whether it is already loaded. */
export const SAMPLE_TRIP_ID = SEED_TRIP.id;

/** Adds the sample alongside whatever is already there — never replaces it. */
export function loadSampleTrip(): string {
  const sample = sampleState();
  // Everything else on the device stays: other trips' paid-for advice, and a
  // diversion someone is out on.
  mutate((current) => ({
    ...current,
    trips: [...current.trips.filter((trip) => trip.id !== SEED_TRIP.id), ...sample.trips],
    activeTripId: SEED_TRIP.id,
    items: [...current.items.filter((item) => item.tripId !== SEED_TRIP.id), ...sample.items],
    checklist: current.checklist.filter((entry) => entry.tripId !== SEED_TRIP.id),
  }));
  return SEED_TRIP.id;
}

/* ------------------------------------------------------------- travellers */

export function addTraveler(tripId: string, traveler: Omit<Traveler, "id">): void {
  updateTripTravelers(tripId, (travelers) => [...travelers, { ...traveler, id: id("traveler") }]);
}

export function updateTraveler(
  tripId: string,
  travelerId: string,
  patch: Partial<Traveler>,
): void {
  updateTripTravelers(tripId, (travelers) =>
    travelers.map((traveler) =>
      traveler.id === travelerId ? { ...traveler, ...patch } : traveler,
    ),
  );
}

export function removeTraveler(tripId: string, travelerId: string): void {
  updateTripTravelers(tripId, (travelers) =>
    travelers.filter((traveler) => traveler.id !== travelerId),
  );
}

function updateTripTravelers(
  tripId: string,
  update: (travelers: Traveler[]) => Traveler[],
): void {
  mutate((current) => ({
    ...current,
    trips: current.trips.map((trip) =>
      trip.id === tripId ? { ...trip, travelers: update(trip.travelers) } : trip,
    ),
  }));
}

/* ------------------------------------------------------------------ items */

export function addItem(
  tripId: string,
  draft: ItemDraft,
  meta: {
    confidence: number;
    extractionMethod: TripItem["extractionMethod"];
    addedBy?: string;
  },
): TripItem {
  const item: TripItem = {
    ...draft,
    id: id("item"),
    tripId,
    createdAt: new Date().toISOString(),
    confidence: meta.confidence,
    extractionMethod: meta.extractionMethod,
    addedBy: meta.addedBy,
  };

  mutate((current) => ({ ...current, items: [...current.items, item] }));
  return item;
}

export function updateItem(itemId: string, patch: Partial<TripItem>): void {
  mutate((current) => ({
    ...current,
    items: current.items.map((item) => (item.id === itemId ? { ...item, ...patch } : item)),
  }));
}

export function removeItem(itemId: string): void {
  mutate((current) => ({
    ...current,
    items: current.items.filter((item) => item.id !== itemId),
  }));
}

/** Clears a scheduled time, sending the item back to the ideas list. */
export function unscheduleItem(itemId: string): void {
  updateItem(itemId, { startsAt: undefined, endsAt: undefined });
}

/* -------------------------------------------------------------- checklist */

/* ---------------------------------------------------------------- advice */

/**
 * Advice is cached per trip, destination and interest set: the same question
 * costs the same money every time it is asked, and the answer does not move
 * hour to hour. Clearing it is a deliberate refresh.
 */
export function cacheAdvice(tripId: string, key: string, result: AdviceResult): void {
  mutate((current) => ({
    ...current,
    advice: [
      ...(current.advice ?? []).filter(
        (entry) => !(entry.tripId === tripId && entry.key === key),
      ),
      { tripId, key, result },
    ],
  }));
}

export function cachedAdvice(state: AppState, tripId: string, key: string): AdviceResult | undefined {
  return (state.advice ?? []).find((entry) => entry.tripId === tripId && entry.key === key)?.result;
}

export function setChecklistDone(entryId: string, done: boolean): void {
  mutate((current) => ({
    ...current,
    checklist: current.checklist.map((entry) =>
      entry.id === entryId ? { ...entry, done } : entry,
    ),
  }));
}

export function setChecklistAssignee(entryId: string, assigneeId?: string): void {
  mutate((current) => ({
    ...current,
    checklist: current.checklist.map((entry) =>
      entry.id === entryId ? { ...entry, assigneeId } : entry,
    ),
  }));
}

export function addChecklistEntry(tripId: string, kind: ChecklistKind, label: string): void {
  const trimmed = label.trim();
  if (!trimmed) return;

  mutate((current) => ({
    ...current,
    checklist: [
      ...current.checklist,
      {
        id: id("chk"),
        tripId,
        kind,
        label: trimmed,
        done: false,
        createdAt: new Date().toISOString(),
      },
    ],
  }));
}

export function removeChecklistEntry(entryId: string): void {
  mutate((current) => ({
    ...current,
    checklist: current.checklist.filter((entry) => entry.id !== entryId),
  }));
}

/* ----------------------------------------------------------------- divert */

/** One person breaks off. Replaces any diversion already running, on any trip. */
export function startDivert(session: Omit<DivertSession, "startedAt">, now = new Date()): void {
  mutate((current) => ({
    ...current,
    divert: { ...session, startedAt: now.toISOString() },
  }));
}

/**
 * Changes to the running diversion: a different spot, a chosen way back.
 * Once it has expired this clears it instead, so a stale screen cannot
 * revive it and the record does not linger.
 */
export function updateDivert(
  patch: Partial<Omit<DivertSession, "tripId" | "startedAt" | "day">>,
  now = new Date(),
): void {
  mutate((current) => {
    const session = liveDivertSession(current.divert, now);
    return { ...current, divert: session ? { ...session, ...patch } : undefined };
  });
}

export function chooseRejoin(type: RejoinOptionType): void {
  updateDivert({ chosen: type });
}

/** Back with the group: the diversion is over and nothing of it is kept. */
export function rejoinGroup(): void {
  mutate((current) => ({ ...current, divert: undefined }));
}

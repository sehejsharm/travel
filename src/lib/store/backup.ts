import type { AppState, CachedAdvice } from "./state";
import { getSnapshot, replaceState } from "./state";

/**
 * Everything lives in this browser's storage, which means one "clear site
 * data" — or a reinstall, or a new phone — takes the lot. A backup file is
 * the only honest answer to that, so it is a plain JSON download the user
 * owns, not a service they have to trust.
 */

export const BACKUP_VERSION = 1;

/**
 * The store lives in localStorage, which browsers cap at about 5 MB a site.
 * Written out with indentation a full store roughly doubles, so no backup
 * Manifest made can be bigger than this, and a file that is gets refused
 * before it is read into memory.
 */
export const MAX_BACKUP_BYTES = 10 * 1024 * 1024;

export interface Backup {
  format: "manifest.backup";
  version: number;
  exportedAt: string;
  state: AppState;
}

export function buildBackup(snapshot: AppState = getSnapshot()): Backup {
  // A diversion is where someone is this afternoon, not part of the trip, and
  // a restore never brings one back — so it is not written out either.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { divert, ...state } = snapshot;

  return {
    format: "manifest.backup",
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    state,
  };
}

export function backupFilename(now = new Date()): string {
  return `manifest-backup-${now.toISOString().slice(0, 10)}.json`;
}

/**
 * When this device last saved a backup file. Device-only: kept beside the
 * trips rather than in them, so a restore never changes it.
 */
const LAST_BACKUP_KEY = "manifest.backup.last";

export function lastBackupAt(): string | undefined {
  try {
    return window.localStorage.getItem(LAST_BACKUP_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function noteBackup(now = new Date()): void {
  try {
    window.localStorage.setItem(LAST_BACKUP_KEY, now.toISOString());
  } catch {
    // Storage blocked: the date is just not remembered.
  }
}

/** Why a file of this size cannot be a backup, or nothing when it can. */
export function backupSizeError(bytes: number): string | undefined {
  if (bytes <= MAX_BACKUP_BYTES) return undefined;
  return `That file is ${(bytes / 1024 / 1024).toFixed(1)} MB, bigger than any Manifest backup can be, so it was not opened.`;
}

export type RestoreMode = "merge" | "replace";

/**
 * Merging is the default so that restoring onto a phone with a trip on it
 * never eats that trip. Where the file and the device hold the same record,
 * the device's copy stays, because it is the one in use and a file restored to
 * get one thing back is usually older. Only what the device is missing is
 * added, and the trip open on the device stays open.
 */
export function restore(backup: Backup, mode: RestoreMode): void {
  if (mode === "replace") {
    replaceState(backup.state);
    return;
  }

  const current = getSnapshot();
  const trips = mergeById(current.trips, backup.state.trips);
  const merged: AppState = {
    trips,
    items: mergeById(current.items, backup.state.items),
    checklist: mergeById(current.checklist, backup.state.checklist),
    advice: mergeAdvice(current.advice ?? [], backup.state.advice ?? []),
    activeTripId: current.activeTripId || backup.state.activeTripId,
    // Merging keeps what is on the device, including someone out on their own.
    divert: current.divert,
  };

  replaceState(merged);
}

function mergeById<T extends { id: string }>(current: T[], incoming: T[]): T[] {
  const byId = new Map(current.map((entry) => [entry.id, entry]));
  for (const entry of incoming) if (!byId.has(entry.id)) byId.set(entry.id, entry);
  return [...byId.values()];
}

/**
 * Saved suggestions have no id: there is one per trip and question, so that
 * pair is what matches. Merging the same file twice then keeps one, not two.
 */
function mergeAdvice(current: CachedAdvice[], incoming: CachedAdvice[]): CachedAdvice[] {
  const question = (entry: CachedAdvice) => JSON.stringify([entry.tripId, entry.key]);
  const byQuestion = new Map(current.map((entry) => [question(entry), entry]));
  for (const entry of incoming) if (!byQuestion.has(question(entry))) byQuestion.set(question(entry), entry);
  return [...byQuestion.values()];
}

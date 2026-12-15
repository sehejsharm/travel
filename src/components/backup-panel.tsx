"use client";

import { useEffect, useId, useRef, useState } from "react";
import { download } from "@/lib/download";
import { daysBetween } from "@/lib/rules";
import {
  backupFilename,
  backupSizeError,
  buildBackup,
  lastBackupAt,
  noteBackup,
  restore,
  type Backup,
  type RestoreMode,
} from "@/lib/store/backup";
import { saveFailed, storageFootprint, wipeEverything } from "@/lib/store/state";
import { useTripView } from "@/lib/store/use-store";
import { BorderlessButton, DestructiveButton, PrimaryButton, SecondaryButton } from "./form";
import { RecoveryNotice } from "./recovery-notice";
import { Card } from "./ui";

/** A browser's quota runs to gigabytes, so this goes that far, with the thousands grouped. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toLocaleString(undefined, { maximumFractionDigits: 1 })} GB`;
}

/** How long ago the last backup file was saved, in whole days. */
function since(iso: string | undefined): string {
  if (!iso) return "never";
  const days = Math.floor(daysBetween(iso, new Date()));
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}

/**
 * The counterweight to storing everything locally: a file the user keeps, and
 * an honest read on how much room the trip is taking. Without this, "clear
 * browsing data" is an unrecoverable delete.
 */
export function BackupPanel() {
  const { state } = useTripView();
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<(Backup & { skipped?: string[] }) | null>(null);
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();
  const [quota, setQuota] = useState<{ usage: number; quota: number }>();
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [kept, setKept] = useState<boolean>();
  const errorId = useId();

  const footprint = storageFootprint();
  const lastBackup = lastBackupAt();
  const hasTrips = state.trips.length > 0;

  useEffect(() => {
    navigator.storage
      ?.estimate?.()
      .then((estimate) => {
        if (estimate.usage !== undefined && estimate.quota !== undefined) {
          setQuota({ usage: estimate.usage, quota: estimate.quota });
        }
      })
      .catch(() => {
        // Firefox in private mode refuses; the local figure still stands.
      });
  }, [state]);

  // Asked once there is a trip to keep: Chrome and Firefox may then leave the
  // data alone when the disk runs short. Firefox asks the person, so it is
  // asked here beside the explanation. It does not stop Safari's removal after
  // 7 days away, which only the Home Screen does.
  useEffect(() => {
    if (hasTrips) navigator.storage?.persist?.().then(setKept, () => undefined);
  }, [hasTrips]);

  function exportBackup() {
    download(backupFilename(), JSON.stringify(buildBackup(state), null, 2), "application/json");
    noteBackup();
    setMessage(`Saved ${backupFilename()}.`);
    setError(undefined);
  }

  function refuse(reason: string) {
    setError(reason);
    setPending(null);
  }

  async function pick(file: File) {
    setMessage(undefined);

    // Checked before reading: a wrong pick (a video, a disk image) would
    // otherwise be pulled into memory whole just to be turned away.
    const tooLarge = backupSizeError(file.size);
    if (tooLarge) {
      refuse(tooLarge);
      return;
    }

    let text: string;
    try {
      text = await file.text();
    } catch {
      refuse("That file could not be read. Try saving it to this device first.");
      return;
    }

    // The checker (and zod with it) loads only when a file is actually restored.
    let parsed;
    try {
      const { parseBackup } = await import("@/lib/store/backup-parse");
      parsed = parseBackup(text);
    } catch {
      refuse("The backup checker did not load. Check your connection, then pick the file again.");
      return;
    }
    if ("error" in parsed) {
      refuse(parsed.error);
      // What could be read is offered beside the reason the rest could not.
      if (parsed.readable) setPending(parsed.readable);
      return;
    }

    setError(undefined);
    setPending(parsed);
  }

  function apply(mode: RestoreMode) {
    if (!pending) return;
    // What Replace removes goes into a file first, so a wrong pick can be put
    // back with Restore from file.
    const undo =
      mode === "replace" && hasTrips
        ? `manifest-before-restore-${new Date().toISOString().slice(0, 10)}.json`
        : undefined;
    if (undo) download(undo, JSON.stringify(buildBackup(state), null, 2), "application/json");
    try {
      restore(pending, mode);
    } catch {
      // A restore works out the whole new state before it writes any of it, so the old data stands.
      refuse("That backup could not be restored, so nothing was changed.");
      return;
    }
    if (saveFailed()) {
      refuse("That backup is on screen, but this device would not save it, so it goes when the app closes.");
      return;
    }
    const saved = undo ? ` What was here before is saved as ${undo}.` : "";
    setError(undefined);
    setMessage(
      mode === "merge"
        ? `Merged ${pending.state.trips.length} trip(s) into what you had.`
        : `Replaced everything with ${pending.state.trips.length} trip(s).${saved}`,
    );
    setPending(null);
  }

  const nearFull = quota ? quota.usage / quota.quota > 0.8 : false;

  return (
    <>
      <RecoveryNotice />
      <Card className="flex flex-col gap-3 p-4">
        <div>
          <p className="text-headline">Back up your trips</p>
          <p className="mt-1 text-footnote text-ink-soft">
            Everything is stored in this browser and nowhere else. Clearing site data, reinstalling,
            or switching phones takes it with them. A backup file is how it survives.
          </p>
          <p className="mt-1 text-footnote text-ink-soft">
            The file holds names, passport details, booking references and notes, so keep it
            somewhere private. Keep a copy off this phone or laptop too, such as a private cloud
            drive that keeps old versions.
          </p>
        </div>

        <dl className="flex flex-wrap gap-x-5 gap-y-1 text-caption text-ink-soft tabular">
          <div className="flex gap-1">
            <dt>last backup</dt>
            <dd className="text-ink">{since(lastBackup)}</dd>
          </div>
          <div className="flex gap-1">
            <dt>this trip data</dt>
            <dd className="text-ink">{formatBytes(footprint.bytes)}</dd>
          </div>
          <div className="flex gap-1">
            <dt>items filed</dt>
            <dd className="text-ink">{footprint.items}</dd>
          </div>
          {quota && (
            <div className="flex gap-1">
              <dt>site total</dt>
              <dd className={nearFull ? "status-critical text-critical" : "text-ink"}>
                {formatBytes(quota.usage)} of {formatBytes(quota.quota)}
              </dd>
            </div>
          )}
          {kept !== undefined && (
            <div className="flex gap-1">
              <dt>kept if space runs short</dt>
              <dd className="text-ink">{kept ? "yes" : "no"}</dd>
            </div>
          )}
        </dl>

        {nearFull && (
          <p className="status-critical rounded-control bg-critical-soft px-3 py-2 text-footnote text-critical">
            This site is near its storage limit. Export a backup now: the browser may start evicting
            data.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <SecondaryButton type="button" onClick={exportBackup}>
            Export backup
          </SecondaryButton>
          <BorderlessButton
            type="button"
            onClick={() => input.current?.click()}
            aria-describedby={error ? errorId : undefined}
          >
            Restore from file
          </BorderlessButton>
          <input
            ref={input}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void pick(file);
              event.target.value = "";
            }}
          />
        </div>

        {pending && (
          <div className="rounded-control border border-accent bg-accent-soft p-3">
            <p className="text-footnote">
              {pending.skipped ? "What can be read holds" : "That backup holds"}{" "}
              {pending.state.trips.length} trip(s) and {pending.state.items.length} filed item(s)
              {pending.exportedAt && `, saved ${pending.exportedAt.slice(0, 10)}`}.
            </p>
            {pending.state.trips.length > 0 && (
              <p className="mt-1 text-footnote text-ink-soft">
                {pending.state.trips.map((trip) => trip.name).join(", ")}
              </p>
            )}
            {pending.skipped && pending.skipped.length > 0 && (
              <div className="mt-2 text-footnote">
                <p>Left out:</p>
                <ul className="mt-1 list-disc pl-5 text-ink-soft">
                  {pending.skipped.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <PrimaryButton type="button" onClick={() => apply("merge")} className="sm:w-auto">
                Add to what I have
              </PrimaryButton>
              {/* Already the step that confirms a restore, so red from the start. */}
              <DestructiveButton type="button" confirming onClick={() => apply("replace")}>
                Replace everything
              </DestructiveButton>
              <BorderlessButton type="button" onClick={() => setPending(null)}>
                Cancel
              </BorderlessButton>
            </div>
          </div>
        )}

        {message && (
          <p role="status" className="status-ok text-footnote text-ok">
            {message}
          </p>
        )}
        {/* Announced as it lands: the file picker has closed by then, and focus did not move. */}
        {error && (
          <p id={errorId} role="alert" className="status-critical text-footnote text-critical">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          {/* Its words may wrap on a narrow phone rather than run off it. */}
          <DestructiveButton
            type="button"
            confirming={confirmWipe}
            onClick={() => {
              if (!confirmWipe) {
                setConfirmWipe(true);
                return;
              }
              wipeEverything();
              setConfirmWipe(false);
              setMessage("Every trip on this device has been deleted.");
            }}
          >
            {confirmWipe ? "Tap again to delete every trip" : "Delete all my data"}
          </DestructiveButton>
          {confirmWipe && (
            <BorderlessButton type="button" onClick={() => setConfirmWipe(false)}>
              Cancel
            </BorderlessButton>
          )}
        </div>
      </Card>
    </>
  );
}

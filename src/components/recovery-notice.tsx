"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { download } from "@/lib/download";
import { discardUnreadableCopy, saveFailed, savingPaused, subscribe, unreadableCopy } from "@/lib/store/state";
import { BorderlessButton, PrimaryButton } from "./form";
import { Card } from "./ui";

/**
 * Trips that were stored but could not be opened. The app starts empty
 * around them, so this says so and hands them over as a file. The server
 * has no copy and draws nothing, so hydration matches; removing the copy
 * tells the store's subscribers, so the notice goes (or shows the next one).
 */
export function RecoveryNotice() {
  const copy = useSyncExternalStore(subscribe, unreadableCopy, () => undefined);
  const paused = useSyncExternalStore(subscribe, savingPaused, () => false);
  if (!copy) return null;

  return (
    <Card className="flex flex-col gap-3 p-4">
      <p className="status-critical text-headline text-critical text-pretty">
        Your trips could not be opened. Download them before you change anything.
      </p>
      {paused && (
        <p className="text-footnote text-ink-soft">
          Nothing you change is being saved until you download this copy and remove it. That
          includes a backup restored with Replace everything.
        </p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <PrimaryButton
          type="button"
          onClick={() =>
            download(
              `manifest-unreadable-${new Date().toISOString().slice(0, 10)}.json`,
              copy,
              "application/json",
            )
          }
          className="sm:w-auto"
        >
          Download the saved copy
        </PrimaryButton>
        <BorderlessButton type="button" onClick={discardUnreadableCopy}>
          I have a copy, remove it
        </BorderlessButton>
      </div>
    </Card>
  );
}

/**
 * The browser refused the last save, which can happen on any screen, so the
 * shell shows this on every one. The server never fails a save and draws
 * nothing, so hydration matches; the next save that goes through removes it.
 */
export function SaveFailedNotice() {
  const failed = useSyncExternalStore(subscribe, saveFailed, () => false);
  if (!failed) return null;

  return (
    <p role="alert" className="status-critical mb-4 rounded-control bg-critical-soft px-3 py-2 text-footnote text-critical">
      Not saved on this device: <Link href="/more#this-device" className="underline">export a backup now</Link>.
    </p>
  );
}

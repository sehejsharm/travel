"use client";

import Link from "next/link";
import { useState } from "react";
import { loadSampleTrip } from "@/lib/store/state";
import { hueGradient } from "@/lib/theme";
import { RecoveryNotice } from "./recovery-notice";
import { Card } from "./ui";

/** The Sea glass primary's hue in OKLCH (--accent sits at 190). */
const PRIMARY_HUE = 190;

const BEATS: [string, string][] = [
  ["Send it anything", "A booking email, a screenshot, a Reel. It comes back filed with dates, prices and a place."],
  ["It checks the plan", "Layovers too short, a museum booked on the day it shuts, a passport that expires mid-trip."],
  ["It works with no signal", "Your trips live on this device, with no account. Our server reads what you send it and keeps none of it."],
];

/**
 * The first thing anyone ever sees. It never shows an empty dashboard: one
 * call to action, three lines on what the app is for, and a way to look
 * around before committing anything.
 */
export function FirstRun() {
  const [loading, setLoading] = useState(false);

  return (
    <div className="flex flex-col gap-5 py-2">
      {/* First: an empty app may be one whose trips could not be opened. */}
      <RecoveryNotice />
      {/* There is no trip yet to take a colour from, so the hero takes the primary's. */}
      <section
        className="hero-surface relative isolate overflow-hidden rounded-container p-6 text-white shadow-float sm:p-8"
        style={{ backgroundImage: hueGradient(PRIMARY_HUE) }}
      >
        <div className="relative">
          <p className="text-footnote font-medium text-white">Manifest</p>
          <h1 className="mt-2 text-title-1 sm:text-display">
            Your bookings, filed and checked.
          </h1>
          <p className="mt-3 max-w-md text-subheadline text-white">
            Manifest files your bookings automatically and catches the admin that ruins trips.
            Your trip stays on this device, with or without signal.
          </p>

          {/* White with a dark label, so it stands clear of a gradient in its own hue. */}
          <Link
            href="/trip/new"
            className="press mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-control bg-white px-4 py-2 text-body font-medium text-black/90 sm:max-w-xs"
          >
            Create your first trip
          </Link>
          {/* Right under the main action, so a phone shows it without scrolling. */}
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setLoading(true);
              loadSampleTrip();
            }}
            className="press mt-2 inline-flex min-h-11 items-center text-subheadline font-medium underline decoration-white/40 underline-offset-2 disabled:cursor-not-allowed"
          >
            {loading ? "Loading…" : "or look around a sample trip first"}
          </button>
        </div>
      </section>

      <Card className="divide-y divide-line">
        {BEATS.map(([title, body], index) => (
          <div key={title} className="flex gap-3 p-4">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-footnote font-medium text-ink-soft tabular">
              {index + 1}
            </span>
            <div className="min-w-0">
              <p className="text-headline">{title}</p>
              <p className="mt-1 text-subheadline text-ink-soft">{body}</p>
            </div>
          </div>
        ))}
      </Card>
    </div>
  );
}

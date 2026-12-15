"use client";

import Link from "next/link";
import type { Trip, TripItem } from "@/lib/domain/types";
import type { Readiness } from "@/lib/checklists";
import { getCountry } from "@/lib/reference/countries";
import { flagEmoji, heroGradient, hueGradient } from "@/lib/theme";
import { daysBetween, formatDay } from "@/lib/rules";

/**
 * The first thing you see. It answers the only two questions you have on
 * opening the app before a trip: how long left, and is anything broken.
 */
export function TripHero({
  trip,
  items,
  readiness,
}: {
  trip: Trip;
  items: TripItem[];
  readiness: Readiness;
}) {
  const countries = destinationsOf(trip, items);
  const seed = countries.join("") || trip.name;

  const now = new Date();
  const daysToGo = Math.ceil(daysBetween(now, trip.startDate));
  const nights = Math.max(0, Math.round(daysBetween(trip.startDate, trip.endDate)));
  const underway = !trip.datesTbd && daysToGo <= 0 && daysBetween(now, trip.endDate) >= 0;
  const critical = readiness.criticalOpen;
  // The hero names only the day of the next booking; Next up below shows whatever comes first.
  const nextBooking = items
    .filter(
      (item) =>
        item.category === "booking" && item.startsAt && Date.parse(item.startsAt) >= now.getTime(),
    )
    .sort((a, b) => Date.parse(a.startsAt!) - Date.parse(b.startsAt!))[0];

  return (
    <section
      // Remounting on the trip id is what makes switching trips cross-fade
      // instead of hard-cutting to the next gradient.
      key={trip.id}
      className="hero-surface animate-hero-in grain relative isolate overflow-hidden rounded-container text-white shadow-float"
      style={{
        backgroundImage:
          trip.accentHue === undefined ? heroGradient(seed) : hueGradient(trip.accentHue),
      }}
    >
      <div className="relative p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-footnote font-medium text-white">
              {trip.datesTbd
                ? "No dates yet"
                : underway
                  ? "Under way"
                  : daysToGo > 0
                    ? "Counting down"
                    : "Wrapped"}
            </p>
            <h1 className="mt-1 text-title-1 sm:text-display">{trip.name}</h1>
            <p className="mt-1 text-pretty text-subheadline text-white">
              {trip.datesTbd ? (
                <Link
                  href="/trip"
                  className="press tap inline-block underline decoration-white/40 underline-offset-2"
                >
                  Add dates to switch on the rest of the checks
                </Link>
              ) : (
                <>
                  {formatDay(trip.startDate)} – {formatDay(trip.endDate)}
                  {/* A non-breaking space, so a phone never leaves "nights" apart from its number. */}
                  {nights > 0 && ` · ${nights}\u00a0nights`}
                </>
              )}
            </p>
          </div>

          <Link
            href="/trip"
            className="press tap inline-flex h-8 shrink-0 items-center rounded-button-sm border border-white/25 bg-black/10 px-3 text-footnote font-medium backdrop-blur-sm hover:bg-black/20"
          >
            Edit
          </Link>
        </div>

        {countries.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-2">
            {countries.map((code) => (
              <li
                key={code}
                className="rounded-badge border border-white/20 bg-black/10 px-2 py-1 text-caption"
              >
                {flagEmoji(code)} {getCountry(code)?.name ?? code}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-white/15 pt-4">
          <ReadyRing readiness={readiness} />

          <div className="min-w-0 grow basis-32">
            <p className="text-subheadline font-medium">
              {critical > 0 ? (
                `${critical} thing${critical === 1 ? "" : "s"} to fix before you fly`
              ) : trip.travelers.length === 0 || items.length === 0 ? (
                // Visas and passports are checked per traveller, and bookings
                // only once filed, so an empty trip is not yet clear to fly.
                <>
                  Nothing blocking&nbsp;yet.{" "}
                  <Link
                    href={trip.travelers.length === 0 ? "/trip" : "/add"}
                    className="press tap inline-block underline decoration-white/40 underline-offset-2"
                  >
                    Add who is going and your bookings, and they get checked too
                  </Link>
                </>
              ) : (
                "Nothing blocking: you are clear to fly"
              )}
            </p>
            <p className="mt-1 text-pretty text-footnote text-white tabular">
              {readiness.done}/{readiness.total} done
              {/* The hero counts criticals once, as the headline; warnings get the same words as their Checks group. */}
              {readiness.warningOpen > 0 && ` · ${readiness.warningOpen} worth a look`}
              {` · ${items.length} filed`}
              {nextBooking && ` · next booking ${formatDay(nextBooking.startsAt!).replace(/ /g, "\u00a0")}`}
              {!trip.datesTbd && !underway && daysToGo > 0 && (
                <>
                  {" · "}
                  {daysToGo} days to go
                </>
              )}
            </p>
          </div>

          <Link
            href="/checks"
            aria-label="Open checks"
            className="press tap inline-flex h-8 shrink-0 items-center rounded-button-sm border border-white/25 bg-black/10 px-3 text-footnote font-medium backdrop-blur-sm hover:bg-black/20"
          >
            Checks
          </Link>
        </div>
      </div>
    </section>
  );
}

/**
 * Share of the work done, as a ring rather than another number. It reads the
 * same checklist the Checks screen writes to, so ticking a box out there moves
 * this immediately.
 */
function ReadyRing({ readiness }: { readiness: Readiness }) {
  const circumference = 2 * Math.PI * 20;
  // Drawn at its value: a ring that counts up on every visit is motion with
  // no change behind it.
  const share = readiness.share;

  return (
    <div
      className="relative h-14 w-14 shrink-0"
      role="img"
      aria-label={`${Math.round(readiness.share * 100)}% ready`}
    >
      <svg viewBox="0 0 48 48" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="24" cy="24" r="20" fill="none" stroke="white" strokeOpacity="0.22" strokeWidth="4" />
        <circle
          cx="24"
          cy="24"
          r="20"
          fill="none"
          stroke="white"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - share)}
        />
      </svg>
      <span
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center text-footnote font-medium tabular"
      >
        {Math.round(share * 100)}%
      </span>
    </div>
  );
}

function destinationsOf(trip: Trip, items: TripItem[]): string[] {
  const codes = new Set<string>(trip.destinationCountries ?? []);
  for (const item of items) {
    if (item.place?.countryCode) codes.add(item.place.countryCode);
    if (item.arrivalPlace?.countryCode) codes.add(item.arrivalPlace.countryCode);
  }
  codes.delete(trip.homeCountry);
  return [...codes].slice(0, 6);
}

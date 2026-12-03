"use client";

import { useMemo } from "react";
import type { Flag, Trip, TripItem } from "@/lib/domain/types";
import { formatMinutes } from "@/lib/divert/format";
import { estimateTravel } from "@/lib/geo";
import { bookingIcon } from "@/lib/icons";
import { directionsUrl } from "@/lib/maps";
import { formatDay, formatTime, localDateKey, minutesBetween, rollUpBudget } from "@/lib/rules";
import { getCountry } from "@/lib/reference/countries";
import { convert, formatMoney } from "@/lib/reference/fx";
import type { HolidayKind } from "@/lib/reference/holidays";
import { activeTrip } from "@/lib/store/state";
import { useAppState, useHolidaysVersion } from "@/lib/store/use-store";
import { holidayTone, KIND_LABELS, tripCalendar, type CalendarMark } from "@/lib/trip-calendar";
import { DateTile } from "./date-tile";
import { LineIcon } from "./line-icon";
import { BORDERLESS_BUTTON_CLASSES } from "./styles";
import { Card, Chip } from "./ui";

/**
 * The days to show, each with what is planned and what is on: every day with
 * something scheduled, and every day of the trip that is a day off, planned or
 * not (tripCalendar decides which days have marks).
 */
function groupByDay(
  items: TripItem[],
  marks: Map<string, CalendarMark[]>,
): [string, TripItem[]][] {
  const byDay = new Map<string, TripItem[]>();

  for (const item of items) {
    if (!item.startsAt) continue;
    const key = localDateKey(item.startsAt);
    byDay.set(key, [...(byDay.get(key) ?? []), item]);
  }
  for (const day of marks.keys()) if (!byDay.has(day)) byDay.set(day, []);

  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, dayItems]) => [
      day,
      dayItems.sort((a, b) => Date.parse(a.startsAt!) - Date.parse(b.startsAt!)),
    ]);
}

/**
 * Which day of the trip it is. A trip whose dates are not settled counts the
 * days shown instead, since its window is only a placeholder.
 */
function dayLabel(trip: Trip | undefined, day: string, index: number): string {
  if (!trip || trip.datesTbd) return `Day ${index + 1}`;

  const start = trip.startDate.slice(0, 10);
  if (day < start) return "Before the trip";
  if (day > trip.endDate.slice(0, 10)) return "After the trip";
  return `Day ${Math.round((Date.parse(day) - Date.parse(start)) / 86_400_000) + 1}`;
}

/**
 * What a flagged row's chip says, by the check that raised the flag (its id up
 * to the first colon): the problem in a few words. The checks screen has the
 * whole sentence.
 */
const FLAG_LABEL: Record<string, string> = {
  overlap: "Overlaps",
  geo: "Not enough time",
  "airport-change": "Airport change",
  layover: "Short layover",
  "name-mismatch": "Name differs",
  "lodging-gap": "No bed on arrival",
  "lodging-coverage": "Nights unbooked",
  "lodging-overrun": "Past flight home",
  onward: "No transport booked",
  customs: "Over duty-free",
  refund: "Refund ends soon",
  closed: "Closed that day",
  advance: "Book ahead",
};

export function Timeline({
  items,
  flags,
  onSelect,
  trip: given,
}: {
  items: TripItem[];
  flags: Flag[];
  onSelect: (item: TripItem) => void;
  /** The trip the items belong to. Defaults to the active trip. */
  trip?: Trip;
}) {
  const state = useAppState();
  const trip = given ?? activeTrip(state);
  // Each country's calendar arrives on its own; this renders again when one does.
  const holidays = useHolidaysVersion();
  const calendar = useMemo(
    () => (trip ? calendarFor(trip, items, holidays) : undefined),
    [trip, items, holidays],
  );
  const marks = calendar?.days ?? new Map<string, CalendarMark[]>();
  const days = groupByDay(items, marks);
  // Day totals are in the budget's currency, the one the budget card shows.
  const currency = trip ? rollUpBudget(trip, items).currency : "USD";
  // The worst flag on each item, which its chip names and colours.
  const flagged = new Map<string, Flag>();
  for (const flag of flags) {
    if (flag.severity === "info") continue;
    for (const id of flag.itemIds) {
      const held = flagged.get(id);
      if (!held || (held.severity !== "critical" && flag.severity === "critical")) {
        flagged.set(id, flag);
      }
    }
  }

  return (
    <ol className="flex flex-col gap-5">
      {days.map(([day, dayItems], dayIndex) => (
        <li key={day}>
          <DayHeader
            day={day}
            items={dayItems}
            label={dayLabel(trip, day, dayIndex)}
            currency={currency}
          />

          <Card as="div" className="overflow-hidden">
            {marks.has(day) && (
              <DayMarks
                marks={marks.get(day)!}
                showCountry={(calendar?.countries.length ?? 0) > 1}
                divided={dayItems.length > 0}
              />
            )}

            {dayItems.length > 0 && (
              <ul className="divide-y divide-line">
                {dayItems.map((item, index) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(item)}
                      className="press flex w-full gap-3 px-4 py-3 text-left hover:bg-surface-2"
                    >
                      <span className="w-11 shrink-0 pt-1 text-right text-footnote text-ink-soft tabular">
                        {formatTime(item.startsAt!) || <span className="sr-only">No time set</span>}
                      </span>

                      <span className="flex w-4 shrink-0 flex-col items-center pt-1">
                        {item.category === "booking" && (
                          <LineIcon name={bookingIcon(item.bookingKind)} size={16} className="text-ink-soft" />
                        )}
                      </span>

                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="text-headline">{item.title}</span>
                          {flagged.has(item.id) && <FlagChip flag={flagged.get(item.id)!} />}
                        </span>
                        <span className="mt-1 block text-footnote text-ink-soft tabular">
                          {[
                            item.place?.city ?? item.place?.name,
                            item.cost && formatMoney(item.cost.amount, item.cost.currency),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>

                      <span aria-hidden="true" className="self-center text-ink-faint">
                        ›
                      </span>
                    </button>

                    <Hop from={item} to={dayItems[index + 1]} flags={flags} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </li>
      ))}
    </ol>
  );
}

/** A flagged row's chip: its worst problem, in that flag's tone. */
function FlagChip({ flag }: { flag: Flag }) {
  return (
    <Chip tone={flag.severity === "critical" ? "critical" : "warning"}>
      {FLAG_LABEL[flag.id.split(":")[0]] ?? flag.title}
    </Chip>
  );
}

/** The trip's calendar as of one version of the holiday data. */
function calendarFor(trip: Trip, items: TripItem[], holidayVersion: number) {
  void holidayVersion;
  return tripCalendar(trip, items);
}

/**
 * The chip's tone (holidayTone) sets a day off apart in amber. The dot says
 * the rest: amber in outline for a day off for some, secondary grey for a
 * festival, faint for an observance, which changes nothing.
 */
const MARK_DOT: Record<HolidayKind, string> = {
  public: "bg-warning",
  bank: "bg-warning",
  optional: "border border-warning",
  festival: "bg-ink-soft",
  observance: "bg-ink-faint",
};

/** The day's holidays and festivals, above its plans, as a calendar lists all-day events. */
function DayMarks({
  marks,
  showCountry,
  divided,
}: {
  marks: CalendarMark[];
  showCountry: boolean;
  divided: boolean;
}) {
  return (
    <ul
      aria-label="Holidays and festivals"
      className={`divide-y divide-line bg-surface-2/40 ${divided ? "border-b border-line" : ""}`}
    >
      {marks.map((mark) => (
        <li key={`${mark.countryCode}|${mark.name}`} className="flex gap-3 px-4 py-3">
          <span className="w-11 shrink-0 pt-1 text-right text-caption text-ink-soft">All day</span>

          <span className="flex w-4 shrink-0 flex-col items-center pt-2" aria-hidden="true">
            <span className={`h-2 w-2 rounded-full ${MARK_DOT[mark.kind]}`} />
          </span>

          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-subheadline font-medium text-pretty">{mark.name}</span>
              <Chip tone={holidayTone(mark.kind)}>
                {KIND_LABELS[mark.kind]}
                {showCountry && ` · ${getCountry(mark.countryCode)?.name ?? mark.countryCode}`}
              </Chip>
            </span>
            {mark.note && (
              <span className="mt-1 block text-footnote text-ink-soft text-pretty">{mark.note}</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

const MODE_LABEL: Record<string, string> = {
  walk: "walk",
  transit: "transit",
  drive: "drive",
  fly: "fly",
};

const HOP_CLASSES =
  "flex min-h-11 items-center gap-2 border-t border-dashed border-line/70 bg-surface-2/40 pr-4 pl-17";

/**
 * The gap between two pinned stops, with a one-tap handoff to Google Maps. It
 * starts where the first stop ends, so a flight's starts at the airport it
 * lands at, and two flights through one airport show the connection instead.
 */
function Hop({ from, to, flags }: { from: TripItem; to?: TripItem; flags: Flag[] }) {
  const start = from.arrivalPlace ?? from.place;
  if (!to?.place) return null;

  if (start?.airport && start.airport === to.place.airport && from.endsAt) {
    // Whether it is too short is the layover check's call, so the two agree.
    const short = flags.some((flag) => flag.id === `layover:${from.id}:${to.id}`);
    return (
      <div className={HOP_CLASSES}>
        <span className={`text-caption tabular ${short ? "text-warning status-warning" : "text-ink-soft"}`}>
          {formatMinutes(minutesBetween(from.endsAt, to.startsAt!))} at {start.airport}
        </span>
      </div>
    );
  }

  if (!start?.point || !to.place.point) return null;

  const travel = estimateTravel(start.point, to.place.point);
  if (travel.distanceKm < 0.15) return null;

  return (
    <div className={HOP_CLASSES}>
      <span className="text-caption text-ink-soft tabular">
        {MODE_LABEL[travel.mode]} · {formatMinutes(travel.minutes)} ·{" "}
        {travel.distanceKm < 10 ? travel.distanceKm.toFixed(1) : Math.round(travel.distanceKm)} km
      </span>
      {/* Maps cannot route a flight. */}
      {travel.mode !== "fly" && (
        <a
          href={directionsUrl(start, to.place)}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => event.stopPropagation()}
          className={`${BORDERLESS_BUTTON_CLASSES} -mr-3 ml-auto shrink-0`}
        >
          Directions
        </a>
      )}
    </div>
  );
}

/**
 * A day gets its own masthead: which day of the trip it is, what it costs,
 * and where it happens — so the timeline scans as days, not as a list of rows.
 */
function DayHeader({
  day,
  items,
  label,
  currency,
}: {
  day: string;
  items: TripItem[];
  label: string;
  currency: string;
}) {
  const spend = items.reduce(
    (total, item) =>
      total + (item.cost ? convert(item.cost.amount, item.cost.currency, currency) ?? 0 : 0),
    0,
  );
  const areas = [...new Set(items.map((item) => item.place?.city ?? item.place?.name).filter(Boolean))];
  const [, ...rest] = formatDay(`${day}T12:00:00Z`).split(" ");
  // The day's first booking sets the tile apart and leads the line under it.
  const booking = items.find((item) => item.category === "booking");
  const bookedAt = booking && formatTime(booking.startsAt!);

  return (
    <div className="mb-2 flex items-center gap-3 px-1">
      <DateTile day={day} booked={Boolean(booking)} />

      <div className="min-w-0 flex-1">
        <h3 className="text-headline">
          {label}
          <span className="ml-2 text-footnote font-normal text-ink-soft tabular">
            {rest.join(" ")}
          </span>
        </h3>
        <p className="truncate text-footnote text-ink-soft tabular">
          {booking && (
            <LineIcon name={bookingIcon(booking.bookingKind)} size={16} className="mr-1 inline-block align-middle" />
          )}
          {[
            booking && (bookedAt ? `Booked ${bookedAt}` : "Booked"),
            items.length === 0
              ? "Nothing planned"
              : `${items.length} stop${items.length === 1 ? "" : "s"}`,
            areas.slice(0, 2).join(" · "),
            spend > 0 && formatMoney(spend, currency),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
    </div>
  );
}

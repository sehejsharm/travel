import { formatDay } from "@/lib/rules";

/**
 * A day as a 44px tile, its weekday over its number. A day with a booking on
 * it is drawn solid (raised with an ink edge in dark mode), so the days with
 * money and flights at stake stand out without a new hue.
 */
export function DateTile({ day, booked = false }: { day: string; booked?: boolean }) {
  const weekday = formatDay(day).split(" ")[0].replace(",", "");

  return (
    <div
      className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-control shadow-card ${
        booked ? "border-2 border-booked-edge bg-booked text-booked-ink" : "border border-line bg-surface"
      }`}
    >
      <span className={`text-caption-2 ${booked ? "" : "text-ink-soft"}`}>{weekday}</span>
      <span className="text-headline tabular">{day.slice(8)}</span>
    </div>
  );
}

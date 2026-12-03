import type { BookingKind } from "@/lib/domain/types";

/**
 * The app's line icons (src/components/line-icon.tsx), named for what each one
 * depicts rather than where it is used, so one glyph can serve an interest and
 * a trip purpose that mean the same thing. Data holds these names, not
 * drawings, so it stays free of JSX.
 */
export type IconName =
  | "backpack"
  | "bag"
  | "bench"
  | "bin"
  | "bolt"
  | "bowl"
  | "briefcase"
  | "camera"
  | "chat"
  | "clapper"
  | "cocktail"
  | "columns"
  | "compass"
  | "cup"
  | "family"
  | "gem"
  | "heart"
  | "hot-spring"
  | "houses"
  | "jacket"
  | "mortarboard"
  | "mountains"
  | "palette"
  | "paw"
  | "people"
  | "person"
  | "plane"
  | "plug"
  | "scroll"
  | "signal"
  | "stop"
  | "suitcase"
  | "sun"
  | "tent"
  | "tick"
  | "ticket"
  | "train"
  | "warning"
  | "waves";

const BOOKING_ICON: Partial<Record<BookingKind, IconName>> = { flight: "plane", lodging: "houses", rail: "train" };

/** A booking's kind as a shape; a kind with no icon of its own is the suitcase that stands for bookings on the map. */
export function bookingIcon(kind: BookingKind | undefined): IconName {
  return BOOKING_ICON[kind ?? "other"] ?? "suitcase";
}

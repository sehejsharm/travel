"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ItemEditor } from "@/components/item-editor";
import { TripMap } from "@/components/trip-map";
import { PrimaryButton, TextInput } from "@/components/form";
import { PRIMARY_BUTTON_CLASSES } from "@/components/styles";
import { Card, Chip, EmptyState, ScreenHeader, ScreenSkeleton } from "@/components/ui";
import {
  CATEGORY_LABELS,
  SOURCE_LABELS,
  type BookingKind,
  type ItemCategory,
  type TripItem,
} from "@/lib/domain/types";
import { formatMoney } from "@/lib/reference/fx";
import { fold, hasWords } from "@/lib/reference/text";
import { formatDay, formatTime } from "@/lib/rules";
import { useTripView } from "@/lib/store/use-store";

type Filter = ItemCategory | "all" | "unscheduled" | "unpriced";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "unscheduled", label: "Not scheduled" },
  { value: "unpriced", label: "No price yet" },
  { value: "place", label: CATEGORY_LABELS.place },
  { value: "activity", label: CATEGORY_LABELS.activity },
  { value: "booking", label: CATEGORY_LABELS.booking },
  { value: "purchase", label: CATEGORY_LABELS.purchase },
];

// People search by the kind of thing ("flight", "hotel", "booking") as often
// as by its name, so each item is also found by the plain words for its kind.
const CATEGORY_WORDS: Record<ItemCategory, string> = {
  booking: "booking",
  activity: "activity thing to do",
  place: "place visit",
  purchase: "purchase buy shopping",
};
const KIND_WORDS: Partial<Record<BookingKind, string>> = {
  flight: "flight plane",
  lodging: "hotel stay lodging",
  rail: "train rail",
  car: "car hire rental",
  tour: "tour ticket",
};

/** A typed word, and the singulars it may be the plural of: "flights", "buses", "activities". */
function forms(word: string): string[] {
  const stems = [word.replace(/s$/, ""), word.replace(/es$/, ""), word.replace(/ies$/, "y")];
  // A stem too short to mean anything ("s" read as "", "us" as "u") would match nearly every item.
  return [word, ...stems.filter((stem) => stem.length >= 3)];
}

function matches(item: TripItem, query: string): boolean {
  if (!query) return true;
  const haystack = fold(
    [
      item.title,
      item.place?.name,
      item.place?.city,
      // Where a flight lands is as much where it goes as where it leaves.
      item.arrivalPlace?.name,
      item.arrivalPlace?.city,
      item.confirmationCode,
      item.notes,
      item.travelerName,
      CATEGORY_LABELS[item.category],
      CATEGORY_WORDS[item.category],
      // The editor keeps a kind when an item stops being a booking; it no longer applies.
      item.category === "booking" && item.bookingKind && KIND_WORDS[item.bookingKind],
    ]
      .filter(Boolean)
      .join(" "),
  );
  return fold(query)
    .split(" ")
    .every((word) => forms(word).some((form) => haystack.includes(form)));
}

function isFilter(value: string | null): value is Filter {
  return FILTERS.some((option) => option.value === value);
}

export default function CabinetScreen() {
  return (
    <Suspense fallback={<ScreenSkeleton variant="list" />}>
      <CabinetScreenInner />
    </Suspense>
  );
}

function CabinetScreenInner() {
  const { trip, items, hydrated } = useTripView();
  const params = useSearchParams();
  // Arriving from the budget card or Discover, the filter is already chosen.
  const requested = params.get("filter");
  const [filter, setFilter] = useState<Filter>(isFilter(requested) ? requested : "all");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"list" | "map">(params.get("view") === "map" ? "map" : "list");
  const [editing, setEditing] = useState<TripItem | null>(null);

  // Written to the address as well, so a reload, a bookmark or Back keeps them. By the
  // History API, which sends no request, so a chip tap still works offline.
  const remember = (nextFilter: Filter, nextView: "list" | "map") => {
    const address = new URLSearchParams();
    if (nextFilter !== "all") address.set("filter", nextFilter);
    if (nextView === "map") address.set("view", "map");
    const search = address.toString();
    window.history.replaceState(null, "", search ? `?${search}` : "/cabinet");
  };

  if (!hydrated) return <ScreenSkeleton variant="list" />;
  if (!trip) {
    return (
      <EmptyState
        title="No trip yet"
        body="Create a trip and everything you file lands here."
        action={
          <Link href="/trip/new" className={PRIMARY_BUTTON_CLASSES}>
            Start a trip
          </Link>
        }
      />
    );
  }

  // While a search is typed, the chips count what it finds.
  const found = items.filter((item) => matches(item, query));

  const countFor = (value: Filter) =>
    value === "all"
      ? found.length
      : value === "unscheduled"
        ? found.filter((item) => !item.startsAt).length
        : value === "unpriced"
          ? found.filter((item) => !item.cost).length
          : found.filter((item) => item.category === value).length;

  const visible = found
    .filter((item) =>
      filter === "all"
        ? true
        : filter === "unscheduled"
          ? !item.startsAt
          : filter === "unpriced"
            ? !item.cost
            : item.category === filter,
    )
    // In date order, since each row leads with its date; what is on no day yet goes last.
    .sort((a, b) =>
      a.startsAt && b.startsAt
        ? Date.parse(a.startsAt) - Date.parse(b.startsAt)
        : a.startsAt
          ? -1
          : b.startsAt
            ? 1
            : 0,
    );

  return (
    <div className="flex flex-col gap-4">
      <ScreenHeader
        eyebrow="Filing cabinet"
        title="Everything filed"
        meta={`${items.length} items in ${trip.name}`}
      />

      <div className="flex gap-2">
        <TextInput
          type="search"
          value={query}
          aria-label="Search filed items"
          placeholder="Search"
          onChange={(event) => setQuery(event.target.value)}
        />
        {/* Drawn as the shared Segmented control, kept as toggle buttons for their aria-pressed. */}
        <div className="flex shrink-0 gap-1 rounded-full bg-surface-2 p-1">
          {(["list", "map"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => {
                setView(option);
                remember(filter, option);
              }}
              aria-pressed={view === option}
              className={`press tap h-9 rounded-full px-3 text-footnote font-medium capitalize ${
                view === option ? "bg-surface text-ink shadow-sm" : "text-ink-soft hover:text-ink"
              }`}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      {/* The vertical padding keeps each chip's 44px hit area and focus ring inside the scroller, which clips. */}
      <div className="no-scrollbar -mx-5 -mt-2 -mb-1 flex gap-2 overflow-x-auto px-5 py-2">
        {FILTERS.map((option) => {
          const active = filter === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => {
                setFilter(option.value);
                remember(option.value, view);
              }}
              aria-pressed={active}
              className={`press tap flex min-h-8 shrink-0 items-center gap-1 rounded-badge border px-3 text-footnote ${
                active
                  ? "border-accent bg-accent-soft text-accent-strong"
                  : "border-line bg-surface text-ink-soft"
              }`}
            >
              {option.label}
              <span className="text-caption tabular">{countFor(option.value)}</span>
            </button>
          );
        })}
      </div>

      {/* With nothing to show, the map falls through to the list's empty state,
          which knows whether a search is the reason. */}
      {view === "map" && visible.length > 0 ? (
        <TripMap items={visible} onSelect={setEditing} />
      ) : visible.length === 0 ? (
        <EmptyState
          title={query ? "Nothing matches that" : "Nothing filed here yet"}
          body={
            query
              ? "Try a place name, a booking reference, or part of a note."
              : "Forward a booking email, a screenshot, or a Reel and it lands in the cabinet."
          }
          action={
            query ? (
              <PrimaryButton type="button" onClick={() => setQuery("")}>
                Clear search
              </PrimaryButton>
            ) : (
              <Link href="/add" className={PRIMARY_BUTTON_CLASSES}>
                Add something
              </Link>
            )
          }
        />
      ) : (
        // One card of rows, as each day is on the trip screen: denser to scan than a card each.
        <Card as="div" className="overflow-hidden">
          <ul
            // Keyed on the filter so changing it replays the stagger — the list
            // settling is what tells you the filter did something.
            key={filter}
            className="stagger divide-y divide-line"
          >
            {visible.map((item, index) => (
              <li
                key={item.id}
                // Capped: a long cabinet should settle, not cascade for seconds.
                style={{ "--i": Math.min(index, 10) } as React.CSSProperties}
              >
                {/* Inside the li, whose held stagger frame would cancel a press. The
                    title is the button, stretched over the row, so it stays a heading
                    and the whole row still opens the item. The ring is the row's,
                    inset so the card's clipping keeps it. */}
                <div className="press relative px-4 py-3 hover:bg-surface-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-accent">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-headline">
                      <button
                        type="button"
                        onClick={() => setEditing(item)}
                        className="text-left after:absolute after:inset-0 focus-visible:outline-none"
                      >
                        {item.title}
                      </button>
                    </h2>
                    <Chip>{SOURCE_LABELS[item.source]}</Chip>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <span className="text-footnote text-ink-soft tabular">
                      {item.startsAt
                        ? `${formatDay(item.startsAt)}${
                            formatTime(item.startsAt) ? ` · ${formatTime(item.startsAt)}` : ""
                          }`
                        : "Tap to schedule"}
                    </span>
                    {item.cost && (
                      <span className="text-footnote text-ink-soft tabular">
                        {formatMoney(item.cost.amount, item.cost.currency)}
                        {item.costStatus === "estimated" && " est."}
                      </span>
                    )}
                  </div>

                  {/* The category in words, as the filter chips name it. */}
                  <p className="mt-1 text-footnote text-ink-soft">
                    {[
                      CATEGORY_LABELS[item.category],
                      // Left out where the title already says it ("Ghibli Museum").
                      item.place && !hasWords(fold(item.title), fold(item.place.name)) && item.place.name,
                      item.confirmationCode && `Ref ${item.confirmationCode}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <ItemEditor item={editing} trip={trip} onClose={() => setEditing(null)} />
    </div>
  );
}

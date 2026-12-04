import { readAmount } from "./amount";
import type { Money, PlaceRef } from "./domain/types";
import { offsetOf } from "./datetime";
import { offsetSuffix } from "./extract/patterns";
import {
  airportPlace,
  allRegionWords,
  countryWords,
  findAirport,
  findAirportCity,
  onlyExplained,
} from "./reference/airports";
import { CITIES } from "./reference/cities";
import { getCountry } from "./reference/countries";
import { CURRENCY_SYMBOLS } from "./reference/fx";
import { groundPlace } from "./reference/places";
import { fold, hasWords } from "./reference/text";

/**
 * The rules an item's form holds its fields to, shared by the editor and by
 * typing an item in on the Add screen so the two cannot drift apart.
 */

/**
 * The offset a time in this country is filed with ("+09:00"), or "" when the
 * country is unknown and the time is left in the device's zone. The extractor
 * files times the same way.
 */
export function offsetForCountry(countryCode?: string): string {
  const country = getCountry(countryCode);
  return country ? offsetSuffix(country.utcOffset) : "";
}

/**
 * True when an end falls before its start. With both offsets known the
 * instants are compared, so a flight east across the date line (leaves Tokyo
 * 18:00, lands in Los Angeles 11:00 the same day) is not mistaken for a typo.
 * Without them the wall clocks are all there is.
 */
export function endsBeforeStart(startsAt?: string, endsAt?: string): boolean {
  if (!startsAt || !endsAt) return false;

  if (offsetOf(startsAt) && offsetOf(endsAt)) {
    const start = Date.parse(startsAt);
    const end = Date.parse(endsAt);
    if (Number.isFinite(start) && Number.isFinite(end)) return end < start;
  }

  return endsAt.slice(0, 16) < startsAt.slice(0, 16);
}

export interface CostReading {
  cost?: Money;
  /** The number typed, when it is one, even if there is no currency to go with it. */
  amount?: number;
  /** Why an amount that was typed cannot be filed. */
  problem?: "amount" | "currency";
}

const DOLLARS = ["USD", "SGD", "AUD"];
// Yen, rupiah and dong have no cents (formatMoney shows none), so a dot before
// three digits groups thousands: "Rp50.000" is fifty thousand, not fifty.
const NO_CENTS = ["JPY", "IDR", "VND"];
const DOT_THOUSANDS = /^-?\d{1,3}(\.\d{3})+$/;

// A currency code or a symbol, in any case. "S$" and "A$" are read whole, never as a bare "$".
const MARK = `${Object.keys(CURRENCY_SYMBOLS).join("|")}|S\\$|A\\$|Rp|[₹$¥€£฿₫]`;
const MARK_BEFORE = new RegExp(`^(${MARK})(.*)$`, "i");
const MARK_AFTER = new RegExp(`^(.+?)(${MARK})$`, "i");

/** A bare "$" is whichever dollar was picked; any other mark names its currency, in any case. */
function currencyOf(mark: string, picked: string): string | undefined {
  if (mark === "$") return DOLLARS.includes(picked) ? picked : "USD";
  const upper = mark.toUpperCase();
  if (upper in CURRENCY_SYMBOLS) return upper;
  return Object.keys(CURRENCY_SYMBOLS).find((code) => CURRENCY_SYMBOLS[code].toUpperCase() === upper);
}

/** The number typed, apart from a currency symbol or code written before or after it. */
function splitCurrency(text: string, picked: string): { number: string; written?: string } {
  const before = text.match(MARK_BEFORE);
  if (before) return { number: before[2], written: currencyOf(before[1], picked) };
  const after = text.match(MARK_AFTER);
  if (after) return { number: after[1], written: currencyOf(after[2], picked) };
  return { number: text };
}

/**
 * A typed price, which needs a real amount and a currency to mean anything.
 * A negative amount is read as written: the editor keeps one it was given,
 * and typing an item in refuses it itself.
 */
export function readCost(amountText: string, currency: string): CostReading {
  const text = amountText.replace(/\s/g, "");
  if (!text) return {};

  const { number, written } = splitCurrency(text, currency);
  // A symbol or code on its own is a price still being typed.
  if (!number) return {};
  // A currency typed with the number is the one meant, over the one picked.
  const chosen = written ?? currency;
  const plain = NO_CENTS.includes(chosen) && DOT_THOUSANDS.test(number) ? number.replace(/\./g, "") : number;
  // "+ 0" turns a typed "-0" into plain 0.
  const amount = readAmount(plain) + 0;
  if (!Number.isFinite(amount)) return { problem: "amount" };
  if (!chosen) return { amount, problem: "currency" };

  return { amount, cost: { amount, currency: chosen } };
}

/**
 * What a typed place resolves to, exactly as it will be filed — on the Add
 * screen and in the editor alike. A flight's ends are airports, built as the
 * extractor builds them; anything else is grounded as the editor always has.
 *
 * A flight's end that names no single airport is never pinned to one: a wrong
 * airport puts the time on another country's clock, and one without its code
 * is invisible to the layover checks. It keeps the city it plainly names —
 * "NRT/HND" and "Tokyo NRT/HND" are Tokyo — and otherwise just its name, for
 * the traveller to settle from the list.
 */
export function resolvePlace(text: string, airports = false): PlaceRef | undefined {
  const name = text.trim();
  if (!name) return undefined;
  if (!airports) return groundPlace(name) ?? { name };

  const airport = findAirport(name);
  if (airport) return airportPlace(airport.iata);
  return plainCity(name) ?? { name };
}

/**
 * Where an unsettled flight's end plainly is: a city its airports name, or a
 * city named outright with nothing beside it pointing somewhere else.
 */
function plainCity(name: string): PlaceRef | undefined {
  const byAirports = findAirportCity(name);
  if (byAirports) return cityPlace(name, byAirports.city, byAirports.countryCode);

  const typed = fold(name).split(" ").filter(Boolean);
  const said = typed.join(" ");
  const named = CITIES.filter(
    (city) =>
      hasWords(said, fold(city.name)) &&
      onlyExplained(typed, [
        ...fold(city.name).split(" "),
        ...countryWords(city.countryCode),
        ...allRegionWords(city.countryCode),
      ]),
  );
  return named.length === 1 ? cityPlace(name, named[0].name, named[0].countryCode) : undefined;
}

/** A place known to its city and country, pinned on the city itself when the city is known. */
function cityPlace(name: string, city: string, countryCode: string): PlaceRef {
  const known = CITIES.find((entry) => entry.name === city);
  return { name, city, countryCode, point: known?.point };
}

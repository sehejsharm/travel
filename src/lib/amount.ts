import { CURRENCY_SYMBOLS, NO_CENTS } from "./reference/fx";

/**
 * One way of reading a written price, its number and the currency marked
 * beside it, for a price typed into a form and for one found in a pasted
 * booking alike, so the two cannot read "12,50" or "S$20" apart.
 */

// How prices are written on bookings and typed on phone keypads: "52,400" and
// "1,299.50", but also "12,50" and "1.234,50" where a comma is the decimal
// point. Three digits after a lone comma are thousands, fewer are cents.
const COMMA_THOUSANDS = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/;
// Indian grouping: pairs of digits up to the last three, as in a lakh, "1,00,000".
const INDIAN_GROUPING = /^-?\d{1,2}(,\d{2})*,\d{3}(\.\d+)?$/;
const DOT_THOUSANDS_COMMA_DECIMAL = /^-?\d{1,3}(\.\d{3})+,\d{1,2}$/;
// "12,50", but also the halves of one typed a key at a time: "12," and ",50".
const COMMA_DECIMAL = /^-?(\d+,\d{0,2}|,\d{1,2})$/;

/** The number written, or NaN when it is not one. */
export function readAmount(text: string): number {
  if (COMMA_THOUSANDS.test(text) || INDIAN_GROUPING.test(text)) return Number(text.replace(/,/g, ""));
  if (DOT_THOUSANDS_COMMA_DECIMAL.test(text)) return Number(text.replace(/\./g, "").replace(",", "."));
  if (COMMA_DECIMAL.test(text)) return Number(text.replace(",", "."));
  return Number(text);
}

export const CURRENCY_CODE = Object.keys(CURRENCY_SYMBOLS).join("|");

// Every other mark in the symbol table, escaped for a pattern, longest first so
// a mark that begins another is never read short. A mark that starts with a
// letter must not come straight after another letter, so the "S$" in "US$20"
// is not Singapore's, and one that ends with a letter must not run into the
// next, so "3000 Rpm" is not rupiah.
export const CURRENCY_SIGN = Object.values(CURRENCY_SYMBOLS)
  .map((mark) => mark.trim())
  .filter((mark) => !(mark in CURRENCY_SYMBOLS))
  .sort((a, b) => b.length - a.length)
  .map(
    (mark) =>
      (/^[a-z]/i.test(mark) ? "(?<![A-Za-z])" : "") +
      mark.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") +
      (/[a-z]$/i.test(mark) ? "(?![A-Za-z])" : ""),
  )
  .join("|");

const DOLLARS = ["USD", "SGD", "AUD"];
const DOT_THOUSANDS = /^-?\d{1,3}(\.\d{3})+$/;

/** A bare "$" is whichever dollar was picked; any other mark names its currency, in any case. */
function currencyOf(mark: string, picked: string): string | undefined {
  if (mark === "$") return DOLLARS.includes(picked) ? picked : "USD";
  const upper = mark.toUpperCase();
  if (upper in CURRENCY_SYMBOLS) return upper;
  return Object.keys(CURRENCY_SYMBOLS).find((code) => CURRENCY_SYMBOLS[code].toUpperCase() === upper);
}

/**
 * A price written as a number and the currency mark beside it, if any. A mark
 * names the currency meant, over the one picked in a form.
 */
export function readMoney(number: string, mark?: string, picked = ""): { amount: number; currency?: string } {
  const currency = mark ? currencyOf(mark, picked) : picked || undefined;
  // With no cents, a dot before three digits groups thousands: "Rp50.000" is fifty thousand, not fifty.
  const plain = currency && NO_CENTS.includes(currency) && DOT_THOUSANDS.test(number) ? number.replace(/\./g, "") : number;
  return { amount: readAmount(plain), currency };
}

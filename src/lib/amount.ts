/**
 * One way of reading a written number, for a price typed into a form and for
 * one found in a pasted booking alike, so the two cannot read "12,50" apart.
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

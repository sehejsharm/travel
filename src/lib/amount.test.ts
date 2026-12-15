import { describe, expect, it } from "vitest";
import { readAmount } from "./amount";
import { findMoney } from "./extract/patterns";
import { readCost } from "./item-form";

describe("reading a written price, pasted or typed", () => {
  it.each([
    ["¥168.000", "JPY", 168000],
    ["IDR 50.000", "IDR", 50000],
    ["VND 50.000", "VND", 50000],
    ["S$20", "SGD", 20],
    ["A$300", "AUD", 300],
    ["Rp50.000", "IDR", 50000],
    ["50.000₫", "VND", 50000],
    ["Rp 50000", "IDR", 50000],
    ["¥168,000", "JPY", 168000],
    ["€1.234,50", "EUR", 1234.5],
    ["AED 120", "AED", 120],
    ["1 234,50 €", "EUR", 1234.5],
  ])("reads %s as %s %s", (written, currency, amount) => {
    expect(findMoney(`Total: ${written}`)).toEqual({ amount, currency });
    expect(readCost(written, "").cost).toEqual({ amount, currency });
  });
});

describe("reading a written amount", () => {
  it("takes commas as thousands, the Western way and the Indian way", () => {
    expect(readAmount("52,400")).toBe(52400);
    expect(readAmount("1,299.50")).toBe(1299.5);
    expect(readAmount("1,00,000")).toBe(100000);
    expect(readAmount("12,50,000")).toBe(1250000);
    expect(readAmount("2,45,000")).toBe(245000);
  });

  it("takes a comma as the decimal point where fewer than three digits follow it", () => {
    expect(readAmount("12,50")).toBe(12.5);
    expect(readAmount("1.234,50")).toBe(1234.5);
    expect(readAmount("12,")).toBe(12);
    expect(readAmount(",50")).toBe(0.5);
  });

  it("reads a plain number as written, and anything else as not a number", () => {
    expect(readAmount("52400")).toBe(52400);
    expect(readAmount("249.50")).toBe(249.5);
    expect(readAmount("12,5,0")).toBeNaN();
  });
});

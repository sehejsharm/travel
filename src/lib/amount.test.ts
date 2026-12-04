import { describe, expect, it } from "vitest";
import { readAmount } from "./amount";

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

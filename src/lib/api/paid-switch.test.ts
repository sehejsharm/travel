import { afterEach, describe, expect, it } from "vitest";
import { paidFeaturesOff } from "./paid-switch";

describe("the paid-features switch", () => {
  const saved = process.env.PAID_FEATURES;
  afterEach(() => {
    if (saved === undefined) delete process.env.PAID_FEATURES;
    else process.env.PAID_FEATURES = saved;
  });

  it("is off only when it says off, however it is typed", () => {
    expect(paidFeaturesOff({ PAID_FEATURES: "off" })).toBe(true);
    expect(paidFeaturesOff({ PAID_FEATURES: " OFF " })).toBe(true);
    expect(paidFeaturesOff({ PAID_FEATURES: "on" })).toBe(false);
    expect(paidFeaturesOff({ PAID_FEATURES: "" })).toBe(false);
    expect(paidFeaturesOff({})).toBe(false);
  });

  it("reads the server's own settings by default", () => {
    process.env.PAID_FEATURES = "off";
    expect(paidFeaturesOff()).toBe(true);
    delete process.env.PAID_FEATURES;
    expect(paidFeaturesOff()).toBe(false);
  });
});

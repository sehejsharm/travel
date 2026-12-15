import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import nextConfig from "../../next.config";
import { mapEmbedForPlaces, mapEmbedUrl } from "./maps";

/** The headers next.config.ts sends on every path, as Next reads them. */
async function everyPath(config = nextConfig) {
  const rules = (await config.headers?.()) ?? [];
  return rules.find((rule) => rule.source === "/(.*)")?.headers ?? [];
}

/** The enforced policy, as directive name to its sources. */
async function policy(config = nextConfig): Promise<Map<string, string[]>> {
  const value = (await everyPath(config)).find((header) => header.key === "Content-Security-Policy")?.value;
  if (!value) throw new Error("No Content-Security-Policy is sent on every path");
  const directives = value.split(";").map((directive) => directive.trim().split(/\s+/));
  // A browser obeys the first copy of a repeated directive and a Map keeps the last, so none may repeat.
  const names = directives.map(([name]) => name);
  if (new Set(names).size !== names.length) throw new Error(`A directive repeats: ${names.join(", ")}`);
  return new Map(directives.map(([name, ...sources]) => [name, sources]));
}

describe("the Content-Security-Policy", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("is enforced, not only reported", async () => {
    const keys = (await everyPath()).map((header) => header.key);
    expect(keys).toContain("Content-Security-Policy");
    expect(keys).not.toContain("Content-Security-Policy-Report-Only");
  });

  it("lets a script send nothing to another site", async () => {
    const csp = await policy();
    expect(csp.get("connect-src")).toEqual(["'self'"]);
    expect(csp.get("img-src")).toEqual(["'self'", "data:"]);
    expect(csp.get("style-src")).toEqual(["'self'", "'unsafe-inline'"]);
    // Everything not named, fonts and media among them, stays on this site too.
    expect(csp.get("default-src")).toEqual(["'self'"]);
  });

  it("frames only the host the map embeds use, and lets nothing frame the app", async () => {
    const csp = await policy();
    const embeds = [
      mapEmbedUrl({ name: "Senso-ji", city: "Tokyo" }),
      mapEmbedForPlaces([{ name: "Senso-ji", point: { lat: 35.7148, lng: 139.7967 } }])!,
    ];
    expect(csp.get("frame-src")).toEqual(["https://www.google.com"]);
    expect(embeds.map((url) => new URL(url).origin)).toEqual(["https://www.google.com", "https://www.google.com"]);
    expect(csp.get("frame-ancestors")).toEqual(["'none'"]);
  });

  it("allows no plugins, no other base address and no form sent elsewhere", async () => {
    const csp = await policy();
    expect(csp.get("object-src")).toEqual(["'none'"]);
    expect(csp.get("base-uri")).toEqual(["'self'"]);
    expect(csp.get("form-action")).toEqual(["'self'"]);
    expect(csp.get("worker-src")).toEqual(["'self'"]);
  });

  it("allows eval in next dev only", async () => {
    expect((await policy()).get("script-src")).toEqual(["'self'", "'unsafe-inline'"]);

    vi.stubEnv("NODE_ENV", "development");
    vi.resetModules();
    const { default: dev } = await import("../../next.config");
    expect((await policy(dev)).get("script-src")).toEqual(["'self'", "'unsafe-inline'", "'unsafe-eval'"]);
  });
});

it("reads a backup without zod trying eval, which the policy refuses", async () => {
  await import("./store/backup-parse");
  expect(z.config().jitless).toBe(true);
});

it("keeps another site from holding on to a window it opened on the app", async () => {
  const coop = (await everyPath()).find((header) => header.key === "Cross-Origin-Opener-Policy");
  expect(coop?.value).toBe("same-origin");
});

it("switches off the image optimiser nothing uses", () => {
  expect(nextConfig.images?.unoptimized).toBe(true);
});

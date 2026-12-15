import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://manifest.test";
const worker = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");

/**
 * Runs the offline worker with a cache holding `saved` (path to page text) and
 * a network that answers with `network`, then opens `path` as a page. Node's
 * Request refuses mode "navigate", so the page request is a plain object.
 */
function open(path: string, network: () => Promise<Response>, saved: Record<string, string> = {}): Promise<Response> {
  const handlers: Record<string, (event: unknown) => void> = {};
  const cache = new Map(Object.entries(saved).map(([page, text]) => [ORIGIN + page, new Response(text)]));
  runInNewContext(worker, {
    self: {
      location: { origin: ORIGIN },
      addEventListener: (type: string, handler: (event: unknown) => void) => {
        handlers[type] = handler;
      },
    },
    caches: {
      match: async (request: Request | string) =>
        cache.get(typeof request === "string" ? ORIGIN + request : request.url),
      open: async () => ({ put() {} }),
    },
    fetch: network,
    Request,
    Response,
    URL,
  });

  let answer: Promise<Response> | undefined;
  handlers.fetch({
    request: { method: "GET", mode: "navigate", url: ORIGIN + path },
    respondWith: (response: Promise<Response>) => {
      answer = response;
    },
  });
  return answer!;
}

describe("opening a page through the offline worker", () => {
  it.each([404, 500, 503])("opens the saved copy of a page opened before when the network answers %i", async (status) => {
    const page = await open("/more", async () => new Response("error", { status }), { "/more": "saved More" });

    expect(await page.text()).toBe("saved More");
  });

  it("shows the real not-found page for an address never opened here", async () => {
    const page = await open("/nope", async () => new Response("not found", { status: 404 }), { "/": "home" });

    expect(page.status).toBe(404);
    expect(await page.text()).toBe("not found");
  });

  it("returns what the network answers when the page is there", async () => {
    const fresh = new Response("fresh More");

    expect(await open("/more", async () => fresh, { "/more": "saved More" })).toBe(fresh);
  });

  it("opens the saved copy when there is no network at all", async () => {
    const page = await open("/more", () => Promise.reject(new TypeError("offline")), { "/more": "saved More" });

    expect(await page.text()).toBe("saved More");
  });
});

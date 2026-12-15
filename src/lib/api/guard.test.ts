import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { guard, resetBudgets } from "./guard";

const BUDGET = { limit: 3, windowMs: 60_000, total: 100 };

/** The app's own fetches always label the body as JSON; tests override it to check the rule. */
function request(headers: Record<string, string>): Request {
  return new Request("https://manifest.example/api/extract", {
    method: "POST",
    headers: { host: "manifest.example", "content-type": "application/json", ...headers },
  });
}

/** What a current browser sends for a fetch from the app's own page. */
const FROM_THE_APP = { origin: "https://manifest.example", "sec-fetch-site": "same-origin" };

beforeEach(() => {
  resetBudgets();
  // Every refusal logs a line; the tests that care spy on it themselves.
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("who is allowed to spend the credits", () => {
  it("lets the app's own pages through", () => {
    expect(guard(request({ origin: "https://manifest.example" }), "extract", BUDGET)).toBeUndefined();
  });

  it("works on whatever host it is deployed to, without configuration", () => {
    const preview = new Request("https://travel-abc123.vercel.app/api/extract", {
      method: "POST",
      headers: {
        host: "travel-abc123.vercel.app",
        origin: "https://travel-abc123.vercel.app",
        "content-type": "application/json",
      },
    });
    expect(guard(preview, "extract", BUDGET)).toBeUndefined();
  });

  it("turns away a page on someone else's domain", () => {
    const blocked = guard(request({ origin: "https://not-mine.example" }), "extract", BUDGET);
    expect(blocked?.status).toBe(403);
  });

  it("turns away a request with no browser origin at all", () => {
    // The curl case: a script pointed straight at the URL sends neither header.
    expect(guard(request({}), "extract", BUDGET)?.status).toBe(403);
  });

  it("accepts a referer when that is all there is", () => {
    expect(
      guard(request({ referer: "https://manifest.example/add" }), "extract", BUDGET),
    ).toBeUndefined();
  });

  it("is not fooled by a hostname that merely ends with the real one", () => {
    const blocked = guard(request({ origin: "https://manifest.example.attacker.test" }), "extract", BUDGET);
    expect(blocked?.status).toBe(403);
  });

  it("turns away an origin of \"null\", even with an app page as the referer", async () => {
    // Sandboxed frames and opaque redirects send it. The owner chose to refuse
    // it, with the same answer as any other origin that is not the app.
    const blocked = guard(
      request({ origin: "null", referer: "https://manifest.example/discover" }),
      "extract",
      BUDGET,
    );
    const foreign = guard(request({ origin: "https://not-mine.example" }), "extract", BUDGET);
    expect(blocked?.status).toBe(403);
    expect(await blocked?.json()).toEqual(await foreign?.json());
  });
});

describe("what the browser says about where a request came from", () => {
  it("lets a same-origin fetch from the app's own page through", () => {
    expect(guard(request(FROM_THE_APP), "extract", BUDGET)).toBeUndefined();
  });

  it("turns away a page on another site, even one that somehow carries the right origin", () => {
    const blocked = guard(request({ ...FROM_THE_APP, "sec-fetch-site": "cross-site" }), "extract", BUDGET);
    expect(blocked?.status).toBe(403);
  });

  it("turns away a sibling subdomain, which is same-site but not same-origin", () => {
    const blocked = guard(request({ ...FROM_THE_APP, "sec-fetch-site": "same-site" }), "extract", BUDGET);
    expect(blocked?.status).toBe(403);
  });

  it("turns away a request the user started by hand, which the app never sends", () => {
    const blocked = guard(request({ ...FROM_THE_APP, "sec-fetch-site": "none" }), "extract", BUDGET);
    expect(blocked?.status).toBe(403);
  });

  it("does not let a same-origin claim stand in for the right origin", () => {
    const blocked = guard(
      request({ origin: "https://not-mine.example", "sec-fetch-site": "same-origin" }),
      "extract",
      BUDGET,
    );
    expect(blocked?.status).toBe(403);
  });

  describe("with no Sec-Fetch-Site, as from an older browser", () => {
    it("still lets the app's own origin through", () => {
      expect(guard(request({ origin: "https://manifest.example" }), "extract", BUDGET)).toBeUndefined();
    });

    it("still lets a matching referer through when that is all there is", () => {
      expect(
        guard(request({ referer: "https://manifest.example/discover" }), "advise", BUDGET),
      ).toBeUndefined();
    });

    it("still turns away a foreign origin", () => {
      expect(guard(request({ origin: "https://not-mine.example" }), "extract", BUDGET)?.status).toBe(403);
    });

    it("still turns away a request with neither origin nor referer", () => {
      expect(guard(request({ "x-forwarded-for": "203.0.113.9" }), "extract", BUDGET)?.status).toBe(403);
    });
  });
});

describe("what the body has to be", () => {
  function sending(contentType: string | undefined): Request {
    const headers: Record<string, string> = { host: "manifest.example", ...FROM_THE_APP };
    if (contentType !== undefined) headers["content-type"] = contentType;
    return new Request("https://manifest.example/api/extract", { method: "POST", headers });
  }

  it("accepts JSON, with or without a charset", () => {
    expect(guard(sending("application/json"), "extract", BUDGET)).toBeUndefined();
    expect(guard(sending("Application/JSON; charset=utf-8"), "advise", BUDGET)).toBeUndefined();
  });

  it("refuses a request that does not say what it is sending", () => {
    expect(guard(sending(undefined), "extract", BUDGET)?.status).toBe(415);
  });

  it("refuses the types a cross-site form or no-cors fetch can send", () => {
    for (const type of [
      "text/plain",
      "text/plain;charset=UTF-8",
      "application/x-www-form-urlencoded",
      "multipart/form-data; boundary=x",
    ]) {
      expect(guard(sending(type), "extract", BUDGET)?.status).toBe(415);
    }
  });

  it("refuses a JSON-looking type that is not JSON itself", () => {
    expect(guard(sending("application/json-patch+json"), "extract", BUDGET)?.status).toBe(415);
    expect(guard(sending("text/json"), "extract", BUDGET)?.status).toBe(415);
  });

  it("checks where a request came from before what it sends", () => {
    const foreign = new Request("https://manifest.example/api/extract", {
      method: "POST",
      headers: { host: "manifest.example", origin: "https://not-mine.example", "content-type": "text/plain" },
    });
    expect(guard(foreign, "extract", BUDGET)?.status).toBe(403);
  });

  it("does not spend the budget on a request it refuses", () => {
    const client = { "x-forwarded-for": "203.0.113.50" };
    for (let i = 0; i < BUDGET.limit + 2; i++) {
      const refused = new Request("https://manifest.example/api/extract", {
        method: "POST",
        headers: { host: "manifest.example", ...FROM_THE_APP, ...client, "content-type": "text/plain" },
      });
      expect(guard(refused, "extract", BUDGET)?.status).toBe(415);
    }
    expect(guard(request({ ...FROM_THE_APP, ...client }), "extract", BUDGET)).toBeUndefined();
  });
});

describe("how much one client may spend", () => {
  const headers = { origin: "https://manifest.example", "x-forwarded-for": "203.0.113.9" };

  it("allows the budget, then stops", () => {
    for (let i = 0; i < BUDGET.limit; i++) {
      expect(guard(request(headers), "extract", BUDGET)).toBeUndefined();
    }
    const blocked = guard(request(headers), "extract", BUDGET);
    expect(blocked?.status).toBe(429);
    expect(blocked?.headers.get("retry-after")).toBeTruthy();
  });

  it("counts each client separately", () => {
    for (let i = 0; i < BUDGET.limit; i++) guard(request(headers), "extract", BUDGET);
    const other = { ...headers, "x-forwarded-for": "198.51.100.4" };
    expect(guard(request(other), "extract", BUDGET)).toBeUndefined();
  });

  it("reads only the first hop of a forwarded chain", () => {
    const chained = { ...headers, "x-forwarded-for": "203.0.113.9, 10.0.0.1" };
    for (let i = 0; i < BUDGET.limit; i++) guard(request(headers), "extract", BUDGET);
    expect(guard(request(chained), "extract", BUDGET)?.status).toBe(429);
  });

  it("keeps the routes' budgets apart", () => {
    for (let i = 0; i < BUDGET.limit; i++) guard(request(headers), "extract", BUDGET);
    expect(guard(request(headers), "advise", BUDGET)).toBeUndefined();
  });

  it("opens the window again once it has passed", () => {
    const tiny = { limit: 1, windowMs: 0, total: 100 };
    expect(guard(request(headers), "extract", tiny)).toBeUndefined();
    expect(guard(request(headers), "extract", tiny)).toBeUndefined();
  });

  it("puts every caller with no address on one shared budget", () => {
    // Vercel always passes the address on. Without it, two callers cannot be
    // told apart, so the second is slowed once the first has used it all.
    const first = { origin: "https://manifest.example" };
    const second = { referer: "https://manifest.example/discover" };
    for (let i = 0; i < BUDGET.limit; i++) {
      expect(guard(request(first), "extract", BUDGET)).toBeUndefined();
    }
    expect(guard(request(second), "extract", BUDGET)?.status).toBe(429);
  });

  it("stops everyone together at the route's total on one server copy", () => {
    const five = { ...BUDGET, total: 5 };
    for (let i = 1; i <= 5; i++) {
      expect(guard(request({ ...headers, "x-forwarded-for": `198.51.100.${i}` }), "extract", five)).toBeUndefined();
    }
    const blocked = guard(request({ ...headers, "x-forwarded-for": "198.51.100.6" }), "extract", five);
    expect(blocked?.status).toBe(429);
    expect(blocked?.headers.get("retry-after")).toBeTruthy();
  });

  it("does not let one caller over its own limit use up everyone's total", () => {
    const five = { ...BUDGET, total: 5 };
    for (let i = 0; i < 10; i++) guard(request(headers), "extract", five);
    for (const ip of ["198.51.100.1", "198.51.100.2"]) {
      expect(guard(request({ ...headers, "x-forwarded-for": ip }), "extract", five)).toBeUndefined();
    }
    expect(guard(request({ ...headers, "x-forwarded-for": "198.51.100.3" }), "extract", five)?.status).toBe(429);
  });

  it("counts an IPv6 caller by the /64 block it was given", () => {
    for (const address of ["2001:db8:1:2::a", "2001:db8:1:2:ffff::b", "2001:0db8:0001:0002::c"]) {
      expect(guard(request({ ...headers, "x-forwarded-for": address }), "extract", BUDGET)).toBeUndefined();
    }
    expect(guard(request({ ...headers, "x-forwarded-for": "2001:db8:1:2::d" }), "extract", BUDGET)?.status).toBe(429);
    expect(guard(request({ ...headers, "x-forwarded-for": "2001:db8:1:3::a" }), "extract", BUDGET)).toBeUndefined();
  });

  it("keeps an IPv4 address inside IPv6 whole", () => {
    for (let i = 0; i < BUDGET.limit; i++) {
      guard(request({ ...headers, "x-forwarded-for": "::ffff:203.0.113.9" }), "extract", BUDGET);
    }
    expect(guard(request({ ...headers, "x-forwarded-for": "::ffff:203.0.113.10" }), "extract", BUDGET)).toBeUndefined();
  });
});

describe("what a refusal leaves in the log", () => {
  const app = { origin: "https://manifest.example", "x-forwarded-for": "203.0.113.9" };

  it("says which route turned a request away and why, and nothing about who sent it", () => {
    const warn = vi.mocked(console.warn);
    guard(request({ origin: "https://not-mine.example", "x-forwarded-for": "203.0.113.9" }), "extract", BUDGET);
    guard(request({ ...app, "content-type": "text/plain" }), "extract", BUDGET);
    for (let i = 0; i < BUDGET.limit; i++) guard(request(app), "advise", BUDGET);
    guard(request(app), "advise", BUDGET);

    expect(warn.mock.calls).toEqual([
      ["guard-refused route=extract reason=origin"],
      ["guard-refused route=extract reason=type"],
      ["guard-refused route=advise reason=budget"],
    ]);
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/203\.0\.113\.9|not-mine\.example/);
  });

  it("logs nothing for a request it lets through", () => {
    expect(guard(request(app), "extract", BUDGET)).toBeUndefined();
    expect(console.warn).not.toHaveBeenCalled();
  });

  it("names the total when that is what is full", () => {
    const one = { ...BUDGET, total: 1 };
    guard(request(app), "extract", one);
    guard(request({ ...app, "x-forwarded-for": "198.51.100.4" }), "extract", one);
    expect(vi.mocked(console.warn).mock.calls).toEqual([["guard-refused route=extract reason=total"]]);
  });
});

/*
 * The twelve rows of the review's pairwise table (table 10) that no test above
 * covered. Requests arrive on Host app.example, ALLOWED_ORIGINS names
 * https://proxy.example, and each route has its own budget. ALLOWED_ORIGINS is
 * read when the module loads, so this block loads a fresh copy with it set.
 *
 * Seven rows send Origin "null" with an app page as the Referer. When the table
 * was drawn, six of them passed or met a later check (rows 1, 3 and 10 passed,
 * 12 was a 429, 21 and 23 were 415s). The owner has since chosen to refuse that
 * origin, so all seven now expect the 403 any origin that is not the app gets.
 */
describe("the review's pairwise cases for the guard", () => {
  const BUDGETS = {
    extract: { limit: 40, windowMs: 60_000, total: 120 },
    advise: { limit: 10, windowMs: 60_000, total: 30 },
  };
  const CALLERS = {
    AppOrigin: { origin: "https://app.example" },
    ExtraOrigin: { origin: "https://proxy.example" },
    NullOrigin: { origin: "null", referer: "https://app.example/discover" },
  };
  const TYPES = { json: "application/json", "text/plain": "text/plain" };
  const MESSAGES = {
    403: "This endpoint only answers the app it belongs to.",
    415: "Send the request body as JSON.",
    429: "That is a lot of requests in a short time. Give it a minute.",
  };

  type Row = [
    row: number,
    fetch: "Absent" | "same-origin" | "cross-site",
    caller: keyof typeof CALLERS,
    type: keyof typeof TYPES,
    budget: "Fresh" | "AtLimit" | "WindowOver",
    client: "Forwarded" | "None",
    route: keyof typeof BUDGETS,
    result: "passes" | keyof typeof MESSAGES,
  ];

  const ROWS: Row[] = [
    [1, "Absent", "NullOrigin", "json", "Fresh", "Forwarded", "advise", 403],
    [3, "same-origin", "NullOrigin", "json", "WindowOver", "Forwarded", "extract", 403],
    [5, "Absent", "ExtraOrigin", "json", "WindowOver", "None", "advise", "passes"],
    [9, "same-origin", "ExtraOrigin", "json", "Fresh", "Forwarded", "extract", "passes"],
    [10, "Absent", "NullOrigin", "json", "WindowOver", "None", "extract", 403],
    [12, "Absent", "NullOrigin", "json", "AtLimit", "Forwarded", "advise", 403],
    [19, "Absent", "ExtraOrigin", "text/plain", "WindowOver", "Forwarded", "extract", 415],
    [21, "same-origin", "NullOrigin", "text/plain", "Fresh", "None", "extract", 403],
    [22, "cross-site", "NullOrigin", "json", "Fresh", "Forwarded", "extract", 403],
    [23, "Absent", "NullOrigin", "text/plain", "WindowOver", "None", "advise", 403],
    [25, "cross-site", "ExtraOrigin", "json", "Fresh", "None", "advise", 403],
    [26, "same-origin", "ExtraOrigin", "json", "AtLimit", "Forwarded", "extract", 429],
  ];

  let fresh: typeof import("./guard");

  beforeAll(async () => {
    vi.stubEnv("ALLOWED_ORIGINS", "https://proxy.example");
    vi.resetModules();
    fresh = await import("./guard");
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    fresh.resetBudgets();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(ROWS)(
    "row %i: Sec-Fetch-Site %s, %s, %s, budget %s, address %s, %s: %s",
    async (_row, fetch, caller, type, budgetState, client, route, result) => {
      const budget = BUDGETS[route];
      const address: Record<string, string> = client === "Forwarded" ? { "x-forwarded-for": "203.0.113.7" } : {};

      // Spend this client's budget on the route with the app's own requests.
      if (budgetState !== "Fresh") {
        const own = { host: "app.example", ...CALLERS.AppOrigin, "sec-fetch-site": "same-origin", ...address };
        for (let i = 0; i < budget.limit; i++) {
          expect(fresh.guard(request(own), route, budget)).toBeUndefined();
        }
        if (budgetState === "WindowOver") vi.advanceTimersByTime(budget.windowMs);
      }

      const headers: Record<string, string> = {
        host: "app.example",
        ...CALLERS[caller],
        "content-type": TYPES[type],
        ...address,
      };
      if (fetch !== "Absent") headers["sec-fetch-site"] = fetch;
      const answer = fresh.guard(request(headers), route, budget);

      if (result === "passes") {
        expect(answer).toBeUndefined();
        return;
      }
      expect(answer?.status).toBe(result);
      expect((await answer?.json())?.error).toBe(MESSAGES[result]);
    },
  );
});

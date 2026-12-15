/**
 * The two model-backed routes are the only things in this app that cost money
 * to run. Everything else is static and local. Without a gate, the URL alone
 * is enough for anyone to spend the owner's Anthropic credits, and there is no
 * account system to hang a per-user limit off.
 *
 * So a few cheap defences, none of which the app itself ever trips:
 *
 *   1. The request has to come from this app in a browser. A same-origin POST
 *      always carries an Origin header; a script pointed at the URL from
 *      somewhere else carries a different one, or none. Current browsers also
 *      say outright where a request came from, in Sec-Fetch-Site, and only a
 *      request from this app's own pages says "same-origin".
 *   2. The body has to be declared as JSON. The app always sends it that way,
 *      and it is a type a cross-site form or a no-cors fetch cannot send, so a
 *      browser elsewhere cannot fire one of these without asking permission
 *      first — which nothing here grants.
 *   3. A per-IP budget for each fixed window (IPv6 counted per /64), and a
 *      ceiling on all callers together on one server copy, so a browser that
 *      does send the right Origin still cannot sit in a loop.
 *
 * None of these headers stops a script that writes its own: curl can claim any
 * Origin, Sec-Fetch-Site and Content-Type it likes. They turn away browsers on
 * other sites and lazy scripts; (3) is what slows down the rest.
 *
 * Be honest about the limits of (3): each serverless instance keeps its own
 * counters, so the effective ceiling is the limit times however many instances
 * are warm, and a rotating IP gets a fresh budget. The window is fixed, not
 * rolling, so a caller can fit up to twice the limit into the seconds either
 * side of a reset. It is a speed bump against casual abuse, not a wall against
 * a determined one. The wall is the spend cap set on the Anthropic account,
 * which is the thing that actually bounds the bill and belongs there rather
 * than in this file.
 */

/**
 * Extra origins allowed in, comma-separated. The site's own is always allowed.
 * This is for a proxy in front of the app (the browser still sees one origin)
 * or a client that is not a browser. A browser page on another site is refused
 * by the Sec-Fetch-Site check whatever is listed here, and could not get a
 * JSON POST past CORS anyway, since nothing here sends CORS headers.
 */
const EXTRA_ORIGINS = (process.env.ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);

export interface Budget {
  /** Requests allowed per window, per IP. */
  limit: number;
  /** Requests allowed per window from everyone together, on one server copy. */
  total: number;
  windowMs: number;
}

interface Window {
  count: number;
  resetAt: number;
}

/**
 * Module scope, so it survives between invocations on a warm instance and
 * vanishes on a cold one — which is the right trade for a counter nobody needs
 * to be durable. Keyed by route so a burst of extractions cannot exhaust the
 * advisor's budget as well.
 */
const windows = new Map<string, Window>();
/** Keyed by route alone, so new addresses cannot add up to more than the total. */
const totals = new Map<string, Window>();

/** Keeps the map from growing without bound on a long-lived instance. */
function sweep(now: number): void {
  if (windows.size < 2000) return;
  for (const [key, window] of windows) {
    if (window.resetAt <= now) windows.delete(key);
  }
}

function hostOf(value: string | null): string | undefined {
  if (!value) return undefined;
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return undefined;
  }
}

/**
 * Whether the request was made by this app rather than by something pointed at
 * its URL. Compared against the Host the request actually arrived on, so it
 * keeps working on preview deployments and on localhost without configuration.
 */
function sameOrigin(request: Request): boolean {
  const host = (request.headers.get("host") ?? "").toLowerCase();
  const allowed = new Set(
    [host, hostOf(process.env.NEXT_PUBLIC_SITE_URL ?? null), ...EXTRA_ORIGINS.map((origin) => hostOf(origin))].filter(
      (value): value is string => Boolean(value),
    ),
  );

  // Sandboxed frames and opaque redirects send the literal Origin "null",
  // which names no site, so it is refused here rather than left to whatever
  // Referer comes with it. The app never sends it; refusing it is a choice.
  if (request.headers.get("origin") === "null") return false;

  // Origin is the reliable one: browsers attach it to every cross-origin POST
  // and to same-origin POSTs alike, and script cannot forge it.
  const origin = hostOf(request.headers.get("origin"));
  if (origin) return allowed.has(origin);

  // No Origin at all means it was not a browser fetch. A share-target or
  // service-worker request still carries one, so this is the curl case.
  const referer = hostOf(request.headers.get("referer"));
  return referer ? allowed.has(referer) : false;
}

/**
 * What the browser itself says about who made the request. Page script cannot
 * set or change Sec-Fetch-Site, so a present value is the browser's word:
 * "same-origin" is this app's own pages. "same-site" (a sibling subdomain),
 * "cross-site" (anywhere else) and "none" (the user typing a URL) never come
 * from the app. Browsers from before the header, and anything that is not a
 * browser, send nothing, and are left to the Origin check.
 */
function fetchedFromThisApp(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (!site) return true;
  return site === "same-origin";
}

/** Both routes take a JSON body, and the app always labels it as one. */
function isJson(request: Request): boolean {
  const type = request.headers.get("content-type") ?? "";
  return type.split(";")[0]!.trim().toLowerCase() === "application/json";
}

/** Best available client identity behind Vercel's proxy. */
function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return network(forwarded.split(",")[0]!.trim());
  return network(request.headers.get("x-real-ip") ?? "unknown");
}

/**
 * One IPv6 connection is usually given a whole /64 block and can pick a new
 * address inside it at will, so the block is what gets counted. IPv4, and an
 * IPv4 address written inside IPv6, stay whole.
 */
function network(address: string): string {
  if (!address.includes(":") || address.includes(".")) return address;
  const [head = "", tail = ""] = address.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  // Never below zero, so a malformed header cannot throw here.
  const fill = Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0");
  const groups = [...left, ...fill, ...right].slice(0, 4).map((group) => group.replace(/^0+(?=.)/, ""));
  return `${groups.join(":")}::/64`;
}

/** The live window for a key, started afresh when there is none or it has passed. */
function windowFor(map: Map<string, Window>, key: string, windowMs: number, now: number): Window {
  let current = map.get(key);
  if (!current || current.resetAt <= now) {
    current = { count: 0, resetAt: now + windowMs };
    map.set(key, current);
  }
  return current;
}

/**
 * Returns a Response when the request should not be served, or undefined to
 * let it through. Callers check for a response and return it unchanged.
 */
export function guard(request: Request, route: string, budget: Budget): Response | undefined {
  // Each refusal logs the route and the reason only, never the address or the
  // Origin, so the privacy page's word that the count is never written down holds.
  if (!fetchedFromThisApp(request) || !sameOrigin(request)) {
    console.warn(`guard-refused route=${route} reason=origin`);
    return Response.json(
      { error: "This endpoint only answers the app it belongs to." },
      { status: 403 },
    );
  }

  // Before the budget, so a malformed request does not spend any of it.
  if (!isJson(request)) {
    console.warn(`guard-refused route=${route} reason=type`);
    return Response.json({ error: "Send the request body as JSON." }, { status: 415 });
  }

  const now = Date.now();
  sweep(now);

  const mine = windowFor(windows, `${route}:${clientKey(request)}`, budget.windowMs, now);
  const all = windowFor(totals, route, budget.windowMs, now);
  const full = mine.count >= budget.limit ? mine : all.count >= budget.total ? all : undefined;

  if (full) {
    console.warn(`guard-refused route=${route} reason=${full === mine ? "budget" : "total"}`);
    const retryAfter = Math.max(1, Math.ceil((full.resetAt - now) / 1000));
    return Response.json(
      { error: "That is a lot of requests in a short time. Give it a minute." },
      { status: 429, headers: { "retry-after": String(retryAfter) } },
    );
  }

  mine.count += 1;
  all.count += 1;
  return undefined;
}

/** Exposed for tests, which must not inherit counters from each other. */
export function resetBudgets(): void {
  windows.clear();
  totals.clear();
}

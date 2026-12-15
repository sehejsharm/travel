import type { NextConfig } from "next";

/**
 * Which scripts may run and where a page may send or load anything. Trips sit
 * in browser storage, so the aim is that a script which should not be there
 * has no ordinary way to send them to another site.
 *
 * Scripts are allowed inline: the pages are built ahead of time, and Next puts
 * small scripts in each one (the page data, and the splash's in layout.tsx). A
 * nonce could mark those instead, but Next only adds one to a page built on
 * every visit, which is slower and costs more than the ready-made pages served
 * now. Styles are allowed inline because the screens set style attributes.
 *
 * What it stops: a script sending data to another site by fetch, XHR, a beacon,
 * an image, a stylesheet, a font or media, and scripts, frames or plugins
 * loaded from anywhere else. What it does not stop: 'unsafe-inline' still lets
 * an injected inline script run, and a script can still reach another site by
 * navigating there, opening a window, or through WebRTC or a DNS prefetch,
 * none of which a policy governs.
 *
 * Vercel's toolbar on preview deployments (vercel.live) is not allowed, so it
 * does not load there: a preview runs the policy production runs. The one
 * vercel.live violation each preview page logs is expected.
 *
 * A source missing here breaks a screen without a word, so after changing this
 * open every screen of the built app and watch the console for violations.
 */
const CONTENT_SECURITY_POLICY = [
  // Whatever is not named below: fonts, media, the web manifest, prefetches.
  "default-src 'self'",
  // React's development build uses eval to rebuild server error stacks, so
  // next dev allows it. The built app needs none: zod, which tries eval on its
  // first parse, is set jitless where a backup is read (store/backup-parse.ts).
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // The two API routes and Next's own page fetches; in development, its reload socket.
  "connect-src 'self'",
  // data: is the screenshot preview on Add and the hero's grain in globals.css.
  "img-src 'self' data:",
  // The Google Maps embeds (lib/maps.ts), the only frame from elsewhere.
  "frame-src https://www.google.com",
  // The offline worker, public/sw.js.
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** Sent with every response, pages and API routes alike. */
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
  // Vercel already redirects http to https. This tells the browser to skip the
  // http attempt entirely for two years, on every subdomain. `preload` (the
  // browsers' built-in list, which is slow to leave) is the owner's call.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Nothing frames Manifest. The TWA and the Capacitor shell are not frames.
  { key: "X-Frame-Options", value: "DENY" },
  // Another site that opens Manifest in a pop-up gets no handle on its window.
  // Nothing here reads window.opener: links open with noopener, and the store
  // listing with noreferrer.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  {
    // Off: what the app never asks for. The Add tab's camera is a file input
    // with `capture`, which opens the system camera and needs no permission,
    // and nothing reads location. On, for this origin only: the clipboard
    // (Add reads a pasted link; More copies a share link) and the share sheet.
    key: "Permissions-Policy",
    value: [
      "camera=()",
      "microphone=()",
      "geolocation=()",
      "payment=()",
      "usb=()",
      "browsing-topics=()",
      "clipboard-read=(self)",
      "clipboard-write=(self)",
      "web-share=(self)",
    ].join(", "),
  },
];

const nextConfig: NextConfig = {
  // Says nothing a visitor needs, and names the framework to anyone probing.
  poweredByHeader: false,
  // No screen uses next/image, so Next's image optimiser (and sharp behind it)
  // is off: /_next/image answers nothing, whatever an advisory says of it.
  images: { unoptimized: true },

  async headers() {
    return [
      { source: "/(.*)", headers: SECURITY_HEADERS },
      // robots.txt keeps crawlers off the API; this keeps any answer that was
      // fetched anyway out of an index.
      { source: "/api/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
    ];
  },
};

export default nextConfig;

import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/app-shell";
import { ServiceWorker } from "@/components/service-worker";
import { Splash } from "@/components/splash";
import { PAGE_COLOURS } from "@/lib/appearance";
import { siteUrl } from "@/lib/site-url";
import "./globals.css";

// No web fonts: every platform's own system face, San Francisco on Apple
// devices. The stack lives in globals.css.

export const metadata: Metadata = {
  // Resolves the social image to an absolute URL at build time.
  metadataBase: siteUrl(),
  // Each screen's layout names itself; this adds the brand after it.
  title: { template: "%s · Manifest", default: "Manifest" },
  description:
    "Drop in your bookings and Manifest files them into one trip, then checks it for visa rules, passport expiry, tight connections and refund deadlines.",
  applicationName: "Manifest",
  appleWebApp: { capable: true, title: "Manifest", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  /*
   * No title, description or url here on purpose. Next fills the first two
   * from each screen's own, and a url would point every screen's card at the
   * home page. The image comes from opengraph-image.tsx, and X reads the same
   * one: Next copies the Open Graph image into the twitter tags.
   *
   * A screen that sets its own openGraph replaces this whole object and loses
   * the image with it, so screens set only a title and a description.
   */
  openGraph: { type: "website", siteName: "Manifest", locale: "en_GB" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: PAGE_COLOURS.light },
    { media: "(prefers-color-scheme: dark)", color: PAGE_COLOURS.dark },
  ],
  width: "device-width",
  initialScale: 1,
  // The app has its own scroll containers; zooming the shell breaks the layout.
  maximumScale: 5,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="antialiased">
      <head>
        {/*
          Runs before first paint so the splash knows which of its two states
          to show without React reading storage during render. Not on /share:
          whoever opens a shared trip is nearly always new here, and the plan
          they were sent should not wait behind the first-run hold.

          It also applies a Light or Dark choice from More (manifest.theme;
          none means match the phone) before anything is drawn, and points
          the browser's bar at that mode's colour, so the bar follows a choice
          that differs from the phone. React adds theme-color metas after this
          script, at load and again on every route change, each holding its
          media query's colour, so the bar is repainted whenever the head
          changes. It reads data-theme each time, so a later choice on More
          holds too; with no choice the metas keep their own colours.
        */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(!localStorage.getItem("manifest.state.v2")&&!/^\\/share(\\/|$)/.test(location.pathname))document.documentElement.dataset.firstRun="true";var theme=localStorage.getItem("manifest.theme");if(theme==="light"||theme==="dark")document.documentElement.dataset.theme=theme;var colours=${JSON.stringify(PAGE_COLOURS)},paint=function(){var colour=colours[document.documentElement.dataset.theme];if(colour)document.querySelectorAll('meta[name="theme-color"]').forEach(function(meta){meta.setAttribute("content",colour)})};paint();new MutationObserver(paint).observe(document.head,{childList:true})}catch(e){}`,
          }}
        />
      </head>
      <body className="font-sans min-h-dvh">
        <Splash />
        <AppShell>{children}</AppShell>
        <ServiceWorker />
      </body>
    </html>
  );
}

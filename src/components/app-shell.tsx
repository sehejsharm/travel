"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore, type ReactNode } from "react";
import { Mark } from "./mark";
import { SaveFailedNotice } from "./recovery-notice";
import { TripSwitcher } from "./trip-switcher";

interface Tab {
  href: string;
  label: string;
  icon: ReactNode;
}

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const TABS: Tab[] = [
  {
    href: "/",
    label: "Trip",
    icon: (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path {...stroke} d="M4 7h16M4 12h16M4 17h10" />
        <circle cx="19" cy="17" r="2" {...stroke} />
      </svg>
    ),
  },
  {
    href: "/cabinet",
    label: "Cabinet",
    icon: (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <rect x="3.5" y="4" width="17" height="7" rx="2" {...stroke} />
        <rect x="3.5" y="13" width="17" height="7" rx="2" {...stroke} />
        <path {...stroke} d="M10.5 7.5h3M10.5 16.5h3" />
      </svg>
    ),
  },
  {
    href: "/discover",
    label: "Discover",
    icon: (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <circle cx="11" cy="11" r="6.5" {...stroke} />
        <path {...stroke} d="m16 16 4 4" />
        <path {...stroke} d="M11 8.2v5.6M8.2 11h5.6" />
      </svg>
    ),
  },
  {
    href: "/add",
    label: "Add",
    icon: (
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
        <path {...stroke} d="M12 5v14M5 12h14" />
      </svg>
    ),
  },
  {
    href: "/checks",
    label: "Checks",
    icon: (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path {...stroke} d="M12 3.5 20 7v5.5c0 4.2-3.2 7-8 8.5-4.8-1.5-8-4.3-8-8.5V7z" />
        <path {...stroke} d="m9 12 2.2 2.2L15.5 10" />
      </svg>
    ),
  },
];

const MORE: Tab = {
  href: "/more",
  label: "More",
  icon: (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <circle cx="5.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="18.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  ),
};

/** Wide screens have room for everything, More included. */
const SIDEBAR_TABS: Tab[] = [...TABS, MORE];

function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <Mark size={24} />
      {!compact && <span className="text-headline">Manifest</span>}
    </span>
  );
}

/*
 * Whether the sidebar is folded down to its icons. Remembered on this device
 * only, and read through useSyncExternalStore so the server render (always
 * open) and the first client render agree.
 */
const SIDEBAR_KEY = "manifest.sidebar.collapsed";
const SIDEBAR_EVENT = "manifest:sidebar";

function subscribeSidebar(onChange: () => void) {
  window.addEventListener(SIDEBAR_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(SIDEBAR_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readSidebar(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === "true";
  } catch {
    return false;
  }
}

function setSidebar(collapsed: boolean) {
  try {
    localStorage.setItem(SIDEBAR_KEY, String(collapsed));
  } catch {
    // Storage blocked: the toggle still works until the page reloads.
  }
  window.dispatchEvent(new Event(SIDEBAR_EVENT));
}

const SIDEBAR_ICON = (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <rect x="3.5" y="5" width="17" height="14" rx="3" {...stroke} />
    <path {...stroke} d="M9.5 5v14" />
  </svg>
);

/**
 * A ref callback that publishes a bar's height as a CSS variable on the root,
 * so a screen's own bottom bar (ActionBar) stacks exactly on the tab bar and
 * a control scrolled to stays clear of both bars. A bar a wide screen hides
 * measures 0. The border box is watched, not the content box: the safe-area
 * padding changes on its own when a phone's browser chrome hides or shows. A
 * ref callback's return value is its cleanup.
 */
function publishHeight(variable: string) {
  return (bar: HTMLElement | null) => {
    if (!bar) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty(variable, `${bar.getBoundingClientRect().height}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(bar, { box: "border-box" });
    return () => {
      observer.disconnect();
      root.style.removeProperty(variable);
    };
  };
}

// Made once, so React never sees a new ref and re-measures on every render.
const publishHeaderHeight = publishHeight("--header-height");
const publishTabBarHeight = publishHeight("--tab-bar-height");

/*
 * Screens opened from a tab rather than being one keep that tab current, so
 * the chrome still says where you are: Trip settings, a new trip and Divert
 * belong to Trip, the recap and the legal pages to More.
 */
const CHILD_ROUTES: Record<string, string[]> = {
  "/": ["/trip", "/divert"],
  "/more": ["/recap", "/legal"],
};

function isActive(pathname: string, href: string): boolean {
  if (CHILD_ROUTES[href]?.some((route) => pathname.startsWith(route))) return true;
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const collapsed = useSyncExternalStore(subscribeSidebar, readSidebar, () => false);

  // A shared trip is read by someone who is not a user of this app.
  if (pathname.startsWith("/share")) {
    return <div className="mx-auto w-full max-w-3xl px-5 py-10">{children}</div>;
  }

  return (
    <div className="lg:flex lg:min-h-dvh">
      {/* First, so a keyboard user can pass the sidebar and header in one key
          press. Below the status bar in the installed app, as the header is. */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-[max(0.75rem,env(safe-area-inset-top))] focus:left-3 focus:z-50 focus:rounded-full focus:border focus:border-line focus:bg-surface focus:px-4 focus:py-3 focus:text-subheadline focus:font-medium focus:text-ink"
      >
        Skip to main content
      </a>

      {/* Split view: the sidebar holds navigation, the pane beside it holds the
          screen, and a hairline separates them. It folds to icons on demand. */}
      <aside
        className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line py-6 lg:flex ${
          collapsed ? "w-20 px-4" : "w-64 px-4"
        }`}
      >
        <div className={`flex items-center gap-2 ${collapsed ? "flex-col" : "justify-between pl-2"}`}>
          <Link href="/" aria-label="Manifest home" className="press tap rounded-control">
            <Wordmark compact={collapsed} />
          </Link>
          <button
            type="button"
            onClick={() => setSidebar(!collapsed)}
            aria-label={collapsed ? "Show sidebar" : "Hide sidebar"}
            aria-expanded={!collapsed}
            className="press flex h-11 w-11 items-center justify-center rounded-control text-ink-soft hover:bg-surface-2 hover:text-ink"
          >
            {SIDEBAR_ICON}
          </button>
        </div>

        {/* Folded, the switcher shrinks to an icon rather than going: the
            header holding the other one is hidden on a wide screen. */}
        <div className={`mt-4 ${collapsed ? "flex justify-center" : "px-2"}`}>
          <TripSwitcher compact={collapsed} />
        </div>

        <nav className="mt-8 flex flex-col gap-1">
          {SIDEBAR_TABS.map((tab) => {
            const active = isActive(pathname, tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                aria-label={collapsed ? tab.label : undefined}
                title={collapsed ? tab.label : undefined}
                className={`press flex min-h-11 items-center gap-3 rounded-control px-3 py-2 text-subheadline ${
                  collapsed ? "justify-center" : ""
                } ${
                  active
                    ? "bg-accent-soft font-medium text-accent-strong"
                    : "text-ink-soft hover:bg-surface-2 hover:text-ink"
                }`}
              >
                {/* tab-icon is shared with the mobile nav: [aria-current="page"]
                    .tab-icon settles in on arrival regardless of which layout
                    renders it. Every icon gets Add's 24px box, so the labels
                    start on one line. */}
                <span className="tab-icon flex w-6 justify-center">{tab.icon}</span>
                {!collapsed && tab.label}
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Clipped, not hidden, so the bars stay sticky and a full-bleed ActionBar's
          100vw never scrolls the page sideways past a classic scrollbar. */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        <header
          ref={publishHeaderHeight}
          className="nav-surface pt-safe sticky top-0 z-30 border-b border-line lg:hidden"
        >
          <div className="flex h-14 items-center gap-2 px-5">
            <Link href="/" aria-label="Manifest home" className="press tap rounded-control">
              <Wordmark compact />
            </Link>

            <div className="ml-auto flex items-center gap-2">
              <TripSwitcher />
              <Link
                href="/more"
                aria-current={isActive(pathname, "/more") ? "page" : undefined}
                className={`press flex min-h-11 items-center gap-1 rounded-control px-3 text-footnote font-medium ${
                  isActive(pathname, "/more")
                    ? "bg-accent-soft text-accent-strong"
                    : "text-ink-soft"
                }`}
              >
                {MORE.icon}
                {MORE.label}
              </Link>
            </div>
          </div>
        </header>

        {/* Keyed on the route so each navigation replays the entrance. */}
        <main
          key={pathname}
          id="main"
          tabIndex={-1}
          // The skip link lands here; a ring round the whole screen would only get in the way.
          className="animate-page pb-safe mx-auto w-full max-w-3xl flex-1 px-5 pt-5 outline-none lg:max-w-4xl lg:px-10 lg:pt-10 lg:pb-16"
        >
          <SaveFailedNotice />
          {children}
        </main>

        <nav
          ref={publishTabBarHeight}
          aria-label="Main"
          className="nav-surface pb-bar fixed inset-x-0 bottom-0 z-30 border-t border-line lg:hidden"
        >
          <ul className="flex items-stretch justify-around">
            {TABS.map((tab) => {
              const active = isActive(pathname, tab.href);
              const isAdd = tab.href === "/add";

              return (
                <li key={tab.href} className="flex-1">
                  <Link
                    href={tab.href}
                    aria-current={active ? "page" : undefined}
                    className={`press relative flex min-h-11 flex-col items-center gap-1 px-1 pt-2 text-caption-2 ${
                      active ? "text-accent-strong" : "text-ink-soft"
                    }`}
                  >
                    {/*
                      The indicator scales in from the centre rather than
                      appearing, so moving between tabs reads as one mark
                      travelling instead of two marks blinking.
                    */}
                    <span
                      aria-hidden="true"
                      className={`absolute top-0 h-1 w-8 origin-center rounded-b-full bg-accent transition-[transform,opacity] duration-300 ease-[var(--ease-spring)] ${
                        active && !isAdd ? "scale-x-100 opacity-100" : "scale-x-0 opacity-0"
                      }`}
                    />
                    <span
                      // Same box for every tab, so the labels sit on one line.
                      // tab-icon is what the arrival keyframe hooks onto.
                      className={`tab-icon flex h-10 w-10 items-center justify-center ${
                        isAdd
                          ? "rounded-full bg-accent text-accent-ink"
                          : `rounded-control ${active ? "bg-accent-soft" : ""}`
                      }`}
                    >
                      {tab.icon}
                    </span>
                    {tab.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </div>
  );
}

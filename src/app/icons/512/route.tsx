import { appIcon } from "@/lib/app-icon";

export const runtime = "nodejs";
// Prerendered at build time: an icon never changes between requests.
export const dynamic = "force-static";

/** The large PWA icon, used for splash screens on Android. */
export function GET() {
  return appIcon(512, 338);
}

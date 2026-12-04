import { appIcon } from "@/lib/app-icon";

export const runtime = "nodejs";
// Prerendered at build time: an icon never changes between requests.
export const dynamic = "force-static";

/** PWA icon. Padded so the mark is not flush to the edge on Android. */
export function GET() {
  return appIcon(192, 127);
}

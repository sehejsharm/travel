import { appIcon } from "@/lib/app-icon";

export const runtime = "nodejs";
// Prerendered at build time: an icon never changes between requests.
export const dynamic = "force-static";

/** Store tile: 1024 square, fully opaque, no rounded corners — the stores add their own. */
export function GET() {
  return appIcon(1024, 635);
}

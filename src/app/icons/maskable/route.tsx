import { appIcon } from "@/lib/app-icon";
import { BRAND } from "@/lib/brand";

export const runtime = "nodejs";
// Prerendered at build time: an icon never changes between requests.
export const dynamic = "force-static";

/** Maskable (stub in ink on an accent plate, so the check is cut by the plate): the mark sits inside the 40% safe zone so no crop clips it, on a full bleed plate. */
export function GET() {
  return appIcon(512, 230, BRAND.accent, BRAND.ink);
}

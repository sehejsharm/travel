import { appIcon } from "@/lib/app-icon";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** iOS ignores SVG icons, so the home-screen icon is rendered to PNG. */
export default function AppleIcon() {
  return appIcon(size.width, 118);
}

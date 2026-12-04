import { ImageResponse } from "next/og";
import { BRAND, CHECK_PATH, STUB_PATH } from "@/lib/brand";

/**
 * The app icon as a PNG: the mark centred on a full bleed plate, with the
 * check stroked in the plate colour so it reads as cut out of the stub.
 * The routes only choose the sizes and colours, so the mark is drawn once.
 */
export function appIcon(
  size: number,
  markSize: number,
  background: string = BRAND.ink,
  fill: string = BRAND.accentLight,
) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background,
        }}
      >
        <svg width={markSize} height={markSize} viewBox="0 0 64 64">
          <path d={STUB_PATH} fill={fill} />
          <path
            d={CHECK_PATH}
            fill="none"
            stroke={background}
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    ),
    { width: size, height: size },
  );
}

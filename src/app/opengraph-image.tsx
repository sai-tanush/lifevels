import { ImageResponse } from "next/og";
import { SITE_TITLE } from "@/lib/site";

export const alt = SITE_TITLE;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const COLORS = {
  paper: "#FFFFFF",
  ink: "#37352F",
  muted: "#6B6A66",
  accent: "#2383E2",
  empty: "#F1F1EF",
};

const AREA = [
  "#9B9B98",
  "#A2775E",
  "#D9730D",
  "#DFAB01",
  "#0F7B6C",
  "#2383E2",
  "#6940A5",
  "#AD1A72",
  "#E03E3E",
];

function mix(i: number): number {
  let x = Math.imul(i + 1, 0x9e3779b1);
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

function dayColor(day: number): string {
  if (day === 0) return COLORS.accent;
  if (mix(day) > 0.48) return COLORS.empty;
  return AREA[Math.floor(mix(day + 7919) * AREA.length)] ?? COLORS.empty;
}

/** 365 squares as 53 week columns of 7, the last week holding the 365th day. */
function YearStrip() {
  return (
    <div style={{ display: "flex", gap: 4, alignItems: "flex-start" }}>
      {Array.from({ length: 53 }, (_, col) => {
        const count = col < 52 ? 7 : 1;
        return (
          <div key={col} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {Array.from({ length: count }, (_, row) => {
              const day = col * 7 + row;
              return (
                <div
                  key={day}
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: 2,
                    backgroundColor: dayColor(day),
                  }}
                />
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: COLORS.paper,
        color: COLORS.ink,
        padding: 64,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div
          style={{
            width: 40,
            height: 40,
            display: "flex",
            position: "relative",
          }}
        >
          <div
            style={{
              position: "absolute",
              left: 5,
              top: 25,
              width: 10,
              height: 10,
              backgroundColor: COLORS.accent,
            }}
          />
          <div
            style={{
              position: "absolute",
              left: 15,
              top: 15,
              width: 10,
              height: 10,
              backgroundColor: COLORS.accent,
            }}
          />
          <div
            style={{
              position: "absolute",
              left: 25,
              top: 5,
              width: 10,
              height: 10,
              backgroundColor: COLORS.accent,
            }}
          />
        </div>
        <div
          style={{
            fontSize: 34,
            fontWeight: 700,
            letterSpacing: "-0.03em",
            lineHeight: 1,
            color: COLORS.ink,
          }}
        >
          lifevels
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div
          style={{
            fontSize: 72,
            fontWeight: 700,
            lineHeight: 1.05,
            letterSpacing: "-0.03em",
            maxWidth: 960,
          }}
        >
          One year. Every day a level.
        </div>
        <div style={{ fontSize: 26, lineHeight: 1.4, color: COLORS.muted, maxWidth: 780 }}>
          Plan goals, habits, money and training in one calm place, and level up as you go.
        </div>
      </div>

      <YearStrip />
    </div>,
    size,
  );
}

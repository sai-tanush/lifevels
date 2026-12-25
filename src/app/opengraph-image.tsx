import { ImageResponse } from "next/og";
import { SITE_NAME, SITE_TITLE } from "@/lib/site";

export const alt = SITE_TITLE;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const COLORS = {
  bg: "#FFFFFF",
  text: "#37352F",
  muted: "#6B6A66",
  border: "#E9E9E7",
  accent: "#2383E2",
};

export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: COLORS.bg,
        color: COLORS.text,
        padding: "72px 80px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: 12,
            backgroundColor: COLORS.text,
            color: COLORS.bg,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 28,
            fontWeight: 700,
          }}
        >
          27
        </div>
        <div style={{ fontSize: 32, fontWeight: 600, letterSpacing: "-0.02em" }}>{SITE_NAME}</div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
        <div
          style={{
            fontSize: 64,
            fontWeight: 600,
            lineHeight: 1.12,
            letterSpacing: "-0.03em",
            maxWidth: 920,
          }}
        >
          Your year, planned to the rupee and the rep.
        </div>
        <div style={{ fontSize: 28, lineHeight: 1.4, color: COLORS.muted, maxWidth: 880 }}>
          Goals, habits, journal, money in rupees and a Hunter-style gym log in one private Life OS.
        </div>
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 16,
          paddingTop: 24,
          borderTop: `1px solid ${COLORS.border}`,
          fontSize: 22,
          color: COLORS.muted,
        }}
      >
        <span style={{ color: COLORS.accent }}>lifevels.cloud</span>
        <span>·</span>
        <span>laptop and phone</span>
        <span>·</span>
        <span>your own database</span>
      </div>
    </div>,
    size,
  );
}

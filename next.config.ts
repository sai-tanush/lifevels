import type { NextConfig } from "next";

const STT_CONNECT_ORIGINS = [
  "https://huggingface.co",
  "https://cdn-lfs.huggingface.co",
  "https://cdn-lfs-us-1.huggingface.co",
  "https://cdn-lfs-eu-1.huggingface.co",
  "https://us.aws.cdn.hf.co",
  "https://eu.aws.cdn.hf.co",
  "https://cas-bridge.xethub.hf.co",
  "https://transfer.xethub.hf.co",
  "https://cdn.jsdelivr.net",
];

function sttConnectOrigins(): string[] {
  const origins = new Set(STT_CONNECT_ORIGINS);
  const raw = process.env.NEXT_PUBLIC_STT_MODEL_HOST?.trim();
  if (raw) {
    try {
      const url = new URL(raw);
      if (url.protocol === "https:" || url.protocol === "http:") origins.add(url.origin);
    } catch {
      // Invalid values fall back to the default hosts.
    }
  }
  return [...origins];
}

function contentSecurityPolicy(): string {
  const dev = process.env.NODE_ENV !== "production";
  const port = process.env.PORT ?? "4120";
  const connect = ["'self'", "blob:", ...sttConnectOrigins()];
  if (dev) {
    connect.push(`ws://localhost:${port}`, `ws://127.0.0.1:${port}`);
  }
  const script = ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'", "blob:", "https://cdn.jsdelivr.net"];
  if (dev) script.push("'unsafe-eval'");
  return [
    "default-src 'self'",
    `script-src ${script.join(" ")}`,
    "worker-src 'self' blob:",
    `connect-src ${connect.join(" ")}`,
    "img-src 'self' data: blob:",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["better-sqlite3", "pdfjs-dist"],
  outputFileTracingIncludes: {
    "/**/*": [
      "./node_modules/better-sqlite3/**/*",
      "./src/server/email/templates/**/*",
    ],
  },
  outputFileTracingExcludes: {
    "*": [
      "node_modules/@img/**",
      "node_modules/typescript/**",
      "node_modules/sharp/**",
    ],
  },
  poweredByHeader: false,
  async headers() {
    const noStorePaths = [
      "/login",
      "/signup",
      "/verify-email",
      "/forgot-password",
      "/reset-password",
      "/settings/account",
    ];
    const noReferrerPaths = ["/verify-email", "/reset-password"];
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy() },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      ...noStorePaths.map((source) => ({
        source,
        headers: [
          { key: "Cache-Control", value: "no-store" },
          ...(noReferrerPaths.includes(source)
            ? [{ key: "Referrer-Policy", value: "no-referrer" }]
            : []),
        ],
      })),
    ];
  },
};

export default nextConfig;

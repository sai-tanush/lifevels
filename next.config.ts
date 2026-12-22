import type { NextConfig } from "next";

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
    return noStorePaths.map((source) => ({
      source,
      headers: [
        { key: "Cache-Control", value: "no-store" },
        ...(noReferrerPaths.includes(source)
          ? [{ key: "Referrer-Policy", value: "no-referrer" }]
          : []),
      ],
    }));
  },
};

export default nextConfig;

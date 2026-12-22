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
};

export default nextConfig;

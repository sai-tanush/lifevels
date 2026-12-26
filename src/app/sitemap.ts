import type { MetadataRoute } from "next";
import { isProductionSite, siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  if (!isProductionSite()) return [];
  const base = siteUrl();
  const lastModified = new Date();
  return [
    { url: `${base}/`, lastModified, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/privacy`, lastModified, changeFrequency: "monthly", priority: 0.4 },
    { url: `${base}/terms`, lastModified, changeFrequency: "monthly", priority: 0.4 },
  ];
}

import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { areas } from "@/server/db/schema";
import { AreasManager } from "../areas-manager";
import { SettingsFrame } from "../settings-frame";

export const metadata: Metadata = { title: "Areas" };

export default async function AreasSettingsPage() {
  const db = await getDb();
  const areaRows = await db
    .select({
      id: areas.id,
      name: areas.name,
      icon: areas.icon,
      color: areas.color,
      description: areas.description,
    })
    .from(areas)
    .orderBy(asc(areas.sortOrder), asc(areas.name));

  return (
    <SettingsFrame active="areas" title="Areas" description="Rename, recolor, or add areas.">
      <AreasManager areas={areaRows} />
    </SettingsFrame>
  );
}

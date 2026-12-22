import { NextResponse } from "next/server";
import {
  findStravaDuplicates,
  getStravaImportedWorkoutIds,
} from "@/server/integrations/strava";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const ids = Array.from(
    new Set(
      (url.searchParams.get("workoutIds") ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ).slice(0, 100);
  if (ids.length === 0) {
    return NextResponse.json({ imported: [], duplicateIds: [] });
  }
  try {
    const [imported, duplicates] = await Promise.all([
      getStravaImportedWorkoutIds(ids),
      findStravaDuplicates(),
    ]);
    const importedSet = new Set(imported);
    const duplicateIds = duplicates
      .map((duplicate) => duplicate.importedWorkoutId)
      .filter((id) => importedSet.has(id));
    return NextResponse.json({ imported, duplicateIds });
  } catch {
    return NextResponse.json({ imported: [], duplicateIds: [] });
  }
}

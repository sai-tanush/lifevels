import { NextResponse } from "next/server";
import { UnauthorizedError } from "@/server/db/context";
import { listBackups, runBackup } from "@/server/jobs/backups";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const backups = await listBackups();
  return NextResponse.json({ backups });
}

export async function POST() {
  try {
    const result = await runBackup();
    const backups = await listBackups();
    return NextResponse.json({
      ok: true,
      filename: result.filename,
      size: result.size,
      pruned: result.pruned,
      backups,
    });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: "Not signed in." }, { status: 401 });
    }
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

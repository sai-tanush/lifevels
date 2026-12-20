import fsp from "node:fs/promises";
import { NextResponse } from "next/server";
import { resolveBackupPath } from "@/server/jobs/backups";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ filename: string }> },
) {
  const { filename } = await params;
  const filePath = resolveBackupPath(filename);
  if (!filePath) {
    return NextResponse.json({ error: "Backup not found." }, { status: 404 });
  }
  try {
    const file = await fsp.readFile(filePath);
    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": "application/vnd.sqlite3",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(file.byteLength),
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Backup not found." }, { status: 404 });
  }
}

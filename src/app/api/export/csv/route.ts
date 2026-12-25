import { NextResponse } from "next/server";
import { UnauthorizedError } from "@/server/db/context";
import { exportCsvZip, exportStamp } from "@/server/jobs/export";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const zip = await exportCsvZip();
    const filename = `lifevels-csv-${exportStamp()}.zip`;
    return new Response(Buffer.from(zip), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: "Not signed in." }, { status: 401 });
    }
    throw error;
  }
}

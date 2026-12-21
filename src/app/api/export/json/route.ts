import { exportAllTables, exportStamp } from "@/server/jobs/export";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const data = await exportAllTables();
  const filename = `planvell-export-${exportStamp()}.json`;
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

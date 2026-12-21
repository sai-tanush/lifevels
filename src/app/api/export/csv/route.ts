import { exportCsvZip, exportStamp } from "@/server/jobs/export";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const zip = await exportCsvZip();
  const filename = `planvell-csv-${exportStamp()}.zip`;
  return new Response(Buffer.from(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

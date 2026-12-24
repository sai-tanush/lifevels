import { handleErrorBeacon } from "@/server/admin/errors/beacon";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleErrorBeacon(request);
}

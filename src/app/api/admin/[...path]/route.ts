import { requireAdminRoute } from "@/server/admin/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ADMIN_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

async function handleAdminRoute(request: Request): Promise<Response> {
  const blocked = await requireAdminRoute(request);
  if (blocked) return blocked;
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers: ADMIN_HEADERS });
}

export async function GET(request: Request) {
  return handleAdminRoute(request);
}

export async function POST(request: Request) {
  return handleAdminRoute(request);
}

export async function PUT(request: Request) {
  return handleAdminRoute(request);
}

export async function PATCH(request: Request) {
  return handleAdminRoute(request);
}

export async function DELETE(request: Request) {
  return handleAdminRoute(request);
}

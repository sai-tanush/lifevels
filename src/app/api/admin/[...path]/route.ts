import { requireAdminRoute } from "@/server/admin/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function notFound(request: Request): Promise<Response> {
  const blocked = await requireAdminRoute(request);
  if (blocked) return blocked;
  return new Response("Not found.", {
    status: 404,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(request: Request) {
  return notFound(request);
}

export async function POST(request: Request) {
  return notFound(request);
}

export async function PUT(request: Request) {
  return notFound(request);
}

export async function PATCH(request: Request) {
  return notFound(request);
}

export async function DELETE(request: Request) {
  return notFound(request);
}

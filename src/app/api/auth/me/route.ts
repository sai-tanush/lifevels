import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/system/current-user";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Not signed in." }, { status: 401 });
    }
    return NextResponse.json(user, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
}

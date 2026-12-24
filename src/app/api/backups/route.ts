import { NextResponse } from "next/server";
import { getAdminUser } from "@/server/admin/guard";
import { UnauthorizedError } from "@/server/db/context";
import { listBackups, runBackup } from "@/server/jobs/backups";
import { reserveAuthAttempt } from "@/server/system/auth-attempts";
import { getCurrentUser, type CurrentUser } from "@/server/system/current-user";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const BACKUP_THROTTLE_LIMIT = 1;
const BACKUP_THROTTLE_WINDOW_MS = 60_000;

type OwnerGuardResult = { admin: CurrentUser } | { response: Response };

async function currentUserOrNull(): Promise<CurrentUser | null> {
  try {
    return await getCurrentUser();
  } catch {
    return null;
  }
}

async function requireOwnerRoute(): Promise<OwnerGuardResult> {
  const admin = await getAdminUser();
  if (admin) return { admin };
  const user = await currentUserOrNull();
  if (!user) {
    return {
      response: NextResponse.json({ ok: false, error: "Not signed in." }, { status: 401 }),
    };
  }
  return {
    response: new Response("Not found.", {
      status: 404,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    }),
  };
}

export async function GET() {
  const owner = await requireOwnerRoute();
  if ("response" in owner) return owner.response;
  const backups = await listBackups();
  return NextResponse.json({ backups });
}

export async function POST() {
  const owner = await requireOwnerRoute();
  if ("response" in owner) return owner.response;
  const slot = reserveAuthAttempt(
    `backups:run:${owner.admin.id}`,
    BACKUP_THROTTLE_LIMIT,
    BACKUP_THROTTLE_WINDOW_MS,
  );
  if (!slot.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: "A backup ran in the last minute. Wait 60 seconds before trying again.",
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(Math.max(1, Math.ceil(slot.retryAfterMs / 1000))),
        },
      },
    );
  }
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
    slot.release();
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: "Not signed in." }, { status: 401 });
    }
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

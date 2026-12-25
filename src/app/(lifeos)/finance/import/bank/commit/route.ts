import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { commitImport, ImportError } from "@/server/services/ingest/import";
import { commitRequestSchema } from "@/server/services/ingest/schema";
import { LedgerError } from "@/lib/ledger";
import { friendlyValidationMessage } from "@/lib/validation-messages";

export const runtime = "nodejs";

const FINANCE_ROUTES = [
  "/finance",
  "/finance/accounts",
  "/finance/transactions",
  "/finance/spending",
  "/finance/budgets",
  "/finance/savings",
  "/finance/import",
  "/dashboard",
  "/analytics",
];

function revalidateFinance() {
  for (const route of FINANCE_ROUTES) revalidatePath(route);
  revalidatePath("/finance", "layout");
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Could not read the rows." }, { status: 400 });
  }
  const parsed = commitRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: friendlyValidationMessage(parsed.error, { fallback: "That preview is no longer valid. Read the file again." }),
      },
      { status: 400 },
    );
  }

  try {
    const result = await commitImport(parsed.data);
    revalidateFinance();
    return NextResponse.json({ ok: true, data: result });
  } catch (error) {
    if (error instanceof ImportError || error instanceof LedgerError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    }
    console.error("[bank-import] commit failed:", error instanceof Error ? error.message : error);
    return NextResponse.json(
      { ok: false, error: "Could not save the statement. Try again." },
      { status: 500 },
    );
  }
}

import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { importCasStatement } from "@/server/services/cas/import";
import { casStatementSchema } from "@/server/services/cas/statement-schema";

export const runtime = "nodejs";

const FINANCE_ROUTES = [
  "/finance",
  "/finance/accounts",
  "/finance/investments",
  "/finance/transactions",
  "/finance/import",
  "/dashboard",
  "/analytics",
];

function revalidateFinance() {
  for (const route of FINANCE_ROUTES) revalidatePath(route);
  revalidatePath("/finance/investments", "layout");
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Could not read the statement." }, { status: 400 });
  }

  const statement = (body as { statement?: unknown } | null)?.statement;
  const parsed = casStatementSchema.safeParse(statement);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "That preview is no longer valid. Read the PDF again." },
      { status: 400 },
    );
  }

  try {
    const result = await importCasStatement(parsed.data);
    revalidateFinance();
    return NextResponse.json({ ok: true, data: result });
  } catch (error) {
    console.error("[cas] import failed:", error instanceof Error ? error.message : error);
    return NextResponse.json(
      { ok: false, error: "Could not save the statement. Try again." },
      { status: 500 },
    );
  }
}

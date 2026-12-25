import { NextResponse } from "next/server";
import { extractPdfText, PdfExtractError } from "@/server/services/pdf/extract";
import { parseStatement } from "@/server/services/bank-statements/parse";
import { ImportError, previewImport } from "@/server/services/ingest/import";
import { previewRequestSchema } from "@/server/services/ingest/schema";
import { friendlyValidationMessage } from "@/lib/validation-messages";
import type { IngestedTxn } from "@/server/services/ingest/types";

export const runtime = "nodejs";

const MAX_PDF_BYTES = 10 * 1024 * 1024;

function errorResponse(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorResponse("Could not read the rows.");
    }
    const parsed = previewRequestSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(friendlyValidationMessage(parsed.error, { fallback: "Check the rows and try again." }));
    }
    try {
      const rows: IngestedTxn[] = parsed.data.rows.map((row) => ({
        date: row.date,
        amountPaise: row.amountPaise,
        type: row.type,
        narration: row.narration,
        reference: row.reference ?? undefined,
        accountHint: row.accountHint ?? undefined,
        balancePaise: row.balancePaise ?? undefined,
        reconciled: row.reconciled,
      }));
      const preview = await previewImport({ accountId: parsed.data.accountId, rows });
      return NextResponse.json({ ok: true, data: { preview } });
    } catch (error) {
      if (error instanceof ImportError) return errorResponse(error.message);
      console.error("[bank-import] preview failed:", error instanceof Error ? error.message : error);
      return errorResponse("Could not read those rows. Try again.", 500);
    }
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return errorResponse("Could not read the upload.");
  }

  const accountId = String(form.get("accountId") ?? "").trim();
  if (!accountId) return errorResponse("Choose an account first.");
  const file = form.get("file");
  const password = String(form.get("password") ?? "").slice(0, 200);
  const bankHint = String(form.get("bankHint") ?? "").trim() || undefined;

  if (!file || typeof file === "string") {
    return errorResponse("Choose a bank statement PDF first.");
  }
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (!isPdf) {
    return errorResponse("Choose a bank statement PDF (.pdf).");
  }
  if (file.size === 0) return errorResponse("That PDF is empty.");
  if (file.size > MAX_PDF_BYTES) {
    return errorResponse("PDF is larger than 10 MB. Download a smaller statement and try again.");
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const lines = await extractPdfText(buffer, password);
    if (lines.length === 0) {
      return errorResponse(
        "No text could be read from that PDF. If it is a scanned copy, download the statement PDF from your bank.",
      );
    }
    const statement = parseStatement(lines.join("\n"), bankHint);
    if (statement.rows.length === 0) {
      return errorResponse(
        "No transactions were found in that PDF. Check that it is a bank account statement.",
      );
    }
    const preview = await previewImport({
      accountId,
      rows: statement.rows,
      source: {
        bank: statement.bank,
        bankName: statement.bankName,
        from: statement.from,
        to: statement.to,
        openingPaise: statement.openingPaise ?? null,
        closingPaise: statement.closingPaise ?? null,
        unreadable: statement.unreadable,
      },
    });
    return NextResponse.json({ ok: true, data: { preview } });
  } catch (error) {
    if (error instanceof PdfExtractError) return errorResponse(error.message);
    if (error instanceof ImportError) return errorResponse(error.message);
    console.error("[bank-import] preview failed:", error instanceof Error ? error.message : error);
    return errorResponse("Could not read that statement. Try again.", 500);
  }
}

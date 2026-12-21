import { NextResponse } from "next/server";
import { previewCasStatement } from "@/server/services/cas/import";
import { extractPdfText, PdfExtractError } from "@/server/services/cas/extract-pdf";
import { parseCas } from "@/server/services/cas/parse";

export const runtime = "nodejs";

const MAX_PDF_BYTES = 10 * 1024 * 1024;

function errorResponse(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return errorResponse("Could not read the upload.");
  }

  const file = form.get("file");
  const password = String(form.get("password") ?? "").slice(0, 200);
  if (!file || typeof file === "string") {
    return errorResponse("Choose your CAS PDF first.");
  }
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (!isPdf) {
    return errorResponse("Choose the CAS PDF from CAMS or KFintech (.pdf).");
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
        "No text could be read from that PDF. If it is a scanned copy, download the CAS PDF again from CAMS or KFintech.",
      );
    }
    const statement = parseCas(lines.join("\n"));
    if (statement.schemes.length === 0) {
      return errorResponse(
        "No mutual fund schemes were found in that statement. Check that it is a detailed CAS PDF and not just a summary.",
      );
    }
    const preview = await previewCasStatement(statement);
    return NextResponse.json({ ok: true, data: { preview, statement } });
  } catch (error) {
    if (error instanceof PdfExtractError) return errorResponse(error.message);
    console.error("[cas] preview failed:", error instanceof Error ? error.message : error);
    return errorResponse("Could not read that statement. Try again.", 500);
  }
}

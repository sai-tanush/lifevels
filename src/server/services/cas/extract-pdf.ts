export type PdfExtractErrorKind = "password_missing" | "password_wrong" | "invalid";

export class PdfExtractError extends Error {
  readonly kind: PdfExtractErrorKind;

  constructor(kind: PdfExtractErrorKind, message: string) {
    super(message);
    this.name = "PdfExtractError";
    this.kind = kind;
  }
}

function mapPdfError(error: unknown): PdfExtractError {
  const name =
    error && typeof error === "object" && "name" in error ? String((error as { name: unknown }).name) : "";
  const message = error instanceof Error ? error.message : String(error ?? "");

  if (name === "PasswordException" || /password/i.test(message)) {
    if (/no password|password required/i.test(message)) {
      return new PdfExtractError(
        "password_missing",
        "This PDF needs a password. Enter the password chosen when you requested the CAS.",
      );
    }
    return new PdfExtractError(
      "password_wrong",
      "That password didn't open the PDF. Check the password from the CAS email.",
    );
  }
  if (name === "InvalidPDFException" || /invalid pdf/i.test(message)) {
    return new PdfExtractError(
      "invalid",
      "That file isn't a readable PDF. Download the CAS PDF again and retry.",
    );
  }
  return new PdfExtractError(
    "invalid",
    "Could not read that PDF. Download the CAS PDF again and retry.",
  );
}

/**
 * Extracts text lines from a PDF in memory. Never writes the file to disk and
 * never stores the password. Uses the pdfjs-dist legacy build for Node.
 */
export async function extractPdfText(
  buffer: Buffer | Uint8Array,
  password = "",
): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  let document;
  try {
    document = await pdfjs.getDocument({
      // Copy so pdfjs can transfer/detach its own view without touching the caller's bytes.
      data: new Uint8Array(buffer),
      password: password || undefined,
      verbosity: 0,
      isEvalSupported: false,
      disableFontFace: true,
      useSystemFonts: false,
    }).promise;
  } catch (error) {
    throw mapPdfError(error);
  }

  const lines: string[] = [];
  try {
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const items = content.items as Array<{
        str?: string;
        hasEOL?: boolean;
        transform?: number[];
      }>;

      let line = "";
      let currentY: number | null = null;
      const flush = () => {
        const cleaned = line.replace(/\s+/g, " ").trim();
        if (cleaned) lines.push(cleaned);
        line = "";
        currentY = null;
      };

      for (const item of items) {
        const text = typeof item.str === "string" ? item.str : "";
        const y = Array.isArray(item.transform) && item.transform.length >= 6 ? item.transform[5] : null;
        if (y != null && currentY != null && Math.abs(y - currentY) > 2) flush();
        if (y != null && currentY == null) currentY = y;
        if (text) {
          if (line && !line.endsWith(" ") && !text.startsWith(" ")) line += " ";
          line += text;
        }
        if (item.hasEOL) flush();
      }
      flush();
      page.cleanup();
    }
  } catch (error) {
    throw mapPdfError(error);
  } finally {
    try {
      await document.destroy();
    } catch {
      // best-effort cleanup
    }
  }
  return lines;
}

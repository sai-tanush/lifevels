export type PdfExtractErrorKind = "password_missing" | "password_wrong" | "invalid";

export type PdfExtractMessages = {
  passwordMissing?: string;
  passwordWrong?: string;
  invalid?: string;
  unreadable?: string;
};

const DEFAULT_MESSAGES = {
  passwordMissing: "This PDF needs a password. Enter the password and try again.",
  passwordWrong: "That password didn't open the PDF. Check the password and try again.",
  invalid: "That file isn't a readable PDF.",
  unreadable: "Could not read that PDF. Try again.",
};

export class PdfExtractError extends Error {
  readonly kind: PdfExtractErrorKind;

  constructor(kind: PdfExtractErrorKind, message: string) {
    super(message);
    this.name = "PdfExtractError";
    this.kind = kind;
  }
}

function mapPdfError(error: unknown, messages: Required<PdfExtractMessages>): PdfExtractError {
  const name =
    error && typeof error === "object" && "name" in error ? String((error as { name: unknown }).name) : "";
  const message = error instanceof Error ? error.message : String(error ?? "");

  if (name === "PasswordException" || /password/i.test(message)) {
    if (/no password|password required/i.test(message)) {
      return new PdfExtractError("password_missing", messages.passwordMissing);
    }
    return new PdfExtractError("password_wrong", messages.passwordWrong);
  }
  if (name === "InvalidPDFException" || /invalid pdf/i.test(message)) {
    return new PdfExtractError("invalid", messages.invalid);
  }
  return new PdfExtractError("invalid", messages.unreadable);
}

export async function extractPdfText(
  buffer: Buffer | Uint8Array,
  password = "",
  messages: PdfExtractMessages = {},
): Promise<string[]> {
  const copy = { ...DEFAULT_MESSAGES, ...messages };
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  let document;
  try {
    document = await pdfjs.getDocument({
      data: new Uint8Array(buffer),
      password: password || undefined,
      verbosity: 0,
      isEvalSupported: false,
      disableFontFace: true,
      useSystemFonts: false,
    }).promise;
  } catch (error) {
    throw mapPdfError(error, copy);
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
    throw mapPdfError(error, copy);
  } finally {
    try {
      await document.destroy();
    } catch {
    }
  }
  return lines;
}

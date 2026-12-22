import {
  extractPdfText as extractGenericPdfText,
  PdfExtractError,
  type PdfExtractErrorKind,
  type PdfExtractMessages,
} from "@/server/services/pdf/extract";

export { PdfExtractError };
export type { PdfExtractErrorKind };

const CAS_MESSAGES: PdfExtractMessages = {
  passwordMissing: "This PDF needs a password. Enter the password chosen when you requested the CAS.",
  passwordWrong: "That password didn't open the PDF. Check the password from the CAS email.",
  invalid: "That file isn't a readable PDF. Download the CAS PDF again and retry.",
  unreadable: "Could not read that PDF. Download the CAS PDF again and retry.",
};

export async function extractPdfText(
  buffer: Buffer | Uint8Array,
  password = "",
): Promise<string[]> {
  return extractGenericPdfText(buffer, password, CAS_MESSAGES);
}

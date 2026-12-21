import PDFDocument from "pdfkit";
import { describe, expect, it } from "vitest";
import { extractPdfText, PdfExtractError } from "./extract-pdf";
import { parseCas } from "./parse";

async function makeSyntheticPdf(lines: string[], password?: string): Promise<Buffer> {
  const options: PDFKit.PDFDocumentOptions = {
    size: [900, 1200],
    margin: 24,
    ...(password ? { userPassword: password, ownerPassword: `${password}-owner` } : {}),
  };
  const document = new PDFDocument(options);
  const chunks: Buffer[] = [];
  document.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
  const finished = new Promise<Buffer>((resolve, reject) => {
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });
  document.fontSize(9);
  for (const line of lines) document.text(line);
  document.end();
  return finished;
}

const SYNTHETIC_LINES = [
  "Bluebird Mutual Fund",
  "Consolidated Account Statement as on 31-Jan-2025",
  "Folio No: 90001234 / 57",
  "Bluebird Focused Equity Fund - Direct Plan - Growth",
  "ISIN: INF000A01001",
  "AMFI: 100101",
  "Date Transaction Amount (Rs.) Units Price (Rs.) Unit Balance",
  "05-Apr-2024 SIP Purchase 5,000.00 25.123 199.02 125.123",
  "Closing Unit Balance: 25.123",
  "NAV as on 31-Jan-2025: Rs. 245.6000",
  "Market Value: Rs. 6,170.21",
];

describe("extractPdfText", () => {
  it("extracts lines from a password-protected PDF without writing it to disk", async () => {
    const pdf = await makeSyntheticPdf(SYNTHETIC_LINES, "synthetic-pass");
    const lines = await extractPdfText(pdf, "synthetic-pass");
    expect(lines.join("\n")).toContain("SIP Purchase 5,000.00 25.123 199.02 125.123");
    expect(lines.join("\n")).toContain("ISIN: INF000A01001");

    const statement = parseCas(lines.join("\n"));
    expect(statement.statementDate).toBe("2025-01-31");
    expect(statement.schemes).toHaveLength(1);
    expect(statement.schemes[0]).toMatchObject({
      folio: "90001234/57",
      amc: "Bluebird Mutual Fund",
      isin: "INF000A01001",
      amfiCode: "100101",
      units: 25.123,
      nav: 245.6,
      valuePaise: 617_021,
    });
    expect(statement.schemes[0].transactions).toHaveLength(1);
    expect(statement.unreadableLines).toBe(0);
  });

  it("reports missing and wrong passwords as calm errors", async () => {
    const pdf = await makeSyntheticPdf(SYNTHETIC_LINES, "synthetic-pass");
    await expect(extractPdfText(pdf, "")).rejects.toMatchObject({
      name: "PdfExtractError",
      kind: "password_missing",
    });
    await expect(extractPdfText(pdf, "wrong-pass")).rejects.toMatchObject({
      name: "PdfExtractError",
      kind: "password_wrong",
    });
  });

  it("rejects files that are not PDFs", async () => {
    await expect(extractPdfText(Buffer.from("not a pdf"))).rejects.toBeInstanceOf(PdfExtractError);
  });

  it("reads an unencrypted PDF too", async () => {
    const pdf = await makeSyntheticPdf(SYNTHETIC_LINES);
    const lines = await extractPdfText(pdf);
    expect(lines.join("\n")).toContain("Bluebird Focused Equity Fund");
  });
});

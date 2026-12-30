import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb } from "pdf-lib";
import QRCode from "qrcode";
import type { RankedScore } from "@/server/tournaments";

export async function qrPng(url: string): Promise<Buffer> {
  return QRCode.toBuffer(url, { type: "png", width: 800, margin: 2, errorCorrectionLevel: "M" });
}

async function koreanFont(pdf: PDFDocument) {
  pdf.registerFontkit(fontkit);
  const bytes = await readFile(path.join(process.cwd(), "assets/fonts/NanumGothic-Regular.ttf"));
  return pdf.embedFont(bytes, { subset: true });
}

export async function qrPdf(url: string, storeName: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await koreanFont(pdf);
  const page = pdf.addPage([595, 842]);
  const image = await pdf.embedPng(await qrPng(url));
  page.drawText(storeName, { x: 48, y: 760, size: 20, font });
  page.drawText("매장 방문 체크인", { x: 48, y: 728, size: 16, font });
  page.drawImage(image, { x: 147, y: 380, width: 300, height: 300 });
  page.drawText("휴대폰 기본 카메라로 이 QR을 스캔하세요.", { x: 48, y: 340, size: 13, font });
  page.drawText("자율 체크인용입니다. 스캔만으로 현장 방문이 보증되지는 않습니다.", {
    x: 48,
    y: 316,
    size: 11,
    font,
    color: rgb(0.35, 0.28, 0.22),
  });
  page.drawText(url, { x: 48, y: 270, size: 8, font, maxWidth: 500 });
  return pdf.save();
}

export async function standingsPdf(title: string, rows: RankedScore[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await koreanFont(pdf);
  const page = pdf.addPage([595, 842]);
  page.drawText(title, { x: 48, y: 790, size: 18, font });
  page.drawText("순위  이름  점수", { x: 48, y: 754, size: 12, font });
  rows.forEach((row, index) => {
    page.drawText(`${row.rank}위  ${row.displayName}  ${row.score}`, { x: 48, y: 720 - index * 28, size: 13, font });
  });
  if (rows.length === 0) page.drawText("아직 입력된 결과가 없습니다.", { x: 48, y: 720, size: 13, font });
  return pdf.save();
}

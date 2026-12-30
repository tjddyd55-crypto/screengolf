import { htmlMessage } from "@/lib/html-message";
import { getAdminSession } from "@/server/auth/session";
import { qrUrlById } from "@/server/checkin";
import { qrPdf } from "@/server/exports";
import { getSettings } from "@/server/settings";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getAdminSession();
  if (!session) return htmlMessage("관리자만 다운로드할 수 있습니다.", 401);
  if ((await getSettings()).qrMode === "REALTIME") return htmlMessage("실시간 QR 모드에서는 고정 QR을 내려받을 수 없습니다.", 409);
  const { id } = await context.params;
  const url = await qrUrlById(id);
  if (!url) return htmlMessage("QR을 찾을 수 없습니다.", 404);
  const settings = await getSettings();
  const pdf = await qrPdf(url, settings.storeName);
  return new Response(Buffer.from(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="gaja-checkin-${id}.pdf"` },
  });
}

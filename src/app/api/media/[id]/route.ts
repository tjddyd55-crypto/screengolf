import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const asset = await prisma.imageAsset.findUnique({ where: { id } });
  if (!asset) return new Response("이미지를 찾을 수 없습니다.", { status: 404 });
  return new Response(Buffer.from(asset.data), {
    headers: { "Content-Type": asset.contentType, "Cache-Control": "private, max-age=3600" },
  });
}

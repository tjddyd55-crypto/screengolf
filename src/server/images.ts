import "server-only";
import { prisma } from "@/lib/prisma";
import { fail, ok, type Result } from "@/lib/result";

const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function saveImage(file: File | null): Promise<Result<string | null>> {
  if (!file || file.size === 0) return ok(null);
  if (!ALLOWED.has(file.type)) return fail("IMAGE", "이미지는 JPG, PNG, WEBP만 올릴 수 있습니다.");
  if (file.size > 1_000_000) return fail("IMAGE", "이미지는 1MB 이하만 올릴 수 있습니다.");
  const asset = await prisma.imageAsset.create({
    data: { contentType: file.type, data: Buffer.from(await file.arrayBuffer()) },
  });
  return ok(asset.id);
}

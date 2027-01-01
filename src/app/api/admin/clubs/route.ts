import { getAdminSession } from "@/server/auth/session";
import { adminCreateClub } from "@/server/admin-clubs";

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session?.admin) return Response.json({ error: "관리자 로그인이 필요합니다." }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "입력 형식을 확인해 주세요." }, { status: 400 }); }
  if (!body || typeof body !== "object") return Response.json({ error: "입력 형식을 확인해 주세요." }, { status: 400 });
  const data = body as Record<string, unknown>;
  if (typeof data.name !== "string" || typeof data.representativeName !== "string" || (data.description !== undefined && typeof data.description !== "string") || (data.contactInfo !== undefined && typeof data.contactInfo !== "string")) return Response.json({ error: "입력 형식을 확인해 주세요." }, { status: 400 });
  const result = await adminCreateClub({ adminId: session.admin.id, name: data.name, representativeName: data.representativeName, description: data.description as string | undefined, contactInfo: data.contactInfo as string | undefined });
  if (!result.ok) return Response.json({ error: result.message }, { status: result.code === "FORBIDDEN" ? 403 : result.code === "DUPLICATE" ? 409 : 400 });
  return Response.json(result.data, { status: 201 });
}

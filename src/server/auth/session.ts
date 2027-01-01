import "server-only";
import { cookies, headers } from "next/headers";
import { clientIpFromForwarded } from "@/lib/client-ip";
import { cookieSecure } from "@/lib/env";
import { randomToken, sha256 } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import { ADMIN_COOKIE, CLUB_COOKIE, MEMBER_COOKIE, PHONE_PROOF_COOKIE } from "@/server/auth/cookie-names";

export { ADMIN_COOKIE, CLUB_COOKIE, MEMBER_COOKIE, PHONE_PROOF_COOKIE };
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const PROOF_MS = 30 * 60 * 1000;

function cookieOptions(expires: Date) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: cookieSecure(),
    path: "/",
    expires,
  };
}

export async function clientMeta(): Promise<{ ip: string; userAgent: string }> {
  const headerList = await headers();
  const ip = clientIpFromForwarded(headerList.get("x-forwarded-for"), headerList.get("x-real-ip"));
  return { ip, userAgent: (headerList.get("user-agent") ?? "").slice(0, 300) };
}

async function openSession(input: { userId?: string; adminId?: string; ip: string; userAgent: string }, cookieName: string) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_MS);
  await prisma.session.create({
    data: {
      tokenHash: sha256(token),
      userId: input.userId,
      adminId: input.adminId,
      expiresAt,
      ip: input.ip,
      userAgent: input.userAgent,
    },
  });
  const jar = await cookies();
  jar.set(cookieName, token, cookieOptions(expiresAt));
}

export async function createMemberSession(userId: string, meta: { ip: string; userAgent: string }) {
  await prisma.user.updateMany({ where: { id: userId, phoneVerifiedAt: null }, data: { phoneVerifiedAt: new Date() } });
  const { linkPendingClubLeader } = await import("@/server/clubs");
  await linkPendingClubLeader(userId);
  await openSession({ userId, ip: meta.ip, userAgent: meta.userAgent }, MEMBER_COOKIE);
}

export async function createAdminSession(adminId: string, meta: { ip: string; userAgent: string }) {
  await openSession({ adminId, ip: meta.ip, userAgent: meta.userAgent }, ADMIN_COOKIE);
}

async function readSession(cookieName: string) {
  const jar = await cookies();
  const token = jar.get(cookieName)?.value;
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true, admin: true },
  });
  if (!session || session.expiresAt.getTime() <= Date.now()) return null;
  return session;
}

export async function getMemberSession() {
  const session = await readSession(MEMBER_COOKIE);
  if (!session?.user || session.user.status !== "ACTIVE" || session.user.deletionRequestedAt) return null;
  return session;
}

export async function getAdminSession() {
  const session = await readSession(ADMIN_COOKIE);
  if (!session?.admin || !session.admin.isActive) return null;
  return session;
}

export async function clearMemberSession() {
  const jar = await cookies();
  const token = jar.get(MEMBER_COOKIE)?.value;
  if (token) await prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
  jar.delete(MEMBER_COOKIE);
}

export async function clearAdminSession() {
  const jar = await cookies();
  const token = jar.get(ADMIN_COOKIE)?.value;
  if (token) await prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
  jar.delete(ADMIN_COOKIE);
}

export async function setPhoneProof(phone: string) {
  const expires = Date.now() + PROOF_MS;
  const payload = `${phone}.${expires}`;
  const { createHmac } = await import("node:crypto");
  const { requireAuthSecret } = await import("@/lib/env");
  const sig = createHmac("sha256", requireAuthSecret()).update(payload).digest("base64url");
  const jar = await cookies();
  jar.set(PHONE_PROOF_COOKIE, `${payload}.${sig}`, cookieOptions(new Date(expires)));
}

export async function readPhoneProof(): Promise<string | null> {
  const jar = await cookies();
  const raw = jar.get(PHONE_PROOF_COOKIE)?.value;
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length < 3) return null;
  const sig = parts.pop() as string;
  const payload = parts.join(".");
  const [phone, expRaw] = payload.split(".");
  const { createHmac, timingSafeEqual } = await import("node:crypto");
  const { requireAuthSecret } = await import("@/lib/env");
  const expected = createHmac("sha256", requireAuthSecret()).update(payload).digest("base64url");
  const left = Buffer.from(sig);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  if (Number(expRaw) < Date.now()) return null;
  return phone || null;
}

export async function clearPhoneProof() {
  const jar = await cookies();
  jar.delete(PHONE_PROOF_COOKIE);
}

export async function setCurrentClub(clubId: string) {
  const jar = await cookies();
  jar.set(CLUB_COOKIE, clubId, cookieOptions(new Date(Date.now() + SESSION_MS)));
}

export async function readCurrentClubId(): Promise<string | null> {
  const jar = await cookies();
  return jar.get(CLUB_COOKIE)?.value ?? null;
}

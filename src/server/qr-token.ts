import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { requireAuthSecret } from "@/lib/env";
import { DEFAULT_QR_TTL_SECONDS } from "@/lib/app-settings";

export type RealtimeQrPayload = {
  v: 1;
  storeId: string;
  exp: number;
  gen: number;
  n: string;
};

function sign(payload: string): string {
  return createHmac("sha256", requireAuthSecret()).update(`qr:${payload}`).digest("base64url");
}

export function issueRealtimeQrToken(input: { storeId: string; ttlSeconds?: number; generation: number; now?: Date }): {
  token: string;
  expiresAt: Date;
  ttlSeconds: number;
} {
  const ttlSeconds = input.ttlSeconds ?? DEFAULT_QR_TTL_SECONDS;
  const now = input.now ?? new Date();
  const exp = Math.floor(now.getTime() / 1000) + ttlSeconds;
  const payload: RealtimeQrPayload = {
    v: 1,
    storeId: input.storeId,
    exp,
    gen: input.generation,
    n: Math.random().toString(36).slice(2, 10),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return { token: `rt1.${encoded}.${sign(encoded)}`, expiresAt: new Date(exp * 1000), ttlSeconds };
}

export function readRealtimeQrToken(token: string): RealtimeQrPayload | null {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "rt1") return null;
  const encoded = parts[1] ?? "";
  const given = parts[2] ?? "";
  const expected = sign(encoded);
  const left = Buffer.from(given);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as RealtimeQrPayload;
    if (parsed.v !== 1 || typeof parsed.storeId !== "string" || typeof parsed.exp !== "number" || typeof parsed.gen !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isRealtimeQrToken(token: string): boolean {
  return token.startsWith("rt1.");
}

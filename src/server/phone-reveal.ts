import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { requireAuthSecret } from "@/lib/env";

export function phoneRevealValid(userId: string, cookieValue: string | undefined): boolean {
  if (!cookieValue) return false;
  const [expRaw, sig] = cookieValue.split(".");
  const exp = Number(expRaw);
  if (!sig || !Number.isFinite(exp) || exp < Date.now()) return false;
  const payload = `${userId}.${exp}`;
  const expected = createHmac("sha256", requireAuthSecret()).update(payload).digest("base64url");
  const left = Buffer.from(sig);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

import type { SmsPurpose } from "@prisma/client";

type EnvLike = Record<string, string | undefined>;

const GATEWAY_ALIASES = new Set(["gateway", "ec2-aligo", "ec2"]);
const DIRECT_ALIASES = new Set(["", "aligo", "aligo-direct", "direct-aligo"]);

function readBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value == null || value.trim() === "") return fallback;
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "y", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "n", "off"].includes(normalized)) return false;
  return fallback;
}

export function isSignupSmsEnabled(env: EnvLike = process.env): boolean {
  return readBoolean(env.SIGNUP_SMS_ENABLED, true);
}

export function isLoginSmsEnabled(env: EnvLike = process.env): boolean {
  return readBoolean(env.LOGIN_SMS_ENABLED, true);
}

export function isAuthSmsPurposeEnabled(purpose: SmsPurpose, env: EnvLike = process.env): boolean {
  if (purpose === "SIGNUP") return isSignupSmsEnabled(env);
  return isLoginSmsEnabled(env);
}

/** 회원 인증 기본 경로는 알리고 직접 발송이다. 게이트웨이는 AUTH_SMS_PROVIDER를 명시한 경우에만 쓴다. */
export function resolveAuthSmsTransport(env: EnvLike = process.env): "aligo" | "gateway" | "unsupported" {
  const raw = String(env.AUTH_SMS_PROVIDER ?? "").trim().toLowerCase().replace(/_/g, "-");
  if (DIRECT_ALIASES.has(raw)) return "aligo";
  if (GATEWAY_ALIASES.has(raw)) return "gateway";
  return "unsupported";
}

export function readGatewayConfig(env: EnvLike = process.env): { url: string; token: string; ready: boolean } {
  const url = String(env.AUTH_SMS_GATEWAY_URL ?? env.STORE_SMS_GATEWAY_URL ?? "")
    .trim()
    .replace(/\/$/, "");
  const token = String(env.AUTH_SMS_GATEWAY_TOKEN ?? env.STORE_SMS_GATEWAY_TOKEN ?? "").trim();
  return { url, token, ready: Boolean(url && token) };
}

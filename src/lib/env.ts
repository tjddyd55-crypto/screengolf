import { isDemoEnvironmentAllowed, isFailSafeAppEnv, isProductionAppEnv } from "@/lib/app-env";

export function requireAuthSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim() ?? "";
  if (secret.length < 16) {
    throw new Error("AUTH_SECRET가 설정되지 않았거나 너무 짧습니다.");
  }
  return secret;
}

export function appUrl(): string {
  return (process.env.APP_URL ?? "").trim().replace(/\/$/, "");
}

export function isProductionApp(): boolean {
  return isProductionAppEnv();
}

type EnvLike = Record<string, string | undefined>;

/** SMS_MODE=test 이고 APP_ENV가 staging/development/test일 때만 테스트 인증을 허용한다. */
export function isTestSmsMode(env: EnvLike = process.env): boolean {
  if (!isDemoEnvironmentAllowed(env)) return false;
  return (env.SMS_MODE ?? "").trim().toLowerCase() === "test";
}

export function fixedTestCode(env: EnvLike = process.env): string | null {
  if (!isTestSmsMode(env)) return null;
  const code = (env.SMS_TEST_CODE ?? "").trim();
  return /^\d{6}$/.test(code) ? code : null;
}

export function isPhoneVerificationRequired(env: EnvLike = process.env): boolean {
  if (isFailSafeAppEnv(env)) return true;
  return (env.SIGNUP_PHONE_VERIFICATION_REQUIRED ?? "true").trim().toLowerCase() !== "false";
}

export function cookieSecure(): boolean {
  return appUrl().startsWith("https://") || isProductionApp();
}

export function displayApiKey(env: EnvLike = process.env): string {
  return (env.DISPLAY_API_KEY ?? "").trim();
}

import "server-only";
import type { SmsPurpose } from "@prisma/client";
import { fixedTestCode, isTestSmsMode } from "@/lib/env";
import { hashCode, hashesEqual, sixDigitCode } from "@/lib/crypto";
import { normalizeKrMobile, validateKrMobileDigits } from "@/lib/phone";
import { prisma } from "@/lib/prisma";
import { fail, ok, type Result } from "@/lib/result";
import { dispatchAuthSms } from "@/server/sms/aligo";
import { AUTH_SMS_ERROR, userMessageForAuthSms } from "@/server/sms/errors";
import { isAuthSmsPurposeEnabled } from "@/server/sms/flags";

const GAP_MS = 60_000;
const HOUR_MS = 60 * 60_000;
const TEN_MIN_MS = 10 * 60_000;
const CODE_TTL_MS = 3 * 60_000;
const MAX_PER_HOUR = 5;
const MAX_PER_10_MIN = 3;
const MAX_ATTEMPTS = 5;
const VERIFY_LOCK_MS = 300_000;
const MAX_VERIFY_FAILS = 5;
const IP_PER_MINUTE = 5;
const IP_PER_HOUR = 20;

export async function requestVerificationCode(input: {
  phone: string;
  purpose: SmsPurpose;
  ip: string;
}): Promise<Result<{ phone: string; debugCode?: string }>> {
  const phone = normalizeKrMobile(input.phone);
  const phoneError = validateKrMobileDigits(phone);
  if (phoneError) return fail("INVALID_PHONE", phoneError);
  if (!isAuthSmsPurposeEnabled(input.purpose)) {
    return fail(AUTH_SMS_ERROR.featureDisabled, userMessageForAuthSms(AUTH_SMS_ERROR.featureDisabled));
  }

  const reserved = await reserveVerification(phone, input.purpose, input.ip);
  if (!reserved.ok) return reserved;

  const sent = await dispatchAuthSms({ phone, code: reserved.data.code, purpose: input.purpose });
  if (!sent.ok) {
    await markDeliveryFailed(reserved.data.id, sent.errorCode);
    return fail(sent.errorCode, sent.message);
  }
  if (sent.testMode && !isTestSmsMode()) {
    await markDeliveryFailed(reserved.data.id, AUTH_SMS_ERROR.testMode);
    console.error("[sms]", AUTH_SMS_ERROR.testMode, { purpose: input.purpose });
    return fail(AUTH_SMS_ERROR.testMode, userMessageForAuthSms(AUTH_SMS_ERROR.testMode));
  }

  await prisma.phoneVerification.update({
    where: { id: reserved.data.id },
    data: { deliveryStatus: "SENT", providerMessageId: sent.providerMessageId, failureCode: null },
  });
  return ok({ phone, debugCode: isTestSmsMode() ? reserved.data.code : undefined });
}

async function reserveVerification(
  phone: string,
  purpose: SmsPurpose,
  ip: string,
): Promise<Result<{ id: string; code: string }>> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${purpose}:${phone}`}))`;
    const ipLimit = await assertIpLimit(ip);
    if (!ipLimit.ok) return ipLimit;
    const sendLimit = await assertSendLimits(phone);
    if (!sendLimit.ok) return sendLimit;

    await tx.phoneVerification.updateMany({
      where: { phone, purpose, consumedAt: null, invalidatedAt: null },
      data: { invalidatedAt: new Date() },
    });

    const code = isTestSmsMode() ? (fixedTestCode() ?? sixDigitCode()) : sixDigitCode();
    const row = await tx.phoneVerification.create({
      data: {
        phone,
        purpose,
        codeHash: hashCode(code),
        expiresAt: new Date(Date.now() + CODE_TTL_MS),
        requestIp: ip,
        deliveryStatus: "PENDING",
      },
    });
    return ok({ id: row.id, code });
  });
}

async function markDeliveryFailed(id: string, errorCode: string): Promise<void> {
  await prisma.phoneVerification.update({
    where: { id },
    data: { deliveryStatus: "FAILED", invalidatedAt: new Date(), failureCode: errorCode },
  });
}

export async function verifyPhoneCode(input: {
  phone: string;
  purpose: SmsPurpose;
  code: string;
  ip: string;
}): Promise<Result<{ phone: string }>> {
  const phone = normalizeKrMobile(input.phone);
  const phoneError = validateKrMobileDigits(phone);
  if (phoneError) return fail("INVALID_PHONE", phoneError);
  const locked = await assertNotLocked(phone, input.ip);
  if (!locked.ok) return locked;
  if (!/^\d{6}$/.test(input.code.trim())) return fail("INVALID_CODE", "인증번호 6자리를 입력해 주세요.");

  const latest = await prisma.phoneVerification.findFirst({
    where: { phone, purpose: input.purpose, consumedAt: null, invalidatedAt: null, deliveryStatus: "SENT" },
    orderBy: { createdAt: "desc" },
  });
  if (!latest) {
    await recordVerifyFailure(phone, input.ip);
    return fail("CODE_INVALID", "인증번호가 올바르지 않거나 만료되었습니다.");
  }
  if (latest.expiresAt.getTime() <= Date.now()) {
    return fail("CODE_EXPIRED", "인증번호가 만료되었습니다. 다시 요청해 주세요.");
  }
  if (latest.attempts >= MAX_ATTEMPTS) {
    return fail("TOO_MANY_ATTEMPTS", "인증 시도 횟수를 초과했습니다. 인증번호를 다시 요청해 주세요.");
  }
  if (!hashesEqual(latest.codeHash, hashCode(input.code.trim()))) {
    return rejectAttempt(latest.id, latest.attempts, phone, input.ip);
  }

  const consumed = await prisma.phoneVerification.updateMany({
    where: { id: latest.id, consumedAt: null, invalidatedAt: null },
    data: { consumedAt: new Date() },
  });
  if (consumed.count !== 1) return fail("CODE_INVALID", "인증번호가 올바르지 않거나 만료되었습니다.");
  await clearVerifyFailures(phone, input.ip);
  return ok({ phone });
}

async function rejectAttempt(id: string, attempts: number, phone: string, ip: string): Promise<Result<never>> {
  const nextAttempts = attempts + 1;
  await prisma.phoneVerification.update({
    where: { id },
    data: { attempts: nextAttempts, invalidatedAt: nextAttempts >= MAX_ATTEMPTS ? new Date() : null },
  });
  await recordVerifyFailure(phone, ip);
  if (nextAttempts >= MAX_ATTEMPTS) {
    return fail("TOO_MANY_ATTEMPTS", "인증 시도 횟수를 초과했습니다. 인증번호를 다시 요청해 주세요.");
  }
  return fail("CODE_MISMATCH", "인증번호가 일치하지 않습니다.");
}

async function assertSendLimits(phone: string): Promise<Result<true>> {
  const now = Date.now();
  const recent = await prisma.phoneVerification.findMany({
    where: { phone, createdAt: { gt: new Date(now - HOUR_MS) } },
    select: { createdAt: true, deliveryStatus: true },
    orderBy: { createdAt: "desc" },
  });
  const latest = recent[0];
  if (latest && now - latest.createdAt.getTime() < GAP_MS) {
    const retryAfterSec = Math.ceil((GAP_MS - (now - latest.createdAt.getTime())) / 1000);
    return fail("SMS_GAP", "인증번호는 1분 간격으로 다시 요청할 수 있습니다.", retryAfterSec);
  }
  if (recent.length >= MAX_PER_HOUR) {
    return fail("SMS_HOUR", "인증번호 요청 횟수가 너무 많습니다. 잠시 후 다시 시도해 주세요.", 3600);
  }
  const sentInTen = recent.filter((row) => row.deliveryStatus === "SENT" && now - row.createdAt.getTime() < TEN_MIN_MS);
  if (sentInTen.length >= MAX_PER_10_MIN) {
    return fail("SMS_BURST", "요청이 너무 많습니다.", 600);
  }
  return ok(true);
}

async function assertIpLimit(ip: string): Promise<Result<true>> {
  const now = Date.now();
  const rows = await prisma.phoneVerification.findMany({
    where: { requestIp: ip, createdAt: { gt: new Date(now - HOUR_MS) } },
    select: { createdAt: true },
  });
  const minuteCount = rows.filter((row) => now - row.createdAt.getTime() < 60_000).length;
  if (minuteCount >= IP_PER_MINUTE) return fail("IP_MINUTE", "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.", 60);
  if (rows.length >= IP_PER_HOUR) return fail("IP_HOUR", "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.", 3600);
  return ok(true);
}

async function assertNotLocked(phone: string, ip: string): Promise<Result<true>> {
  const guard = await prisma.verificationGuard.findUnique({ where: { phone_ip: { phone, ip } } });
  if (!guard?.lockedUntil || guard.lockedUntil.getTime() <= Date.now()) return ok(true);
  const retryAfterSec = Math.max(1, Math.ceil((guard.lockedUntil.getTime() - Date.now()) / 1000));
  return fail("VERIFY_LOCKED", "인증 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.", retryAfterSec);
}

async function recordVerifyFailure(phone: string, ip: string): Promise<void> {
  const current = await prisma.verificationGuard.findUnique({ where: { phone_ip: { phone, ip } } });
  if (current?.lockedUntil && current.lockedUntil.getTime() > Date.now()) return;
  const nextCount = (current?.failCount ?? 0) + 1;
  const locked = nextCount >= MAX_VERIFY_FAILS;
  const data = {
    failCount: locked ? 0 : nextCount,
    lockedUntil: locked ? new Date(Date.now() + VERIFY_LOCK_MS) : null,
  };
  await prisma.verificationGuard.upsert({
    where: { phone_ip: { phone, ip } },
    create: { phone, ip, ...data },
    update: data,
  });
}

async function clearVerifyFailures(phone: string, ip: string): Promise<void> {
  await prisma.verificationGuard.deleteMany({ where: { phone, ip } });
}

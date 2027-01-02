import { maskPhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";
import { isTestSmsMode } from "@/lib/env";
import { isAligoTestModeOn, resolveAligoCredentials } from "@/server/sms/aligo";
import { adminLabelForAuthSms } from "@/server/sms/errors";
import {
  isLoginSmsEnabled,
  isSignupSmsEnabled,
  readGatewayConfig,
  resolveAuthSmsTransport,
} from "@/server/sms/flags";

export async function getAuthSmsAdminStatus() {
  const credentials = resolveAligoCredentials();
  const transport = resolveAuthSmsTransport();
  const gateway = readGatewayConfig();
  const recent = await prisma.phoneVerification.findMany({
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      id: true,
      phone: true,
      purpose: true,
      deliveryStatus: true,
      failureCode: true,
      createdAt: true,
    },
  });

  return {
    aligoConnected: credentials.ready,
    apiKeyConfigured: credentials.apiKeyConfigured,
    userIdConfigured: credentials.userIdConfigured,
    senderConfigured: credentials.senderConfigured,
    usedStoreFallback: credentials.usedStoreFallback,
    transport,
    gatewayConfigured: gateway.ready,
    aligoTestMode: isAligoTestModeOn(),
    localTestMode: isTestSmsMode(),
    signupSmsEnabled: isSignupSmsEnabled(),
    loginSmsEnabled: isLoginSmsEnabled(),
    storeDryRunIgnored: true,
    storeEnabledIgnored: true,
    recent: recent.map((row) => ({
      id: row.id,
      phoneMasked: maskPhone(row.phone),
      purpose: row.purpose,
      deliveryStatus: row.deliveryStatus,
      failureCode: row.failureCode,
      failureLabel: row.deliveryStatus === "SENT" ? adminLabelForAuthSms("send_ok") : adminLabelForAuthSms(row.failureCode),
      createdAt: row.createdAt.toISOString(),
    })),
  };
}

import "server-only";
import { prisma } from "@/lib/prisma";
import { defaultSettings, SETTINGS_KEY, QR_TTL_MAX_SECONDS, QR_TTL_MIN_SECONDS, type AppSettings } from "@/lib/app-settings";

export { defaultSettings, SETTINGS_KEY, type AppSettings };

function asSettings(value: unknown): AppSettings {
  const source = value && typeof value === "object" ? (value as Partial<AppSettings>) : {};
  const merged = { ...defaultSettings, ...source, storeId: defaultSettings.storeId };
  merged.qrMode = merged.qrMode === "REALTIME" ? "REALTIME" : "LEGACY";
  merged.qrTtlSeconds = Math.max(QR_TTL_MIN_SECONDS, Math.min(QR_TTL_MAX_SECONDS, Math.round(Number(merged.qrTtlSeconds) || defaultSettings.qrTtlSeconds)));
  merged.qrGeneration = Math.max(1, Math.round(Number(merged.qrGeneration) || 1));
  merged.storeNetworkCheckEnabled = Boolean(merged.storeNetworkCheckEnabled);
  merged.displayAdminUrl = String(merged.displayAdminUrl ?? "").trim();
  return merged;
}

export async function getSettings(): Promise<AppSettings> {
  const row = await prisma.appSetting.findUnique({ where: { key: SETTINGS_KEY } });
  if (!row) return ensureDefaultSettings();
  return asSettings(row.value);
}

export async function ensureDefaultSettings(): Promise<AppSettings> {
  const existing = await prisma.appSetting.findUnique({ where: { key: SETTINGS_KEY } });
  const merged = asSettings(existing?.value);
  await prisma.appSetting.upsert({
    where: { key: SETTINGS_KEY },
    create: { key: SETTINGS_KEY, value: merged },
    update: { value: merged },
  });
  return merged;
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getSettings();
  const next = asSettings({ ...current, ...patch, storeId: defaultSettings.storeId });
  next.dailyBenefitLimit = next.dailyBenefitLimit > 0 ? 1 : 0;
  next.minClubMembers = Math.max(1, Math.min(100, Math.round(next.minClubMembers)));
  await prisma.appSetting.upsert({
    where: { key: SETTINGS_KEY },
    create: { key: SETTINGS_KEY, value: next },
    update: { value: next },
  });
  return next;
}

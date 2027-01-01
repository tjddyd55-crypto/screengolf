import "server-only";
import { getSettings } from "@/server/settings";

export type StorePresenceInput = {
  ip: string;
  userAgent: string;
};

/**
 * Future store-network check hook. Disabled by default.
 * GPS and store Wi-Fi are never required unless an administrator later enables this flag
 * and a concrete verifier is wired in.
 */
export async function verifyStorePresence(input: StorePresenceInput): Promise<{ ok: true } | { ok: false; reason: string }> {
  const settings = await getSettings();
  if (!settings.storeNetworkCheckEnabled) return { ok: true };
  void input;
  return { ok: true };
}

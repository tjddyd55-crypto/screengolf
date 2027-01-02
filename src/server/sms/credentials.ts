type EnvLike = Record<string, string | undefined>;

export type AligoCredentials = {
  userId: string;
  apiKey: string;
  sender: string;
  ready: boolean;
  userIdConfigured: boolean;
  apiKeyConfigured: boolean;
  senderConfigured: boolean;
  usedStoreFallback: boolean;
};

function firstPresent(primary: string | undefined, fallback: string | undefined): { value: string; fallback: boolean } {
  const preferred = String(primary ?? "").trim();
  if (preferred) return { value: preferred, fallback: false };
  const secondary = String(fallback ?? "").trim();
  return { value: secondary, fallback: Boolean(secondary) };
}

export function resolveAligoCredentials(env: EnvLike = process.env): AligoCredentials {
  const userId = firstPresent(env.ALIGO_USER_ID, env.STORE_SMS_ALIGO_USER_ID);
  const apiKey = firstPresent(env.ALIGO_API_KEY, env.STORE_SMS_ALIGO_API_KEY);
  const senderRaw = firstPresent(env.ALIGO_SENDER, env.STORE_SMS_SENDER);
  const sender = senderRaw.value.replace(/\D/g, "");
  return {
    userId: userId.value,
    apiKey: apiKey.value,
    sender,
    ready: Boolean(userId.value && apiKey.value && sender),
    userIdConfigured: Boolean(userId.value),
    apiKeyConfigured: Boolean(apiKey.value),
    senderConfigured: Boolean(sender),
    usedStoreFallback: userId.fallback || apiKey.fallback || senderRaw.fallback,
  };
}

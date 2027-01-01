const ALLOWED = new Set(["staging", "development", "test"]);

/** 시작 시 데모 시드를 돌릴지 결정한다. 값은 로그에 남기지 않는다. */
export function startupDemoSeedAllowed(env) {
  if (String(env.RUN_DEMO_SEED ?? "").trim() !== "1") return false;
  const appEnv = String(env.APP_ENV ?? "").trim().toLowerCase();
  return ALLOWED.has(appEnv);
}

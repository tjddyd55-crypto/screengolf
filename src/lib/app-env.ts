const ALLOWED_DEMO_ENVS = new Set(["staging", "development", "test"]);
const KNOWN_ENVS = new Set(["production", "staging", "development", "test"]);

type EnvLike = Record<string, string | undefined>;

export function readAppEnv(env: EnvLike = process.env): string {
  return (env.APP_ENV ?? "").trim().toLowerCase();
}

export function isKnownAppEnv(env: EnvLike = process.env): boolean {
  return KNOWN_ENVS.has(readAppEnv(env));
}

/** Missing or unknown APP_ENV is treated as unsafe, same as production for demo/test shortcuts. */
export function isFailSafeAppEnv(env: EnvLike = process.env): boolean {
  const value = readAppEnv(env);
  return value === "" || !KNOWN_ENVS.has(value) || value === "production";
}

export function isProductionAppEnv(env: EnvLike = process.env): boolean {
  return readAppEnv(env) === "production";
}

/** Demo seed, demo admin sync, and test SMS codes are allowed only in explicit non-production environments. */
export function isDemoEnvironmentAllowed(env: EnvLike = process.env): boolean {
  return ALLOWED_DEMO_ENVS.has(readAppEnv(env));
}

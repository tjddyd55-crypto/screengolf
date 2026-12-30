import { describe, expect, it } from "vitest";
import { startupDemoSeedAllowed } from "../scripts/demo-seed-policy.mjs";

describe("시작 시 데모 시드", () => {
  it("RUN_DEMO_SEED=1 이고 비운영 APP_ENV일 때만 허용한다", () => {
    expect(startupDemoSeedAllowed({ RUN_DEMO_SEED: "1", APP_ENV: "staging" })).toBe(true);
    expect(startupDemoSeedAllowed({ RUN_DEMO_SEED: "1", APP_ENV: " development " })).toBe(true);
  });

  it("운영, 빈 APP_ENV, 플래그 없음에서는 허용하지 않는다", () => {
    expect(startupDemoSeedAllowed({ RUN_DEMO_SEED: "1", APP_ENV: "production" })).toBe(false);
    expect(startupDemoSeedAllowed({ RUN_DEMO_SEED: "1", APP_ENV: " Production " })).toBe(false);
    expect(startupDemoSeedAllowed({ RUN_DEMO_SEED: "1", APP_ENV: "" })).toBe(false);
    expect(startupDemoSeedAllowed({ RUN_DEMO_SEED: "1" })).toBe(false);
    expect(startupDemoSeedAllowed({ RUN_DEMO_SEED: "true", APP_ENV: "staging" })).toBe(false);
    expect(startupDemoSeedAllowed({ APP_ENV: "staging" })).toBe(false);
    expect(startupDemoSeedAllowed({ RUN_DEMO_SEED: "1", APP_ENV: "foo" })).toBe(false);
    expect(startupDemoSeedAllowed({ RUN_DEMO_SEED: "1", APP_ENV: "test" })).toBe(true);
  });
});

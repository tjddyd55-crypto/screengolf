import { describe, expect, it } from "vitest"
import { nextRetryDelayMs } from "../offline-store"

describe("display offline retry", () => {
  it("backs off with a ceiling and never uses a zero delay", () => {
    expect(nextRetryDelayMs(0)).toBe(2000)
    expect(nextRetryDelayMs(1)).toBe(4000)
    expect(nextRetryDelayMs(8)).toBe(60000)
    expect(nextRetryDelayMs(20)).toBe(60000)
  })
})

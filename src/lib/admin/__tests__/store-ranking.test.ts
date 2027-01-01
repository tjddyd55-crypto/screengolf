import { afterEach, expect, it, vi } from "vitest"
import axios from "axios"
import { dynamic, GET } from "@/app/api/store-ranking/route"

vi.mock("axios", () => ({ default: { get: vi.fn() } }))
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }))
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks() })

it("skips external ranking at build time and when disabled", async () => {
  expect(dynamic).toBe("force-dynamic")
  vi.stubEnv("DISABLE_STORE_RANKING_FETCH", "1")
  expect(await (await GET()).json()).toEqual({ success: false, data: [] })
  expect(axios.get).not.toHaveBeenCalled()
})

it("reads the ranking on demand with a bounded timeout", async () => {
  vi.stubEnv("APP_ENV", "staging")
  vi.stubEnv("DISABLE_STORE_RANKING_FETCH", "0")
  vi.mocked(axios.get).mockResolvedValue({ data: "{} && " + JSON.stringify({
    shopUserRankingList: [{ rownum: 1, nickName: " Player ", sg_handicap: 2 }]
  }) })
  expect(await (await GET()).json()).toMatchObject({ success: true, data: [{ rank: 1, name: "Player" }] })
  expect(axios.get).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ timeout: 8000 }))
})

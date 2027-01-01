import { afterEach, describe, expect, it } from "vitest"
import { NextRequest } from "next/server"
import { middleware } from "@/middleware"
import {
  isAdminApiPath,
  isProtectedAdminPath,
  isPublicAdminPath,
} from "@/lib/admin/access"
import {
  createSessionToken,
  isAdminAuthConfigured,
  verifyAdminPassword,
  verifySessionToken,
} from "@/lib/admin/session-token"

const ORIGINAL_PASSWORD = process.env.ADMIN_PASSWORD
const ORIGINAL_SECRET = process.env.ADMIN_SESSION_SECRET

function restoreEnv() {
  if (ORIGINAL_PASSWORD === undefined) delete process.env.ADMIN_PASSWORD
  else process.env.ADMIN_PASSWORD = ORIGINAL_PASSWORD

  if (ORIGINAL_SECRET === undefined) delete process.env.ADMIN_SESSION_SECRET
  else process.env.ADMIN_SESSION_SECRET = ORIGINAL_SECRET
}

afterEach(() => {
  restoreEnv()
})

describe("admin auth configuration", () => {
  it("fails closed when either env var is missing", () => {
    delete process.env.ADMIN_PASSWORD
    delete process.env.ADMIN_SESSION_SECRET
    expect(isAdminAuthConfigured()).toBe(false)

    process.env.ADMIN_PASSWORD = "store-admin"
    delete process.env.ADMIN_SESSION_SECRET
    expect(isAdminAuthConfigured()).toBe(false)
  })

  it("accepts the configured password and rejects a different one", async () => {
    process.env.ADMIN_PASSWORD = "store-admin"
    process.env.ADMIN_SESSION_SECRET = "session-secret-value"

    await expect(verifyAdminPassword("store-admin")).resolves.toBe(true)
    await expect(verifyAdminPassword("store-admin-wrong")).resolves.toBe(false)
    await expect(verifyAdminPassword("short")).resolves.toBe(false)
  })

  it("signs and verifies a session only with the session secret", async () => {
    process.env.ADMIN_PASSWORD = "store-admin"
    process.env.ADMIN_SESSION_SECRET = "session-secret-value"

    const token = await createSessionToken()
    await expect(verifySessionToken(token)).resolves.toBe(true)

    process.env.ADMIN_SESSION_SECRET = "another-secret-value"
    await expect(verifySessionToken(token)).resolves.toBe(false)
  })
})

describe("admin path protection", () => {
  it("protects admin pages and APIs while leaving login public", () => {
    expect(isProtectedAdminPath("/admin")).toBe(true)
    expect(isProtectedAdminPath("/admin/members")).toBe(true)
    expect(isProtectedAdminPath("/api/admin/members")).toBe(true)
    expect(isPublicAdminPath("/admin/login")).toBe(true)
    expect(isProtectedAdminPath("/admin/login")).toBe(false)
    expect(isAdminApiPath("/api/admin/auth/login")).toBe(true)
    expect(isProtectedAdminPath("/api/admin/auth/login")).toBe(false)
  })

  it("does not protect display, ranking, or cron paths", () => {
    const publicPaths = [
      "/store/monthly-ranking-display",
      "/store/monthly-ranking-display-2",
      "/api/display-state",
      "/api/display-state/display-2",
      "/api/monthly-ranking/current-month",
      "/api/monthly-ranking/last-month",
      "/api/store-ranking",
      "/api/display-assets/file/1",
      "/api/club-display/qr",
      "/api/club-display/ranking",
      "/api/club-display/rewards",
      "/api/club-display/events",
      "/api/club-display/heartbeat",
      "/api/club-display/enroll/start",
      "/api/club-display/enroll/claim",
      "/api/cron/store-sms/dispatch",
    ]

    for (const path of publicPaths) {
      expect(isProtectedAdminPath(path)).toBe(false)
    }
  })
})

describe("admin middleware", () => {
  it("redirects unauthenticated admin pages to login", async () => {
    process.env.ADMIN_PASSWORD = "store-admin"
    process.env.ADMIN_SESSION_SECRET = "session-secret-value"

    const response = await middleware(
      new NextRequest("http://localhost/admin/members"),
    )
    expect(response.status).toBe(307)
    expect(response.headers.get("location")).toBe("http://localhost/admin/login")
  })

  it("returns 401 for unauthenticated admin APIs", async () => {
    process.env.ADMIN_PASSWORD = "store-admin"
    process.env.ADMIN_SESSION_SECRET = "session-secret-value"

    const response = await middleware(
      new NextRequest("http://localhost/api/admin/members"),
    )
    expect(response.status).toBe(401)
  })

  it("fails closed when auth env vars are missing", async () => {
    delete process.env.ADMIN_PASSWORD
    delete process.env.ADMIN_SESSION_SECRET

    const page = await middleware(new NextRequest("http://localhost/admin"))
    expect(page.status).toBe(307)

    const api = await middleware(
      new NextRequest("http://localhost/api/admin/members"),
    )
    expect(api.status).toBe(401)
  })

  it("allows a valid session cookie through", async () => {
    process.env.ADMIN_PASSWORD = "store-admin"
    process.env.ADMIN_SESSION_SECRET = "session-secret-value"
    const token = await createSessionToken()

    const response = await middleware(
      new NextRequest("http://localhost/admin", {
        headers: { cookie: `admin_session=${token}` },
      }),
    )
    expect(response.status).toBe(200)
  })
})

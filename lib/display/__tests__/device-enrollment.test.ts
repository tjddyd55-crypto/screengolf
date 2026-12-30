import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"

const tempDirs: string[] = []
let closeDbForTests: (() => void) | null = null

async function loadApi() {
  if (closeDbForTests) {
    closeDbForTests()
    closeDbForTests = null
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gaja-enroll-"))
  tempDirs.push(dir)
  vi.resetModules()
  process.env.STORE_DB_PATH = path.join(dir, "store.db")
  process.env.DATA_DIR = dir
  process.env.CLUB_API_USE_MOCK = "1"
  process.env.ADMIN_PASSWORD = "test-admin-password"

  const sqlite = await import("@/lib/db/sqlite")
  const enrollment = await import("@/lib/db/display-enrollment")
  const qrRoute = await import("@/app/api/club-display/qr/route")
  closeDbForTests = sqlite.closeDbForTests
  sqlite.getDb()
  return { ...enrollment, qrRoute }
}

describe("display device enrollment", () => {
  afterEach(() => {
    if (closeDbForTests) {
      closeDbForTests()
      closeDbForTests = null
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()
      if (dir) fs.rmSync(dir, { recursive: true, force: true })
    }
    vi.resetModules()
    delete process.env.STORE_DB_PATH
    delete process.env.DATA_DIR
    delete process.env.CLUB_API_USE_MOCK
    delete process.env.ADMIN_PASSWORD
  })

  it("rejects QR without an approved device cookie", async () => {
    const api = await loadApi()
    const res = await api.qrRoute.GET(new Request("http://localhost/api/club-display/qr"))
    const json = (await res.json()) as { data?: { token?: string; checkinUrl?: string } }
    expect(res.status).toBe(401)
    expect(json.data?.token).toBeUndefined()
    expect(JSON.stringify(json)).not.toContain("checkinUrl")
    expect(JSON.stringify(json)).not.toContain("token")
  })

  it("issues a credential only after approval and blocks reuse", async () => {
    const api = await loadApi()
    const started = api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "test-start",
    })
    expect(() =>
      api.claimApprovedCredential({
        deviceId: started.device.id,
        pairingCode: started.pairingCode,
      }),
    ).not.toThrow()

    const pending = api.claimApprovedCredential({
      deviceId: started.device.id,
      pairingCode: started.pairingCode,
    })
    expect(pending.pending).toBe(true)

    api.approveEnrolledDevice(started.device.id)
    const claimed = api.claimApprovedCredential({
      deviceId: started.device.id,
      pairingCode: started.pairingCode,
    })
    expect(claimed.credential.length).toBeGreaterThan(32)

    const authed = api.authenticateDeviceCredential(claimed.credential)
    expect(authed?.status).toBe("approved")

    expect(() =>
      api.claimApprovedCredential({
        deviceId: started.device.id,
        pairingCode: started.pairingCode,
      }),
    ).toThrow(/PAIRING_USED|PAIRING_INVALID/)
  })

  it("expires pairing codes and locks after repeated failures", async () => {
    const api = await loadApi()
    const started = api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "test-expire",
    })
    api.expirePairingForTests(started.device.id)
    expect(() =>
      api.claimApprovedCredential({
        deviceId: started.device.id,
        pairingCode: started.pairingCode,
      }),
    ).toThrow(/PAIRING_INVALID/)

    const second = api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "test-lock",
    })
    for (let i = 0; i < 4; i += 1) {
      expect(() =>
        api.claimApprovedCredential({
          deviceId: second.device.id,
          pairingCode: "WRONGCOD",
        }),
      ).toThrow(/PAIRING_INVALID/)
    }
    expect(() =>
      api.claimApprovedCredential({
        deviceId: second.device.id,
        pairingCode: "WRONGCOD",
      }),
    ).toThrow(/PAIRING_LOCKED/)
  })

  it("revokes QR access immediately", async () => {
    const api = await loadApi()
    const started = api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "test-revoke",
    })
    api.approveEnrolledDevice(started.device.id)
    const claimed = api.claimApprovedCredential({
      deviceId: started.device.id,
      pairingCode: started.pairingCode,
    })
    api.revokeEnrolledDevice(started.device.id)
    expect(api.authenticateDeviceCredential(claimed.credential)).toBeNull()

    const res = await api.qrRoute.GET(
      new Request("http://localhost/api/club-display/qr", {
        headers: { cookie: `display_device=${claimed.credential}` },
      }),
    )
    expect(res.status).toBe(401)
  })

  it("renews an approved credential on successful auth", async () => {
    const api = await loadApi()
    const started = api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "test-renew",
    })
    api.approveEnrolledDevice(started.device.id)
    const claimed = api.claimApprovedCredential({
      deviceId: started.device.id,
      pairingCode: started.pairingCode,
    })
    const first = api.getEnrollmentPublic(started.device.id)
    const renewed = api.authenticateDeviceCredential(claimed.credential)
    expect(renewed?.id).toBe(first?.id)
    expect(api.authenticateDeviceCredential(claimed.credential)?.status).toBe(
      "approved",
    )
  })
})

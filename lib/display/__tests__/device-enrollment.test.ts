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

    api.approveDeviceByPairingCode({
      pairingCode: started.pairingCode,
      unitCode: "display-1",
    })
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
    api.approveDeviceByPairingCode({
      pairingCode: started.pairingCode,
      unitCode: "display-1",
    })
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
    api.approveDeviceByPairingCode({
      pairingCode: started.pairingCode,
      unitCode: "display-1",
    })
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

  it("rejects approval when the pairing code is wrong", async () => {
    const api = await loadApi()
    const started = api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "test-wrong-code",
      clientKey: "ip-a",
    })
    expect(() =>
      api.approveDeviceByPairingCode({
        pairingCode: "WRONGCOD",
        unitCode: "display-1",
      }),
    ).toThrow(/일치하지 않습니다/)
    expect(api.getEnrollmentPublic(started.device.id)?.status).toBe("pending")
  })

  it("approves only the pending device that matches the pairing code", async () => {
    const api = await loadApi()
    const storePc = api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "test-store",
      clientKey: "ip-store",
      clientHint: "Chrome · Windows",
    })
    const outsider = api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "test-outsider",
      clientKey: "ip-outsider",
      clientHint: "Firefox · Linux",
    })

    const approved = api.approveDeviceByPairingCode({
      pairingCode: storePc.pairingCode,
      unitCode: "display-1",
      label: "입구 display-1",
    })
    expect(approved.id).toBe(storePc.device.id)
    expect(approved.status).toBe("approved")
    expect(api.getEnrollmentPublic(outsider.device.id)?.status).toBe("pending")
    expect(api.listEnrolledDevices().some((device) => device.client_hint === "Chrome · Windows")).toBe(true)
  })

  it("rejects an expired pairing code", async () => {
    const api = await loadApi()
    const started = api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "test-expired-approve",
      clientKey: "ip-expired",
    })
    api.expirePairingForTests(started.device.id)
    expect(() =>
      api.approveDeviceByPairingCode({
        pairingCode: started.pairingCode,
        unitCode: "display-1",
      }),
    ).toThrow(/만료/)
    expect(api.getEnrollmentPublic(started.device.id)).toBeNull()
  })

  it("caps pending enrollments per unit and client", async () => {
    const api = await loadApi()
    api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "cap-1",
      clientKey: "ip-cap",
    })
    api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "cap-2",
      clientKey: "ip-cap",
    })
    expect(() =>
      api.startDeviceEnrollment({
        unitCode: "display-1",
        rateKey: "cap-3",
        clientKey: "ip-cap",
      }),
    ).toThrow(/PENDING_CAP/)

    api.startDeviceEnrollment({
      unitCode: "display-2",
      rateKey: "cap-unit-1",
      clientKey: "ip-b",
    })
    api.startDeviceEnrollment({
      unitCode: "display-2",
      rateKey: "cap-unit-2",
      clientKey: "ip-c",
    })
    api.startDeviceEnrollment({
      unitCode: "display-2",
      rateKey: "cap-unit-3",
      clientKey: "ip-d",
    })
    api.startDeviceEnrollment({
      unitCode: "display-2",
      rateKey: "cap-unit-4",
      clientKey: "ip-e",
    })
    api.startDeviceEnrollment({
      unitCode: "display-2",
      rateKey: "cap-unit-5",
      clientKey: "ip-f",
    })
    expect(() =>
      api.startDeviceEnrollment({
        unitCode: "display-2",
        rateKey: "cap-unit-6",
        clientKey: "ip-g",
      }),
    ).toThrow(/PENDING_CAP/)
  })

  it("hides expired pending requests from the admin list", async () => {
    const api = await loadApi()
    const started = api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "test-hide-expired",
      clientKey: "ip-hide",
    })
    api.expirePairingForTests(started.device.id)
    expect(api.listEnrolledDevices().find((device) => device.id === started.device.id)).toBeUndefined()
  })

  it("reenroll revokes the old credential and requires a new code", async () => {
    const api = await loadApi()
    const started = api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "test-reenroll",
      clientKey: "ip-reenroll",
    })
    api.approveDeviceByPairingCode({
      pairingCode: started.pairingCode,
      unitCode: "display-1",
    })
    const claimed = api.claimApprovedCredential({
      deviceId: started.device.id,
      pairingCode: started.pairingCode,
    })
    const reenrolled = api.reenrollDevice(started.device.id)
    expect(reenrolled.status).toBe("revoked")
    expect(api.authenticateDeviceCredential(claimed.credential)).toBeNull()
    expect(() =>
      api.approveDeviceByPairingCode({
        pairingCode: started.pairingCode,
        unitCode: "display-1",
      }),
    ).toThrow(/일치하지 않습니다/)
  })

  it("lets enrollment resume after pending requests are deleted", async () => {
    const api = await loadApi()
    const first = api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "delete-1",
      clientKey: "ip-delete",
    })
    api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "delete-2",
      clientKey: "ip-delete",
    })
    expect(() =>
      api.startDeviceEnrollment({
        unitCode: "display-1",
        rateKey: "delete-3",
        clientKey: "ip-delete",
      }),
    ).toThrow(/PENDING_CAP/)

    api.deletePendingEnrollment(first.device.id)
    const resumed = api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "delete-4",
      clientKey: "ip-delete",
    })
    expect(resumed.device.status).toBe("pending")
    expect(
      api.listEnrollmentAudit(10).some(
        (row) =>
          (row as { action: string }).action === "pending_delete" &&
          (row as { device_id: string | null }).device_id === first.device.id,
      ),
    ).toBe(true)
  })

  it("deletes every pending request and records an audit row", async () => {
    const api = await loadApi()
    api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "purge-1",
      clientKey: "ip-purge-a",
    })
    api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "purge-2",
      clientKey: "ip-purge-b",
    })
    expect(api.deleteAllPendingEnrollments()).toBe(2)
    expect(
      api.listEnrolledDevices().filter((device) => device.status === "pending"),
    ).toHaveLength(0)
    expect(
      api.listEnrollmentAudit(10).some(
        (row) => (row as { action: string }).action === "pending_delete_all",
      ),
    ).toBe(true)

    const resumed = api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "purge-3",
      clientKey: "ip-purge-c",
    })
    expect(resumed.pairingCode).toHaveLength(8)
  })

  it("claims the credential automatically after approval without a second code entry", async () => {
    const api = await loadApi()
    const started = api.startDeviceEnrollment({
      unitCode: "display-1",
      rateKey: "auto-claim",
      clientKey: "ip-auto",
    })
    const waiting = api.claimApprovedCredential({
      deviceId: started.device.id,
      pairingCode: started.pairingCode,
    })
    expect(waiting.pending).toBe(true)

    api.approveDeviceByPairingCode({
      pairingCode: started.pairingCode,
      unitCode: "display-1",
    })
    const claimed = api.claimApprovedCredential({
      deviceId: started.device.id,
      pairingCode: started.pairingCode,
    })
    expect(claimed.pending).toBeUndefined()
    expect(api.authenticateDeviceCredential(claimed.credential)?.id).toBe(
      started.device.id,
    )
  })
})

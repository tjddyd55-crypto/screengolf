import type { ClubHeartbeatPayload } from "./types"

const FORBIDDEN_HEARTBEAT_KEYS = [
  "credential",
  "credentialHash",
  "credential_hash",
  "secret",
  "token",
  "cookie",
  "password",
  "apiKey",
  "api_key",
]

export function buildClubHeartbeatPayload(input: {
  deviceId: string
  label: string
  unit: string
  screen: string
  mode: string
  lastDataAt: string | null
  clientVersion: string
}): ClubHeartbeatPayload {
  return {
    deviceId: input.deviceId,
    label: input.label.trim() || "입구 PC",
    unit: input.unit.trim() || "display-1",
    screen: input.screen,
    mode: input.mode,
    lastDataAt: input.lastDataAt,
    clientVersion: input.clientVersion,
  }
}

export function heartbeatPayloadContainsSecret(
  payload: ClubHeartbeatPayload,
): boolean {
  const serialized = JSON.stringify(payload)
  return FORBIDDEN_HEARTBEAT_KEYS.some((key) =>
    new RegExp(`"${key}"\\s*:`).test(serialized),
  )
}

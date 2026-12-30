import http from "node:http"
import { URL } from "node:url"

const PORT = Number(process.env.CLUB_API_MOCK_PORT || 4010)
const API_KEY = process.env.CLUB_API_KEY || "local-mock-key"

function kstIso(now = new Date()) {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000)
    .toISOString()
    .replace("Z", "+09:00")
}

function send(res, status, body) {
  const json = JSON.stringify(body)
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  })
  res.end(json)
}

function authorized(req) {
  const header = req.headers.authorization || ""
  return header === `Bearer ${API_KEY}`
}

function qrPayload() {
  const now = new Date()
  const expires = new Date(now.getTime() + 60_000)
  return {
    token: `mock-${Math.floor(now.getTime() / 60000)}`,
    checkinUrl: `https://example.invalid/checkin?t=${Math.floor(now.getTime() / 1000)}`,
    expiresAt: expires.toISOString(),
    ttlSeconds: 60,
    rotateAt: expires.toISOString(),
    serverTime: kstIso(now),
    generatedAt: kstIso(now),
  }
}

const server = http.createServer((req, res) => {
  if (!authorized(req)) {
    send(res, 401, { error: "unauthorized" })
    return
  }

  const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`)
  const now = kstIso()

  if (req.method === "GET" && url.pathname === "/api/display/v1/qr") {
    send(res, 200, qrPayload())
    return
  }

  if (req.method === "GET" && url.pathname === "/api/display/v1/club-ranking") {
    send(res, 200, {
      month: "2026-12",
      tieRule: "체크인 횟수 내림차순, 동률이면 달성률, 그다음 동호회명",
      updatedAt: now,
      serverTime: now,
      generatedAt: now,
      clubs: [
        {
          rank: 1,
          clubKey: "club_alpha",
          name: "일산골프사랑",
          checkins: 87,
          target: 100,
          rate: 87,
          remaining: 13,
          nextReward: "무료 이용권 3장",
          achievedRewards: ["골프공 1세트"],
          badge: "달성 임박",
        },
      ],
    })
    return
  }

  if (req.method === "GET" && url.pathname === "/api/display/v1/club-rewards") {
    send(res, 200, {
      month: "2026-12",
      serverTime: now,
      generatedAt: now,
      events: [
        {
          eventKey: "monthly-checkin",
          title: "이달의 동호회 체크인 상품",
          tiers: [{ target: 30, rewardName: "골프공 1세트", quantity: 1 }],
        },
      ],
      achievedClubs: [],
    })
    return
  }

  if (req.method === "GET" && url.pathname === "/api/display/v1/events") {
    send(res, 200, {
      cursor: "1000",
      events: [],
      serverTime: now,
      generatedAt: now,
    })
    return
  }

  if (req.method === "POST" && url.pathname === "/api/display/v1/heartbeat") {
    send(res, 200, {
      ok: true,
      commands: [],
      serverTime: now,
      generatedAt: now,
    })
    return
  }

  send(res, 404, { error: "not found" })
})

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[club-api-mock] http://127.0.0.1:${PORT}`)
})

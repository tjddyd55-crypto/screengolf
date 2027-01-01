const CACHE_NAME = "gaja-store-display-v1"
const DISPLAY_PATH = /^\/store\/(monthly-ranking-display|monthly-ranking-display-2|ranking-display|display\/)/
const STATIC_PATH = /^\/(_next\/static\/|images\/|favicon|store-display-sw\.js)/
const RANKING_API = /^\/api\/(monthly-ranking\/|display-state|store-ranking)/
const NEVER_CACHE = /^\/(api\/admin\/|api\/club-display\/qr|api\/display\/v1\/|admin\/|checkin|login|join)/

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter((key) => key.startsWith("gaja-store-display-") && key !== CACHE_NAME).map((key) => caches.delete(key)))
    await self.clients.claim()
  })())
})

function isDisplayNavigation(request) {
  if (request.mode !== "navigate") return false
  const url = new URL(request.url)
  return url.origin === self.location.origin && DISPLAY_PATH.test(url.pathname)
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin) return
  if (NEVER_CACHE.test(url.pathname)) return
  if (event.request.method !== "GET") return

  if (
    isDisplayNavigation(event.request) ||
    DISPLAY_PATH.test(url.pathname) ||
    STATIC_PATH.test(url.pathname) ||
    RANKING_API.test(url.pathname)
  ) {
    event.respondWith(networkFirst(event.request))
  }
})

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME)
  try {
    const response = await fetch(request)
    if (response.ok) cache.put(request, response.clone())
    return response
  } catch (error) {
    const cached = await cache.match(request)
    if (cached) return cached
    if (request.mode === "navigate") {
      return new Response(
        '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>일산 가자 24시 스크린 골프</title><body style="margin:0;background:#0b1220;color:#e2e8f0;font-family:sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center"><main><h1>일산 가자 24시 스크린 골프</h1><p>전광판 서버에 연결할 수 없습니다.</p><p>저장된 정상 화면이 없어 순위를 표시하지 못했습니다.</p><p>연결이 복구되면 자동으로 다시 시도합니다.</p></main></body></html>',
        { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
      )
    }
    throw error
  }
}

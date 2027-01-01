// Never cache authenticated content or QR tokens.
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url)
  if (event.request.mode !== "navigate" || url.origin !== self.location.origin ||
      !/^\/(dashboard|login|join|history|mypage)(\/|$)/.test(url.pathname)) return
  event.respondWith(fetch(event.request).catch(() => new Response(
    '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>일산 가자 24시 스크린 골프</title><h1>일산 가자 24시 스크린 골프</h1><p>인터넷 연결을 확인한 후 새로고침해 주세요.</p></html>',
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
  )))
})

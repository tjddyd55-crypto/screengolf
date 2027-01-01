# Display integration API v1

Source of truth: this repository (`ilsan-gaja24-screen-golf`). Consumer: `screengolf` server only. The browser never receives `DISPLAY_API_KEY`.

## Auth

- Header: `Authorization: Bearer <DISPLAY_API_KEY>`
- Optional: `X-Display-Device: <deviceId>`
- Constant-time compare. Mismatch → 401. Missing env key → 503.
- Rate limit: 240 requests / 10 seconds / IP. Two entrance displays poll QR, ranking, rewards, events, and heartbeat together, so the previous 40/10s limit blocked live screens.
- All responses JSON, `Cache-Control: no-store`, plus `serverTime` (KST offset) and `generatedAt`.

No personal data: no member names, phones, member ids. Club names appear only when `displayPublic=true`. `clubKey` is the opaque `Club.displayKey`, not the database id.

## Endpoints

### GET `/api/display/v1/qr?storeId=default`

```json
{ "token": "...", "checkinUrl": "https://.../checkin?t=...", "expiresAt": "...", "ttlSeconds": 60, "rotateAt": "...", "serverTime": "...", "generatedAt": "...", "storeId": "default" }
```

HMAC-signed short-lived token. Default TTL 60s, admin-configurable 30–300s. Consumer must stop showing the QR after `expiresAt` without a fresh token.

The live token is minted only by this server-to-server endpoint. Admin QR pages do not render or download the current realtime token. A captured token is refused after `expiresAt` or after the admin rotates `qrGeneration`.

Optional request HMAC (`X-Display-Timestamp` + `X-Display-Signature`) is not enabled. It needs the same header contract on the screengolf server, and that consumer change is not coordinated yet. Until then, a leaked `DISPLAY_API_KEY` can still call this endpoint. Device enrollment on B is the control that keeps an unenrolled browser from seeing the QR.

### GET `/api/display/v1/club-ranking?month=YYYY-MM`

```json
{ "month": "2026-12", "clubs": [{ "rank": 1, "clubKey": "...", "name": "...", "checkins": 87, "target": 100, "rate": 87, "remaining": 13, "nextReward": "...", "achievedRewards": ["..."], "badge": "달성" }], "tieRule": "...", "updatedAt": "...", "serverTime": "...", "generatedAt": "..." }
```

Tie rule: same check-in count shares rank; next rank is skipped.

### GET `/api/display/v1/club-rewards?month=YYYY-MM`

```json
{ "month": "2026-12", "events": [{ "eventKey": "...", "title": "...", "tiers": [{ "target": 30, "rewardName": "...", "quantity": 1 }] }], "achievedClubs": [{ "clubKey": "...", "name": "...", "tierTarget": 30, "rewardName": "..." }], "serverTime": "...", "generatedAt": "..." }
```

### GET `/api/display/v1/events?after=<cursor>`

```json
{ "cursor": 12, "events": [{ "id": 12, "type": "checkin", "clubKey": "...", "clubName": "...", "monthCheckins": 87, "remainingToNext": 13, "rewardName": "...", "tierTarget": 100, "occurredAt": "..." }], "serverTime": "...", "generatedAt": "..." }
```

`id` is monotonic. Poll with the last cursor. Refresh must not replay events already consumed.

### POST `/api/display/v1/heartbeat`

Request: `{ "deviceId", "screen", "mode", "lastDataAt", "clientVersion", "ackedCommandIds"?, "label"?, "unit"? }`

- `deviceId`: enrolled device credential id. Admin UI shows this only as secondary text.
- `label` (optional): human device name from B enrollment, e.g. `입구 PC`.
- `unit` (optional): display unit code, e.g. `display-1`. If omitted and `screen` is `display-N`, A treats `screen` as the unit.
- If `label` is missing, A derives `N번 모니터(display-N)` from the unit. Admin rename on A is stored separately and is not overwritten by later heartbeats.

Response: `{ "ok": true, "commands": [{ "id", "type": "refresh" | "rotate_qr" }], "serverTime", "generatedAt" }`

Device online/offline is based on last contact only. Monitor power is never inferred.

## Unchanged field names

`token`, `checkinUrl`, `expiresAt`, `ttlSeconds`, `rotateAt`, `clubKey`, `checkins`, `remainingToNext`, `rotate_qr` stay as in the initial contract.

## Isolation

Display API failures do not change member check-in, login, or benefit flows. Check-in publishes display events in a best-effort `catch`.

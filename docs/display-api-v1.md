# Display integration API contract v1 (consumed by screengolf)

원본 계약은 회원관리 저장소가 소유한다. B는 아래 형태로 소비한다.

Auth: `Authorization: Bearer <CLUB_API_KEY>`
Optional: `X-Display-Device`

1. `GET /api/display/v1/qr?storeId=default`
2. `GET /api/display/v1/club-ranking?month=YYYY-MM`
3. `GET /api/display/v1/club-rewards?month=YYYY-MM`
4. `GET /api/display/v1/events?after=<cursor>`
5. `POST /api/display/v1/heartbeat`

개인정보(회원 이름, 전화번호, 회원 ID)는 전달되면 안 된다.
B는 타임아웃 3-5초, 재시도, 캐시 폴백, `갱신 지연` 표시를 적용한다.

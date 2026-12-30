# 동호회 전광판 통합 (프로젝트 B)

이 문서는 screengolf(전광판)가 회원관리 시스템 API 계약 v1을 어떻게 소비하는지 정리한다.

## 역할

- 회원, 동호회, 체크인, 월별 실적, 상품의 원본은 회원관리 시스템이다.
- screengolf는 전광판 송출과 화면 관리만 담당한다.
- 브라우저는 `CLUB_API_KEY`를 보지 않는다. B 서버가 `/api/club-display/*`로 프록시한다.

## 소비하는 계약

A 서버 (`CLUB_API_BASE_URL`):

- `GET /api/display/v1/qr?storeId=default`
- `GET /api/display/v1/club-ranking?month=YYYY-MM`
- `GET /api/display/v1/club-rewards?month=YYYY-MM`
- `GET /api/display/v1/events?after=<cursor>`
- `POST /api/display/v1/heartbeat`

인증: `Authorization: Bearer <CLUB_API_KEY>`
선택 헤더: `X-Display-Device`

B 공개 프록시:

- `GET /api/club-display/qr`
- `GET /api/club-display/ranking`
- `GET /api/club-display/rewards`
- `GET /api/club-display/events?unit=display-1`
- `POST /api/club-display/events` (커서 저장)
- `POST /api/club-display/heartbeat`

## B의 가정 (A 구현 전)

- A 스테이징에는 아직 display v1이 없을 수 있다. 로컬/테스트는 `CLUB_API_USE_MOCK=1` 또는 `tools/club-api-mock/server.mjs`를 사용한다.
- QR 기본 TTL은 60초로 가정하고, 실제 값은 A 응답의 `expiresAt`/`ttlSeconds`를 따른다.
- 동률 규칙은 A의 `tieRule`을 표시하고, B는 체크인 횟수 → 달성률 → 동호회명 순으로 한 번 더 정렬한다.
- 이벤트 id는 단조 증가 문자열/숫자로 가정한다.
- heartbeat의 원격 명령은 B가 자체 저장한다. A heartbeat는 상태 전달용으로만 호출하며 실패해도 전광판은 유지한다.
- A로 보내는 heartbeat에는 `label`(등록 기기 이름)과 `unit`(예: display-1)을 넣는다. 기기 인증값이나 비밀키는 넣지 않는다.
- 개인정보 필드가 오면 B가 제거하거나 응답을 차단한다.

## 기존 화면과의 분리

- `ranking`은 기존 월간 골프 랭킹이다.
- `club_ranking`은 동호회 체크인 순위이다.
- 입구 PC는 기존 주소만 연다.
  - display-1: `/store/monthly-ranking-display`
  - display-2: `/store/monthly-ranking-display-2`
- 관리자가 `club_qr` Scene을 display-1에 적용하면 같은 display-1 주소에 QR이 나온다.
- 실시간 QR과 `/api/club-display/qr`는 관리자가 승인한 입구 PC만 받을 수 있다.
- 미등록 브라우저는 QR 대신 일회용 등록 코드를 보여 준다.
- 관리자는 `/admin/display-devices`에서 입구 PC 코드를 입력해야만 승인할 수 있다.
- 대기 요청은 10분 후 만료되고, 화면·IP별 개수와 요청 횟수가 제한된다.
- 대기 상한에 걸리면 입구 화면이 안내 문구를 보여 주고 자동으로 다시 시도한다.
- 관리자는 대기 요청을 개별 삭제하거나 모두 삭제할 수 있다.
- 승인 후 쿠키 발급은 등록을 시작한 같은 브라우저가 자동으로 받는다. 등록은 입구 PC의 실제 키오스크 브라우저 프로필에서 해야 한다.
- `club_ranking`과 `club_rewards`는 개인정보가 없어 공개 송출을 유지한다.
- 하트비트와 원격 명령은 승인된 기기 쿠키로만 동작한다.
- `CLUB_API_KEY`는 기기 쿠키와 완전히 분리되며 브라우저에 내려가지 않는다.
- 관리자가 display-2 자동 순환을 켜면 같은 display-2 주소에서 순환한다.
- 새 전광판 URL을 매장 PC가 열 필요는 없다.
- 마이그레이션은 CHECK 제약 확장과 신규 테이블 추가만 수행하며, 현재 송출 Scene은 바꾸지 않는다.
- `display_scenes`와 `display_settings`는 CHECK 제약 때문에 테이블을 다시 만들지만, 기존 행을 모두 복사한 뒤 교체한다. 배포 전에 SQLite 파일(`store.db`와 WAL)을 백업한다.

## 환경변수 이름

- `CLUB_API_BASE_URL`
- `CLUB_API_KEY`
- `CLUB_API_TIMEOUT_MS`
- `CLUB_API_STALE_MS`
- `CLUB_STORE_ID`
- `CLUB_API_USE_MOCK` (로컬/테스트 전용)
- `CLUB_ADMIN_URL` (선택, 관리자 바로가기)

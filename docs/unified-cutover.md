# 일산 가자 24시 스크린 골프 통합 전환

기준은 screengolf 3307c8d와 ilsan-gaja24-screen-golf 081c75d다. 이 브랜치는 검토용이며 운영 자동 배포 대상에 연결하지 않는다. 과거 스크린샷은 기존 회원관리 저장소에 유지한다.

## 구성

- screen ranking 프로젝트 안에 통합 Next.js 서비스 1개와 비공개 PostgreSQL 1개를 구성하는 계획이다. 기존 SQLite 볼륨에서 정액권, 문자, 송출 장면, 업로드를 읽는다. PostgreSQL에는 앱 회원, 동호회, 체크인, 개인 상품과 두 회원 ID의 연결을 둔다. SQLite를 단일 작성자로 운영하고 같은 볼륨으로 복수 인스턴스를 운영하지 않는다.
- Node 22 + Dockerfile + npm start. 시작 시 prisma migrate deploy가 실행된다. 신규 검증 환경은 기존 볼륨과 운영 DB에 연결하지 않는다. 별도 익명 테스트 데이터로 검증한다. 개별 서비스용 과거 문서보다 이 문서를 우선한다.
- /admin/login에서 DB 관리자 계정으로 로그인한다. 기존 정액회원은 /admin/members, 앱 회원은 /admin/app-members다. 접속 후 앱 회원의 상세 화면에서 이름과 인증된 전화번호가 일치할 때만 매장 관리자가 직접 정액회원 연결을 승인한다. 번호가 변경되면 회원 앱에 정액권을 표시하지 않는다. 기존 문자 설정과 회원 원본은 유지한다.
- STORE_ADMIN_IDS에 직접 확인한 DB 관리자 ID만 쉼표로 구분해 넣는다. 비어 있으면 매장 화면과 API를 차단한다. 기존 전광판 비밀번호는 통합 로그인에 쓰지 않는다. 기존 앱 관리자에게 매장 권한을 자동 부여하지 않는다. 신규 환경에 관리자 계정이 없을 때만 임시 부트스트랩 토큰으로 첫 관리자를 만들고 토큰을 제거한다.
- GAJA_INTERNAL_DISPLAY=1과 DISPLAY_API_KEY를 설정하면 전광판 서버가 같은 프로세스의 로컬 API를 호출한다. 사용자용 APP_URL에는 실제 HTTPS 도메인이 필요하다. QR 기기 쿠키와 기존 장비 승인, GOOGLE_CONTACTS_REDIRECT_URI, DATA_DIR, STORE_DB_PATH, DISPLAY_ASSET_DIR, 매장 도메인과 /store/monthly-ranking-display 및 /store/monthly-ranking-display-2를 보존한다.
- ENABLE_STORE_DISPATCH=0은 주기 실행과 예약 API를 정지한다. 수동 발송도 막으려면 STORE_SMS_ENABLED=false, STORE_SMS_DRY_RUN=true를 함께 유지한다. 승인된 전환 시 기존 예약 발송기를 먼저 중지하고 대기 건수 및 다음 발송 대상을 검증한 뒤 한 곳만 실행한다. 실제 발송과 만기 문자 활성화는 별도 승인 사항이다.
- 앱 홈은 /, 회원 화면은 /dashboard, 개인 상품은 /admin/personal, 단체 상품은 /admin/rewards다. 개인 상품은 정상 체크인 기준 누적 또는 월간이며 규칙을 만들기 전 이미 지난 지급 구간은 소급 지급하지 않는다. 기존 매 방문 무료 제공 설정은 유지하며 새 설정 기본값만 비활성이다.

## 전환 전 검증

1. npm ci, npm run typecheck, npm run build, npm test를 실행한다. 회원 통합 테스트는 전용 로컬 ilsan_gaja_test에만 마이그레이션 후 npm run test:membership을 실행한다. 이 테스트는 데이터를 비운다. 운영 DB, 기존 공유 스테이징에서는 실행하지 않는다.
2. 일반 회원 가입, 인증, 관리자 권한 분리, 정액권 연결과 해제, 동시 체크인 및 취소, 지급 및 이중 지급 차단, 월 경계, QR 승인 장비, 방송·공지·문자 모의 발송, 360·390·430·PC·입구 모니터 2대와 24시간 연속 실행을 확인한다. PWA는 HTTPS에서 설치하고 카메라 지원이 없으면 기본 카메라를 쓴다.
3. 운영 전환 승인을 받기 전 DB 생성·복제, 시크릿 등록, 도메인 전환, 기존 서비스 중단, 실문자·상품 지급을 하지 않는다. 승인 후 SQLite 일관 백업과 PostgreSQL 백업을 각각 복구 검증한다. 시험용 회원 DB를 운영으로 그대로 복사하지 않는다. 기존 데이터의 이전 범위를 확정하고 회원·발송·상품·송출 수량 비교 후 전환한다.
4. 문제 시 통합 서비스 쓰기와 예약 발송을 먼저 중단한다. 전환 이후 변경분을 대조·보존한 뒤 기존 앱과 매장 도메인, 단일 발송기를 복원한다. DB를 초기화하지 않는다.

# 운영 전환 준비

사용자 승인 없이 실제 운영 전환, Railway 변수 변경, 운영 DB 생성, TCP 프록시 활성화는 하지 않습니다. 아래는 이름과 절차만 적습니다.

## 체크리스트 (변수 이름만)

- `APP_ENV=production`
- 운영 전용 DB와 `DATABASE_URL`
- 운영 전용 `AUTH_SECRET`
- 운영 주소 `APP_URL`
- `RUN_DEMO_SEED` 제거
- `DEMO_ADMIN_USERNAME` 제거
- `DEMO_ADMIN_PASSWORD` 제거
- `SMS_TEST_CODE` 제거
- `SEED_DEMO_QR_TOKEN` 제거
- `ADMIN_BOOTSTRAP_TOKEN`은 최초 관리자 등록 후 제거
- 운영 관리자 최초 등록
- `ALIGO_API_KEY`
- `ALIGO_USER_ID`
- `ALIGO_SENDER`
- `ALIGO_TEST_MODE=N`
- 실제 인증 문자 발송 설정
- `DISPLAY_API_KEY` (프로젝트 A)
- 프로젝트 B의 `CLUB_API_BASE_URL`, `CLUB_API_KEY`
- 전광판 장비 인증은 B 서버가 A의 `DISPLAY_API_KEY`로만 호출

## 데이터

- `[검증]`, `[검증2]`, `[검증3]` 기록은 삭제하지 않습니다. 마이그레이션이 `isTest`로 표시하고 운영 실적에서 제외합니다.
- 스테이징과 운영 DB를 분리한 뒤 필요한 행만 선별합니다.

## 백업과 복구

```bash
pg_dump --format=custom --no-owner --file=gaja.dump "$DATABASE_URL"
pg_restore --no-owner --clean --if-exists --dbname="$DATABASE_URL" gaja.dump
npx prisma migrate deploy
```

복구 전에 현재 DB를 별도 덤프로 남깁니다.

## 롤백

1. Railway에서 이전 배포로 되돌립니다. `main` 자동 배포를 다시 켜기 전에 이전 이미지/커밋을 확인합니다.
2. 이번 마이그레이션은 추가 전용입니다. 이전 앱은 새 테이블을 무시하고 기존 체크인·회원 기능을 계속 씁니다.
3. 실시간 QR을 끄려면 관리자 QR 설정에서 기존 고정 QR 허용으로 되돌립니다.
4. 전광판 장애는 A의 회원 흐름과 분리되어 있습니다. B만 이전 송출로 복구하면 됩니다.

## 전환 순서 (승인 후)

1. 운영 DB 백업
2. 운영 변수 이름 기준으로 값 설정
3. 마이그레이션 배포
4. 관리자 로그인 확인
5. QR 모드를 실시간으로 전환
6. B에 `CLUB_API_BASE_URL`/`CLUB_API_KEY` 설정
7. 입구 화면에서 QR·실적 확인

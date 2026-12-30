# Railway 배포

도메인은 구매하지 않습니다. Railway가 부여하는 기본 도메인(`*.up.railway.app`)을 `APP_URL`에 넣습니다.

## 준비

1. Railway PostgreSQL을 만들고 `DATABASE_URL`을 서비스 환경변수로 연결합니다.
2. 웹 서비스의 빌드는 `npm run build`, 시작은 `npm start` 입니다. `railway.json`이 Nixpacks에 같은 명령을 지정합니다. Node는 22 LTS로 고정합니다. `.nvmrc`는 `22`, `package.json`의 `engines.node`는 `22.x`, `nixpacks.toml`은 `NIXPACKS_NODE_VERSION=22`와 setup 패키지 `nodejs_22`입니다. `>=20 <25`처럼 24를 포함하는 범위는 쓰지 않습니다. Nixpacks는 범위와 겹치는 짝수 메이저 중 가장 높은 버전을 고르고, 그 결과가 Node 24가 됩니다. Nixpacks 1.41은 `package-lock.json`의 `lockfileVersion` 3을 보면 npm 9 오버레이를 설치합니다. Node 22와 그 npm을 같이 쓰고, Node 24와 npm 9는 같이 쓰지 않습니다. `DATABASE_URL`이 없어도 `prisma generate`는 빌드용 자리 표시 주소만 쓰고 접속하지 않습니다.
3. `npm run build`는 데이터베이스에 접속하지 않습니다. `DATABASE_URL`이 빌드 환경에서 비어 있거나 Railway 내부 주소여도 빌드는 통과해야 합니다. 페이지는 `dynamic = "force-dynamic"` 이라 요청이 들어온 뒤에 렌더됩니다.
4. 시작 명령은 `node scripts/start.mjs` 입니다. `prisma migrate deploy`가 끝난 뒤에만 포트가 열리고, 그 다음 Railway가 `GET /api/health`를 호출합니다. 데이터베이스가 응답하면 `200`과 `{ "ok": true, "database": "up" }` 입니다. 연결에 실패하면 프로세스는 죽지 않고 `503`과 `{ "ok": false, "database": "down" }` 을 반환합니다. Railway 헬스체크는 2xx만 성공으로 보므로, 마이그레이션 이후 데이터베이스가 살아 있을 때 통과합니다.
5. 데모 데이터가 필요하면 서비스 환경변수에 `RUN_DEMO_SEED=1`을 넣습니다. `APP_ENV`는 `staging`처럼 비어 있지 않은 비운영 값이어야 합니다. 마이그레이션 다음, 서버가 포트를 열기 전에 시드가 실행됩니다. 데모 회원이나 데모 동호회가 이미 있으면 건너뛰므로 재배포해도 중복으로 만들지 않습니다. 시드가 실패해도 서버는 기동하고, 이유만 로그에 남깁니다. 시드는 문자를 보내지 않습니다. `APP_ENV=production`이거나 플래그가 `1`이 아니면 시드는 실행되지 않습니다. **운영 전에는 반드시 `RUN_DEMO_SEED`를 제거하세요.** 데모를 지우고 다시 넣는 수동 명령 `npm run db:reset-demo`, `npm run db:seed`는 그대로입니다. SSH가 없는 배포 서버에서는 기동 시 플래그만 사용합니다.

## 환경변수 이름

값은 저장소에 넣지 않습니다. 이름만 설정합니다.

- `APP_ENV` : 오픈 전에는 `staging`, 실제 공개 후에만 `production`
- `APP_URL` : Railway 기본 도메인. 예: `https://your-app.up.railway.app`
- `DATABASE_URL`
- `AUTH_SECRET` : 32자 이상 무작위 문자열
- `PORT` : Railway가 주입합니다. 앱은 이 포트로 수신합니다.
- `SMS_MODE` : 오픈 전에는 비우거나 `live`. `test`는 `APP_ENV=production`이면 무시됩니다.
- `SMS_TEST_CODE` : 비운영 테스트 모드에서만 사용
- `ALIGO_API_KEY`
- `ALIGO_USER_ID`
- `ALIGO_SENDER`
- `ALIGO_TEST_MODE` : 실제 문자를 보내기 전까지 `Y`
- `AUTH_SMS_PROVIDER` : `aligo`
- `SMS_SEND_TIMEOUT_MS`
- `SIGNUP_PHONE_VERIFICATION_REQUIRED` : `true`
- `ADMIN_BOOTSTRAP_TOKEN` : 첫 관리자를 만든 뒤 제거해도 됩니다
- `DEMO_ADMIN_USERNAME` : 기존 관리자에 반영할 아이디. 비밀번호와 함께 설정하고 배포/재기동하면 같은 계정에 적용
- `DEMO_ADMIN_PASSWORD` : 기존 관리자에 반영할 비밀번호. Railway에서 직접 입력. 두 값을 모두 비우면 기존 DB 계정 유지
- `SEED_DEMO_QR_TOKEN` : 운영에서는 비움
- `RUN_DEMO_SEED` : 배포 서버에 데모 데이터를 넣을 때만 `1`. 운영 전에는 반드시 제거

## 배포 후 확인

1. `/api/health`가 200인지 확인합니다.
2. `/admin/setup`에서 토큰으로 관리자 한 명을 만듭니다. 계정이 생기면 이 화면은 닫힙니다.
3. 관리자 QR 화면에서 PNG와 PDF를 받아 매장에 부착할 주소가 `APP_URL/checkin?t=...` 인지 확인합니다.
4. 문자 공급자 설정 전에는 실제 가입 문자가 나가지 않습니다. `docs/SMS.md`를 보세요.

`APP_ENV=production`에서는 데모 시드와 테스트 인증번호를 거부합니다. 운영 데이터베이스에 `npm run db:seed`를 실행하지 마세요.

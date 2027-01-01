# 데이터베이스

PostgreSQL과 Prisma를 사용합니다. 스키마는 `prisma/schema.prisma`, 적용 이력은 `prisma/migrations`에 있습니다.

## 적용

```bash
npx prisma migrate deploy
```

로컬에서 스키마를 바꿀 때는 `npx prisma migrate dev --name 변경이름`으로 마이그레이션 파일을 만들고 그 파일을 커밋합니다. 시작 스크립트는 배포용 `migrate deploy`만 호출합니다.

시드:

```bash
npm run db:seed
npm run db:reset-demo
```

시드는 `APP_ENV=production`이면 즉시 중단합니다. 데모 행은 `isDemo=true`로 구분합니다.

## 백업

Railway PostgreSQL에서 논리 백업을 받습니다.

```bash
pg_dump --format=custom --no-owner --file=gaja.dump "$DATABASE_URL"
```

복구는 빈 데이터베이스에 합니다. 복구 전에 현재 데이터를 별도 덤프로 남깁니다.

```bash
pg_restore --no-owner --clean --if-exists --dbname="$DATABASE_URL" gaja.dump
npx prisma migrate deploy
```

이미지 바이트도 `ImageAsset` 테이블에 있으므로 덤프에 포함됩니다. 별도 파일 스토리지는 쓰지 않습니다.

## 보존

회원 탈퇴는 로그인과 동호회 자격만 끊습니다. 방문 기록은 통계를 위해 남을 수 있습니다. 개인정보 삭제는 탈퇴 후 이름, 닉네임, 휴대폰 번호를 식별할 수 없게 바꿉니다. 전화번호는 회원 목록 API와 화면에 포함하지 않습니다. 관리자가 전체 번호를 볼 때는 감사 로그를 남깁니다.

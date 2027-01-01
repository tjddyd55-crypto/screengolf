-- 소속 동호회가 없는 회원의 매장 체크인을 허용한다.
ALTER TABLE "CheckIn" ALTER COLUMN "clubId" DROP NOT NULL;

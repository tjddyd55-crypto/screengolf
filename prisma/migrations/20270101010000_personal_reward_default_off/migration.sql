-- New personal reward rules stay off until an administrator enables them.
ALTER TABLE "MemberRewardRule" ALTER COLUMN "active" SET DEFAULT false;

-- Optional personal reward event window. Existing rules stay unrestricted.
ALTER TABLE "MemberRewardRule" ADD COLUMN "startsOn" TEXT;
ALTER TABLE "MemberRewardRule" ADD COLUMN "endsOn" TEXT;

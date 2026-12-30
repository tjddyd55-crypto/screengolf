-- Additive only. Existing rows, statuses, and unique check-in keys stay intact.

CREATE TYPE "RewardPayoutMode" AS ENUM ('HIGHEST_ONLY', 'CUMULATIVE');
CREATE TYPE "RewardConfirmMode" AS ENUM ('INSTANT', 'MONTH_CLOSE');
CREATE TYPE "RewardScope" AS ENUM ('ALL', 'SELECTED');
CREATE TYPE "RewardAchievementStatus" AS ENUM ('IN_PROGRESS', 'ACHIEVED', 'PENDING_PAYOUT', 'PAID', 'CANCELLED', 'EXPIRED');
CREATE TYPE "DisplayEventType" AS ENUM ('CHECKIN', 'ACHIEVEMENT');
CREATE TYPE "DisplayCommandType" AS ENUM ('REFRESH', 'ROTATE_QR');

ALTER TABLE "User" ADD COLUMN "isTest" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "phoneVerifiedAt" TIMESTAMP(3);
CREATE INDEX "User_isTest_idx" ON "User"("isTest");

ALTER TABLE "Club" ADD COLUMN "isTest" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Club" ADD COLUMN "displayPublic" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Club" ADD COLUMN "displayKey" TEXT;
UPDATE "Club" SET "displayKey" = 'clk_' || md5("id" || COALESCE("createdAt"::text, '')) WHERE "displayKey" IS NULL;
ALTER TABLE "Club" ALTER COLUMN "displayKey" SET NOT NULL;
CREATE UNIQUE INDEX "Club_displayKey_key" ON "Club"("displayKey");
CREATE INDEX "Club_isTest_idx" ON "Club"("isTest");

ALTER TABLE "CheckIn" ADD COLUMN "qrKind" TEXT;
ALTER TABLE "CheckIn" ADD COLUMN "isTest" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "CheckIn" ADD COLUMN "cancelledAt" TIMESTAMP(3);
ALTER TABLE "CheckIn" ADD COLUMN "cancelReason" TEXT;
ALTER TABLE "CheckIn" ADD COLUMN "cancelledByAdminId" TEXT;
CREATE INDEX "CheckIn_isTest_idx" ON "CheckIn"("isTest");
CREATE INDEX "CheckIn_cancelledAt_idx" ON "CheckIn"("cancelledAt");

-- Mark verification fixtures without deleting them.
UPDATE "Club" SET "isTest" = true WHERE "name" LIKE '[검증%';
UPDATE "User" SET "isTest" = true WHERE "name" LIKE '[검증%' OR "nickname" LIKE '[검증%';
UPDATE "CheckIn" SET "isTest" = true
WHERE "userId" IN (SELECT "id" FROM "User" WHERE "isTest" = true)
   OR "clubId" IN (SELECT "id" FROM "Club" WHERE "isTest" = true);

-- Existing signed-up members already passed phone verification in the live flow.
UPDATE "User" SET "phoneVerifiedAt" = "createdAt" WHERE "phoneVerifiedAt" IS NULL AND "status" <> 'WITHDRAWN';

CREATE TABLE "RewardEvent" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startsOn" TEXT NOT NULL,
    "endsOn" TEXT NOT NULL,
    "applyMonth" TEXT,
    "scope" "RewardScope" NOT NULL DEFAULT 'ALL',
    "minActiveMembers" INTEGER NOT NULL DEFAULT 5,
    "payoutMode" "RewardPayoutMode" NOT NULL DEFAULT 'HIGHEST_ONLY',
    "confirmMode" "RewardConfirmMode" NOT NULL DEFAULT 'INSTANT',
    "allowDuplicate" BOOLEAN NOT NULL DEFAULT false,
    "displayPublic" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RewardEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RewardEvent_isActive_startsOn_endsOn_idx" ON "RewardEvent"("isActive", "startsOn", "endsOn");

CREATE TABLE "RewardEventClub" (
    "eventId" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    CONSTRAINT "RewardEventClub_pkey" PRIMARY KEY ("eventId","clubId")
);

CREATE TABLE "RewardTier" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "targetCount" INTEGER NOT NULL,
    "rewardName" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "imageId" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "validityDays" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "RewardTier_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RewardTier_eventId_targetCount_idx" ON "RewardTier"("eventId", "targetCount");

CREATE TABLE "RewardAchievement" (
    "id" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "periodKey" TEXT NOT NULL,
    "tierId" TEXT NOT NULL,
    "status" "RewardAchievementStatus" NOT NULL DEFAULT 'ACHIEVED',
    "achievedCheckins" INTEGER NOT NULL,
    "achievedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "snapshot" JSONB NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RewardAchievement_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RewardAchievement_clubId_eventId_periodKey_tierId_key" ON "RewardAchievement"("clubId", "eventId", "periodKey", "tierId");
CREATE INDEX "RewardAchievement_periodKey_status_idx" ON "RewardAchievement"("periodKey", "status");
CREATE INDEX "RewardAchievement_clubId_periodKey_idx" ON "RewardAchievement"("clubId", "periodKey");

CREATE TABLE "RewardPayout" (
    "id" TEXT NOT NULL,
    "achievementId" TEXT NOT NULL,
    "recipientName" TEXT NOT NULL,
    "processedByAdminId" TEXT NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "memo" TEXT NOT NULL DEFAULT '',
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RewardPayout_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RewardPayout_achievementId_idx" ON "RewardPayout"("achievementId");

CREATE TABLE "RewardPayoutHistory" (
    "id" TEXT NOT NULL,
    "payoutId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "adminId" TEXT,
    "detail" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RewardPayoutHistory_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RewardPayoutHistory_payoutId_createdAt_idx" ON "RewardPayoutHistory"("payoutId", "createdAt");

CREATE TABLE "DisplayEvent" (
    "id" SERIAL NOT NULL,
    "type" "DisplayEventType" NOT NULL,
    "clubKey" TEXT NOT NULL,
    "clubName" TEXT NOT NULL,
    "monthCheckins" INTEGER NOT NULL,
    "remainingToNext" INTEGER,
    "rewardName" TEXT,
    "tierTarget" INTEGER,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DisplayEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "DisplayEvent_occurredAt_idx" ON "DisplayEvent"("occurredAt");

CREATE TABLE "DisplayDevice" (
    "deviceId" TEXT NOT NULL,
    "screen" TEXT NOT NULL DEFAULT '',
    "mode" TEXT NOT NULL DEFAULT '',
    "lastDataAt" TIMESTAMP(3),
    "lastContactAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clientVersion" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "DisplayDevice_pkey" PRIMARY KEY ("deviceId")
);

CREATE TABLE "DisplayCommand" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT,
    "type" "DisplayCommandType" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ackedAt" TIMESTAMP(3),
    "ackedBy" TEXT,
    CONSTRAINT "DisplayCommand_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "DisplayCommand_ackedAt_createdAt_idx" ON "DisplayCommand"("ackedAt", "createdAt");

ALTER TABLE "RewardEventClub" ADD CONSTRAINT "RewardEventClub_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "RewardEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RewardEventClub" ADD CONSTRAINT "RewardEventClub_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RewardTier" ADD CONSTRAINT "RewardTier_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "RewardEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RewardAchievement" ADD CONSTRAINT "RewardAchievement_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RewardAchievement" ADD CONSTRAINT "RewardAchievement_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "RewardEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RewardAchievement" ADD CONSTRAINT "RewardAchievement_tierId_fkey" FOREIGN KEY ("tierId") REFERENCES "RewardTier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RewardPayout" ADD CONSTRAINT "RewardPayout_achievementId_fkey" FOREIGN KEY ("achievementId") REFERENCES "RewardAchievement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RewardPayoutHistory" ADD CONSTRAINT "RewardPayoutHistory_payoutId_fkey" FOREIGN KEY ("payoutId") REFERENCES "RewardPayout"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

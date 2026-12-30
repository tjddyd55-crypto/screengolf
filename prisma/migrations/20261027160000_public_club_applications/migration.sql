-- Add only: retain all clubs, users, memberships and previous decisions.
ALTER TABLE "Club" ADD COLUMN "applicationPhone" TEXT;
CREATE INDEX "Club_applicationPhone_status_idx" ON "Club"("applicationPhone", "status");
CREATE TABLE "ClubApplicationClaim" (
    "clubId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "claimedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClubApplicationClaim_pkey" PRIMARY KEY ("clubId"),
    CONSTRAINT "ClubApplicationClaim_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
-- Existing applications belong to their original account regardless of contact edits.
INSERT INTO "ClubApplicationClaim" ("clubId", "userId", "claimedAt")
SELECT DISTINCT ON ("clubId") "clubId", "userId", "createdAt"
FROM "ClubMember" WHERE "role" = 'LEADER' AND "source" = 'APPLICATION'
ORDER BY "clubId", "createdAt", "id";
-- Preserve the original normalized application number separately from editable profile contact.
UPDATE "Club" SET "applicationPhone" = regexp_replace("contactInfo", '[^0-9]', '', 'g')
WHERE regexp_replace("contactInfo", '[^0-9]', '', 'g') ~ '^01[0-9][0-9]{7,8}$';
CREATE TABLE "ClubApplicationAttempt" (
    "id" TEXT NOT NULL,
    "ipHash" TEXT NOT NULL,
    "phoneHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClubApplicationAttempt_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ClubApplicationAttempt_ipHash_createdAt_idx" ON "ClubApplicationAttempt"("ipHash", "createdAt");
CREATE INDEX "ClubApplicationAttempt_phoneHash_createdAt_idx" ON "ClubApplicationAttempt"("phoneHash", "createdAt");

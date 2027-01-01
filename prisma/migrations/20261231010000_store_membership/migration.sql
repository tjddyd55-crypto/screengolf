CREATE TABLE "MemberRewardRule" (
  "id" TEXT PRIMARY KEY, "name" TEXT NOT NULL, "quantity" INTEGER NOT NULL CHECK ("quantity">0),
  "unit" TEXT NOT NULL, "target" INTEGER NOT NULL CHECK ("target">0), "monthly" BOOLEAN NOT NULL,
  "recurring" BOOLEAN NOT NULL, "active" BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "MemberGrant" (
  "id" TEXT PRIMARY KEY, "ruleId" TEXT NOT NULL REFERENCES "MemberRewardRule"("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "userId" TEXT NOT NULL, "period" TEXT NOT NULL, "milestone" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "paidAt" TIMESTAMP(3), "paidBy" TEXT, "cancelled" BOOLEAN NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX "MemberGrant_ruleId_userId_period_milestone_key" ON "MemberGrant"("ruleId","userId","period","milestone");
CREATE INDEX "MemberGrant_userId_createdAt_idx" ON "MemberGrant"("userId","createdAt");
CREATE TABLE "StoreMemberLink" (
  "userId" TEXT PRIMARY KEY, "storeMemberId" INTEGER NOT NULL UNIQUE,
  "approvedBy" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

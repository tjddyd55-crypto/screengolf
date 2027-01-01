-- Additive only. Existing rows keep their status. adminMemo defaults to empty text.
ALTER TYPE "ClubStatus" ADD VALUE IF NOT EXISTS 'HOLD';
ALTER TABLE "Club" ADD COLUMN IF NOT EXISTS "adminMemo" TEXT NOT NULL DEFAULT '';

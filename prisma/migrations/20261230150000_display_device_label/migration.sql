-- Additive labels for admin display device names. Existing heartbeat rows stay intact.
ALTER TABLE "DisplayDevice" ADD COLUMN "label" TEXT NOT NULL DEFAULT '';
ALTER TABLE "DisplayDevice" ADD COLUMN "adminLabel" TEXT NOT NULL DEFAULT '';
ALTER TABLE "DisplayDevice" ADD COLUMN "unit" TEXT NOT NULL DEFAULT '';

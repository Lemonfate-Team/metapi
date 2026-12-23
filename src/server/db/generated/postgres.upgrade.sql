ALTER TABLE "fingerprint_targets" ADD COLUMN "enabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "fingerprint_targets" ADD COLUMN "sample_count_override" INTEGER;
ALTER TABLE "fingerprint_targets" ADD COLUMN "timeout_ms_override" INTEGER;
ALTER TABLE "fingerprint_targets" ADD COLUMN "confidence_threshold_override" DOUBLE PRECISION;
ALTER TABLE "fingerprint_targets" ADD COLUMN "alert_streak_override" INTEGER;
ALTER TABLE "fingerprint_targets" ADD COLUMN "note" TEXT;

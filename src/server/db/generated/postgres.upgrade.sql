ALTER TABLE "fingerprint_targets" ADD COLUMN "api_protocol_override" TEXT;
ALTER TABLE "fingerprint_targets" ADD COLUMN "reasoning_effort_override" TEXT;
ALTER TABLE "fingerprint_targets" ADD COLUMN "service_tier_override" TEXT;
ALTER TABLE "fingerprint_targets" ADD COLUMN "stream_override" BOOLEAN;
ALTER TABLE "fingerprint_targets" ADD COLUMN "parallel_override" BOOLEAN;
ALTER TABLE "fingerprint_targets" ADD COLUMN "relaxed_mode_override" BOOLEAN;

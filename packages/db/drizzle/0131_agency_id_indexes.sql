-- PLATFORM-PLAN 1.10: every tenant table's agency_id has an index that starts with it (agency reads, and the cascade
-- when an agency is deleted). export_code (ADR 0108) and social_post_target came without one; found by pnpm smoke
-- 2026-12-27. Additive and idempotent; both tables are small, so a plain CREATE INDEX (big tables: DEPLOY.md's script).
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "export_code_agency_id_fk_idx" ON "export_code" USING btree ("agency_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_post_target_agency_id_fk_idx" ON "social_post_target" USING btree ("agency_id");

-- ADR 0113: an agency's slug is also its own host label ({slug}.<root>). A nullable column (no rewrite), and a CHECK that a slug is a DNS label and never a console host, added NOT VALID (no scan under the lock) and validated after (a scan, no write lock).
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
ALTER TABLE "agency" ADD COLUMN "host_ready_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agency" ADD CONSTRAINT "agency_slug_host_label_check" CHECK (slug ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$' AND slug NOT IN ('www', 'agents', 'agency', 'admin', 'api', 'app')) NOT VALID;--> statement-breakpoint
ALTER TABLE "agency" VALIDATE CONSTRAINT "agency_slug_host_label_check";

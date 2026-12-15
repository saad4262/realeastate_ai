-- ADR 0113 and the scheduled-tasks plan: the agent a chat was opened with, the task a chat is about, and when the buyer last read the bell. Additive: three nullable columns, one FK, one partial index; no row is rewritten.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
ALTER TABLE "chat_thread" ADD COLUMN IF NOT EXISTS "agent_key" varchar(40);--> statement-breakpoint
ALTER TABLE "chat_thread" ADD COLUMN IF NOT EXISTS "schedule_id" uuid;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "notifications_seen_at" timestamp with time zone;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "chat_thread" ADD CONSTRAINT "chat_thread_schedule_id_search_schedule_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."search_schedule"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chat_thread_schedule_idx" ON "chat_thread" USING btree ("schedule_id") WHERE "chat_thread"."schedule_id" is not null;

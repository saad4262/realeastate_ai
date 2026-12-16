-- ADR 0115: the agent and the chat that set a task or an automation up, and the buttons under a stored answer. Additive: five nullable columns, two FKs, two partial indexes; no row is rewritten.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
ALTER TABLE "buyer_automation" ADD COLUMN IF NOT EXISTS "agent_key" varchar(40);--> statement-breakpoint
ALTER TABLE "buyer_automation" ADD COLUMN IF NOT EXISTS "thread_id" uuid;--> statement-breakpoint
ALTER TABLE "chat_message" ADD COLUMN IF NOT EXISTS "page_links" jsonb;--> statement-breakpoint
ALTER TABLE "search_schedule" ADD COLUMN IF NOT EXISTS "agent_key" varchar(40);--> statement-breakpoint
ALTER TABLE "search_schedule" ADD COLUMN IF NOT EXISTS "thread_id" uuid;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "buyer_automation" ADD CONSTRAINT "buyer_automation_thread_id_chat_thread_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."chat_thread"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "search_schedule" ADD CONSTRAINT "search_schedule_thread_id_chat_thread_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."chat_thread"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "buyer_automation_thread_idx" ON "buyer_automation" USING btree ("thread_id") WHERE "buyer_automation"."thread_id" is not null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "search_schedule_thread_idx" ON "search_schedule" USING btree ("thread_id") WHERE "search_schedule"."thread_id" is not null;

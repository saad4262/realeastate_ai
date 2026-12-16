-- ADR 0120 to 0122, the buyer's workspace: favourite agents; the agent and task a chat is about; the agent and chat that set a task up; the buttons under a stored answer; when the bell was last read. Additive: one table, eight nullable columns, four FKs, three partial indexes; no row is rewritten. Safe to run where the branch's own earlier files already ran (DEV).
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "consumer_skill_favourite" (
	"user_id" uuid NOT NULL,
	"skill_key" varchar(40) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consumer_skill_favourite_user_id_skill_key_pk" PRIMARY KEY("user_id","skill_key")
);
--> statement-breakpoint
-- Server only (ADR 0017): RLS on, no grants, no policy.
ALTER TABLE "consumer_skill_favourite" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "buyer_automation" ADD COLUMN IF NOT EXISTS "agent_key" varchar(40);--> statement-breakpoint
ALTER TABLE "buyer_automation" ADD COLUMN IF NOT EXISTS "thread_id" uuid;--> statement-breakpoint
ALTER TABLE "chat_message" ADD COLUMN IF NOT EXISTS "page_links" jsonb;--> statement-breakpoint
ALTER TABLE "chat_thread" ADD COLUMN IF NOT EXISTS "agent_key" varchar(40);--> statement-breakpoint
ALTER TABLE "chat_thread" ADD COLUMN IF NOT EXISTS "schedule_id" uuid;--> statement-breakpoint
ALTER TABLE "search_schedule" ADD COLUMN IF NOT EXISTS "agent_key" varchar(40);--> statement-breakpoint
ALTER TABLE "search_schedule" ADD COLUMN IF NOT EXISTS "thread_id" uuid;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "notifications_seen_at" timestamp with time zone;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "consumer_skill_favourite" ADD CONSTRAINT "consumer_skill_favourite_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "buyer_automation" ADD CONSTRAINT "buyer_automation_thread_id_chat_thread_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."chat_thread"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "chat_thread" ADD CONSTRAINT "chat_thread_schedule_id_search_schedule_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."search_schedule"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "search_schedule" ADD CONSTRAINT "search_schedule_thread_id_chat_thread_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."chat_thread"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "buyer_automation_thread_idx" ON "buyer_automation" USING btree ("thread_id") WHERE "buyer_automation"."thread_id" is not null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chat_thread_schedule_idx" ON "chat_thread" USING btree ("schedule_id") WHERE "chat_thread"."schedule_id" is not null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "search_schedule_thread_idx" ON "search_schedule" USING btree ("thread_id") WHERE "search_schedule"."thread_id" is not null;

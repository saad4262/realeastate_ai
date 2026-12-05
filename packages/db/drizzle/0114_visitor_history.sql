-- ADR 0112: a signed-out visitor's guide chats are saved against their cookie. Two NOT NULLs dropped, a nullable column, its FK and a partial index; no row is rewritten.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
ALTER TABLE "chat_message" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_thread" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_thread" ADD COLUMN "visitor_id" uuid;--> statement-breakpoint
ALTER TABLE "chat_thread" ADD CONSTRAINT "chat_thread_visitor_id_site_visitor_id_fk" FOREIGN KEY ("visitor_id") REFERENCES "public"."site_visitor"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chat_thread_visitor_idx" ON "chat_thread" USING btree ("visitor_id","last_message_at") WHERE "chat_thread"."visitor_id" is not null;

-- A buyer's favourite agents (the heart on an agent's card). Additive: a new table, nothing backfilled.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "consumer_skill_favourite" (
	"user_id" uuid NOT NULL,
	"skill_key" varchar(40) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consumer_skill_favourite_user_id_skill_key_pk" PRIMARY KEY("user_id","skill_key")
);
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "consumer_skill_favourite" ADD CONSTRAINT "consumer_skill_favourite_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
-- Server only (ADR 0017): RLS on, no grants, no policy.
ALTER TABLE "consumer_skill_favourite" ENABLE ROW LEVEL SECURITY;

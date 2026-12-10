CREATE TABLE "claim_check" (
	"id" serial PRIMARY KEY NOT NULL,
	"story_id" integer NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"trigger" text NOT NULL,
	"checked_by" text,
	"outcome" text NOT NULL,
	"reason" text,
	"hashes" jsonb NOT NULL,
	"claims" jsonb NOT NULL,
	"rewrites" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"calls" integer DEFAULT 0 NOT NULL,
	"override_reason" text,
	"override_by" text
);
--> statement-breakpoint
ALTER TABLE "claude_run" ADD COLUMN "calls" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "claude_seen" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "claude_seen" ADD COLUMN "link" text;--> statement-breakpoint
ALTER TABLE "claude_seen" ADD COLUMN "source_date" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "claude_seen" ADD COLUMN "text" text;--> statement-breakpoint
ALTER TABLE "claude_seen" ADD COLUMN "mark" text;--> statement-breakpoint
ALTER TABLE "claude_seen" ADD COLUMN "reason" text;--> statement-breakpoint
ALTER TABLE "claude_seen" ADD COLUMN "state" text;--> statement-breakpoint
ALTER TABLE "claude_seen" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "claude_seen" ADD COLUMN "story_id" integer;--> statement-breakpoint
ALTER TABLE "claude_source" ADD COLUMN "handling" text DEFAULT 'editor' NOT NULL;--> statement-breakpoint
ALTER TABLE "claude_source" ADD COLUMN "hosts" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "claude_source" ADD COLUMN "topic" text;--> statement-breakpoint
ALTER TABLE "story_source" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "story_source" ADD COLUMN "site" text;--> statement-breakpoint
ALTER TABLE "story_source" ADD COLUMN "source_date" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "story_source" ADD COLUMN "text" text;--> statement-breakpoint
ALTER TABLE "story_source" ADD COLUMN "text_kind" text;--> statement-breakpoint
ALTER TABLE "story_source" ADD COLUMN "fetched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "claim_check" ADD CONSTRAINT "claim_check_story_id_story_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."story"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claim_check" ADD CONSTRAINT "claim_check_checked_by_user_id_fk" FOREIGN KEY ("checked_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claim_check" ADD CONSTRAINT "claim_check_override_by_user_id_fk" FOREIGN KEY ("override_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "claim_check_story_idx" ON "claim_check" USING btree ("story_id","checked_at");--> statement-breakpoint
ALTER TABLE "claude_seen" ADD CONSTRAINT "claude_seen_story_id_story_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."story"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "claude_seen_state_idx" ON "claude_seen" USING btree ("state","source_date");--> statement-breakpoint
-- The existing sources: drupal.org releases and security may post by themselves; Planet may link anywhere except
-- blocked publishers. The events address returns a web page, not a feed, so it is switched off.
UPDATE "claude_source" SET "handling" = 'auto', "hosts" = '{www.drupal.org}', "topic" = 'drupal-core' WHERE "url" = 'https://www.drupal.org/node/3060/release/feed';--> statement-breakpoint
UPDATE "claude_source" SET "handling" = 'auto', "hosts" = '{www.drupal.org}', "topic" = 'security' WHERE "url" IN ('https://www.drupal.org/security/rss.xml', 'https://www.drupal.org/security/contrib/rss.xml');--> statement-breakpoint
UPDATE "claude_source" SET "hosts" = '{*}', "topic" = 'community' WHERE "url" = 'https://www.drupal.org/planet/rss.xml';--> statement-breakpoint
UPDATE "claude_source" SET "active" = false WHERE "url" = 'https://events.drupal.org/rss.xml';--> statement-breakpoint
-- Three topics for the wider sources (PHP, Symfony, Composer, GitLab, DDEV, Drush, open source policy).
INSERT INTO "subject" ("slug", "name", "kind") VALUES ('php', 'PHP and Symfony', 'topic'), ('developer-tools', 'Developer tools', 'topic'), ('open-source', 'Open source', 'topic') ON CONFLICT ("slug") DO NOTHING;

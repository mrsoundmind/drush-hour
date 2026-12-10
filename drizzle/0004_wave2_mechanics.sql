CREATE TABLE "appeal" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"reply_id" integer,
	"ask_id" integer,
	"ask_answer_id" integer,
	"receipt_id" integer,
	"role_check_id" integer,
	"text" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"decision_note" text,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feed_token" (
	"user_id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feed_token_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "edition" ADD COLUMN "auto_picked" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "reply" ADD COLUMN "triage" text;--> statement-breakpoint
ALTER TABLE "reply" ADD COLUMN "triage_reason" text;--> statement-breakpoint
ALTER TABLE "report" ADD COLUMN "triage" text;--> statement-breakpoint
ALTER TABLE "report" ADD COLUMN "triage_reason" text;--> statement-breakpoint
ALTER TABLE "sponsor_bid" ADD COLUMN "logo_url" text;--> statement-breakpoint
ALTER TABLE "sponsor_bid" ADD COLUMN "impressions" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sponsor_bid" ADD COLUMN "clicks" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "story" ADD COLUMN "forecast_confidence" text;--> statement-breakpoint
ALTER TABLE "story" ADD COLUMN "forecast_due" date;--> statement-breakpoint
ALTER TABLE "story" ADD COLUMN "forecast_outcome" text;--> statement-breakpoint
ALTER TABLE "story" ADD COLUMN "forecast_outcome_note" text;--> statement-breakpoint
ALTER TABLE "story" ADD COLUMN "forecast_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "story" ADD COLUMN "consent_note" text;--> statement-breakpoint
ALTER TABLE "story" ADD COLUMN "alerted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "appeal" ADD CONSTRAINT "appeal_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeal" ADD CONSTRAINT "appeal_reply_id_reply_id_fk" FOREIGN KEY ("reply_id") REFERENCES "public"."reply"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeal" ADD CONSTRAINT "appeal_ask_id_ask_id_fk" FOREIGN KEY ("ask_id") REFERENCES "public"."ask"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeal" ADD CONSTRAINT "appeal_ask_answer_id_ask_answer_id_fk" FOREIGN KEY ("ask_answer_id") REFERENCES "public"."ask_answer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeal" ADD CONSTRAINT "appeal_receipt_id_standing_receipt_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."standing_receipt"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeal" ADD CONSTRAINT "appeal_role_check_id_role_check_id_fk" FOREIGN KEY ("role_check_id") REFERENCES "public"."role_check"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeal" ADD CONSTRAINT "appeal_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_token" ADD CONSTRAINT "feed_token_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "appeal_open_idx" ON "appeal" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "appeal_user_idx" ON "appeal" USING btree ("user_id");
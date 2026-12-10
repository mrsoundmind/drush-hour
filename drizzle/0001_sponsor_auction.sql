CREATE TABLE "sponsor_bid" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"user_id" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"sponsor_name" text NOT NULL,
	"headline" text NOT NULL,
	"line" text NOT NULL,
	"url" text NOT NULL,
	"review" text DEFAULT 'pending' NOT NULL,
	"review_note" text,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"is_sample" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sponsor_day" (
	"date" date PRIMARY KEY NOT NULL,
	"closes_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sponsor_bid" ADD CONSTRAINT "sponsor_bid_date_sponsor_day_date_fk" FOREIGN KEY ("date") REFERENCES "public"."sponsor_day"("date") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sponsor_bid" ADD CONSTRAINT "sponsor_bid_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sponsor_bid" ADD CONSTRAINT "sponsor_bid_reviewed_by_user_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sponsor_bid_date_amount_idx" ON "sponsor_bid" USING btree ("date","amount_cents");
CREATE TABLE "editorial_reviews" (
	"id" text PRIMARY KEY NOT NULL,
	"content_id" text NOT NULL,
	"round_number" integer NOT NULL,
	"writer_user_id" text,
	"reviewer_user_id" text,
	"approved_by_user_id" text,
	"published_by_user_id" text,
	"status" text NOT NULL,
	"writer_note" text,
	"feedback" text,
	"internal_notes" text,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"review_started_at" timestamp with time zone,
	"reviewed_at" timestamp with time zone,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "editorial_reviews_round_positive_chk" CHECK ("editorial_reviews"."round_number" >= 1),
	CONSTRAINT "editorial_reviews_status_chk" CHECK ("editorial_reviews"."status" IN ('submitted', 'in_review', 'revision_requested', 'approved', 'published', 'archived'))
);
--> statement-breakpoint
ALTER TABLE "editorial_reviews" ADD CONSTRAINT "editorial_reviews_content_id_contents_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."contents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "editorial_reviews" ADD CONSTRAINT "editorial_reviews_writer_user_id_user_id_fk" FOREIGN KEY ("writer_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "editorial_reviews" ADD CONSTRAINT "editorial_reviews_reviewer_user_id_user_id_fk" FOREIGN KEY ("reviewer_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "editorial_reviews" ADD CONSTRAINT "editorial_reviews_approved_by_user_id_user_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "editorial_reviews" ADD CONSTRAINT "editorial_reviews_published_by_user_id_user_id_fk" FOREIGN KEY ("published_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "editorial_reviews_content_round_uniq" ON "editorial_reviews" USING btree ("content_id","round_number");--> statement-breakpoint
CREATE INDEX "editorial_reviews_content_created_idx" ON "editorial_reviews" USING btree ("content_id","created_at");--> statement-breakpoint
CREATE INDEX "editorial_reviews_status_updated_idx" ON "editorial_reviews" USING btree ("status","updated_at");--> statement-breakpoint
CREATE INDEX "editorial_reviews_reviewer_status_idx" ON "editorial_reviews" USING btree ("reviewer_user_id","status");--> statement-breakpoint
CREATE INDEX "editorial_reviews_writer_status_idx" ON "editorial_reviews" USING btree ("writer_user_id","status");
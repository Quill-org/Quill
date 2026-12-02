CREATE TABLE "bookmarks" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"content_type" text NOT NULL,
	"content_id" text,
	"opportunity_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bookmarks_target_xor_chk" CHECK ((("bookmarks"."content_id" IS NOT NULL AND "bookmarks"."opportunity_id" IS NULL) OR ("bookmarks"."content_id" IS NULL AND "bookmarks"."opportunity_id" IS NOT NULL)))
);
--> statement-breakpoint
CREATE TABLE "content_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"content_type" text NOT NULL,
	"content_id" text,
	"opportunity_id" text,
	"content_slug" text NOT NULL,
	"reason" text NOT NULL,
	"explanation" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "content_reports_target_xor_chk" CHECK ((("content_reports"."content_id" IS NOT NULL AND "content_reports"."opportunity_id" IS NULL) OR ("content_reports"."content_id" IS NULL AND "content_reports"."opportunity_id" IS NOT NULL)))
);
--> statement-breakpoint
CREATE TABLE "favorites" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"content_type" text NOT NULL,
	"content_id" text,
	"opportunity_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "favorites_target_xor_chk" CHECK ((("favorites"."content_id" IS NOT NULL AND "favorites"."opportunity_id" IS NULL) OR ("favorites"."content_id" IS NULL AND "favorites"."opportunity_id" IS NOT NULL)))
);
--> statement-breakpoint
ALTER TABLE "bookmarks" ADD CONSTRAINT "bookmarks_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookmarks" ADD CONSTRAINT "bookmarks_content_id_contents_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."contents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookmarks" ADD CONSTRAINT "bookmarks_opportunity_id_opportunities_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_content_id_contents_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."contents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_opportunity_id_opportunities_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_content_id_contents_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."contents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_opportunity_id_opportunities_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bookmarks_user_content_uniq" ON "bookmarks" USING btree ("user_id","content_id") WHERE "bookmarks"."content_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "bookmarks_user_opportunity_uniq" ON "bookmarks" USING btree ("user_id","opportunity_id") WHERE "bookmarks"."opportunity_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "bookmarks_user_created_idx" ON "bookmarks" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "bookmarks_user_type_created_idx" ON "bookmarks" USING btree ("user_id","content_type","created_at");--> statement-breakpoint
CREATE INDEX "bookmarks_content_id_idx" ON "bookmarks" USING btree ("content_id");--> statement-breakpoint
CREATE INDEX "bookmarks_opportunity_id_idx" ON "bookmarks" USING btree ("opportunity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "content_reports_user_content_pending_uniq" ON "content_reports" USING btree ("user_id","content_id") WHERE "content_reports"."content_id" IS NOT NULL AND "content_reports"."status" = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "content_reports_user_opportunity_pending_uniq" ON "content_reports" USING btree ("user_id","opportunity_id") WHERE "content_reports"."opportunity_id" IS NOT NULL AND "content_reports"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "content_reports_user_created_idx" ON "content_reports" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "content_reports_status_created_idx" ON "content_reports" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "content_reports_content_id_idx" ON "content_reports" USING btree ("content_id");--> statement-breakpoint
CREATE INDEX "content_reports_opportunity_id_idx" ON "content_reports" USING btree ("opportunity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "favorites_user_content_uniq" ON "favorites" USING btree ("user_id","content_id") WHERE "favorites"."content_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "favorites_user_opportunity_uniq" ON "favorites" USING btree ("user_id","opportunity_id") WHERE "favorites"."opportunity_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "favorites_user_created_idx" ON "favorites" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "favorites_user_type_created_idx" ON "favorites" USING btree ("user_id","content_type","created_at");--> statement-breakpoint
CREATE INDEX "favorites_content_id_idx" ON "favorites" USING btree ("content_id");--> statement-breakpoint
CREATE INDEX "favorites_opportunity_id_idx" ON "favorites" USING btree ("opportunity_id");
CREATE TABLE "uploads" (
	"path" text PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "uploads_creator_id_created_at_index" ON "uploads" USING btree ("creator_id","created_at");
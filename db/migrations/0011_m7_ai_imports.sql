CREATE TABLE "ai_imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"creator_id" uuid NOT NULL,
	"source_text" text NOT NULL,
	"source_url" text,
	"result" jsonb,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_imports_status" CHECK ("ai_imports"."status" in ('pending', 'done', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "ai_imports" ADD CONSTRAINT "ai_imports_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_imports_creator_id_created_at_index" ON "ai_imports" USING btree ("creator_id","created_at");
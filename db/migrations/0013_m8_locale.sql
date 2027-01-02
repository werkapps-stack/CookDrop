ALTER TABLE "user" ALTER COLUMN "locale" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "locale" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "seen_locale" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_locale_supported" CHECK ("user"."locale" in ('en', 'de'));--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_seen_locale_supported" CHECK ("user"."seen_locale" in ('en', 'de'));--> statement-breakpoint
-- Until now every account got 'en' by default; nobody chose it, so it means "automatic" (D33).
UPDATE "user" SET "locale" = NULL;

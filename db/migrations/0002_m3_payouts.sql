CREATE TYPE "public"."payout_status" AS ENUM('none', 'action_required', 'in_review', 'ready', 'rejected');--> statement-breakpoint
ALTER TABLE "creators" ADD COLUMN "payout_status" "payout_status" DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "creators" DROP COLUMN "payouts_ready";
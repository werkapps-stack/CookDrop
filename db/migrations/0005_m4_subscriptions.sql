ALTER TABLE "orders" ALTER COLUMN "stripe_checkout_session_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "entitlements" ADD COLUMN "stripe_subscription_id" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "stripe_subscription_id" text;--> statement-breakpoint
CREATE INDEX "entitlements_stripe_subscription_id_index" ON "entitlements" USING btree ("stripe_subscription_id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_stripeInvoiceId_unique" UNIQUE("stripe_invoice_id");
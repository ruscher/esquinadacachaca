ALTER TABLE "age_verifications" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "restock_alerts" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "age_verifications" CASCADE;--> statement-breakpoint
DROP TABLE "restock_alerts" CASCADE;--> statement-breakpoint
ALTER TABLE "store_orders" ADD COLUMN "customer_cpf" text NOT NULL;--> statement-breakpoint
ALTER TABLE "store_orders" ADD COLUMN "customer_birth_date" date NOT NULL;--> statement-breakpoint
ALTER TABLE "store_orders" ADD COLUMN "age_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "store_orders" ADD COLUMN "age_checked_by" uuid;--> statement-breakpoint
ALTER TABLE "store_orders" ADD CONSTRAINT "store_orders_age_checked_by_users_id_fk" FOREIGN KEY ("age_checked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_orders" ADD CONSTRAINT "store_orders_age_checked" CHECK ("store_orders"."status" not in ('quoted', 'accepted') or "store_orders"."age_checked_at" is not null);--> statement-breakpoint
ALTER TABLE "store_orders" DROP COLUMN "age_provider";--> statement-breakpoint
ALTER TABLE "store_orders" DROP COLUMN "age_verified_at";
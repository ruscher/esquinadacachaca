CREATE TYPE "public"."fulfillment" AS ENUM('pickup', 'delivery');--> statement-breakpoint
CREATE TYPE "public"."stock_reason" AS ENUM('count', 'receipt', 'sale', 'loss', 'return', 'reserve', 'release');--> statement-breakpoint
CREATE TYPE "public"."store_order_status" AS ENUM('received', 'reviewing', 'awaiting_info', 'quoted', 'accepted', 'cancelled', 'expired');--> statement-breakpoint
CREATE TABLE "age_verifications" (
	"id" text PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"credential_hash" text NOT NULL,
	"verified_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "age_verifications_credential_hash_unique" UNIQUE("credential_hash")
);
--> statement-breakpoint
CREATE TABLE "restock_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"variant_id" uuid NOT NULL,
	"email" text NOT NULL,
	"consent_version" text NOT NULL,
	"token_hash" text NOT NULL,
	"notified_at" timestamp with time zone,
	"unsubscribed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipping_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"label" text NOT NULL,
	"postal_from" text NOT NULL,
	"postal_to" text NOT NULL,
	"max_weight_g" integer NOT NULL,
	"price_cents" integer NOT NULL,
	"business_days" integer NOT NULL,
	"blocked" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shipping_rates_postal_format" CHECK ("shipping_rates"."postal_from" ~ '^[0-9]{8}$' and "shipping_rates"."postal_to" ~ '^[0-9]{8}$' and "shipping_rates"."postal_from" <= "shipping_rates"."postal_to"),
	CONSTRAINT "shipping_rates_values" CHECK ("shipping_rates"."max_weight_g" > 0 and "shipping_rates"."price_cents" >= 0 and "shipping_rates"."business_days" > 0)
);
--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"variant_id" uuid NOT NULL,
	"reason" "stock_reason" NOT NULL,
	"on_hand_delta" integer DEFAULT 0 NOT NULL,
	"reserved_delta" integer DEFAULT 0 NOT NULL,
	"order_id" uuid,
	"note" text,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "store_carts" (
	"id" text PRIMARY KEY NOT NULL,
	"items" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "store_order_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"status" "store_order_status" NOT NULL,
	"note" text,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "store_order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"sku" text NOT NULL,
	"product_name" text NOT NULL,
	"volume_ml" integer NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price_cents" integer,
	CONSTRAINT "store_order_items_quantity" CHECK ("store_order_items"."quantity" between 1 and 24)
);
--> statement-breakpoint
CREATE TABLE "store_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"attempt_key" text NOT NULL,
	"access_token_hash" text NOT NULL,
	"status" "store_order_status" DEFAULT 'received' NOT NULL,
	"payment_status" text DEFAULT 'not_started' NOT NULL,
	"shipment_status" text DEFAULT 'not_started' NOT NULL,
	"fulfillment" "fulfillment" NOT NULL,
	"contact_name" text NOT NULL,
	"contact_email" text,
	"contact_phone" text,
	"postal_code" text,
	"address" jsonb,
	"note" text,
	"known_subtotal_cents" integer NOT NULL,
	"pending_items" integer NOT NULL,
	"shipping_cents" integer,
	"shipping_days" integer,
	"total_cents" integer,
	"quote_cents" integer,
	"quote_shipping_cents" integer,
	"quote_note" text,
	"quote_valid_until" timestamp with time zone,
	"quoted_at" timestamp with time zone,
	"accepted_at" timestamp with time zone,
	"terms_version" text NOT NULL,
	"terms_accepted_at" timestamp with time zone NOT NULL,
	"age_provider" text NOT NULL,
	"age_verified_at" timestamp with time zone NOT NULL,
	"marketing_consent" boolean DEFAULT false NOT NULL,
	"notified_at" timestamp with time zone,
	"notify_attempts" integer DEFAULT 0 NOT NULL,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_orders_code_unique" UNIQUE("code"),
	CONSTRAINT "store_orders_attempt_key_unique" UNIQUE("attempt_key"),
	CONSTRAINT "store_orders_contact" CHECK ("store_orders"."contact_email" is not null or "store_orders"."contact_phone" is not null),
	CONSTRAINT "store_orders_delivery_address" CHECK ("store_orders"."fulfillment" = 'pickup' or ("store_orders"."postal_code" is not null and "store_orders"."address" is not null)),
	CONSTRAINT "store_orders_unpaid" CHECK ("store_orders"."payment_status" = 'not_started' and "store_orders"."shipment_status" = 'not_started')
);
--> statement-breakpoint
CREATE TABLE "store_products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"partner_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"line" text NOT NULL,
	"wood" text,
	"abv_tenths" integer,
	"description" text NOT NULL,
	"aroma" text[] DEFAULT '{}'::text[] NOT NULL,
	"flavor" text[] DEFAULT '{}'::text[] NOT NULL,
	"pairing" text[] DEFAULT '{}'::text[] NOT NULL,
	"photo_id" uuid,
	"source_url" text,
	"source_available" boolean,
	"source_checked_at" date,
	"published" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_products_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "store_variants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"sku" text NOT NULL,
	"volume_ml" integer NOT NULL,
	"partner_price_cents" integer,
	"price_cents" integer,
	"price_confirmed_at" timestamp with time zone,
	"source_available" boolean,
	"sellable" boolean DEFAULT true NOT NULL,
	"on_hand" integer,
	"reserved" integer DEFAULT 0 NOT NULL,
	"minimum" integer,
	"weight_g" integer,
	"width_cm" integer,
	"height_cm" integer,
	"length_cm" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_variants_sku_unique" UNIQUE("sku"),
	CONSTRAINT "store_variants_volume_positive" CHECK ("store_variants"."volume_ml" > 0),
	CONSTRAINT "store_variants_price_positive" CHECK ("store_variants"."price_cents" is null or "store_variants"."price_cents" > 0),
	CONSTRAINT "store_variants_partner_price_positive" CHECK ("store_variants"."partner_price_cents" is null or "store_variants"."partner_price_cents" > 0),
	CONSTRAINT "store_variants_stock_range" CHECK ("store_variants"."reserved" >= 0 and ("store_variants"."on_hand" is null or "store_variants"."reserved" <= "store_variants"."on_hand"))
);
--> statement-breakpoint
ALTER TABLE "partners" ADD COLUMN "slug" text;--> statement-breakpoint
ALTER TABLE "restock_alerts" ADD CONSTRAINT "restock_alerts_variant_id_store_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."store_variants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_variant_id_store_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."store_variants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_order_id_store_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."store_orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_order_events" ADD CONSTRAINT "store_order_events_order_id_store_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."store_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_order_events" ADD CONSTRAINT "store_order_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_order_items" ADD CONSTRAINT "store_order_items_order_id_store_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."store_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_order_items" ADD CONSTRAINT "store_order_items_variant_id_store_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."store_variants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_products" ADD CONSTRAINT "store_products_partner_id_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."partners"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_products" ADD CONSTRAINT "store_products_photo_id_media_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."media"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_variants" ADD CONSTRAINT "store_variants_product_id_store_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."store_products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "restock_alerts_variant_email_idx" ON "restock_alerts" USING btree ("variant_id","email");--> statement-breakpoint
CREATE INDEX "stock_movements_variant_idx" ON "stock_movements" USING btree ("variant_id","created_at");--> statement-breakpoint
CREATE INDEX "store_order_events_order_idx" ON "store_order_events" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE INDEX "store_order_items_order_idx" ON "store_order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "store_orders_status_idx" ON "store_orders" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "store_products_partner_external_idx" ON "store_products" USING btree ("partner_id","external_id");--> statement-breakpoint
CREATE INDEX "store_variants_product_idx" ON "store_variants" USING btree ("product_id");--> statement-breakpoint
ALTER TABLE "partners" ADD CONSTRAINT "partners_slug_unique" UNIQUE("slug");
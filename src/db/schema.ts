import { sql } from "drizzle-orm";
import { bigserial, boolean, check, date, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
const at = (name: string) => timestamp(name, { withTimezone: true });

/* ---------- Access ---------- */

export const role = pgEnum("role", ["admin", "editor", "operacional", "financeiro"]);

export const users = pgTable("users", {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull().unique(),
  name: text().notNull(),
  passwordHash: text("password_hash").notNull(),
  role: role().notNull(),
  totpSecret: text("totp_secret"),
  totpEnabledAt: at("totp_enabled_at"),
  // Last accepted TOTP time step: a code is never accepted twice.
  totpLastStep: integer("totp_last_step"),
  // Set with a provisional password; the panel admits only the password change until cleared.
  passwordChangeRequired: boolean("password_change_required").notNull().default(false),
  active: boolean().notNull().default(true),
  lastLoginAt: at("last_login_at"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const sessions = pgTable(
  "sessions",
  {
    // SHA-256 of the cookie token: a leaked table cannot be replayed.
    id: text().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mfaPassed: boolean("mfa_passed").notNull().default(false),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    lastSeenAt: at("last_seen_at").notNull().defaultNow(),
    expiresAt: at("expires_at").notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const passwordResets = pgTable("password_resets", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: at("expires_at").notNull(),
  usedAt: at("used_at"),
  createdAt: createdAt(),
});

export const rateLimits = pgTable("rate_limits", {
  key: text().primaryKey(),
  windowStart: at("window_start").notNull(),
  hits: integer().notNull(),
});

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    action: text().notNull(),
    entity: text().notNull(),
    entityId: text("entity_id"),
    detail: jsonb().$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index("audit_logs_created_idx").on(t.createdAt)],
);

/* ---------- Content ---------- */

export type MediaVariant = { width: number; avif?: string; webp: string };

export const media = pgTable("media", {
  id: uuid().primaryKey().defaultRandom(),
  // Pipeline photos use their catalog id; uploads get a generated one.
  slug: text().notNull().unique(),
  source: text({ enum: ["pipeline", "upload"] }).notNull(),
  width: integer().notNull(),
  height: integer().notNull(),
  variants: jsonb().$type<MediaVariant[]>().notNull(),
  alt: text().notNull(),
  category: text().notNull().default("geral"),
  focalX: integer("focal_x").notNull().default(50),
  focalY: integer("focal_y").notNull().default(50),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

const mediaRef = (name: string) => uuid(name).references(() => media.id, { onDelete: "restrict" });

export const founders = pgTable("founders", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  title: text().notNull(),
  summary: text().notNull(),
  biography: text().notNull(),
  photoId: mediaRef("photo_id"),
  instagram: text(),
  sortOrder: integer("sort_order").notNull().default(0),
  published: boolean().notNull().default(true),
  updatedAt: updatedAt(),
});

export const partnerTier = pgEnum("partner_tier", ["extra_premium", "premium", "prata"]);

export const partners = pgTable("partners", {
  id: uuid().primaryKey().defaultRandom(),
  // Stable key for catalog imports; partners without a store catalog keep it empty.
  slug: text().unique(),
  name: text().notNull(),
  tier: partnerTier().notNull(),
  description: text().notNull(),
  logoId: mediaRef("logo_id"),
  url: text(),
  sortOrder: integer("sort_order").notNull().default(0),
  published: boolean().notNull().default(true),
  updatedAt: updatedAt(),
});

export const postCategories = pgTable("post_categories", {
  id: uuid().primaryKey().defaultRandom(),
  slug: text().notNull().unique(),
  name: text().notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const posts = pgTable(
  "posts",
  {
    id: uuid().primaryKey().defaultRandom(),
    slug: text().notNull().unique(),
    title: text().notNull(),
    excerpt: text().notNull(),
    body: text().notNull(),
    coverId: mediaRef("cover_id"),
    categoryId: uuid("category_id").references(() => postCategories.id, { onDelete: "set null" }),
    author: text().notNull().default("Esquina da Cachaça"),
    // Null keeps the post a draft; a future date schedules it.
    publishedAt: at("published_at"),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("posts_published_idx").on(t.publishedAt)],
);

export const activityType = pgEnum("activity_type", ["course", "event", "experience"]);
export const activityStatus = pgEnum("activity_status", ["draft", "announced", "open", "closed", "cancelled"]);

export const activities = pgTable(
  "activities",
  {
    id: uuid().primaryKey().defaultRandom(),
    type: activityType().notNull(),
    slug: text().notNull().unique(),
    title: text().notNull(),
    summary: text().notNull(),
    description: text().notNull(),
    coverId: mediaRef("cover_id"),
    instructor: text(),
    workload: text(),
    startsAt: at("starts_at"),
    endsAt: at("ends_at"),
    scheduleNote: text("schedule_note"),
    location: text(),
    capacity: integer(),
    priceCents: integer("price_cents"),
    maxInstallments: integer("max_installments").notNull().default(1),
    status: activityStatus().notNull().default("draft"),
    registrationClosesAt: at("registration_closes_at"),
    seoDescription: text("seo_description"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("activities_capacity_positive", sql`${t.capacity} is null or ${t.capacity} > 0`),
    check("activities_price_positive", sql`${t.priceCents} is null or ${t.priceCents} > 0`),
    check("activities_installments_range", sql`${t.maxInstallments} between 1 and 12`),
    check("activities_open_has_price", sql`${t.status} <> 'open' or ${t.priceCents} is not null`),
  ],
);

export const menuCategories = pgTable("menu_categories", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  description: text(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const menuItems = pgTable("menu_items", {
  id: uuid().primaryKey().defaultRandom(),
  categoryId: uuid("category_id")
    .notNull()
    .references(() => menuCategories.id, { onDelete: "cascade" }),
  name: text().notNull(),
  description: text(),
  pairing: text(),
  priceCents: integer("price_cents"),
  photoId: mediaRef("photo_id"),
  available: boolean().notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  updatedAt: updatedAt(),
});

export const galleryItems = pgTable("gallery_items", {
  id: uuid().primaryKey().defaultRandom(),
  mediaId: mediaRef("media_id").notNull(),
  album: text({ enum: ["espaco", "momentos"] }).notNull(),
  caption: text(),
  sortOrder: integer("sort_order").notNull().default(0),
  published: boolean().notNull().default(true),
});

export const pages = pgTable("pages", {
  slug: text().primaryKey(),
  title: text().notNull(),
  lead: text(),
  body: text().notNull(),
  coverId: mediaRef("cover_id"),
  seoDescription: text("seo_description"),
  requiresApproval: boolean("requires_approval").notNull().default(false),
  updatedAt: updatedAt(),
});

export const settings = pgTable("settings", {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedAt: updatedAt(),
});

/* ---------- Commerce ---------- */

export const customers = pgTable("customers", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  email: text().notNull(),
  cpfCnpj: text("cpf_cnpj").notNull().unique(),
  phone: text(),
  asaasCustomerId: text("asaas_customer_id").unique(),
  anonymizedAt: at("anonymized_at"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const orderKind = pgEnum("order_kind", ["activity", "club"]);
// conflict: paid after its seat was released and no seat was left; needs a person.
export const orderStatus = pgEnum("order_status", ["pending", "confirmed", "expired", "cancelled", "refunded", "conflict"]);
export const billingType = pgEnum("billing_type", ["PIX", "CREDIT_CARD", "BOLETO"]);

export const orders = pgTable(
  "orders",
  {
    id: uuid().primaryKey().defaultRandom(),
    code: text().notNull().unique(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    kind: orderKind().notNull(),
    activityId: uuid("activity_id").references(() => activities.id, { onDelete: "restrict" }),
    description: text().notNull(),
    // Contact given with this order: confirmations go here, and a later form
    // with the same CPF never rewrites who an earlier order belongs to.
    contactName: text("contact_name").notNull(),
    contactEmail: text("contact_email").notNull(),
    contactPhone: text("contact_phone"),
    amountCents: integer("amount_cents").notNull(),
    installments: integer().notNull().default(1),
    billingType: billingType("billing_type").notNull(),
    status: orderStatus().notNull().default("pending"),
    holdExpiresAt: at("hold_expires_at"),
    asaasSubscriptionId: text("asaas_subscription_id").unique(),
    // SHA-256 of the token in the customer's order link.
    accessTokenHash: text("access_token_hash").notNull(),
    termsVersion: text("terms_version").notNull(),
    termsAcceptedAt: at("terms_accepted_at").notNull(),
    adultConfirmed: boolean("adult_confirmed").notNull(),
    reviewNote: text("review_note"),
    confirmedAt: at("confirmed_at"),
    confirmationEmailAt: at("confirmation_email_at"),
    confirmationEmailAttempts: integer("confirmation_email_attempts").notNull().default(0),
    closedAt: at("closed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("orders_activity_status_idx").on(t.activityId, t.status),
    index("orders_status_hold_idx").on(t.status, t.holdExpiresAt),
    check("orders_amount_positive", sql`${t.amountCents} > 0`),
    check("orders_kind_activity", sql`(${t.kind} = 'activity') = (${t.activityId} is not null)`),
  ],
);

export const payments = pgTable(
  "payments",
  {
    id: uuid().primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    asaasPaymentId: text("asaas_payment_id").notNull().unique(),
    status: text().notNull(),
    billingType: text("billing_type").notNull(),
    valueCents: integer("value_cents").notNull(),
    netValueCents: integer("net_value_cents"),
    dueDate: date("due_date").notNull(),
    invoiceUrl: text("invoice_url"),
    paidAt: at("paid_at"),
    refundedCents: integer("refunded_cents").notNull().default(0),
    deleted: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("payments_order_idx").on(t.orderId)],
);

export const paymentEvents = pgTable(
  "payment_events",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    asaasEventId: text("asaas_event_id").notNull().unique(),
    event: text().notNull(),
    resourceId: text("resource_id"),
    payload: jsonb().notNull(),
    receivedAt: at("received_at").notNull().defaultNow(),
    processedAt: at("processed_at"),
    attempts: integer().notNull().default(0),
    lastError: text("last_error"),
  },
  (t) => [index("payment_events_pending_idx").on(t.processedAt)],
);

export const refunds = pgTable("refunds", {
  id: uuid().primaryKey().defaultRandom(),
  paymentId: uuid("payment_id")
    .notNull()
    .references(() => payments.id, { onDelete: "restrict" }),
  amountCents: integer("amount_cents").notNull(),
  reason: text().notNull(),
  requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "set null" }),
  // Empty while the gateway call is in flight or its outcome is unknown.
  settledAt: at("settled_at"),
  createdAt: createdAt(),
});

/* ---------- Visitors ---------- */

export const contactMessages = pgTable(
  "contact_messages",
  {
    id: uuid().primaryKey().defaultRandom(),
    topic: text({ enum: ["contato", "curso", "evento", "parceria", "privacidade"] }).notNull(),
    name: text().notNull(),
    email: text().notNull(),
    phone: text(),
    message: text().notNull(),
    activityId: uuid("activity_id").references(() => activities.id, { onDelete: "set null" }),
    handledAt: at("handled_at"),
    handledBy: uuid("handled_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("contact_messages_created_idx").on(t.createdAt)],
);

export const newsletterSubscriptions = pgTable(
  "newsletter_subscriptions",
  {
    id: uuid().primaryKey().defaultRandom(),
    email: text().notNull(),
    consentVersion: text("consent_version").notNull(),
    consentedAt: at("consented_at").notNull().defaultNow(),
    unsubscribedAt: at("unsubscribed_at"),
  },
  (t) => [uniqueIndex("newsletter_email_idx").on(t.email)],
);

/* ---------- Store ---------- */

// One seller (Esquina da Cachaça LTDA); partners only supply the catalog.
export const storeProducts = pgTable(
  "store_products",
  {
    id: uuid().primaryKey().defaultRandom(),
    partnerId: uuid("partner_id")
      .notNull()
      .references(() => partners.id, { onDelete: "restrict" }),
    // The partner's own product id; imports match on (partner, external id).
    externalId: text("external_id").notNull(),
    slug: text().notNull().unique(),
    name: text().notNull(),
    line: text().notNull(),
    wood: text(),
    abvTenths: integer("abv_tenths"),
    description: text().notNull(),
    aroma: text().array().notNull().default(sql`'{}'::text[]`),
    flavor: text().array().notNull().default(sql`'{}'::text[]`),
    pairing: text().array().notNull().default(sql`'{}'::text[]`),
    photoId: mediaRef("photo_id"),
    sourceUrl: text("source_url"),
    // What the partner's catalog said at the last import; null when it said nothing.
    sourceAvailable: boolean("source_available"),
    sourceCheckedAt: date("source_checked_at"),
    published: boolean().notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("store_products_partner_external_idx").on(t.partnerId, t.externalId)],
);

export const storeVariants = pgTable(
  "store_variants",
  {
    id: uuid().primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => storeProducts.id, { onDelete: "restrict" }),
    sku: text().notNull().unique(),
    volumeMl: integer("volume_ml").notNull(),
    // The partner's reference price; it never sets the store price by itself.
    partnerPriceCents: integer("partner_price_cents"),
    // Null until a person confirms the store price.
    priceCents: integer("price_cents"),
    priceConfirmedAt: at("price_confirmed_at"),
    sourceAvailable: boolean("source_available"),
    // The store's own decision to offer this SKU.
    sellable: boolean().notNull().default(true),
    // Null while the shelf was never counted: unknown, never infinite.
    onHand: integer("on_hand"),
    reserved: integer().notNull().default(0),
    minimum: integer(),
    weightG: integer("weight_g"),
    widthCm: integer("width_cm"),
    heightCm: integer("height_cm"),
    lengthCm: integer("length_cm"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("store_variants_product_idx").on(t.productId),
    check("store_variants_volume_positive", sql`${t.volumeMl} > 0`),
    check("store_variants_price_positive", sql`${t.priceCents} is null or ${t.priceCents} > 0`),
    check("store_variants_partner_price_positive", sql`${t.partnerPriceCents} is null or ${t.partnerPriceCents} > 0`),
    check("store_variants_stock_range", sql`${t.reserved} >= 0 and (${t.onHand} is null or ${t.reserved} <= ${t.onHand})`),
  ],
);

export const stockReason = pgEnum("stock_reason", ["count", "receipt", "sale", "loss", "return", "reserve", "release"]);

/** Ledger of every change to a SKU's shelf or reservations; the variant row holds the running totals. */
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => storeVariants.id, { onDelete: "restrict" }),
    reason: stockReason().notNull(),
    onHandDelta: integer("on_hand_delta").notNull().default(0),
    reservedDelta: integer("reserved_delta").notNull().default(0),
    orderId: uuid("order_id").references(() => storeOrders.id, { onDelete: "restrict" }),
    note: text(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("stock_movements_variant_idx").on(t.variantId, t.createdAt)],
);

export const storeCarts = pgTable("store_carts", {
  // SHA-256 of the cart cookie.
  id: text().primaryKey(),
  items: jsonb().$type<{ variantId: string; quantity: number }[]>().notNull(),
  updatedAt: updatedAt(),
});

/** An age check passed through a provider, bound to the visitor's cookie; only the outcome is kept. */
export const ageVerifications = pgTable("age_verifications", {
  // SHA-256 of the cookie token.
  id: text().primaryKey(),
  provider: text().notNull(),
  // Hash of the provider's credential id: a credential is accepted once.
  credentialHash: text("credential_hash").notNull().unique(),
  verifiedAt: at("verified_at").notNull(),
  expiresAt: at("expires_at").notNull(),
});

// received -> reviewing -> (awaiting_info) -> quoted -> accepted; cancelled or expired close it.
export const storeOrderStatus = pgEnum("store_order_status", ["received", "reviewing", "awaiting_info", "quoted", "accepted", "cancelled", "expired"]);
export const fulfillment = pgEnum("fulfillment", ["pickup", "delivery"]);

export type StoreAddress = { street: string; number: string; complement: string; district: string; city: string; region: string };

export const storeOrders = pgTable(
  "store_orders",
  {
    id: uuid().primaryKey().defaultRandom(),
    code: text().notNull().unique(),
    // One submission attempt: a double tap or a resend finds the order it already made.
    attemptKey: text("attempt_key").notNull().unique(),
    accessTokenHash: text("access_token_hash").notNull(),
    status: storeOrderStatus().notNull().default("received"),
    // Requests are never charged; the paid phase widens these with its own migration.
    paymentStatus: text("payment_status").notNull().default("not_started"),
    shipmentStatus: text("shipment_status").notNull().default("not_started"),
    fulfillment: fulfillment().notNull(),
    contactName: text("contact_name").notNull(),
    contactEmail: text("contact_email"),
    contactPhone: text("contact_phone"),
    postalCode: text("postal_code"),
    address: jsonb().$type<StoreAddress>(),
    note: text(),
    // Totals at submission, computed on the server. Null when an item or the freight is unknown.
    knownSubtotalCents: integer("known_subtotal_cents").notNull(),
    pendingItems: integer("pending_items").notNull(),
    shippingCents: integer("shipping_cents"),
    shippingDays: integer("shipping_days"),
    totalCents: integer("total_cents"),
    quoteCents: integer("quote_cents"),
    quoteShippingCents: integer("quote_shipping_cents"),
    quoteNote: text("quote_note"),
    quoteValidUntil: at("quote_valid_until"),
    quotedAt: at("quoted_at"),
    acceptedAt: at("accepted_at"),
    termsVersion: text("terms_version").notNull(),
    termsAcceptedAt: at("terms_accepted_at").notNull(),
    ageProvider: text("age_provider").notNull(),
    ageVerifiedAt: at("age_verified_at").notNull(),
    marketingConsent: boolean("marketing_consent").notNull().default(false),
    notifiedAt: at("notified_at"),
    notifyAttempts: integer("notify_attempts").notNull().default(0),
    closedAt: at("closed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("store_orders_status_idx").on(t.status, t.createdAt),
    check("store_orders_contact", sql`${t.contactEmail} is not null or ${t.contactPhone} is not null`),
    check("store_orders_delivery_address", sql`${t.fulfillment} = 'pickup' or (${t.postalCode} is not null and ${t.address} is not null)`),
    check("store_orders_unpaid", sql`${t.paymentStatus} = 'not_started' and ${t.shipmentStatus} = 'not_started'`),
  ],
);

/** What the customer saw when submitting: later catalog edits never change it. */
export const storeOrderItems = pgTable(
  "store_order_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => storeOrders.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => storeVariants.id, { onDelete: "restrict" }),
    sku: text().notNull(),
    productName: text("product_name").notNull(),
    volumeMl: integer("volume_ml").notNull(),
    quantity: integer().notNull(),
    unitPriceCents: integer("unit_price_cents"),
  },
  (t) => [index("store_order_items_order_idx").on(t.orderId), check("store_order_items_quantity", sql`${t.quantity} between 1 and 24`)],
);

export const storeOrderEvents = pgTable(
  "store_order_events",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => storeOrders.id, { onDelete: "cascade" }),
    status: storeOrderStatus().notNull(),
    note: text(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("store_order_events_order_idx").on(t.orderId, t.createdAt)],
);

export const restockAlerts = pgTable(
  "restock_alerts",
  {
    id: uuid().primaryKey().defaultRandom(),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => storeVariants.id, { onDelete: "cascade" }),
    email: text().notNull(),
    consentVersion: text("consent_version").notNull(),
    // SHA-256 of the token in the unsubscribe link.
    tokenHash: text("token_hash").notNull(),
    notifiedAt: at("notified_at"),
    unsubscribedAt: at("unsubscribed_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("restock_alerts_variant_email_idx").on(t.variantId, t.email)],
);

/** Delivery table kept by the store: a postal code range, a weight ceiling, a price and a lead time. */
export const shippingRates = pgTable(
  "shipping_rates",
  {
    id: uuid().primaryKey().defaultRandom(),
    label: text().notNull(),
    postalFrom: text("postal_from").notNull(),
    postalTo: text("postal_to").notNull(),
    maxWeightG: integer("max_weight_g").notNull(),
    priceCents: integer("price_cents").notNull(),
    businessDays: integer("business_days").notNull(),
    // A route the store refuses to deliver to; a request there falls back to pickup.
    blocked: boolean().notNull().default(false),
    active: boolean().notNull().default(true),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("shipping_rates_postal_format", sql`${t.postalFrom} ~ '^[0-9]{8}$' and ${t.postalTo} ~ '^[0-9]{8}$' and ${t.postalFrom} <= ${t.postalTo}`),
    check("shipping_rates_values", sql`${t.maxWeightG} > 0 and ${t.priceCents} >= 0 and ${t.businessDays} > 0`),
  ],
);

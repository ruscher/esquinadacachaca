import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { settings } from "../db/schema";

const digits = z.string().regex(/^\d{10,13}$/, "Somente dígitos, com DDI e DDD");
const optionalUrl = z.union([z.url({ protocol: /^https$/ }), z.literal("")]);

export const siteSchema = z.object({
  phoneDisplay: z.string().min(8).max(30),
  whatsapp: digits,
  email: z.email(),
  street: z.string().min(3).max(120),
  district: z.string().min(2).max(80),
  city: z.string().min(2).max(80),
  region: z.string().length(2),
  postalCode: z.string().max(12),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  hours: z.array(z.object({ days: z.string().min(2).max(60), time: z.string().min(2).max(60) })).max(10),
  instagram: z
    .string()
    .regex(/^[\w.]{1,30}$/)
    .or(z.literal("")),
  facebook: z
    .string()
    .regex(/^[\w.]{1,50}$/)
    .or(z.literal("")),
  googleMapsUrl: optionalUrl,
  wazeUrl: optionalUrl,
  directions: z.string().max(600),
});

export const clubSchema = z.object({
  enabled: z.boolean(),
  priceCents: z.number().int().positive(),
  headline: z.string().min(3).max(160),
  intro: z.string().max(600),
  perks: z.array(z.string().min(2).max(160)).max(12),
  benefits: z.array(z.object({ title: z.string().min(2).max(40), description: z.string().min(2).max(120) })).max(8),
});

export const paymentSchema = z.object({
  pix: z.boolean(),
  creditCard: z.boolean(),
  boleto: z.boolean(),
  holdMinutes: z
    .number()
    .int()
    .min(15)
    .max(24 * 60),
  // Covers boleto clearing: up to 3 business days, plus a weekend.
  boletoHoldDays: z.number().int().min(5).max(10),
});

export const homeSchema = z.object({
  heroTitle: z.string().min(3).max(120),
  heroSubtitle: z.string().max(200),
  heroImage: z.string().min(1),
  signature: z.string().max(200),
});

export const coursesSchema = z.object({
  agendaNotice: z.string().min(3).max(160),
  intro: z.string().max(600),
  modalities: z.array(z.object({ title: z.string().min(2).max(60), description: z.string().min(2).max(160) })).max(12),
});

export const storeSchema = z.object({
  // Where deliveries leave from; confirm with the team that ships before relying on it.
  originPostalCode: z.string().regex(/^\d{8}$/),
  pickupEnabled: z.boolean(),
  pickupInstructions: z.string().min(10).max(600),
  quoteValidityDays: z.number().int().min(1).max(30),
});

const SCHEMAS = { site: siteSchema, club: clubSchema, payments: paymentSchema, home: homeSchema, courses: coursesSchema, store: storeSchema } as const;
export type SettingKey = keyof typeof SCHEMAS;
export type SettingValue<K extends SettingKey> = z.infer<(typeof SCHEMAS)[K]>;

/** Reads one settings document; a missing or malformed row is a deployment error. */
export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, key) });
  if (!row) throw new Error(`Setting "${key}" is missing: run the content seed`);
  return SCHEMAS[key].parse(row.value) as SettingValue<K>;
}

export async function saveSetting<K extends SettingKey>(key: K, value: SettingValue<K>): Promise<void> {
  const parsed = SCHEMAS[key].parse(value);
  await db
    .insert(settings)
    .values({ key, value: parsed })
    .onConflictDoUpdate({ target: settings.key, set: { value: parsed, updatedAt: new Date() } });
}

export function whatsappLink(number: string, message?: string): string {
  const query = message ? `?text=${encodeURIComponent(message)}` : "";
  return `https://wa.me/${number}${query}`;
}

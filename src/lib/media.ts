import { BLOB_READ_WRITE_TOKEN, UPLOAD_DIR } from "astro:env/server";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { del, put } from "@vercel/blob";
import { desc, eq, inArray } from "drizzle-orm";
import sharp from "sharp";
import { db } from "../db";
import { type MediaVariant, media } from "../db/schema";

export type Picture = Pick<typeof media.$inferSelect, "id" | "slug" | "width" | "height" | "variants" | "alt" | "focalX" | "focalY">;

export const PICTURE_COLUMNS = {
  id: media.id,
  slug: media.slug,
  width: media.width,
  height: media.height,
  variants: media.variants,
  alt: media.alt,
  focalX: media.focalX,
  focalY: media.focalY,
} as const;

export async function picturesById(ids: (string | null | undefined)[]): Promise<Map<string, Picture>> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (wanted.length === 0) return new Map();
  const rows = await db.select(PICTURE_COLUMNS).from(media).where(inArray(media.id, wanted));
  return new Map(rows.map((row) => [row.id, row]));
}

export async function picturesBySlug(slugs: string[]): Promise<Map<string, Picture>> {
  if (slugs.length === 0) return new Map();
  const rows = await db.select(PICTURE_COLUMNS).from(media).where(inArray(media.slug, slugs));
  return new Map(rows.map((row) => [row.slug, row]));
}

export function srcset(variants: MediaVariant[], format: "avif" | "webp"): string {
  return variants
    .filter((variant) => variant[format])
    .map((variant) => `${variant[format]} ${variant.width}w`)
    .join(", ");
}

export function largestUrl(picture: Picture): string {
  const sorted = [...picture.variants].sort((a, b) => b.width - a.width);
  return sorted[0]?.webp ?? "";
}

/** A variant around the requested width, for Open Graph and e-mails. */
export function urlNear(picture: Picture, width: number): string {
  const sorted = [...picture.variants].sort((a, b) => a.width - b.width);
  return (sorted.find((variant) => variant.width >= width) ?? sorted.at(-1))?.webp ?? "";
}

export function focalClasses(picture: Pick<Picture, "focalX" | "focalY">): string {
  const snap = (value: number) => Math.min(100, Math.max(0, Math.round(value / 10) * 10));
  return `fx-${snap(picture.focalX)} fy-${snap(picture.focalY)}`;
}

/* ---------- Uploads ---------- */

// Vercel Functions refuse request bodies over 4.5 MB, multipart overhead included.
export const UPLOAD_LIMIT_BYTES = 4 * 1024 * 1024;
const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp", "avif"]);
const WIDTHS = [480, 768, 1080, 1440, 1920, 2400];
const LONG_EDGE = 2400;

export class UploadError extends Error {}

function ignoreMissing(error: NodeJS.ErrnoException): void {
  if (error.code !== "ENOENT") throw error;
}

async function store(key: string, body: Buffer, contentType: string): Promise<string> {
  if (BLOB_READ_WRITE_TOKEN) {
    const blob = await put(key, body, {
      access: "public",
      contentType,
      addRandomSuffix: false,
      allowOverwrite: false,
      cacheControlMaxAge: 31_536_000,
      token: BLOB_READ_WRITE_TOKEN,
    });
    return blob.url;
  }
  if (import.meta.env.PROD) throw new UploadError("Armazenamento de imagens não configurado (BLOB_READ_WRITE_TOKEN).");
  const path = join(UPLOAD_DIR, key);
  await mkdir(join(UPLOAD_DIR, "media"), { recursive: true });
  await writeFile(path, body);
  return `/${key}`;
}

async function remove(urls: string[]): Promise<void> {
  if (BLOB_READ_WRITE_TOKEN) {
    await del(urls, { token: BLOB_READ_WRITE_TOKEN });
    return;
  }
  await Promise.all(urls.map((url) => unlink(join(UPLOAD_DIR, url.replace(/^\/media\//, "media/"))).catch(ignoreMissing)));
}

/**
 * Decodes an image with sharp (the decoder is the type check: anything it
 * cannot read is refused), drops its metadata and stores AVIF and WebP
 * variants under fresh keys.
 */
async function encodeVariants(file: File): Promise<{ width: number; height: number; variants: MediaVariant[] }> {
  if (file.size === 0) throw new UploadError("Selecione uma imagem.");
  if (file.size > UPLOAD_LIMIT_BYTES) throw new UploadError("A imagem deve ter até 4 MB.");
  const input = Buffer.from(await file.arrayBuffer());
  const meta = await sharp(input, { limitInputPixels: 60_000_000, failOn: "error" })
    .metadata()
    .catch(() => null);
  if (!meta?.format || !ACCEPTED_FORMATS.has(meta.format)) throw new UploadError("Envie JPEG, PNG, WebP ou AVIF.");

  const oriented = await sharp(input, { limitInputPixels: 60_000_000 }).rotate().toColorspace("srgb").toBuffer({ resolveWithObject: true });
  const { width, height } = oriented.info;
  const largest = Math.min(width, Math.floor((LONG_EDGE * width) / Math.max(width, height)));
  const ladder = [...new Set([...WIDTHS.filter((w) => w < largest), largest])];
  const key = crypto.randomUUID();
  const variants: MediaVariant[] = [];
  for (const target of ladder) {
    const resized = sharp(oriented.data).resize({ width: target, withoutEnlargement: true });
    const [avif, webp] = await Promise.all([resized.clone().avif({ quality: 50, effort: 4 }).toBuffer(), resized.clone().webp({ quality: 80 }).toBuffer()]);
    variants.push({
      width: target,
      avif: await store(`media/${key}-${target}.avif`, avif, "image/avif"),
      webp: await store(`media/${key}-${target}.webp`, webp, "image/webp"),
    });
  }
  return { width: largest, height: Math.round((height * largest) / width), variants };
}

function storedFiles(variants: MediaVariant[]): string[] {
  return variants.flatMap((variant) => [variant.webp, variant.avif].filter((url): url is string => Boolean(url)));
}

export async function ingestUpload(file: File, alt: string, category: string, userId: string): Promise<Picture> {
  const encoded = await encodeVariants(file);
  const id = crypto.randomUUID();
  const [row] = await db
    .insert(media)
    .values({ id, slug: `upload-${id}`, source: "upload", ...encoded, alt, category, createdBy: userId })
    .returning(PICTURE_COLUMNS);
  if (!row) throw new Error("Media insert returned no row");
  return row;
}

/** Swaps the file behind a picture; every page using it shows the new one. */
export async function replacePicture(id: string, file: File): Promise<void> {
  const current = await db.query.media.findFirst({ where: eq(media.id, id) });
  if (!current) throw new UploadError("Imagem não encontrada.");
  const encoded = await encodeVariants(file);
  await db
    .update(media)
    .set({ ...encoded, source: "upload" })
    .where(eq(media.id, id));
  if (current.source === "upload") await remove(storedFiles(current.variants));
}

/** Deletes an uploaded picture; refuses while content still references it. */
export async function deleteUpload(id: string): Promise<"deleted" | "in-use" | "not-upload"> {
  const row = await db.query.media.findFirst({ where: eq(media.id, id) });
  if (row?.source !== "upload") return "not-upload";
  try {
    await db.delete(media).where(eq(media.id, id));
  } catch (error) {
    if ((error as { cause?: { code?: string } }).cause?.code === "23503") return "in-use";
    throw error;
  }
  await remove(storedFiles(row.variants));
  return "deleted";
}

/** Serves a locally stored upload in development (no Blob token). */
export async function readLocalUpload(name: string): Promise<Buffer | null> {
  if (!/^[0-9a-f-]{36}-\d{2,4}\.(avif|webp)$/.test(name)) return null;
  return readFile(join(UPLOAD_DIR, "media", name)).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
}

/* ---------- Admin forms ---------- */

export async function mediaLibrary(): Promise<Picture[]> {
  return db.select(PICTURE_COLUMNS).from(media).orderBy(desc(media.createdAt), media.slug);
}

/**
 * The picture a MediaPicker field resolved to: a fresh upload wins over the
 * library choice. Returns null when nothing was chosen.
 */
export async function pickedMedia(form: FormData, name: string, userId: string, category: string): Promise<string | null> {
  const upload = form.get(`${name}Upload`);
  if (upload instanceof File && upload.size > 0) {
    const alt = String(form.get(`${name}Alt`) ?? "").trim();
    if (alt.length < 3) throw new UploadError("Descreva a nova imagem (texto alternativo) para quem não pode vê-la.");
    return (await ingestUpload(upload, alt.slice(0, 200), category, userId)).id;
  }
  const chosen = String(form.get(name) ?? "");
  if (!chosen) return null;
  const exists = await db.query.media.findFirst({ where: eq(media.id, chosen), columns: { id: true } });
  if (!exists) throw new UploadError("A imagem escolhida não existe mais.");
  return exists.id;
}

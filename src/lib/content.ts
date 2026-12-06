import { and, asc, desc, eq, gt, ilike, inArray, isNotNull, lte, ne, or, sql } from "drizzle-orm";
import { db } from "../db";
import { activities, founders, galleryItems, media, menuCategories, menuItems, pages, partners, postCategories, posts } from "../db/schema";
import { PICTURE_COLUMNS, type Picture, picturesById } from "./media";
import { seatsTaken } from "./seats";

export async function getPage(slug: string) {
  const page = await db.query.pages.findFirst({ where: eq(pages.slug, slug) });
  if (!page) return null;
  const pictures = await picturesById([page.coverId]);
  return { ...page, cover: page.coverId ? (pictures.get(page.coverId) ?? null) : null };
}

export async function getFounders() {
  const rows = await db.query.founders.findMany({ where: eq(founders.published, true), orderBy: [asc(founders.sortOrder)] });
  const pictures = await picturesById(rows.map((row) => row.photoId));
  return rows.map((row) => ({ ...row, photo: row.photoId ? (pictures.get(row.photoId) ?? null) : null }));
}

export async function getPartners() {
  const rows = await db.query.partners.findMany({ where: eq(partners.published, true), orderBy: [asc(partners.sortOrder)] });
  const pictures = await picturesById(rows.map((row) => row.logoId));
  return rows.map((row) => ({ ...row, logo: row.logoId ? (pictures.get(row.logoId) ?? null) : null }));
}

export async function getGallery(album: "espaco" | "momentos", limit?: number) {
  const query = db
    .select({ picture: PICTURE_COLUMNS, caption: galleryItems.caption, id: galleryItems.id })
    .from(galleryItems)
    .innerJoin(media, eq(media.id, galleryItems.mediaId))
    .where(and(eq(galleryItems.album, album), eq(galleryItems.published, true)))
    .orderBy(asc(galleryItems.sortOrder));
  return limit ? query.limit(limit) : query;
}

/** True when a post went live or an activity started, ended or closed registration since `since`. */
export async function clockChangedContent(since: Date): Promise<boolean> {
  const now = new Date();
  const [post] = await db
    .select({ id: posts.id })
    .from(posts)
    .where(and(gt(posts.publishedAt, since), lte(posts.publishedAt, now)))
    .limit(1);
  if (post) return true;
  const [activity] = await db
    .select({ id: activities.id })
    .from(activities)
    .where(
      or(
        and(gt(activities.startsAt, since), lte(activities.startsAt, now)),
        and(gt(activities.endsAt, since), lte(activities.endsAt, now)),
        and(gt(activities.registrationClosesAt, since), lte(activities.registrationClosesAt, now)),
      ),
    )
    .limit(1);
  return Boolean(activity);
}

/* ---------- Pingou Notícia ---------- */

const livePost = () => and(isNotNull(posts.publishedAt), lte(posts.publishedAt, new Date()));

export async function getPostCategories() {
  return db.select().from(postCategories).orderBy(asc(postCategories.sortOrder));
}

export type PostCard = Awaited<ReturnType<typeof listPosts>>["items"][number];

type PostQuery = {
  category?: string | undefined;
  search?: string | undefined;
  page?: number | undefined;
  perPage?: number | undefined;
  exclude?: string | undefined;
};

export async function listPosts(options: PostQuery = {}) {
  const perPage = options.perPage ?? 9;
  const page = Math.max(1, options.page ?? 1);
  const conditions = [livePost()];
  if (options.category) conditions.push(eq(postCategories.slug, options.category));
  if (options.exclude) conditions.push(ne(posts.id, options.exclude));
  if (options.search) {
    const pattern = `%${options.search.replace(/[%_\\]/g, (char) => `\\${char}`)}%`;
    conditions.push(or(ilike(posts.title, pattern), ilike(posts.excerpt, pattern), ilike(posts.body, pattern)));
  }
  const where = and(...conditions);
  const rows = await db
    .select({
      id: posts.id,
      slug: posts.slug,
      title: posts.title,
      excerpt: posts.excerpt,
      publishedAt: posts.publishedAt,
      coverId: posts.coverId,
      categoryName: postCategories.name,
      categorySlug: postCategories.slug,
    })
    .from(posts)
    .leftJoin(postCategories, eq(postCategories.id, posts.categoryId))
    .where(where)
    .orderBy(desc(posts.publishedAt))
    .limit(perPage)
    .offset((page - 1) * perPage);
  const [total] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(posts)
    .leftJoin(postCategories, eq(postCategories.id, posts.categoryId))
    .where(where);
  const pictures = await picturesById(rows.map((row) => row.coverId));
  return {
    items: rows.map((row) => ({ ...row, publishedAt: row.publishedAt as Date, cover: row.coverId ? (pictures.get(row.coverId) ?? null) : null })),
    total: total?.count ?? 0,
    pages: Math.max(1, Math.ceil((total?.count ?? 0) / perPage)),
  };
}

export async function getPost(slug: string) {
  const row = await db
    .select({ post: posts, categoryName: postCategories.name, categorySlug: postCategories.slug })
    .from(posts)
    .leftJoin(postCategories, eq(postCategories.id, posts.categoryId))
    .where(and(eq(posts.slug, slug), livePost()))
    .limit(1);
  const found = row[0];
  if (!found) return null;
  const pictures = await picturesById([found.post.coverId]);
  return {
    ...found.post,
    publishedAt: found.post.publishedAt as Date,
    categoryName: found.categoryName,
    categorySlug: found.categorySlug,
    cover: found.post.coverId ? (pictures.get(found.post.coverId) ?? null) : null,
  };
}

/* ---------- Courses, events and experiences ---------- */

export type ActivityType = (typeof activities.$inferSelect)["type"];
const PUBLIC_STATUSES = ["announced", "open", "closed"] as const;

export const ACTIVITY_PATHS: Record<ActivityType, string> = { course: "/cursos", event: "/agenda", experience: "/agenda" };

export type ActivityCard = Awaited<ReturnType<typeof listActivities>>[number];

/** Public activities that have not ended (or have no date yet), soonest first. */
export async function listActivities(types: ActivityType[], limit = 24) {
  const now = new Date();
  const rows = await db
    .select()
    .from(activities)
    .where(
      and(
        inArray(activities.type, types),
        inArray(activities.status, [...PUBLIC_STATUSES]),
        or(sql`${activities.startsAt} is null`, sql`coalesce(${activities.endsAt}, ${activities.startsAt}) >= ${now.toISOString()}::timestamptz`),
      ),
    )
    .orderBy(sql`${activities.startsAt} asc nulls last`)
    .limit(limit);
  const pictures = await picturesById(rows.map((row) => row.coverId));
  return rows.map((row) => ({ ...row, cover: row.coverId ? (pictures.get(row.coverId) ?? null) : null }));
}

export async function getActivity(types: ActivityType[], slug: string) {
  const row = await db.query.activities.findFirst({
    where: and(eq(activities.slug, slug), inArray(activities.type, types), inArray(activities.status, [...PUBLIC_STATUSES, "cancelled"])),
  });
  if (!row) return null;
  const pictures = await picturesById([row.coverId]);
  const taken = row.capacity ? await seatsTaken(db, row.id) : 0;
  return {
    ...row,
    cover: row.coverId ? (pictures.get(row.coverId) ?? null) : null,
    seatsLeft: row.capacity ? Math.max(0, row.capacity - taken) : null,
  };
}

export type RegistrationState = "open" | "sold-out" | "closed" | "announced" | "cancelled" | "past";

/** What the visitor can do with an activity right now; the checkout re-checks it in a transaction. */
export function registrationState(activity: {
  status: string;
  startsAt: Date | null;
  registrationClosesAt: Date | null;
  priceCents: number | null;
  seatsLeft: number | null;
}): RegistrationState {
  const now = Date.now();
  if (activity.status === "cancelled") return "cancelled";
  if (activity.startsAt && activity.startsAt.getTime() < now) return "past";
  if (activity.status === "announced") return "announced";
  if (activity.status !== "open" || activity.priceCents === null) return "closed";
  if (activity.registrationClosesAt && activity.registrationClosesAt.getTime() < now) return "closed";
  if (activity.seatsLeft === 0) return "sold-out";
  return "open";
}

/* ---------- Menu ---------- */

export async function getMenu() {
  const categories = await db.select().from(menuCategories).orderBy(asc(menuCategories.sortOrder));
  const items = await db.select().from(menuItems).where(eq(menuItems.available, true)).orderBy(asc(menuItems.sortOrder));
  const pictures = await picturesById(items.map((item) => item.photoId));
  return categories
    .map((category) => ({
      ...category,
      items: items
        .filter((item) => item.categoryId === category.id)
        .map((item) => ({ ...item, photo: item.photoId ? (pictures.get(item.photoId) ?? null) : null })),
    }))
    .filter((category) => category.items.length > 0);
}

export type { Picture };

import type { APIRoute } from "astro";
import { and, inArray, isNotNull, lte } from "drizzle-orm";
import { db } from "../db";
import { activities, posts } from "../db/schema";
import { ACTIVITY_PATHS } from "../lib/content";

const STATIC_PATHS = [
  "/",
  "/a-esquina",
  "/restaurante",
  "/cardapio",
  "/bar-lamparina",
  "/emporio",
  "/fundadores",
  "/cursos",
  "/agenda",
  "/clube",
  "/pingou-noticia",
  "/galeria",
  "/parceiros",
  "/contato",
  "/privacidade",
  "/cookies",
  "/termos",
  "/cancelamento",
  "/reembolso",
  "/consumo-responsavel",
];

export const GET: APIRoute = async ({ site, url, cache }) => {
  const origin = site ?? url;
  const [postRows, activityRows] = await Promise.all([
    db
      .select({ slug: posts.slug, updatedAt: posts.updatedAt })
      .from(posts)
      .where(and(isNotNull(posts.publishedAt), lte(posts.publishedAt, new Date()))),
    db
      .select({ slug: activities.slug, type: activities.type, updatedAt: activities.updatedAt })
      .from(activities)
      .where(inArray(activities.status, ["announced", "open", "closed"])),
  ]);
  const entries = [
    ...STATIC_PATHS.map((path) => ({ path, lastmod: null as Date | null })),
    ...postRows.map((row) => ({ path: `/pingou-noticia/${row.slug}`, lastmod: row.updatedAt })),
    ...activityRows.map((row) => ({ path: `${ACTIVITY_PATHS[row.type]}/${row.slug}`, lastmod: row.updatedAt })),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.map((entry) => `  <url><loc>${new URL(entry.path, origin).href}</loc>${entry.lastmod ? `<lastmod>${entry.lastmod.toISOString().slice(0, 10)}</lastmod>` : ""}</url>`).join("\n")}
</urlset>
`;
  if (cache.enabled) cache.set({ maxAge: 3600, swr: 86_400, tags: ["public"] });
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
};

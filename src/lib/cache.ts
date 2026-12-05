import type { APIContext } from "astro";

/** Public pages are cached on the CDN under one tag; any content change purges it. */
export async function purgePublicPages(context: Pick<APIContext, "cache">): Promise<void> {
  if (context.cache.enabled) await context.cache.invalidate({ tags: ["public"] });
}

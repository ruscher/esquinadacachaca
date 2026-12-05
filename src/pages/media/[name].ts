import type { APIRoute } from "astro";
import { readLocalUpload } from "../../lib/media";

/** Development only: serves uploads kept on disk when no Blob token is set. */
export const GET: APIRoute = async ({ params }) => {
  if (import.meta.env.PROD) return new Response(null, { status: 404 });
  const name = params.name ?? "";
  const file = await readLocalUpload(name);
  if (!file) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(file), {
    headers: { "Content-Type": name.endsWith(".avif") ? "image/avif" : "image/webp", "Cache-Control": "public, max-age=31536000, immutable" },
  });
};

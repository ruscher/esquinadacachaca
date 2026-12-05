import type { APIRoute } from "astro";
import { asc, isNull } from "drizzle-orm";
import { db } from "../../db";
import { newsletterSubscriptions } from "../../db/schema";
import { guard } from "../../lib/admin";
import { audit } from "../../lib/audit";
import { toCsv } from "../../lib/csv";
import { unsubscribeUrl } from "../../lib/newsletter";

/** Active subscribers with their personal unsubscribe link, for the mailing tool. */
export const GET: APIRoute = async (context) => {
  const user = guard(context, "messages");
  if (user instanceof Response) return user;
  const rows = await db
    .select()
    .from(newsletterSubscriptions)
    .where(isNull(newsletterSubscriptions.unsubscribedAt))
    .orderBy(asc(newsletterSubscriptions.email));
  await audit(context, "newsletter.export", "newsletter", null, { rows: rows.length });
  const origin = (context.site ?? context.url).origin;
  const csv = toCsv(
    ["E-mail", "Consentimento em", "Versão do consentimento", "Link de cancelamento"],
    rows.map((row) => [row.email, row.consentedAt.toISOString(), row.consentVersion, unsubscribeUrl(origin, row.email)]),
  );
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="newsletter.csv"', "Cache-Control": "no-store" },
  });
};

import type { APIRoute } from "astro";
import { z } from "zod";
import { db } from "../../db";
import { contactMessages } from "../../db/schema";
import { isBot, parseForm } from "../../lib/forms";
import { allowHit } from "../../lib/rate-limit";

const schema = z.object({
  topic: z.enum(["curso", "evento"]),
  activityId: z.uuid().optional(),
  name: z.string().trim().min(2).max(120),
  email: z.email().trim().toLowerCase().max(254),
  message: z.string().trim().max(1000).default(""),
  consent: z.literal("on"),
});

// Only same-site paths: the value comes from the form and drives the redirect.
const SAFE_BACK = /^\/[a-z0-9\-/]*$/;

/** "Notify me" sign-ups for courses and events, stored with the contact messages. */
export const POST: APIRoute = async ({ request, clientAddress, redirect }) => {
  const form = await request.formData();
  const requested = String(form.get("back") ?? "");
  const back = SAFE_BACK.test(requested) && !requested.startsWith("//") ? requested : "/cursos";
  if (isBot(form)) return redirect(`${back}?interesse=ok#interesse`, 303);
  if (!(await allowHit("interest", clientAddress, 5, 3600))) return redirect(`${back}?interesse=limite#interesse`, 303);
  const result = parseForm(form, schema);
  if (!result.ok) return redirect(`${back}?interesse=erro#interesse`, 303);
  const { topic, activityId, name, email, message } = result.data;
  await db.insert(contactMessages).values({
    topic,
    activityId: activityId ?? null,
    name,
    email,
    message: message || "Quero ser avisado sobre a agenda.",
  });
  return redirect(`${back}?interesse=ok#interesse`, 303);
};

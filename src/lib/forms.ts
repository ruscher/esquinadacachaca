import type { z } from "zod";

export type FormResult<T> =
  | { ok: true; data: T; values: Record<string, string> }
  | { ok: false; errors: Record<string, string>; values: Record<string, string> };

/** Text fields of a submitted form; files and repeated keys beyond the first are dropped. */
export function formValues(form: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of form) {
    if (typeof value === "string" && !(key in values)) values[key] = value.slice(0, 20_000);
  }
  return values;
}

/** Validates form fields against a schema, keeping the first message per field. */
export function parseForm<S extends z.ZodType>(form: FormData, schema: S): FormResult<z.infer<S>> {
  const values = formValues(form);
  const result = schema.safeParse(values);
  if (result.success) return { ok: true, data: result.data, values };
  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const field = String(issue.path[0] ?? "form");
    errors[field] ??= issue.message;
  }
  return { ok: false, errors, values };
}

/** A filled honeypot field marks automated submissions. */
export function isBot(form: FormData): boolean {
  const trap = form.get("website");
  return typeof trap === "string" && trap.length > 0;
}

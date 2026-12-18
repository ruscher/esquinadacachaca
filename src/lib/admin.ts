import type { APIContext } from "astro";
import { can, type Permission, type SessionUser } from "./auth";

/**
 * Per-page authorization. The middleware already guarantees a signed-in user
 * on admin routes; each page still checks the permission it needs, so a
 * missing check fails closed in review rather than in production.
 */
export function guard(context: Pick<APIContext, "locals">, permission: Permission | null): SessionUser | Response {
  const user = context.locals.session?.user;
  if (!user) return new Response(null, { status: 303, headers: { Location: "/admin/entrar" } });
  if (permission && !can(user.role, permission)) {
    return new Response("Você não tem permissão para acessar esta área.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  return user;
}

export type Flash = { kind: "ok" | "error"; text: string } | null;

const FLASH_TEXT: Record<string, string> = {
  salvo: "Alterações salvas.",
  criado: "Item criado.",
  removido: "Item removido.",
  enviado: "Envio concluído.",
  reembolsado: "Reembolso solicitado ao Asaas.",
  cancelado: "Pedido cancelado.",
  revogado: "Sessões encerradas.",
  senha: "Senha alterada. As suas outras sessões foram encerradas.",
  "atividade-cancelada": "Atividade cancelada. Os pedidos pagos abaixo precisam de reembolso ou de nova data.",
};

/** Post/redirect/get confirmation read from `?ok=`. */
export function flashFrom(url: URL): Flash {
  const key = url.searchParams.get("ok");
  return key && FLASH_TEXT[key] ? { kind: "ok", text: FLASH_TEXT[key] } : null;
}

export function redirectWithFlash(path: string, key: keyof typeof FLASH_TEXT): Response {
  const separator = path.includes("?") ? "&" : "?";
  return new Response(null, { status: 303, headers: { Location: `${path}${separator}ok=${key}` } });
}

/** Postgres unique violation (duplicate slug, e-mail…), surfaced as a form error. */
export function isUniqueViolation(error: unknown): boolean {
  return (error as { cause?: { code?: string } }).cause?.code === "23505";
}

/** A row still referenced elsewhere: 23503 for NO ACTION keys, 23001 for ON DELETE RESTRICT. */
export function isForeignKeyViolation(error: unknown): boolean {
  const code = (error as { cause?: { code?: string } }).cause?.code;
  return code === "23503" || code === "23001";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Route ids are checked before querying, so a malformed id is a 404, not a database error. */
export function isUuid(value: string | undefined): value is string {
  return Boolean(value && UUID.test(value));
}

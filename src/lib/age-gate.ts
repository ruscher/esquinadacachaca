import { STORE_OPEN } from "astro:env/server";
import type { AstroCookies } from "astro";

/**
 * The store sells alcohol. Its pages open after the visitor states they are 18 or
 * older; that statement proves nothing, so the team checks each request's CPF and
 * birth date against the Receita Federal before quoting (store-orders.ts) and a photo
 * ID at handover. With STORE_OPEN unset the store stays closed.
 */

export const AGE_COOKIE = "loja_idade";
const STATEMENT_DAYS = 30;

export function recordAdultStatement(cookies: AstroCookies, secure: boolean): void {
  cookies.set(AGE_COOKIE, "18", { path: "/", httpOnly: true, secure, sameSite: "lax", maxAge: STATEMENT_DAYS * 86_400 });
}

export function hasAdultStatement(cookies: AstroCookies): boolean {
  return STORE_OPEN && cookies.get(AGE_COOKIE)?.value === "18";
}

/** Only paths inside the store are valid destinations, so the return link cannot leave the site. */
export function safeReturn(value: string | null | undefined): string {
  if (!value?.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/loja";
  // Checked after resolving, so "/loja/../admin" and its encoded forms cannot leave the store.
  const base = "http://store.invalid";
  const url = new URL(value, base);
  if (url.origin !== base || !/^\/loja(?:\/|$)/.test(url.pathname) || /^\/loja\/idade(?:\/|$)/.test(url.pathname)) return "/loja";
  return url.pathname + url.search + url.hash;
}

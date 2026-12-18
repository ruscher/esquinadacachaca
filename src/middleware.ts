import { defineMiddleware } from "astro:middleware";
import { hasAdultStatement } from "./lib/age-gate";
import { can, readSession } from "./lib/auth";
import { orderForVisitor, rememberOrderLink } from "./lib/store-orders";

// Admin routes reachable without a full session (sign-in and password reset).
const PUBLIC_ADMIN_ROUTES = new Set(["/admin/entrar", "/admin/recuperar-senha", "/admin/redefinir-senha"]);
const SECOND_FACTOR_ROUTE = "/admin/entrar/verificacao";
const ENROLL_ROUTE = "/admin/conta/2fa";
const SIGN_OUT_ROUTE = "/admin/sair";
const ACCOUNT_ROUTE = "/admin/conta";
// The store route reachable before the age statement: the statement itself.
const AGE_ROUTE = "/loja/idade";

/**
 * Authenticates every admin route and age-gates every store route by its route
 * pattern (not the raw path, so encoded or aliased paths cannot slip past) and
 * adds the security headers Astro's CSP does not cover.
 */
export const onRequest = defineMiddleware(async (context, next) => {
  const pattern = context.routePattern;
  const isAdmin = pattern === "/admin" || pattern.startsWith("/admin/");

  if (isAdmin) {
    if (context.cache.enabled) context.cache.set(false);
    const session = await readSession(context);
    context.locals.session = session;
    if (!PUBLIC_ADMIN_ROUTES.has(pattern)) {
      if (!session) return context.redirect(`/admin/entrar?voltar=${encodeURIComponent(context.url.pathname)}`, 303);
      const needsSecondFactor = session.user.totpEnabledAt !== null && !session.mfaPassed;
      if (needsSecondFactor && pattern !== SECOND_FACTOR_ROUTE && pattern !== SIGN_OUT_ROUTE) return context.redirect(SECOND_FACTOR_ROUTE, 303);
      if (session.user.passwordChangeRequired && pattern !== ACCOUNT_ROUTE && pattern !== SIGN_OUT_ROUTE) return context.redirect(ACCOUNT_ROUTE, 303);
      // Roles that can move money must enroll a second factor before using the panel.
      const mustEnroll = can(session.user.role, "refunds") && session.user.totpEnabledAt === null && !session.user.passwordChangeRequired;
      if (mustEnroll && pattern !== ENROLL_ROUTE && pattern !== SIGN_OUT_ROUTE) return context.redirect(ENROLL_ROUTE, 303);
    }
  }

  const isStore = pattern === "/loja" || pattern.startsWith("/loja/");
  if (isStore) {
    if (context.cache.enabled) context.cache.set(false);
    if (pattern !== AGE_ROUTE && !hasAdultStatement(context.cookies)) {
      let back = context.url.pathname + context.url.search;
      // A private order link carries its access token; it moves into the cookie here so the age page never sees it.
      const linkToken = context.url.searchParams.get("t");
      if (pattern === "/loja/pedido/[code]" && linkToken) {
        const code = context.params.code ?? "";
        if (await orderForVisitor(code, linkToken)) rememberOrderLink(context.cookies, code, linkToken, context.url.protocol === "https:");
        back = context.url.pathname;
      }
      return context.redirect(`/loja/idade?voltar=${encodeURIComponent(back)}`, 303);
    }
  }

  const response = await next();
  const headers = response.headers;
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  headers.set("X-Frame-Options", "DENY");
  if (context.url.protocol === "https:") headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  if (isStore) headers.set("Referrer-Policy", "no-referrer");
  if (isAdmin || isStore) {
    headers.set("Cache-Control", "no-store");
    headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return response;
});

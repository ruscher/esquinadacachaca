import { defineMiddleware } from "astro:middleware";
import { readSession } from "./lib/auth";

// Admin routes reachable without a full session (sign-in and password reset).
const PUBLIC_ADMIN_ROUTES = new Set(["/admin/entrar", "/admin/recuperar-senha", "/admin/redefinir-senha"]);
const SECOND_FACTOR_ROUTE = "/admin/entrar/verificacao";
const ENROLL_ROUTE = "/admin/conta/2fa";

/**
 * Authenticates every admin route by its route pattern (not the raw path, so
 * encoded or aliased paths cannot slip past) and adds the security headers
 * that the CSP meta tag cannot carry.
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
      if (needsSecondFactor && pattern !== SECOND_FACTOR_ROUTE) return context.redirect(SECOND_FACTOR_ROUTE, 303);
      // Administrators must enroll a second factor before using the panel.
      const mustEnroll = session.user.role === "admin" && session.user.totpEnabledAt === null;
      if (mustEnroll && pattern !== ENROLL_ROUTE && pattern !== "/admin/sair") return context.redirect(ENROLL_ROUTE, 303);
    }
  }

  const response = await next();
  const headers = response.headers;
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  headers.set("X-Frame-Options", "DENY");
  if (context.url.protocol === "https:") headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  if (isAdmin) {
    headers.set("Cache-Control", "no-store");
    headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return response;
});

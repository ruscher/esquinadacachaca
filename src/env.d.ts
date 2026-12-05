declare namespace App {
  interface Locals {
    /** Set by the middleware on admin routes; null when signed out. */
    session: import("./lib/auth").ActiveSession | null;
  }
}

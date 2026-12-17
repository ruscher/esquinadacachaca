declare namespace App {
  interface Locals {
    /** Set by the middleware on admin routes; null when signed out. */
    session: import("./lib/auth").ActiveSession | null;
    /** Set by the middleware on store routes once the visitor passed an age check. */
    ageCheck: import("./lib/age-gate").AgeCheck | null;
  }
}

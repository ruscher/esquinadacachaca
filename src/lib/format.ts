const TIME_ZONE = "America/Sao_Paulo";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const longDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: TIME_ZONE });
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeStyle: "short", timeZone: TIME_ZONE });
const shortDateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: TIME_ZONE });
const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: TIME_ZONE });

export const formatMoney = (cents: number): string => money.format(cents / 100);
export const formatDate = (date: Date): string => longDate.format(date);
export const formatDateTime = (date: Date): string => dateTime.format(date);
export const formatShortDateTime = (date: Date): string => shortDateTime.format(date);
export const formatWeekday = (date: Date): string => weekday.format(date);

/** "R$ 1.234,56" or "1234,56" typed in a form, to integer cents; null when invalid. */
/** Up to R$ 999.999,99: anything larger is a typing slip, and it keeps cents inside a Postgres integer. */
const MAX_MONEY_CENTS = 99_999_999;

export function parseMoney(input: string): number | null {
  const cleaned = input.replace(/[R$\s.]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const cents = Math.round(Number(cleaned) * 100);
  return cents <= MAX_MONEY_CENTS ? cents : null;
}

export function centsToInput(cents: number | null | undefined): string {
  return cents == null ? "" : (cents / 100).toFixed(2).replace(".", ",");
}

/** Brazilian local time typed in a datetime-local input, to a Date. */
export function parseLocalDateTime(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  // Brasília has had no daylight saving time since 2019: a fixed -03:00 offset holds.
  const date = new Date(`${value}:00-03:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function toLocalDateTimeInput(date: Date | null | undefined): string {
  if (!date) return "";
  const local = new Date(date.getTime() - 3 * 60 * 60 * 1000);
  return local.toISOString().slice(0, 16);
}

/** Date in Brasília as YYYY-MM-DD, offset by whole days. */
export function brasiliaDate(daysFromToday = 0, now = new Date()): string {
  const local = new Date(now.getTime() - 3 * 60 * 60 * 1000 + daysFromToday * 86_400_000);
  return local.toISOString().slice(0, 10);
}

export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

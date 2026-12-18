import { CONTACT_EMAIL, MAIL_FROM, SMTP_HOST, SMTP_PASSWORD, SMTP_PORT, SMTP_USER } from "astro:env/server";
import nodemailer, { type Transporter } from "nodemailer";
import { escapeHtml } from "./richtext";

export class MailNotConfigured extends Error {
  constructor() {
    super("SMTP_HOST is not set");
  }
}

let transport: Transporter | null = null;

function transporter(): Transporter {
  if (!SMTP_HOST) throw new MailNotConfigured();
  transport ??= nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    requireTLS: SMTP_PORT !== 465,
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASSWORD ?? "" } : undefined,
    connectionTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return transport;
}

export function mailConfigured(): boolean {
  return Boolean(SMTP_HOST);
}

type Message = {
  to: string;
  subject: string;
  paragraphs: string[];
  action?: { label: string; url: string } | undefined;
  replyTo?: string | undefined;
};

/**
 * Waits at most `ms` for the send, so a slow mail server cannot hold a request
 * past the function limit. False means it gave up waiting; the send may still finish.
 */
export async function sendMailWithin(message: Message, ms: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const gaveUp = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), ms);
  });
  try {
    return await Promise.race([sendMail(message).then(() => true as const), gaveUp]);
  } finally {
    clearTimeout(timer);
  }
}

/** Like `sendMailWithin`, for notices whose failure must not fail the request: a refused send is logged and reads as false. */
export async function trySendMailWithin(message: Message, ms: number, label: string): Promise<boolean> {
  try {
    return await sendMailWithin(message, ms);
  } catch (error) {
    console.error(`${label} e-mail failed: ${(error as Error).message}`);
    return false;
  }
}

/** Sends a short branded message; every text is escaped, so callers pass plain text. */
export async function sendMail({ to, subject, paragraphs, action, replyTo }: Message): Promise<void> {
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f5f0e6;font-family:Arial,Helvetica,sans-serif;color:#242820">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:560px;background:#fcfaf6;border-radius:8px;overflow:hidden">
<tr><td style="background:#1e3926;color:#f5f0e6;padding:24px 32px;font-size:18px;font-weight:bold;letter-spacing:1px">ESQUINA DA CACHAÇA</td></tr>
<tr><td style="padding:32px;font-size:16px;line-height:1.6">
${paragraphs.map((text) => `<p style="margin:0 0 16px">${escapeHtml(text)}</p>`).join("")}
${action ? `<p style="margin:24px 0"><a href="${escapeHtml(action.url)}" style="display:inline-block;background:#1e4b26;color:#fcfaf6;padding:12px 24px;border-radius:999px;text-decoration:none;font-weight:bold">${escapeHtml(action.label)}</a></p>` : ""}
</td></tr>
<tr><td style="padding:16px 32px 28px;font-size:13px;color:#75523b">Esquina da Cachaça, Centro Cultural Etílico. Beba com moderação.</td></tr>
</table></td></tr></table></body></html>`;
  const text = [...paragraphs, action ? `${action.label}: ${action.url}` : ""].filter(Boolean).join("\n\n");
  await transporter().sendMail({ from: MAIL_FROM, to, subject, text, html, replyTo });
}

export function contactInbox(): string {
  return CONTACT_EMAIL;
}

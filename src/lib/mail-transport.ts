// Sending email. With RESEND_API_KEY set, mail goes out through Resend's HTTP API (no package needed); its sending
// domain must be verified there, and MAIL_FROM_DOMAIN / EMAIL_FROM_DOMAIN must match it. Without a key, development
// keeps every email in dev_outbox (shown at /dev/mail) and production refuses, so nothing is silently lost.
import "server-only";
import { db, schema } from "@/db";

export type OutgoingMail = {
  to: string;
  from: string;
  subject: string;
  html?: string;
  text: string;
  headers?: Record<string, string>;
  // Development: the link /dev/mail opens (the sign-in link, or the email's preview page).
  devUrl: string;
};

export function mailProvider(): "resend" | "dev" | "none" {
  if (process.env.RESEND_API_KEY) return "resend";
  return process.env.NODE_ENV === "production" ? "none" : "dev";
}

export async function sendMail(mail: OutgoingMail): Promise<void> {
  const provider = mailProvider();
  if (provider === "resend") {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: mail.from, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text, headers: mail.headers }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`The email provider answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return;
  }
  if (provider === "none") throw new Error("No email provider is configured. Set RESEND_API_KEY.");
  await db.insert(schema.devOutbox).values({ to: mail.to, subject: mail.subject, url: mail.devUrl });
}

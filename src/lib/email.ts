// The three member emails (App-Email): the morning edition, the weekly digest (with "Top insights this week",
// DS-01) and the security alert.
// Server-rendered HTML with inline styles and tables, because email clients ignore style sheets, plus a plain-text
// copy. No tracking pixel. Each carries a signed one-click unsubscribe (RFC 8058) for that one email choice.
// There is no email provider yet: in development, "sending" writes a dev_outbox row; in production it does nothing.
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { addDays, formatDayMonth, formatLongDate, lockMoment, utcDate } from "@/lib/dates";
import { localDate, people } from "@/lib/live";
import { getTodayEdition } from "@/lib/queries";
import { getRunningSponsor } from "@/lib/sponsor";
import { mailProvider, sendMail } from "@/lib/mail-transport";

const { user, subject, story, storySubject, edition, editionItem, correction, reply, replyTag, standingReceipt, eventSession, event, securityAdvisory, follow, emailSend } =
  schema;

export type EmailKind = "morning" | "weekly" | "security";

export type BuiltEmail = {
  kind: EmailKind;
  // One send per member per key: the edition date, the digest's Monday, or the advisory id.
  key: string;
  to: { id: string; email: string; name: string };
  from: string;
  subject: string;
  preheader: string;
  html: string;
  text: string;
  // RFC 8058: mail apps show their own one-click unsubscribe from these.
  headers: Record<string, string>;
  unsubscribeUrl: string;
  // When it goes out.
  sendAt: Date;
  // Built from sample content, so the preview shows "Sample data".
  isSample: boolean;
  // Development preview of this email.
  previewPath: string;
};

// ---------------------------------------------------------------------------
// Links and the unsubscribe token
// ---------------------------------------------------------------------------

function baseUrl() {
  return (process.env.BETTER_AUTH_URL ?? "http://localhost:3071").replace(/\/$/, "");
}
const abs = (path: string) => `${baseUrl()}${path}`;
const DOMAIN = process.env.EMAIL_FROM_DOMAIN ?? "[domain]";
const FROM: Record<EmailKind, string> = {
  morning: `Drush Hour <edition@${DOMAIN}>`,
  weekly: `Drush Hour <digest@${DOMAIN}>`,
  security: `Drush Hour <alerts@${DOMAIN}>`,
};

// The one email choice an unsubscribe link turns off. Security alerts come for a followed project, so stopping
// them means no longer following that project ("security-<subject id>").
export type EmailChoice = "morning" | "weekly" | `security-${number}`;
const CHOICE = /^(morning|weekly|security-\d+)$/;

function secret() {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET is not set.");
  return s;
}

function sign(userId: string, choice: string) {
  return createHmac("sha256", secret()).update(`unsubscribe|${userId}|${choice}`).digest("base64url");
}

export function unsubscribeToken(userId: string, choice: EmailChoice) {
  return `${Buffer.from(userId).toString("base64url")}.${choice}.${sign(userId, choice)}`;
}

// No expiry: an old email's link should still work, and it can only turn one email off.
export function verifyUnsubscribeToken(token: string | null | undefined): { userId: string; choice: EmailChoice } | null {
  if (!token || token.length > 400) return null;
  const [id, choice, sig] = token.split(".");
  if (!id || !choice || !sig || !CHOICE.test(choice)) return null;
  const userId = Buffer.from(id, "base64url").toString("utf8");
  const want = Buffer.from(sign(userId, choice));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return { userId, choice: choice as EmailChoice };
}

export function unsubscribeUrl(userId: string, choice: EmailChoice) {
  return abs(`/email/unsubscribe?t=${encodeURIComponent(unsubscribeToken(userId, choice))}`);
}

function unsubscribeHeaders(userId: string, choice: EmailChoice): Record<string, string> {
  return {
    "List-Unsubscribe": `<${abs(`/email/unsubscribe/one-click?t=${encodeURIComponent(unsubscribeToken(userId, choice))}`)}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

export type ChoiceInfo = { what: string; note?: string; button: string; done: string; already: string; on: boolean; email: string; name: string };

// What a token's choice means for this member now, for the unsubscribe page.
export async function describeChoice(userId: string, choice: EmailChoice): Promise<ChoiceInfo | null> {
  const [u] = await db.select({ email: user.email, name: user.name, morning: user.emailMorning, weekly: user.emailWeekly }).from(user).where(eq(user.id, userId));
  if (!u) return null;
  if (choice === "morning")
    return { what: "the morning edition", button: "Stop the morning edition", done: "The morning edition is off", already: "The morning edition is already off", on: u.morning, email: u.email, name: u.name };
  if (choice === "weekly")
    return { what: "the weekly digest", button: "Stop the weekly digest", done: "The weekly digest is off", already: "The weekly digest is already off", on: u.weekly, email: u.email, name: u.name };
  const subjectId = Number(choice.slice("security-".length));
  const [s] = await db.select({ name: subject.name, kind: subject.kind }).from(subject).where(eq(subject.id, subjectId));
  if (!s) return null;
  const [f] = await db.select({ s: follow.subjectId }).from(follow).where(and(eq(follow.userId, userId), eq(follow.subjectId, subjectId)));
  return {
    // Following the Security topic itself brings alerts for every project.
    what: s.kind === "module" ? `security alerts for ${s.name}` : `security alerts from following ${s.name}`,
    note: `They come because you follow ${s.name}, so this unfollows it. You can follow it again at any time.`,
    button: `Unfollow ${s.name}`,
    done: `You no longer follow ${s.name}`,
    already: `You already do not follow ${s.name}`,
    on: Boolean(f),
    email: u.email,
    name: u.name,
  };
}

// Turns that one choice off. Nothing else about the member changes.
export async function applyUnsubscribe(userId: string, choice: EmailChoice): Promise<boolean> {
  if (choice === "morning") {
    const rows = await db.update(user).set({ emailMorning: false, updatedAt: new Date() }).where(and(eq(user.id, userId), eq(user.emailMorning, true))).returning({ id: user.id });
    return rows.length > 0;
  }
  if (choice === "weekly") {
    const rows = await db.update(user).set({ emailWeekly: false, updatedAt: new Date() }).where(and(eq(user.id, userId), eq(user.emailWeekly, true))).returning({ id: user.id });
    return rows.length > 0;
  }
  const subjectId = Number(choice.slice("security-".length));
  const rows = await db.delete(follow).where(and(eq(follow.userId, userId), eq(follow.subjectId, subjectId))).returning({ s: follow.subjectId });
  return rows.length > 0;
}

// ---------------------------------------------------------------------------
// HTML that escapes everything it is given, unless it is already markup
// ---------------------------------------------------------------------------

class Markup {
  constructor(readonly s: string) {}
}
const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);
function out(v: unknown): string {
  if (v instanceof Markup) return v.s;
  if (Array.isArray(v)) return v.map(out).join("");
  if (v === null || v === undefined || v === false) return "";
  return esc(String(v));
}
function html(strings: TemplateStringsArray, ...values: unknown[]): Markup {
  return new Markup(strings.reduce((acc, s, i) => acc + s + (i < values.length ? out(values[i]) : ""), ""));
}

// Only web links go into an email.
function safeUrl(u: string): string {
  try {
    const url = new URL(u, baseUrl());
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : baseUrl();
  } catch {
    return baseUrl();
  }
}

const FONT = "font-family:Inter,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
const S = {
  label: `${FONT}margin:0;font-size:12px;line-height:1.4;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#475569;`,
  h2: `${FONT}margin:8px 0 0;font-size:21px;line-height:1.3;font-weight:800;color:#0F172A;`,
  p: `${FONT}margin:8px 0 0;font-size:16px;line-height:1.6;color:#1E293B;`,
  link: `${FONT}display:inline-block;margin-top:10px;padding:10px 0;font-size:15px;font-weight:700;color:#4338CA;text-decoration:none;`,
  foot: `${FONT}margin:0 0 8px;font-size:13.5px;line-height:1.6;color:#475569;`,
  footLink: "color:#4338CA;font-weight:700;text-decoration:none;",
  cell: "padding:22px 32px;border-top:1px solid #E5E7EB;",
};

type Block = { label?: string; title?: string; text?: string | Markup; link?: { href: string; text: string } };

function block(b: Block): Markup {
  return html`<tr><td style="${S.cell}">${b.label ? html`<p style="${S.label}">${b.label}</p>` : ""}${b.title ? html`<h2 style="${S.h2}">${b.title}</h2>` : ""}${
    b.text ? html`<p style="${S.p}">${b.text}</p>` : ""
  }${b.link ? html`<a href="${safeUrl(b.link.href)}" style="${S.link}">${b.link.text} &rarr;</a>` : ""}</td></tr>`;
}

function textBlock(b: Block): string {
  return [b.label?.toUpperCase(), b.title, b.text instanceof Markup ? b.text.s.replace(/<[^>]+>/g, "") : b.text, b.link ? `${b.link.text}: ${safeUrl(b.link.href)}` : null]
    .filter(Boolean)
    .join("\n");
}

function masthead(line1: string, line2: string): Markup {
  return html`<tr><td style="padding:28px 32px 20px;">
<p style="${FONT}margin:0;font-size:26px;line-height:1;font-weight:800;letter-spacing:-0.02em;color:#4F46E5;">Drush Hour</p>
<p style="${FONT}margin:14px 0 0;font-size:15px;font-weight:700;color:#0F172A;">${line1}</p>
<p style="${FONT}margin:2px 0 0;font-size:14px;color:#475569;">${line2}</p>
</td></tr>`;
}

function footer(lines: Markup[]): Markup {
  return html`<tr><td style="padding:22px 32px 20px;border-top:1px solid #E5E7EB;background:#F8FAFC;border-radius:0 0 16px 16px;">${lines.map(
    (l) => html`<p style="${S.foot}">${l}</p>`,
  )}</td></tr>`;
}

const NO_PIXEL = "No tracking pixel in this email.";
const ADDRESS = "Drush Hour · [Postal address]";

function documentFor(subjectLine: string, preheader: string, rows: Markup[]): string {
  return html`<!DOCTYPE html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${subjectLine}</title></head>
<body style="margin:0;padding:0;background:#F3F4F6;">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:#F3F4F6;">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F3F4F6;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:640px;background:#FFFFFF;border:1px solid #E5E7EB;border-radius:16px;border-collapse:separate;">
${rows}
</table>
</td></tr></table>
</body></html>`.s;
}

function numberWord(n: number) {
  return ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][n] ?? String(n);
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const hhmm = (d: Date) => d.toISOString().slice(11, 16);
const firstName = (name: string) => name.replace(/\[|\]/g, "").split(/\s+/)[0] || name;
const readMinutes = (text: string) => Math.max(1, Math.round(text.split(/\s+/).length / 220));

async function member(userId: string) {
  const [u] = await db
    .select({ id: user.id, email: user.email, name: user.name, morning: user.emailMorning, weekly: user.emailWeekly, lastSeenAt: user.lastSeenAt })
    .from(user)
    .where(eq(user.id, userId));
  return u ?? null;
}

export async function memberByEmail(email: string) {
  const [u] = await db.select({ id: user.id }).from(user).where(eq(user.email, email.trim().toLowerCase())).limit(1);
  return u?.id ?? null;
}

// ---------------------------------------------------------------------------
// Morning edition, 07:00 UTC: the day's edition for that member
// ---------------------------------------------------------------------------

export async function buildMorningEmail(userId: string): Promise<BuiltEmail | null> {
  const u = await member(userId);
  if (!u) return null;
  const ed = await getTodayEdition(userId);
  if (!ed || !ed.lead) return null;
  const sponsor = await getRunningSponsor(ed.date);

  // From the rooms: articles an editor picked from a live session.
  const rooms = await db
    .select({ title: story.title, summary: story.summary, isSample: story.isSample, sessionId: eventSession.id, startsAt: eventSession.startsAt, eventName: subject.name, eventSlug: subject.slug, timeZone: event.timeZone, startsOn: event.startsOn })
    .from(editionItem)
    .innerJoin(edition, eq(edition.id, editionItem.editionId))
    .innerJoin(story, eq(story.id, editionItem.storyId))
    .innerJoin(eventSession, eq(eventSession.id, story.sessionId))
    .innerJoin(event, eq(event.id, eventSession.eventId))
    .innerJoin(subject, eq(subject.id, event.subjectId))
    .where(and(eq(edition.date, ed.date), eq(editionItem.slot, "from_rooms"), isNull(story.deletedAt)))
    .orderBy(asc(editionItem.position));

  // Corrections accepted since the last edition locked.
  const since = lockMoment(addDays(ed.date, -1));
  const until = lockMoment(ed.date);
  const fixes = await db
    .select({ text: correction.text, by: correction.proposedBy, decidedAt: correction.decidedAt, createdAt: correction.createdAt, slug: story.slug })
    .from(correction)
    .innerJoin(story, eq(story.id, correction.storyId))
    .where(
      and(
        eq(correction.status, "accepted"),
        isNull(story.deletedAt),
        eq(story.status, "published"),
        sql`coalesce(${correction.decidedAt}, ${correction.createdAt}) >= ${since.toISOString()}`,
        sql`coalesce(${correction.decidedAt}, ${correction.createdAt}) < ${until.toISOString()}`,
      ),
    );

  const lead = ed.lead;
  const follows = ed.fromFollows[0] ?? null;
  const followsSession = follows
    ? (await db.select({ sessionId: story.sessionId, eventSlug: subject.slug }).from(story).leftJoin(eventSession, eq(eventSession.id, story.sessionId)).leftJoin(event, eq(event.id, eventSession.eventId)).leftJoin(subject, eq(subject.id, event.subjectId)).where(eq(story.id, follows.id)))[0]
    : null;

  const blocks: Block[] = [
    {
      label: lead.kicker ? `Lead article · ${lead.kicker.name}` : "Lead article",
      title: lead.title,
      text: lead.summary,
      link: { href: `/articles/${lead.slug}`, text: "Read the article" },
    },
    ...rooms.map((r) => {
      const dayN = Math.round((Date.parse(localDate(r.startsAt, r.timeZone)) - Date.parse(r.startsOn)) / 86_400_000) + 1;
      return {
        label: `From the rooms · ${r.eventName}, Day ${dayN}`,
        title: r.title,
        text: r.summary,
        link: { href: `/live/${r.eventSlug}?day=${dayN}#session-${r.sessionId}`, text: "Open the room" },
      };
    }),
    ...(follows
      ? [
          {
            label: `From your follows${follows.kicker ? ` · ${follows.kicker.name}` : ""}`,
            title: follows.title,
            text: follows.summary,
            link:
              followsSession?.sessionId && followsSession.eventSlug
                ? { href: `/live/${followsSession.eventSlug}/sessions/${followsSession.sessionId}`, text: "Read the session thread" }
                : { href: `/articles/${follows.slug}`, text: "Read the article" },
          },
        ]
      : []),
    ...(ed.thisDay ? [{ label: "This day in Drupal", title: ed.thisDay.title, text: ed.thisDay.summary, link: { href: `/articles/${ed.thisDay.slug}`, text: "See it on Drush Hour" } }] : []),
    ...fixes.map((f) => ({
      label: "Correction",
      text: `${f.text}${f.by ? ` Proposed by ${f.by} and accepted at ${hhmm(f.decidedAt ?? f.createdAt)} UTC.` : ""}`,
      link: { href: `/articles/${f.slug}`, text: "See the corrected article" },
    })),
  ];
  const more = ed.picks.length;
  blocks.push({
    text: more
      ? `${cap(numberWord(more))} more ${more === 1 ? "article is" : "articles are"} in today's edition${ed.followCount ? ", ordered by your follows" : ""}.`
      : "That is today's edition.",
    link: { href: "/", text: "Open today's edition" },
  });

  const alsoToday = [rooms[0] ? `${rooms[0].title} from ${rooms[0].eventName}` : ed.picks[0]?.title, fixes.length ? `${numberWord(fixes.length)} correction${fixes.length === 1 ? "" : "s"}` : null].filter(
    (x): x is string => Boolean(x),
  );
  const preheader = alsoToday.length ? `Also today: ${alsoToday.join(", and ")}.` : lead.summary;
  const choiceUrl = unsubscribeUrl(u.id, "morning");
  const minutes = readMinutes(blocks.map(textBlock).join(" "));
  const dateLine = formatLongDate(ed.date);
  const subjectLine = lead.title;

  const sponsorRow = sponsor
    ? html`<tr><td style="padding:0 32px 22px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #E5E7EB;border-radius:14px;border-collapse:separate;"><tr><td style="padding:14px 16px;">
<p style="${FONT}margin:0;font-size:14px;color:#475569;">Today is presented by <strong style="color:#0F172A;">${sponsor.sponsorName}</strong> &nbsp;<span style="border:1px solid #D5DBE3;border-radius:6px;padding:2px 7px;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#475569;">Sponsored</span></p>
<p style="${FONT}margin:6px 0 0;font-size:15.5px;font-weight:700;"><a href="${abs(sponsor.href)}" rel="sponsored" style="color:#0F172A;text-decoration:none;">${sponsor.headline}</a></p>
<p style="${FONT}margin:3px 0 0;font-size:14.5px;line-height:1.45;color:#475569;">${sponsor.line}</p>
</td></tr></table></td></tr>`
    : "";

  const htmlDoc = documentFor(subjectLine, preheader, [
    masthead(dateLine, `Picked by editors and your follows · ${minutes} ${minutes === 1 ? "minute" : "minutes"} to read`),
    html`${sponsorRow}`,
    ...blocks.map(block),
    footer([
      html`You get the morning edition at 07:00 UTC because you chose it. <a href="${choiceUrl}" style="${S.footLink}">Stop the morning edition</a> or change it in <a href="${abs("/settings")}" style="${S.footLink}">Email settings</a>.`,
      html`${NO_PIXEL}`,
      html`${ADDRESS}`,
    ]),
  ]);

  const text = [
    `DRUSH HOUR · ${dateLine}`,
    `Picked by editors and your follows · ${minutes} ${minutes === 1 ? "minute" : "minutes"} to read`,
    sponsor ? `SPONSORED · Today is presented by ${sponsor.sponsorName}\n${sponsor.headline}\n${sponsor.line}\n${abs(sponsor.href)}` : null,
    ...blocks.map(textBlock),
    `You get the morning edition at 07:00 UTC because you chose it.\nStop the morning edition: ${choiceUrl}\nEmail settings: ${abs("/settings")}`,
    `${NO_PIXEL}\n${ADDRESS}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    kind: "morning",
    key: ed.date,
    to: { id: u.id, email: u.email, name: u.name },
    from: FROM.morning,
    subject: subjectLine,
    preheader,
    html: htmlDoc,
    text,
    headers: unsubscribeHeaders(u.id, "morning"),
    unsubscribeUrl: choiceUrl,
    sendAt: new Date(`${ed.date}T07:00:00Z`),
    isSample: lead.isSample || rooms.some((r) => r.isSample) || Boolean(sponsor?.isSample),
    previewPath: `/dev/mail/preview?kind=morning&user=${encodeURIComponent(u.email)}`,
  };
}

// ---------------------------------------------------------------------------
// Weekly digest, Saturday 08:00 UTC: only for members who did not visit that week
// ---------------------------------------------------------------------------

// The digest covers Monday to Friday and goes out on Saturday at 08:00 UTC.
export function weekOf(now: Date = new Date()) {
  const today = utcDate(now);
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
  const monday = addDays(today, -((dow + 6) % 7));
  return { monday, friday: addDays(monday, 4), from: new Date(`${monday}T00:00:00Z`), to: new Date(`${addDays(monday, 5)}T00:00:00Z`), sendAt: new Date(`${addDays(monday, 5)}T08:00:00Z`) };
}

// "Visit once and it skips you."
export function visitedThisWeek(lastSeenAt: Date | null, now: Date = new Date()) {
  return Boolean(lastSeenAt && lastSeenAt >= weekOf(now).from);
}

function weekRangeLabel(monday: string, friday: string) {
  const a = new Date(`${monday}T12:00:00Z`);
  const b = new Date(`${friday}T12:00:00Z`);
  const day = (d: Date) => d.getUTCDate();
  const month = (d: Date) => d.toLocaleString("en-GB", { month: "long", timeZone: "UTC" });
  const left = a.getUTCMonth() === b.getUTCMonth() ? `${day(a)}` : `${day(a)} ${month(a)}`;
  return `${left} to ${day(b)} ${month(b)} ${b.getUTCFullYear()}`;
}

export async function buildWeeklyEmail(userId: string, now: Date = new Date()): Promise<BuiltEmail | null> {
  const u = await member(userId);
  if (!u) return null;
  const week = weekOf(now);
  const end = week.to < now ? week.to : now;

  const rows = await db
    .select({ id: story.id, slug: story.slug, title: story.title, summary: story.summary, publishedAt: story.publishedAt, isSample: story.isSample })
    .from(story)
    .where(and(eq(story.status, "published"), isNull(story.deletedAt), gte(story.publishedAt, week.from), lte(story.publishedAt, end)));
  if (rows.length === 0) return null;
  const ids = rows.map((r) => r.id);
  const subs = await db
    .select({ storyId: storySubject.storyId, subjectId: storySubject.subjectId, name: subject.name, primary: storySubject.primary })
    .from(storySubject)
    .innerJoin(subject, eq(subject.id, storySubject.subjectId))
    .where(inArray(storySubject.storyId, ids));
  const followed = new Set((await db.select({ s: follow.subjectId }).from(follow).where(eq(follow.userId, userId))).map((r) => r.s));
  const placed = await db
    .select({ storyId: editionItem.storyId, slot: editionItem.slot })
    .from(editionItem)
    .innerJoin(edition, eq(edition.id, editionItem.editionId))
    .where(and(inArray(editionItem.storyId, ids), eq(edition.status, "published"), gte(edition.date, week.monday), lte(edition.date, week.friday)));
  const corrected = new Set(
    (await db.select({ storyId: correction.storyId }).from(correction).where(and(inArray(correction.storyId, ids), eq(correction.status, "accepted")))).map((r) => r.storyId),
  );

  // Editors first (the lead counts most), then the member's follows; newest breaks ties.
  const scored = rows
    .map((r) => {
      const mine = subs.filter((s) => s.storyId === r.id);
      const editors = placed.filter((p) => p.storyId === r.id).reduce((n, p) => n + (p.slot === "lead" ? 6 : p.slot === "this_day" ? 1 : 3), 0);
      const fol = mine.filter((s) => followed.has(s.subjectId)).length * 2;
      return { ...r, kicker: (mine.find((s) => s.primary) ?? mine[0])?.name ?? null, score: editors + fol };
    })
    .sort((a, b) => b.score - a.score || (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0))
    .slice(0, 5);

  // Top insights this week (DS-01): the replies editors pinned as an article's Top insight in the seven days before
  // this digest goes out (so every pin falls in exactly one digest), most tagged first, up to three. Live articles only.
  const insightsFrom = new Date(week.sendAt.getTime() - 7 * 86_400_000);
  const insightsTo = now < week.sendAt ? now : week.sendAt;
  const tagCount = sql<number>`(select count(*)::int from ${replyTag} where ${replyTag.replyId} = ${reply.id})`;
  const insights = await db
    .select({ id: reply.id, body: reply.body, userId: reply.userId, title: story.title, slug: story.slug, tags: tagCount })
    .from(reply)
    .innerJoin(story, eq(story.id, reply.storyId))
    .where(
      and(
        isNotNull(reply.pinnedAt),
        gte(reply.pinnedAt, insightsFrom),
        lt(reply.pinnedAt, insightsTo),
        eq(reply.status, "published"),
        eq(story.status, "published"),
        isNull(story.deletedAt),
        lte(story.publishedAt, now),
      ),
    )
    .orderBy(desc(tagCount), desc(reply.pinnedAt))
    .limit(3);
  const insightPeople = await people(insights.map((i) => i.userId));
  const insightBy = (i: (typeof insights)[number]) => insightPeople.get(i.userId);
  const insightRole = (i: (typeof insights)[number]) => {
    const p = insightBy(i);
    return p?.checked?.role ?? p?.headline ?? p?.affiliation ?? "Member";
  };
  // Long replies are cut at a word, with a link to read the rest in the thread.
  const clip = (t: string) => (t.length <= 420 ? t : `${t.slice(0, 420).replace(/\s+\S*$/, "")}…`);

  // Your Standing this week, per topic, with the reasons written on the receipts.
  const receipts = await db
    .select({ topic: subject.name, points: standingReceipt.points, why: standingReceipt.why })
    .from(standingReceipt)
    .innerJoin(subject, eq(subject.id, standingReceipt.topicId))
    .where(and(eq(standingReceipt.userId, userId), gte(standingReceipt.createdAt, week.from), lt(standingReceipt.createdAt, week.to)))
    .orderBy(desc(standingReceipt.points));
  const byTopic = new Map<string, { points: number; why: string[] }>();
  for (const r of receipts) {
    const t = byTopic.get(r.topic) ?? { points: 0, why: [] };
    t.points += r.points;
    t.why.push(r.why);
    byTopic.set(r.topic, t);
  }
  const standing = [...byTopic.entries()].filter(([, t]) => t.points !== 0);
  const [profile] = await db.select({ slug: subject.slug }).from(subject).where(and(eq(subject.userId, userId), eq(subject.kind, "person")));

  const n = scored.length;
  const range = weekRangeLabel(week.monday, week.friday);
  const subjectLine = `Your week in Drupal: ${numberWord(n)} ${n === 1 ? "article" : "articles"} you missed`;
  const total = standing.reduce((s, [, t]) => s + t.points, 0);
  const preheader = [scored[0]?.title, scored[1]?.title].filter(Boolean).join(", ") + (total > 0 ? `, and +${total} Standing.` : ".");
  const choiceUrl = unsubscribeUrl(u.id, "weekly");
  const intro = `${firstName(u.name)}, you haven't opened Drush Hour this week, so here ${n === 1 ? "is the one article" : `are the ${numberWord(n)} articles`} that mattered most, picked by editors and your follows.`;
  const meta = (r: (typeof scored)[number]) =>
    [r.publishedAt ? `${r.publishedAt.toLocaleString("en-GB", { weekday: "long", timeZone: "UTC" })} ${formatDayMonth(utcDate(r.publishedAt)).split(" ").slice(1).join(" ")}` : null, r.kicker, corrected.has(r.id) ? "corrected" : null]
      .filter(Boolean)
      .join(" · ");

  const list = html`<tr><td style="${S.cell}"><p style="${S.p}margin-top:0;">${intro}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:6px;">${scored.map(
    (r, i) => html`<tr><td valign="top" style="${FONT}width:28px;padding:16px 0;border-top:1px solid #E5E7EB;font-size:18px;font-weight:800;color:#4338CA;">${i + 1}</td>
<td style="padding:16px 0;border-top:1px solid #E5E7EB;"><a href="${abs(`/articles/${r.slug}`)}" style="${FONT}font-size:17px;line-height:1.35;font-weight:800;color:#0F172A;text-decoration:none;">${r.title}</a>
<p style="${FONT}margin:4px 0 0;font-size:13.5px;color:#475569;">${meta(r)}</p>
<p style="${FONT}margin:4px 0 0;font-size:15px;line-height:1.55;color:#1E293B;">${r.summary}</p></td></tr>`,
  )}</table></td></tr>`;

  const insightRow = insights.length
    ? html`<tr><td style="${S.cell}"><p style="${S.label}">Top insights this week</p>${insights.map(
        (i, n) => html`<div style="${n ? "margin-top:18px;padding-top:16px;border-top:1px solid #E5E7EB;" : ""}">
<p style="${FONT}margin:12px 0 0;font-size:14.5px;"><strong>${insightBy(i)?.name ?? "A member"}</strong> <span style="color:#475569;">· ${insightRole(i)} · on “${i.title}”</span></p>
<p style="${S.p}">${clip(i.body)}</p>
<a href="${abs(`/articles/${i.slug}#reply-${i.id}`)}" style="${S.link}">Read it in the thread &rarr;</a></div>`,
      )}</td></tr>`
    : html``;
  const standingRow = standing.length
    ? html`<tr><td style="${S.cell}"><p style="${S.label}">Your Standing this week</p>${standing.map(
        ([topic, t]) => html`<p style="${S.p}"><strong style="color:#3730A3;">${t.points > 0 ? "+" : ""}${t.points} in ${topic}</strong>. ${t.why[0]}</p>`,
      )}${profile ? html`<a href="${abs(`/people/${profile.slug}`)}" style="${S.link}">See the receipts &rarr;</a>` : ""}</td></tr>`
    : html``;

  const htmlDoc = documentFor(subjectLine, preheader, [
    masthead("Your week in Drupal", range),
    list,
    insightRow,
    standingRow,
    footer([
      html`This digest goes only to members who haven't visited in a week. Visit once and it skips you. <a href="${choiceUrl}" style="${S.footLink}">Stop the weekly digest</a> or change it in <a href="${abs("/settings")}" style="${S.footLink}">Email settings</a>.`,
      html`${NO_PIXEL}`,
      html`${ADDRESS}`,
    ]),
  ]);

  const text = [
    `DRUSH HOUR · Your week in Drupal\n${range}`,
    intro,
    ...scored.map((r, i) => `${i + 1}. ${r.title}\n${meta(r)}\n${r.summary}\n${abs(`/articles/${r.slug}`)}`),
    insights.length
      ? `TOP INSIGHTS THIS WEEK\n${insights.map((i) => `${insightBy(i)?.name ?? "A member"} · ${insightRole(i)} · on “${i.title}”\n${clip(i.body)}\n${abs(`/articles/${i.slug}#reply-${i.id}`)}`).join("\n\n")}`
      : null,
    standing.length ? `YOUR STANDING THIS WEEK\n${standing.map(([topic, t]) => `${t.points > 0 ? "+" : ""}${t.points} in ${topic}. ${t.why[0]}`).join("\n")}` : null,
    `This digest goes only to members who haven't visited in a week. Visit once and it skips you.\nStop the weekly digest: ${choiceUrl}\nEmail settings: ${abs("/settings")}`,
    `${NO_PIXEL}\n${ADDRESS}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    kind: "weekly",
    key: week.monday,
    to: { id: u.id, email: u.email, name: u.name },
    from: FROM.weekly,
    subject: subjectLine,
    preheader,
    html: htmlDoc,
    text,
    headers: unsubscribeHeaders(u.id, "weekly"),
    unsubscribeUrl: choiceUrl,
    sendAt: week.sendAt,
    isSample: scored.some((r) => r.isSample),
    previewPath: `/dev/mail/preview?kind=weekly&user=${encodeURIComponent(u.email)}`,
  };
}

// ---------------------------------------------------------------------------
// Security alert: as soon as an advisory for a followed project is posted. Never carries a sponsor line.
// ---------------------------------------------------------------------------

export type AdvisoryForEmail = {
  storyId: number;
  slug: string;
  byClaude: boolean;
  checked: boolean;
  isSample: boolean;
  advisoryId: string;
  // What the member follows that brought the alert: the project, or the Security topic when no project matched.
  subjectId: number;
  followed: string;
  // The project the advisory is for.
  project: string;
  risk: string;
  affectedVersions: string;
  fixedVersion: string;
  url: string;
  publishedAt: Date;
  alertsSentAt: Date | null;
};

// "Login History module patches information disclosure flaw in 2.0.1" gives "Login History".
export function projectFromTitle(title: string): string | null {
  const m = title.match(/^(?:Drupal\s+)?(.+?)\s+(?:module\s+|theme\s+|distribution\s+)?(?:patches|fixes|closes|addresses|releases|updates)\b/i);
  const name = m?.[1]?.trim();
  return name && !name.includes("[") && name.length <= 80 ? name : null;
}

export async function advisoryForEmail(storyId: number): Promise<AdvisoryForEmail | null> {
  const [a] = await db
    .select({ adv: securityAdvisory, followed: subject.name, kind: subject.kind, title: story.title, slug: story.slug, byClaude: story.byClaude, checkedAt: story.checkedAt, isSample: story.isSample })
    .from(securityAdvisory)
    .innerJoin(subject, eq(subject.id, securityAdvisory.subjectId))
    .innerJoin(story, eq(story.id, securityAdvisory.storyId))
    .where(eq(securityAdvisory.storyId, storyId));
  if (!a) return null;
  return {
    storyId,
    slug: a.slug,
    byClaude: a.byClaude,
    checked: Boolean(a.checkedAt),
    isSample: a.isSample,
    advisoryId: a.adv.advisoryId,
    subjectId: a.adv.subjectId,
    followed: a.followed,
    project: a.kind === "module" ? a.followed : (projectFromTitle(a.title) ?? a.followed),
    risk: a.adv.risk,
    affectedVersions: a.adv.affectedVersions,
    fixedVersion: a.adv.fixedVersion,
    url: a.adv.url,
    publishedAt: a.adv.publishedAt,
    alertsSentAt: a.adv.alertsSentAt,
  };
}

// The newest advisory for a project this member follows, else the newest advisory, for the preview.
export async function latestAdvisoryFor(userId: string): Promise<number | null> {
  const [mine] = await db
    .select({ id: securityAdvisory.storyId })
    .from(securityAdvisory)
    .innerJoin(follow, and(eq(follow.subjectId, securityAdvisory.subjectId), eq(follow.userId, userId)))
    .orderBy(desc(securityAdvisory.publishedAt))
    .limit(1);
  if (mine) return mine.id;
  const [any] = await db.select({ id: securityAdvisory.storyId }).from(securityAdvisory).orderBy(desc(securityAdvisory.publishedAt)).limit(1);
  return any?.id ?? null;
}

const unknown = (s: string) => s.startsWith("[");

export function securityEmailFor(u: { id: string; email: string; name: string }, a: AdvisoryForEmail): BuiltEmail {
  const risk = unknown(a.risk) ? null : a.risk;
  const subjectLine = `Security update for ${a.project}${risk ? `: ${risk.replace(/\s*\(.*\)$/, "").toLowerCase()} risk` : ""}`;
  const fixed = unknown(a.fixedVersion) ? null : a.fixedVersion;
  const preheader = `You follow ${a.followed}.${fixed ? ` Update ${a.project} to ${fixed}.` : " Read the advisory for what to do."}`;
  const choice: EmailChoice = `security-${a.subjectId}`;
  const choiceUrl = unsubscribeUrl(u.id, choice);
  const lead = `drupal.org has published ${a.advisoryId} for ${a.project}. You get this because you follow ${a.followed}.`;
  const todo = fixed ? `update ${a.project} to ${fixed}. The advisory says whether a workaround exists.` : "read the advisory. It says which version fixes it and whether a workaround exists.";
  const note = a.byClaude
    ? a.checked
      ? "Drafted by AI from the drupal.org advisory, and checked by an editor."
      : "Drafted by AI from the drupal.org advisory and sent straight away. An editor checks every alert, and any correction is shown on the article."
    : null;
  const facts: [string, string][] = [
    ["Affected versions", a.affectedVersions],
    ["Fixed in", a.fixedVersion],
    ["Risk", unknown(a.risk) ? a.risk : `${a.risk}, as published`],
  ];

  const htmlDoc = documentFor(subjectLine, preheader, [
    html`<tr><td style="padding:24px 32px 18px;"><p style="${FONT}margin:0;font-size:22px;line-height:1;font-weight:800;letter-spacing:-0.02em;color:#4F46E5;">Drush Hour</p>
<p style="${FONT}margin:12px 0 0;font-size:13px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#B45309;">Security alert</p></td></tr>`,
    html`<tr><td style="${S.cell}"><h2 style="${S.h2}margin-top:0;font-size:24px;">${subjectLine}</h2>
<p style="${S.p}margin-top:12px;">${lead}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:12px;">${facts.map(
      ([k, v]) => html`<tr><td style="${FONT}width:150px;padding:10px 16px 10px 0;border-top:1px solid #E5E7EB;font-size:15px;color:#475569;">${k}</td><td style="${FONT}padding:10px 0;border-top:1px solid #E5E7EB;font-size:15px;font-weight:700;color:#0F172A;">${v}</td></tr>`,
    )}</table>
<p style="${S.p}margin-top:12px;"><strong>What to do:</strong> ${todo}</p>
<a href="${safeUrl(a.url)}" style="${S.link}">Read the advisory on drupal.org &rarr;</a>
${note ? html`<p style="${FONT}margin:12px 0 0;padding:12px 14px;border-radius:12px;background:#F8FAFC;border:1px solid #E5E7EB;font-size:14px;line-height:1.55;color:#334155;">${note}</p>` : ""}</td></tr>`,
    footer([
      html`Security alerts come for the projects you follow, by email and in the app, and never carry a sponsor line. <a href="${abs("/follows")}" style="${S.footLink}">Choose which projects send alerts</a>, or <a href="${choiceUrl}" style="${S.footLink}">stop alerts for ${a.followed}</a>.`,
      html`${NO_PIXEL}`,
      html`${ADDRESS}`,
    ]),
  ]);

  const text = [
    "DRUSH HOUR · SECURITY ALERT",
    subjectLine,
    lead,
    facts.map(([k, v]) => `${k}: ${v}`).join("\n"),
    `What to do: ${todo}`,
    `Read the advisory on drupal.org: ${safeUrl(a.url)}`,
    note,
    `Security alerts come for the projects you follow, by email and in the app, and never carry a sponsor line.\nChoose which projects send alerts: ${abs("/follows")}\nStop alerts for ${a.followed}: ${choiceUrl}`,
    `${NO_PIXEL}\n${ADDRESS}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    kind: "security",
    key: a.advisoryId,
    to: u,
    from: FROM.security,
    subject: subjectLine,
    preheader,
    html: htmlDoc,
    text,
    headers: unsubscribeHeaders(u.id, choice),
    unsubscribeUrl: choiceUrl,
    sendAt: a.alertsSentAt ?? new Date(),
    isSample: a.isSample,
    previewPath: `/dev/mail/preview?kind=security&user=${encodeURIComponent(u.email)}&story=${a.storyId}`,
  };
}

export async function buildSecurityEmail(userId: string, storyId: number): Promise<BuiltEmail | null> {
  const [u, a] = await Promise.all([member(userId), advisoryForEmail(storyId)]);
  if (!u || !a) return null;
  return securityEmailFor({ id: u.id, email: u.email, name: u.name }, a);
}

// ---------------------------------------------------------------------------
// Sending, through src/lib/mail-transport.ts: Resend when RESEND_API_KEY is set, otherwise dev_outbox in
// development (shown at /dev/mail). email_send keeps it to one per member per edition, week or advisory.
// ---------------------------------------------------------------------------

export async function deliverEmail(mail: BuiltEmail): Promise<"sent" | "already" | "no-provider"> {
  if (mailProvider() === "none") return "no-provider";
  const [first] = await db.insert(emailSend).values({ userId: mail.to.id, kind: mail.kind, key: mail.key }).onConflictDoNothing().returning({ id: emailSend.id });
  if (!first) return "already";
  try {
    await sendMail({ to: mail.to.email, from: mail.from, subject: mail.subject, html: mail.html, text: mail.text, headers: mail.headers, devUrl: abs(mail.previewPath) });
  } catch (error) {
    // Not sent: free the key so the next run tries again.
    await db.delete(emailSend).where(and(eq(emailSend.userId, mail.to.id), eq(emailSend.kind, mail.kind), eq(emailSend.key, mail.key)));
    throw error;
  }
  return "sent";
}

// For the 07:00 UTC job: today's edition to every member who chose it.
export async function sendMorningEditions(now: Date = new Date()) {
  const rows = await db.select({ id: user.id }).from(user).where(eq(user.emailMorning, true));
  let sent = 0;
  let skipped = 0;
  for (const r of rows) {
    const mail = await buildMorningEmail(r.id);
    if (!mail || mail.key !== utcDate(now)) {
      skipped++;
      continue;
    }
    if ((await deliverEmail(mail)) === "sent") sent++;
    else skipped++;
  }
  return { sent, skipped };
}

// For the Saturday 08:00 UTC job: members who chose the digest and did not visit this week.
export async function sendWeeklyDigests(now: Date = new Date()) {
  const week = weekOf(now);
  const rows = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.emailWeekly, true), or(isNull(user.lastSeenAt), lt(user.lastSeenAt, week.from))));
  let sent = 0;
  let skipped = 0;
  for (const r of rows) {
    const mail = await buildWeeklyEmail(r.id, now);
    if (!mail) {
      skipped++;
      continue;
    }
    if ((await deliverEmail(mail)) === "sent") sent++;
    else skipped++;
  }
  return { sent, skipped };
}

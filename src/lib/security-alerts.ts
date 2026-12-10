// Security alerts (App-Email, Notifications): when a security article goes live, the members who follow the
// project hear about it at once, in the app and by email. Called by the Claude pipeline after it posts one, by
// Admin's Publish, and by the mail tick for articles that went live later (scheduled) or were missed (MD-03).
// Safe to call twice: story.alertedAt, the advisory row, the notification key "sa:<advisory id>" and email_send
// all dedupe.
import "server-only";
import { and, asc, eq, exists, gte, ilike, inArray, isNotNull, isNull, lte, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { notify } from "@/lib/notify";
import { advisoryForEmail, deliverEmail, securityEmailFor } from "@/lib/email";

const { story, storySource, storySubject, subject, follow, user, securityAdvisory } = schema;

const ADVISORY = /\bSA-(CORE|CONTRIB)-\d{4}-\d{3,}\b/i;
const SECURITY_TOPIC = "security";
const UNKNOWN = "[See the advisory]";

export type AlertResult =
  | { status: "skipped"; reason: "not-found" | "not-published" | "scheduled" | "not-security" | "no-advisory-id" | "no-subject" }
  | { status: "already-sent"; advisoryId: string }
  | {
      status: "sent";
      advisoryId: string;
      // The subject whose followers were alerted: the project, or the Security topic when no project matched.
      subject: { id: number; name: string; kind: "module" | "topic" };
      followers: number;
      notified: number;
      emailed: number;
    };

// "moderately critical (13/25)" becomes "Moderately critical (13/25)".
function readRisk(text: string): string {
  // Prefer the mention that carries the score, e.g. "rates the risk as moderately critical (14/25)".
  const all = [...text.matchAll(/\b(highly critical|moderately critical|less critical|not critical|critical)\b(?:\s*\((\d{1,2}\s*\/\s*25)\))?/gi)];
  const m = all.find((x) => x[2]) ?? all[0];
  if (!m) return UNKNOWN;
  const level = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase();
  return m[2] ? `${level} (${m[2].replace(/\s+/g, "")})` : level;
}

const VERSION = String.raw`(\d+\.x-\d+(?:\.\d+)*(?:-(?:alpha|beta|rc)\d+)?|\d+(?:\.\d+)+(?:-(?:alpha|beta|rc)\d+)?)`;

function readAffected(text: string): string {
  const all = text.match(new RegExp(String.raw`\ball versions (?:before|prior to|below|older than) ${VERSION}`, "i"));
  if (all) return `All versions before ${all[1]}`;
  const range = text.match(new RegExp(String.raw`\bversions? ${VERSION}\s*(?:to|through|-)\s*${VERSION}\b`, "i"));
  if (range) return `${range[1]} to ${range[2]}`;
  const before = text.match(new RegExp(String.raw`\bversions? (?:before|prior to) ${VERSION}`, "i"));
  return before ? `All versions before ${before[1]}` : UNKNOWN;
}

function readFixed(text: string): string {
  const m =
    text.match(new RegExp(String.raw`\bupgrade to [^.\n]{0,60}?${VERSION}`, "i")) ??
    text.match(new RegExp(String.raw`\bupdate to [^.\n]{0,60}?${VERSION}`, "i")) ??
    text.match(new RegExp(String.raw`\breleased version ${VERSION}`, "i")) ??
    text.match(new RegExp(String.raw`\bfixed in (?:version )?${VERSION}`, "i"));
  return m ? m[1] : UNKNOWN;
}

/**
 * Alerts the members who follow the project a published security article is about.
 *
 * - Reads the advisory id (SA-CORE-… or SA-CONTRIB-…) from the article's source links; without one, nothing is sent.
 * - The project is a subject of kind "module" whose name or slug appears in the article title (the longest match
 *   wins). When none matches, the alert goes to members who follow the Security topic.
 * - Creates the security_advisory row, sends notify() with kind "security" and key "sa:<advisory id>", emails each
 *   follower (a dev_outbox row in development; nothing in production until a provider exists) and sets alertsSentAt.
 */
export async function alertFollowers(storyId: number, now: Date = new Date()): Promise<AlertResult> {
  const [s] = await db
    .select({ id: story.id, slug: story.slug, title: story.title, summary: story.summary, body: story.body, kind: story.kind, status: story.status, deletedAt: story.deletedAt, publishedAt: story.publishedAt, alertedAt: story.alertedAt })
    .from(story)
    .where(eq(story.id, storyId));
  if (!s) return { status: "skipped", reason: "not-found" };
  if (s.status !== "published" || s.deletedAt) return { status: "skipped", reason: "not-published" };
  // Scheduled: it is not live yet. The mail tick alerts once its go-live time has passed.
  if (s.publishedAt && s.publishedAt > now) return { status: "skipped", reason: "scheduled" };
  if (s.alertedAt) {
    const [done] = await db.select({ advisoryId: securityAdvisory.advisoryId }).from(securityAdvisory).where(eq(securityAdvisory.storyId, storyId));
    return { status: "already-sent", advisoryId: done?.advisoryId ?? "" };
  }

  const tagged = await db
    .select({ id: subject.id, slug: subject.slug, name: subject.name, kind: subject.kind })
    .from(storySubject)
    .innerJoin(subject, eq(subject.id, storySubject.subjectId))
    .where(eq(storySubject.storyId, storyId));
  if (!/^security/i.test(s.kind) && !tagged.some((t) => t.slug === SECURITY_TOPIC)) return { status: "skipped", reason: "not-security" };

  const sources = await db.select({ url: storySource.url }).from(storySource).where(eq(storySource.storyId, storyId)).orderBy(storySource.position);
  const found = sources.map((r) => r.url.match(ADVISORY)).find(Boolean);
  if (!found) return { status: "skipped", reason: "no-advisory-id" };
  const advisoryId = found[0].toUpperCase();
  const advisoryUrl = sources.find((r) => ADVISORY.test(r.url))!.url;

  // The project: a followed-able module named in the title. Bracketed names are placeholders, never matched.
  const title = ` ${s.title.toLowerCase()} `;
  const modules = await db.select({ id: subject.id, slug: subject.slug, name: subject.name }).from(subject).where(eq(subject.kind, "module"));
  const inTitle = (needle: string) => needle.length >= 3 && new RegExp(String.raw`(^|[^a-z0-9])${needle.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(title);
  const project = modules
    .filter((m) => !m.name.includes("[") && (inTitle(m.name) || inTitle(m.slug) || inTitle(m.slug.replace(/[-_]/g, " "))))
    .sort((a, b) => b.name.length - a.name.length)[0];
  const [topic] = project ? [] : await db.select({ id: subject.id, name: subject.name }).from(subject).where(eq(subject.slug, SECURITY_TOPIC));
  const target = project ? { id: project.id, name: project.name, kind: "module" as const } : topic ? { id: topic.id, name: topic.name, kind: "topic" as const } : null;
  if (!target) return { status: "skipped", reason: "no-subject" };

  const text = `${s.summary}\n${s.body}`;
  await db
    .insert(securityAdvisory)
    .values({
      storyId,
      subjectId: target.id,
      advisoryId,
      risk: readRisk(text),
      affectedVersions: readAffected(text),
      fixedVersion: readFixed(text),
      url: advisoryUrl,
      // When it was posted here. drupal.org's own time is not in the article.
      publishedAt: s.publishedAt ?? new Date(),
    })
    .onConflictDoNothing();

  // The same advisory id may already belong to another article: alert once per advisory.
  const [row] = await db.select({ storyId: securityAdvisory.storyId, alertsSentAt: securityAdvisory.alertsSentAt }).from(securityAdvisory).where(eq(securityAdvisory.advisoryId, advisoryId));
  if (!row || row.storyId !== storyId || row.alertsSentAt) {
    await markAlerted(storyId);
    return { status: "already-sent", advisoryId };
  }

  // Claim the send before doing it, so two calls at once cannot both send.
  const claimed = await db
    .update(securityAdvisory)
    .set({ alertsSentAt: new Date() })
    .where(and(eq(securityAdvisory.storyId, storyId), isNull(securityAdvisory.alertsSentAt)))
    .returning({ storyId: securityAdvisory.storyId });
  if (claimed.length === 0) return { status: "already-sent", advisoryId };
  await markAlerted(storyId);

  const followerIds = (await db.select({ userId: follow.userId }).from(follow).where(eq(follow.subjectId, target.id))).map((r) => r.userId);
  const advisory = await advisoryForEmail(storyId);
  if (!advisory || followerIds.length === 0) return { status: "sent", advisoryId, subject: target, followers: 0, notified: 0, emailed: 0 };

  const members = await db.select({ id: user.id, email: user.email, name: user.name }).from(user).where(inArray(user.id, followerIds));
  const risk = advisory.risk.startsWith("[") ? null : advisory.risk.replace(/\s*\(.*\)$/, "").toLowerCase();
  await notify(
    members.map((m) => ({
      userId: m.id,
      kind: "security" as const,
      key: `sa:${advisoryId}`,
      title: `Security update for ${advisory.project}${risk ? `: ${risk} risk` : ""}`,
      body: `${advisoryId}. You follow ${target.name}.${advisory.fixedVersion.startsWith("[") ? "" : ` Update ${advisory.project} to ${advisory.fixedVersion}.`}`,
      href: `/articles/${s.slug}`,
      data: { advisoryId, subjectId: target.id, project: advisory.project, risk: advisory.risk, fixedVersion: advisory.fixedVersion, url: advisory.url },
    })),
  );

  let emailed = 0;
  for (const m of members) {
    if ((await deliverEmail(securityEmailFor(m, advisory))) === "sent") emailed++;
  }
  return { status: "sent", advisoryId, subject: target, followers: followerIds.length, notified: members.length, emailed };
}

// The article has had its alert (or another article already alerted the same advisory): never again.
async function markAlerted(storyId: number) {
  await db.update(story).set({ alertedAt: new Date() }).where(and(eq(story.id, storyId), isNull(story.alertedAt)));
}

// How far back the mail tick looks. An article that has gone this long without an alert is old news by now, and
// alerting it late would also flood members after a bulk import.
const CATCH_UP_DAYS = 7;

/**
 * For the mail tick (every 15 minutes): alerts the followers of every security article that is live now, went live
 * in the last week, and has not been alerted. That covers scheduled articles, whose go-live time passes with nobody
 * pressing anything, and any alert a crash missed. Idempotent: alertFollowers sets story.alertedAt and dedupes
 * per advisory, member and email.
 */
export async function alertDueSecurityArticles(now: Date = new Date()) {
  const securityTopic = db
    .select({ one: storySubject.storyId })
    .from(storySubject)
    .innerJoin(subject, eq(subject.id, storySubject.subjectId))
    .where(and(eq(storySubject.storyId, story.id), eq(subject.slug, SECURITY_TOPIC)));
  const due = await db
    .select({ id: story.id })
    .from(story)
    .where(
      and(
        eq(story.status, "published"),
        isNull(story.deletedAt),
        isNull(story.alertedAt),
        isNotNull(story.publishedAt),
        lte(story.publishedAt, now),
        gte(story.publishedAt, new Date(now.getTime() - CATCH_UP_DAYS * 86_400_000)),
        or(ilike(story.kind, "security%"), exists(securityTopic)),
      ),
    )
    .orderBy(asc(story.publishedAt))
    .limit(50);
  const results: { storyId: number; status: AlertResult["status"]; reason?: string; notified?: number }[] = [];
  for (const d of due) {
    try {
      const r = await alertFollowers(d.id, now);
      results.push({ storyId: d.id, status: r.status, ...(r.status === "skipped" ? { reason: r.reason } : {}), ...(r.status === "sent" ? { notified: r.notified } : {}) });
    } catch (error) {
      // One failure never stops the others; the next tick tries it again.
      console.error(`[mail] security alert for story ${d.id} failed`, error);
      results.push({ storyId: d.id, status: "skipped", reason: "error" });
    }
  }
  return { checked: due.length, sent: results.filter((r) => r.status === "sent").length, results };
}

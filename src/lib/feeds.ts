// Feeds that readers and AI assistants can follow and cite (DS-02, DS-03): RSS 2.0 for every article, per subject,
// and for a member's own follows (a private link), plus JSON Feed 1.1. Every link in a feed is absolute.
// Only live articles appear: published, not in the Bin, and with a go-live time that has passed.
import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull, isNull, lte, or, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";

const { story, storySubject, storySource, correction, subject, follow, securityAdvisory, eventSession, event, feedToken } = schema;

// ---------------------------------------------------------------------------
// Absolute links
// ---------------------------------------------------------------------------

// The public address of the site. SITE_URL wins; BETTER_AUTH_URL is the same address in every set-up so far.
export function siteUrl() {
  return (process.env.SITE_URL ?? process.env.BETTER_AUTH_URL ?? "http://localhost:3071").replace(/\/$/, "");
}
export const absUrl = (path: string) => `${siteUrl()}${path.startsWith("/") ? path : `/${path}`}`;
export const articleUrl = (slug: string) => absUrl(`/articles/${encodeURIComponent(slug)}`);

export const SITE_TITLE = "Drush Hour";
export const SITE_DESCRIPTION = "Drupal news, picked by editors and ordered by what you follow. Every article lists its sources.";

// ---------------------------------------------------------------------------
// Live articles, with what a feed needs to cite them
// ---------------------------------------------------------------------------

export type FeedArticle = {
  id: number;
  slug: string;
  url: string;
  title: string;
  summary: string;
  body: string;
  kind: string;
  author: string;
  publishedAt: Date;
  updatedAt: Date;
  imageUrl: string | null;
  imageAlt: string | null;
  isSample: boolean;
  byClaude: boolean;
  checkedByEditor: boolean;
  subjects: { name: string; slug: string; kind: string; primary: boolean }[];
  sources: { label: string; url: string }[];
  corrections: { text: string; at: Date }[];
};

export function liveWhere(now: Date = new Date()): SQL {
  return and(eq(story.status, "published"), isNull(story.deletedAt), isNotNull(story.publishedAt), lte(story.publishedAt, now))!;
}

// Articles about any of these subjects: tagged with one, a security advisory for one, or from a session of a
// followed event. An empty list matches nothing.
function aboutSubjects(ids: number[]): SQL {
  return or(
    inArray(story.id, db.select({ id: storySubject.storyId }).from(storySubject).where(inArray(storySubject.subjectId, ids))),
    inArray(story.id, db.select({ id: securityAdvisory.storyId }).from(securityAdvisory).where(inArray(securityAdvisory.subjectId, ids))),
    inArray(
      story.sessionId,
      db.select({ id: eventSession.id }).from(eventSession).innerJoin(event, eq(event.id, eventSession.eventId)).where(inArray(event.subjectId, ids)),
    ),
  )!;
}

export async function liveArticles(opts: { subjectIds?: number[]; limit?: number; now?: Date } = {}): Promise<FeedArticle[]> {
  if (opts.subjectIds && opts.subjectIds.length === 0) return [];
  const rows = await db
    .select({
      id: story.id,
      slug: story.slug,
      title: story.title,
      summary: story.summary,
      body: story.body,
      kind: story.kind,
      author: story.author,
      publishedAt: story.publishedAt,
      updatedAt: story.updatedAt,
      imageUrl: story.imageUrl,
      imageAlt: story.imageAlt,
      isSample: story.isSample,
      byClaude: story.byClaude,
      checkedAt: story.checkedAt,
    })
    .from(story)
    .where(and(liveWhere(opts.now), opts.subjectIds ? aboutSubjects(opts.subjectIds) : undefined))
    .orderBy(desc(story.publishedAt), desc(story.id))
    .limit(Math.min(opts.limit ?? 50, 200));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [subs, sources, fixes] = await Promise.all([
    db
      .select({ storyId: storySubject.storyId, name: subject.name, slug: subject.slug, kind: subject.kind, primary: storySubject.primary })
      .from(storySubject)
      .innerJoin(subject, eq(subject.id, storySubject.subjectId))
      .where(inArray(storySubject.storyId, ids))
      .orderBy(desc(storySubject.primary), asc(subject.name)),
    db.select({ storyId: storySource.storyId, label: storySource.label, url: storySource.url }).from(storySource).where(inArray(storySource.storyId, ids)).orderBy(asc(storySource.position)),
    db
      .select({ storyId: correction.storyId, text: correction.text, decidedAt: correction.decidedAt, createdAt: correction.createdAt })
      .from(correction)
      .where(and(inArray(correction.storyId, ids), eq(correction.status, "accepted")))
      .orderBy(asc(correction.createdAt)),
  ]);
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    url: articleUrl(r.slug),
    title: r.title,
    summary: r.summary,
    body: r.body,
    kind: r.kind,
    author: r.author,
    publishedAt: r.publishedAt!,
    // A correction is a change to the article, so it moves the modified date.
    updatedAt: [r.updatedAt, ...fixes.filter((f) => f.storyId === r.id).map((f) => f.decidedAt ?? f.createdAt)].reduce((a, b) => (b > a ? b : a), r.publishedAt!),
    imageUrl: r.imageUrl ? absUrl(r.imageUrl) : null,
    imageAlt: r.imageAlt,
    isSample: r.isSample,
    byClaude: r.byClaude,
    checkedByEditor: Boolean(r.checkedAt),
    subjects: subs.filter((s) => s.storyId === r.id).map(({ name, slug, kind, primary }) => ({ name, slug, kind, primary })),
    sources: sources.filter((s) => s.storyId === r.id).map(({ label, url }) => ({ label, url })),
    corrections: fixes.filter((f) => f.storyId === r.id).map((f) => ({ text: f.text, at: f.decidedAt ?? f.createdAt })),
  }));
}

// For the sitemap: every live article, light.
export async function liveArticleLinks(now: Date = new Date()) {
  return db.select({ slug: story.slug, publishedAt: story.publishedAt, updatedAt: story.updatedAt }).from(story).where(liveWhere(now)).orderBy(desc(story.publishedAt));
}

export async function subjectBySlug(slug: string) {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const [row] = await db.select({ id: subject.id, slug: subject.slug, name: subject.name, kind: subject.kind, userId: subject.userId }).from(subject).where(eq(subject.slug, slug)).limit(1);
  return row ?? null;
}

// Where a subject has a page of its own on the site; otherwise Today.
export function subjectPage(s: { slug: string; kind: string; userId?: string | null }) {
  if (s.kind === "person") return absUrl(`/people/${s.slug}`);
  if (s.kind === "company") return absUrl(`/companies/${s.slug}`);
  if (s.kind === "event") return absUrl(`/live/${s.slug}`);
  return absUrl("/");
}

export const subjectFeedPath = (slug: string) => `/topics/${slug}/rss.xml`;

// ---------------------------------------------------------------------------
// RSS 2.0
// ---------------------------------------------------------------------------

// XML 1.0 forbids most control characters, even escaped.
const BAD_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;
const XML_ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
export const xml = (s: string) => s.replace(BAD_XML, "").replace(/[&<>"']/g, (c) => XML_ESC[c]);
const HTML_ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const htmlText = (s: string) => s.replace(/[&<>"']/g, (c) => HTML_ESC[c]);

// Article bodies are plain text: paragraphs split by a blank line, subheads starting "## " (as StoryBody shows them).
export function articleHtml(a: Pick<FeedArticle, "body" | "sources" | "corrections" | "url" | "byClaude" | "checkedByEditor" | "isSample">): string {
  const blocks = a.body
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean)
    .map((b) => (b.startsWith("## ") ? `<h2>${htmlText(b.slice(3))}</h2>` : `<p>${htmlText(b)}</p>`));
  const notes = [
    a.isSample ? "<p><em>Sample data.</em></p>" : "",
    a.byClaude ? `<p><em>${a.checkedByEditor ? "AI-drafted, checked by an editor." : "AI-drafted."}</em></p>` : "",
  ];
  const corrections = a.corrections.length
    ? `<h2>Corrections</h2><ul>${a.corrections.map((c) => `<li>${htmlText(c.at.toISOString().slice(0, 10))}: ${htmlText(c.text)}</li>`).join("")}</ul>`
    : "";
  const sources = a.sources.length
    ? `<h2>Sources</h2><ol>${a.sources.map((s) => `<li><a href="${htmlText(safeHttp(s.url))}">${htmlText(s.label)}</a></li>`).join("")}</ol>`
    : "";
  return [...notes, ...blocks, corrections, sources, `<p><a href="${htmlText(a.url)}">Read it on Drush Hour</a></p>`].join("");
}

function safeHttp(u: string) {
  try {
    const url = new URL(u);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : siteUrl();
  } catch {
    return siteUrl();
  }
}

export type Channel = { title: string; link: string; selfUrl: string; description: string };

export function rssXml(channel: Channel, items: FeedArticle[], now: Date = new Date()): string {
  const built = items[0]?.updatedAt ?? now;
  const out = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">`,
    `<channel>`,
    `<title>${xml(channel.title)}</title>`,
    `<link>${xml(channel.link)}</link>`,
    `<atom:link href="${xml(channel.selfUrl)}" rel="self" type="application/rss+xml"/>`,
    `<description>${xml(channel.description)}</description>`,
    `<language>en-GB</language>`,
    `<lastBuildDate>${built.toUTCString()}</lastBuildDate>`,
    `<ttl>15</ttl>`,
    ...items.map((a) =>
      [
        `<item>`,
        `<title>${xml(a.title)}</title>`,
        `<link>${xml(a.url)}</link>`,
        `<guid isPermaLink="true">${xml(a.url)}</guid>`,
        `<pubDate>${a.publishedAt.toUTCString()}</pubDate>`,
        `<dc:creator>${xml(a.author)}</dc:creator>`,
        `<description>${xml(a.summary)}</description>`,
        `<content:encoded>${xml(articleHtml(a))}</content:encoded>`,
        `<category>${xml(a.kind)}</category>`,
        ...a.subjects.map((s) => `<category>${xml(s.name)}</category>`),
        a.isSample ? `<category>Sample data</category>` : "",
        `</item>`,
      ]
        .filter(Boolean)
        .join("\n"),
    ),
    `</channel>`,
    `</rss>`,
  ];
  return out.join("\n");
}

export function rssResponse(body: string, opts: { private?: boolean } = {}) {
  return new Response(body, {
    headers: {
      "content-type": "application/rss+xml; charset=utf-8",
      "cache-control": opts.private ? "private, max-age=300" : "public, max-age=300",
      ...(opts.private ? { "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer" } : {}),
    },
  });
}

// ---------------------------------------------------------------------------
// JSON Feed 1.1 (https://jsonfeed.org/version/1.1). Sources and corrections ride in "_drush_hour".
// ---------------------------------------------------------------------------

export function jsonFeed(items: FeedArticle[]) {
  return {
    version: "https://jsonfeed.org/version/1.1",
    title: SITE_TITLE,
    home_page_url: absUrl("/"),
    feed_url: absUrl("/feed.json"),
    description: SITE_DESCRIPTION,
    language: "en-GB",
    authors: [{ name: SITE_TITLE, url: absUrl("/") }],
    _drush_hour: {
      about: "Each item lists its sources in _drush_hour.sources. Cite the item's url. Corrections are listed, never silently edited away.",
      rss: absUrl("/rss.xml"),
      llms: absUrl("/llms.txt"),
    },
    items: items.map((a) => ({
      id: a.url,
      url: a.url,
      title: a.title,
      summary: a.summary,
      content_html: articleHtml(a),
      content_text: a.body,
      date_published: a.publishedAt.toISOString(),
      date_modified: a.updatedAt.toISOString(),
      authors: [{ name: a.author }],
      tags: [a.kind, ...a.subjects.map((s) => s.name)],
      ...(a.imageUrl ? { image: a.imageUrl } : {}),
      language: "en-GB",
      _drush_hour: {
        kind: a.kind,
        sources: a.sources.map((s) => ({ label: s.label, url: safeHttp(s.url) })),
        corrections: a.corrections.map((c) => ({ text: c.text, date: c.at.toISOString() })),
        ...(a.imageUrl ? { image_alt: a.imageAlt ?? "" } : {}),
        ai_drafted: a.byClaude,
        checked_by_editor: a.byClaude ? a.checkedByEditor : undefined,
        sample: a.isSample,
      },
    })),
  };
}

// ---------------------------------------------------------------------------
// The private follows feed (DS-03): /feeds/follows/<token>. Anyone with the link can read it, so the token is
// long and random, and making a new one stops the old link at once.
// ---------------------------------------------------------------------------

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const followsFeedUrl = (token: string) => absUrl(`/feeds/follows/${token}`);

export async function feedTokenFor(userId: string) {
  const [row] = await db.select({ token: feedToken.token, createdAt: feedToken.createdAt }).from(feedToken).where(eq(feedToken.userId, userId)).limit(1);
  return row ?? null;
}

export async function makeFeedToken(userId: string) {
  const token = randomBytes(32).toString("base64url");
  await db
    .insert(feedToken)
    .values({ userId, token })
    .onConflictDoUpdate({ target: feedToken.userId, set: { token, createdAt: new Date() } });
  return token;
}

export async function followsFeedFor(token: string) {
  if (!TOKEN.test(token)) return null;
  const [row] = await db.select({ userId: feedToken.userId }).from(feedToken).where(eq(feedToken.token, token)).limit(1);
  if (!row) return null;
  const followed = (await db.select({ id: follow.subjectId }).from(follow).where(eq(follow.userId, row.userId))).map((f) => f.id);
  return { userId: row.userId, subjectIds: followed };
}

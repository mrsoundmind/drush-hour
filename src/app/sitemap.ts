// DS-02: every public page search engines may index, with absolute links. Unclaimed profiles stay out (PR-02),
// as do private pages (Settings, Notifications, Search, Admin, /dev, private feeds).
import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { absUrl, articleUrl, liveArticleLinks } from "@/lib/feeds";

const { subject, event, ask } = schema;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const now = new Date();
  const [articles, people, companies, events, asks] = await Promise.all([
    liveArticleLinks(now),
    db.select({ slug: subject.slug }).from(subject).where(and(eq(subject.kind, "person"), isNotNull(subject.userId))),
    db.select({ slug: subject.slug }).from(subject).where(eq(subject.kind, "company")),
    db.select({ slug: subject.slug }).from(event).innerJoin(subject, eq(subject.id, event.subjectId)),
    db.select({ id: ask.id, createdAt: ask.createdAt }).from(ask).orderBy(desc(ask.createdAt)).limit(1000),
  ]);
  const newest = articles[0]?.publishedAt ?? now;
  return [
    { url: absUrl("/"), lastModified: newest, changeFrequency: "daily", priority: 1 },
    ...articles.map((a) => ({
      url: articleUrl(a.slug),
      lastModified: a.updatedAt > a.publishedAt! ? a.updatedAt : a.publishedAt!,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    { url: absUrl("/asks"), changeFrequency: "hourly", priority: 0.6 },
    ...asks.map((a) => ({ url: absUrl(`/asks/${a.id}`), lastModified: a.createdAt, changeFrequency: "daily" as const, priority: 0.5 })),
    { url: absUrl("/live"), changeFrequency: "daily", priority: 0.5 },
    ...events.map((e) => ({ url: absUrl(`/live/${e.slug}`), changeFrequency: "daily" as const, priority: 0.5 })),
    ...people.map((p) => ({ url: absUrl(`/people/${p.slug}`), changeFrequency: "weekly" as const, priority: 0.4 })),
    ...companies.map((c) => ({ url: absUrl(`/companies/${c.slug}`), changeFrequency: "weekly" as const, priority: 0.4 })),
  ];
}

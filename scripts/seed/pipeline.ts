// Sample data for Admin, Claude, "In the pipeline", after the main seed:
//   npx tsx --env-file=.env.local scripts/seed/run.ts pipeline
// Three drafts Claude might write, so every state and button shows: a forecast waiting for an editor, a news draft
// that failed a check, and a security post that went live by itself and waits for its check within the hour.
// All marked sample. Safe to run twice: it deletes its own rows (slugs starting "sample-pipeline-") first.
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { eq, inArray, like } from "drizzle-orm";
import { db, schema } from "@/db";
import { addDays, utcDate } from "@/lib/dates";
import { bannerAlt, bannerSvg } from "@/lib/claude/card-svg";

const { story, storySource, storySubject, subject } = schema;
const UPLOAD_DIR = path.join(process.cwd(), "storage", "uploads");

type Row = {
  slug: string;
  kind: string;
  topic: string;
  title: string;
  summary: string;
  body: string;
  source: { label: string; url: string };
  status: "review" | "published";
  minutesAgo: number;
  problem: string | null;
  forecast?: { confidence: "low" | "medium" | "high"; due: string };
};

const ROWS: Row[] = [
  {
    slug: "sample-pipeline-security-post",
    kind: "Security",
    topic: "security",
    title: "Sample: [Example Gallery] module fixes a cross-site scripting flaw in [2.3.1]",
    summary: "Sample data. A moderately critical advisory for a contributed module. Sites on [2.3.0] or earlier should update to [2.3.1].",
    body: "Sample data, written to show the pipeline.\n\nThe Drupal security team published an advisory for the [Example Gallery] module. Captions were not escaped, so a user who can add gallery items could run script in another visitor's browser.\n\nWho is affected: sites with [Example Gallery 2.3.0] or earlier and untrusted users who can add items.\n\nWhat to do: update to [2.3.1].\n\n## Over to you\n\nDo you let untrusted users add gallery items on your sites?",
    source: { label: "Drupal security advisories", url: "https://www.drupal.org/security/contrib" },
    status: "published",
    minutesAgo: 20,
    problem: null,
  },
  {
    slug: "sample-pipeline-forecast",
    kind: "Forecast",
    topic: "drupal-core",
    title: "Sample forecast: Drupal 11.5.0 is likely to go stable within [three weeks] of its first release candidate",
    summary: "Sample data. Recent minor releases went from first release candidate to stable in a few weeks. If that holds, 11.5.0 lands in [late December].",
    body: "Sample data, written to show the pipeline.\n\nDrupal core minor releases usually spend a short time as release candidates before the stable release. The release cycle page sets the windows; the dates inside them depend on what testers find.\n\nThe forecast: 11.5.0 is stable within [three weeks] of 11.5.0-rc1.\n\nWhat would make it wrong: a critical regression found in the release candidate.\n\n## Over to you\n\nAre you testing 11.5.0-rc1 on a staging site?",
    source: { label: "Drupal core release cycle", url: "https://www.drupal.org/about/core/policies/core-release-cycles/schedule" },
    status: "review",
    minutesAgo: 45,
    problem: null,
    forecast: { confidence: "medium", due: addDays(utcDate(), 30) },
  },
  {
    slug: "sample-pipeline-news-failed",
    kind: "Report",
    topic: "community",
    title: "Sample: Drupal Association opens [nominations] for [its community awards]",
    summary: "Sample data. Nominations are open until [date]. Anyone in the community can nominate a person or a team.",
    body: "Sample data, written to show the pipeline. This draft failed a check on purpose: it says the news is exciting.\n\nThe Drupal Association opened [nominations] for [its community awards]. It is an exciting chance to thank the people who keep the project going.\n\nNominations close on [date].\n\n## Over to you\n\nWho would you nominate, and for what?",
    source: { label: "Drupal news", url: "https://www.drupal.org/news" },
    status: "review",
    minutesAgo: 90,
    problem: "The draft uses promotional words.",
  },
];

export default async function seedPipeline() {
  const old = await db.select({ id: story.id }).from(story).where(like(story.slug, "sample-pipeline-%"));
  if (old.length) {
    const ids = old.map((o) => o.id);
    await db.delete(storySource).where(inArray(storySource.storyId, ids));
    await db.delete(storySubject).where(inArray(storySubject.storyId, ids));
    await db.delete(story).where(inArray(story.id, ids));
  }
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const now = Date.now();
  for (const r of ROWS) {
    const at = new Date(now - r.minutesAgo * 60_000);
    const host = new URL(r.source.url).hostname.replace(/^www\./, "");
    const name = `${createHash("md5").update(r.slug).digest("hex")}.svg`;
    await fs.writeFile(path.join(UPLOAD_DIR, name), bannerSvg({ kind: r.kind, headline: r.title, source: host }));
    const [row] = await db
      .insert(story)
      .values({
        slug: r.slug,
        title: r.title,
        summary: r.summary,
        body: r.body,
        kind: r.kind,
        author: "Claude (AI-drafted)",
        status: r.status,
        publishedAt: r.status === "published" ? at : null,
        createdAt: at,
        updatedAt: at,
        isSample: true,
        byClaude: true,
        claudeProblem: r.problem,
        imageUrl: `/media/${name}`,
        imageAlt: bannerAlt(r.kind, r.title),
        forecastConfidence: r.forecast?.confidence ?? null,
        forecastDue: r.forecast?.due ?? null,
      })
      .returning({ id: story.id });
    await db.insert(storySource).values({ storyId: row.id, label: r.source.label, url: r.source.url, position: 0 });
    const [topic] = await db.select({ id: subject.id }).from(subject).where(eq(subject.slug, r.topic));
    if (topic) await db.insert(storySubject).values({ storyId: row.id, subjectId: topic.id, primary: true });
  }
}

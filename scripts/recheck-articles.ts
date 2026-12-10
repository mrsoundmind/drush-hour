// Checks the real articles again, claim by claim, against their sources, and stores the sources' text and the check
// (real-data plan, section 3, "The 13 real articles"). A dry run by default: it prints what it would do.
//
//   npm run claude:recheck -- --ids 37,38          dry run for two articles
//   npm run claude:recheck -- --all                dry run for every real article Claude drafted
//   npm run claude:recheck -- --all --apply        does it
//
// - Articles from a blocked publisher go to the Bin, where they can be restored for 30 days.
// - Drafts waiting for an editor are checked and rewritten like a new draft: rewrites the re-check backs are applied.
// - Published articles are only checked. Nothing live changes; a failure is reported for an editor to decide.
// - drupal.org items use the feed's text (found again in the source's feed); other links use their page.
// It uses Claude: 1 to 4 calls an article.
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { claimCheck } from "@/lib/claude/claimcheck";
import { hostProblem, isBlockedHost, partHashes, sameLinkKey, SOURCE_CHARS } from "@/lib/claude/claimcheck-core";
import { type FeedItem, fetchText, parseFeed } from "@/lib/claude/feeds";
import { check, getPipelineSettings } from "@/lib/claude/pipeline";
import { sourceText, type SourceText } from "@/lib/claude/source-page";

const { story, storySource, claudeSource, claimCheck: claimCheckTable } = schema;

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const all = args.includes("--all");
const ids = (args[args.indexOf("--ids") + 1] ?? "")
  .split(",")
  .map(Number)
  .filter((n) => Number.isInteger(n) && n > 0);

const feeds = new Map<string, FeedItem[]>();
async function feedItems(url: string): Promise<FeedItem[]> {
  for (let attempt = 1; !feeds.has(url) && attempt <= 2; attempt++) {
    try {
      feeds.set(url, parseFeed(await fetchText(url)));
    } catch (error) {
      console.log(`   the feed ${url} did not answer (${(error as Error).message})${attempt === 1 ? ", trying again" : ""}`);
      if (attempt === 2) feeds.set(url, []);
    }
  }
  return feeds.get(url)!;
}

async function main() {
  if (!all && !ids.length) {
    console.error("Say which articles: --ids 37,38 or --all. Add --apply to save.");
    process.exit(1);
  }
  const settings = await getPipelineSettings();
  const sources = await db.select().from(claudeSource);
  const rows = await db
    .select()
    .from(story)
    .where(and(eq(story.isSample, false), isNull(story.deletedAt), eq(story.byClaude, true), all ? undefined : inArray(story.id, ids)))
    .orderBy(asc(story.id));
  console.log(`${apply ? "Applying" : "Dry run"}: ${rows.length} article${rows.length === 1 ? "" : "s"}.\n`);
  let totalCalls = 0;
  for (const s of rows) {
    const srcRows = await db.select().from(storySource).where(eq(storySource.storyId, s.id)).orderBy(asc(storySource.position), asc(storySource.id));
    const first = srcRows[0];
    console.log(`#${s.id} [${s.status}] ${s.title}`);
    if (!first) {
      console.log("   no source: skipped\n");
      continue;
    }
    let host = "";
    try {
      host = new URL(first.url).hostname;
    } catch {}
    if (host && isBlockedHost(host, settings.blocked)) {
      console.log(`   from a blocked publisher (${host}): ${apply ? "moved to the Bin" : "would go to the Bin"}\n`);
      if (apply) {
        await db.update(story).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(story.id, s.id));
        await db.insert(schema.adminActivity).values({ byClaude: true, what: `moved "${s.title}" to the Bin: it is from a publisher Drush Hour does not use.`, storyId: s.id });
      }
      continue;
    }

    // The text for each source.
    const texts: { row: typeof first; got: SourceText; date: Date | null }[] = [];
    for (const r of srcRows) {
      const feed = sources.find((x) => x.name === r.label);
      const item = feed ? (await feedItems(feed.url)).find((i) => sameLinkKey(i.link) === sameLinkKey(r.url)) : undefined;
      const got = await sourceText(r.url, { title: item?.title ?? r.title ?? r.label, text: item?.text ?? "", date: item?.publishedAt ?? r.sourceDate });
      // No page and no feed item: there is nothing to check against (the header alone is not the source).
      if (got.kind === "feed" && !item) got.text = "";
      texts.push({ row: r, got, date: item?.publishedAt ?? r.sourceDate ?? null });
      console.log(`   source ${r.id}: ${got.kind}, ${got.text.length} characters${got.note ? ` (${got.note})` : ""}${got.kind === "feed" && !item ? ", item no longer in the feed" : ""}`);
    }

    const live = s.status === "published";
    const result = await claimCheck(
      { title: s.title, summary: s.summary, body: s.body, forecast: s.kind === "Forecast" },
      texts.map((t) => ({ id: t.row.id, site: t.got.site, title: t.got.title, url: t.row.url, date: t.date?.toISOString().slice(0, 10) ?? null, text: t.got.text })),
      { noRewrite: live },
    );
    totalCalls += result.calls;
    const a = result.article;
    const feedSrc = sources.find((x) => x.name === first.label);
    const hostWhy = feedSrc ? hostProblem(first.url, { url: feedSrc.url, hosts: feedSrc.hosts }, settings.blocked) : null;
    const problem = hostWhy ?? (await check({ headline: a.title, summary: a.summary, body: a.body }, first.url, s.id));
    console.log(`   check: ${result.outcome}${result.reason ? `: ${result.reason}` : ""} (${result.calls} calls)`);
    for (const c of result.claims.filter((x) => x.verdict !== "supported" || !x.found)) {
      console.log(`     ✗ ${c.part}${c.part === "body" ? ` block ${c.block}` : ""}: "${c.claim}" (${c.verdict}) ${c.why}`);
      if (args.includes("--debug") && c.passage) console.log(`       passage: "${c.passage}"`);
    }
    for (const r of result.rewrites) console.log(`     ${r.applied ? "↻ applied" : "↻ not applied"} ${r.part}: "${r.before.slice(0, 80)}" → "${r.after.slice(0, 80)}"`);
    if (problem !== s.claudeProblem) console.log(`   problem: ${s.claudeProblem ?? "none"} → ${problem ?? "none"}`);
    for (const n of result.notes) console.log(`     note: ${n}`);

    if (apply) {
      const now = new Date();
      for (const t of texts) {
        await db
          .update(storySource)
          .set({ title: t.got.title, site: t.got.site, sourceDate: t.date, text: t.got.text.slice(0, SOURCE_CHARS) || null, textKind: t.got.kind, fetchedAt: now })
          .where(eq(storySource.id, t.row.id));
      }
      if (!live) {
        await db.update(story).set({ title: a.title, summary: a.summary, body: a.body, claudeProblem: problem, updatedAt: now }).where(eq(story.id, s.id));
      }
      await db.insert(claimCheckTable).values({
        storyId: s.id,
        trigger: "recheck",
        outcome: result.outcome,
        reason: result.reason,
        hashes: partHashes(live ? s : a),
        claims: result.claims,
        rewrites: result.rewrites,
        calls: result.calls,
      });
    }
    console.log("");
  }
  console.log(`${totalCalls} Claude calls.`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

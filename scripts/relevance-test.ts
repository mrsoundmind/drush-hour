// The relevance check (real-data plan): Claude's marks against hand marks, one Claude call. It passes with at least
// 85% agreement and no official item wrongly skipped.
//   npm run claude:relevance-check                 as the pipeline runs it, with the last 7 days' articles
//   npm run claude:relevance-check -- --no-recent  relevance alone, without the duplicate check
// The set is feed items marked by hand: an items file and a marks file in scripts/relevance-set, which is not in the
// repository because the items quote other people's posts. Pass other files as the first two arguments. Marks are
// "A" (article) or "S" (skip), with "clear" or "unsure". DUPES below lists, for the original set, the items that
// were already written up, by article id.
import fs from "node:fs";
import { and, desc, gte, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { judgeRelevance } from "@/lib/claude/relevance";

const OFFICIAL = /drupal\.org|php\.net|w3\.org|opensource\.org|openssf\.org/;

async function main() {
  const [itemsFile = "scripts/relevance-set/2026-12-09-items.json", marksFile = "scripts/relevance-set/2026-12-09-marks.json"] =
    process.argv.slice(2).filter((a) => !a.startsWith("--"));
  for (const f of [itemsFile, marksFile]) {
    if (!fs.existsSync(f)) {
      console.error(`No hand-marked set at ${f}. Pass an items file and a marks file: see the note at the top of this script.`);
      process.exit(1);
    }
  }
  const items = JSON.parse(fs.readFileSync(itemsFile, "utf8")) as { source: string; title: string; link: string; date: string | null; opening: string }[];
  const hand = JSON.parse(fs.readFileSync(marksFile, "utf8")) as Record<string, ["A" | "S", "clear" | "unsure"]>;
  const ids = Object.keys(hand).map(Number);
  const recent = await db
    .select({ id: schema.story.id, title: schema.story.title })
    .from(schema.story)
    .where(and(isNull(schema.story.deletedAt), gte(schema.story.createdAt, new Date(Date.now() - 7 * 86_400_000))))
    .orderBy(desc(schema.story.createdAt))
    .limit(80);
  const marks = await judgeRelevance(
    ids.map((n, i) => ({ i, source: items[n].source, title: items[n].title, opening: items[n].opening, link: items[n].link, date: items[n].date })),
    process.argv.includes("--no-recent") ? [] : recent,
  );
  // Items already written up (checked by hand against the database): the right answer is "same story as" that article.
  const DUPES: Record<number, number> = { 3: 42, 4: 43, 5: 44, 6: 40, 7: 45, 9: 41, 10: 38, 13: 39, 14: 31, 37: 37 };
  const useDupes = !process.argv.includes("--no-recent");
  let agree = 0, clear = 0, clearAgree = 0;
  const wrongOfficialSkips: string[] = [];
  ids.forEach((n, i) => {
    const m = marks.get(i);
    const dupe = useDupes ? DUPES[n] : undefined;
    const mine: ["A" | "S", "clear" | "unsure"] = dupe ? ["S", "clear"] : hand[String(n)];
    const theirs = m?.mark === "article" ? "A" : "S";
    const said = /same story as article (\d+)/i.exec(m?.reason ?? "");
    const ok = dupe ? theirs === "S" && (!said || Number(said[1]) === dupe) : theirs === mine[0] && !(said && mine[0] === "A");
    if (ok) agree++;
    if (mine[1] === "clear") { clear++; if (ok) clearAgree++; }
    if (!dupe && mine[0] === "A" && theirs === "S" && OFFICIAL.test(items[n].link)) wrongOfficialSkips.push(`${n} ${items[n].title}`);
    console.log(`${ok ? " " : "✗"} ${String(n).padStart(2)} hand ${dupe ? `dupe of ${dupe}` : `${mine[0]} (${mine[1]})`} claude ${theirs} | ${items[n].title.slice(0, 70)} | ${m?.reason ?? ""}`);
  });
  console.log(`\nAgreement: ${agree}/${ids.length} (${Math.round((100 * agree) / ids.length)}%). On the clear ones: ${clearAgree}/${clear}.`);
  console.log(`Official items wrongly skipped: ${wrongOfficialSkips.length ? wrongOfficialSkips.join("; ") : "none"}`);
}
main().then(() => process.exit(0));

// Dev helper: npx tsx --env-file=.env.local scripts/try-archive.ts "question"
import { askArchive, searchArchive } from "@/lib/archive";

async function main() {
  const q = process.argv[2] ?? "";
  const hits = await searchArchive(q);
  console.log(hits.map((h) => `${h.matched}/${h.terms} ${h.title}`).join("\n") || "(no candidates)");
  console.log(JSON.stringify(await askArchive(q), null, 2));
  process.exit(0);
}
main();

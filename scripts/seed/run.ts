// Runs one area's sample data on its own, after the main seed:
//   npx tsx --env-file=.env.local scripts/seed/run.ts thread
// Areas: live, thread, today, community (their owners' screens) and sponsor (extra sample bids: past days' lines with
// their counts, and a rejected bid in the open auction).
// Each area module exports a default async function that is safe to run twice.
async function main() {
  const area = process.argv[2];
  if (!area || !/^[a-z-]+$/.test(area)) throw new Error("Name an area, e.g. thread.");
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed a production database.");
  const mod = (await import(`./${area}`)) as { default: () => Promise<void> };
  await mod.default();
  console.log(`Seeded ${area}.`);
  process.exit(0);
}
main().catch((error) => {
  console.error(error);
  process.exit(1);
});

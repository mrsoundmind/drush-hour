// One Claude pipeline run from the command line, the same as the 15-minute schedule:
//   npm run claude:run
// It does nothing while the pipeline is paused in Admin > Claude.
import { lastRun, executeRun, startRun } from "@/lib/claude/pipeline";

async function main() {
  const started = await startRun({ userId: null });
  if (started.id === null) {
    console.log(`No run: ${started.reason}`);
    return;
  }
  console.log(`Run #${started.id} started. Reading the sources…`);
  await executeRun(started.id);
  const run = await lastRun();
  console.log(run ? `Run #${run.id}: ${run.result}. ${run.summary ?? ""}` : "Run finished.");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

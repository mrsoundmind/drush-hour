// Starts the 15-minute schedule when the server starts. Each tick asks the app's own endpoints to:
// - /api/claude/tick: run the Claude pipeline and AI triage (nothing while paused in Admin > Claude);
// - /api/desk/tick: put today's edition together after 06:30 UTC if no editor published one;
// - /api/mail/tick: send the morning edition at 07:00 UTC and the weekly digest on Saturdays at 08:00 UTC;
// - /api/auction/tick: close the day's bidding at 00:00 UTC and put the winning line up, even with nobody on the site.
// It also runs once a minute after start, so a restarted server catches up without waiting 15 minutes.
// Set CLAUDE_SCHEDULE=off to stop the schedule altogether.
export async function register() {
  if (
    process.env.NEXT_RUNTIME !== "nodejs" ||
    process.env.CLAUDE_SCHEDULE === "off"
  )
    return;
  const g = globalThis as unknown as {
    drushHourTick?: ReturnType<typeof setInterval>;
  };
  if (g.drushHourTick) return;
  const { tickSecret } = await import("./lib/claude/tick-secret");
  const port = process.env.PORT ?? "3071";
  const tick = () => {
    for (const job of ["claude", "desk", "mail", "auction"]) {
      fetch(`http://127.0.0.1:${port}/api/${job}/tick`, {
        method: "POST",
        headers: { "x-tick": tickSecret() },
      }).catch(() => undefined);
    }
  };
  g.drushHourTick = setInterval(tick, 15 * 60_000);
  g.drushHourTick.unref?.();
  setTimeout(tick, 60_000).unref?.();
}

"use server";
// Admin, Claude. Every action checks the Admin session first.
import { and, eq, lt } from "drizzle-orm";
import { refresh } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { SOURCE_KINDS } from "@/db/schema";
import { logActivity } from "@/lib/admin/activity";
import { requireAdmin } from "@/lib/admin/session";
import { fetchText, parseFeed } from "@/lib/claude/feeds";
import { executeRun, getPipelineSettings, setPipelineSettings, startRun, STUCK_MINUTES } from "@/lib/claude/pipeline";
import { startClaudeSignIn, testClaude } from "@/lib/claude/status";

export type ActionNote = { ok: boolean; text: string } | null;

export async function signInToClaude(): Promise<ActionNote> {
  const admin = await requireAdmin("/admin/claude");
  const out = await startClaudeSignIn();
  if (!out.started) return { ok: false, text: out.reason ?? "The sign-in did not start." };
  await logActivity({ userId: admin.id, what: "started a Claude sign-in on this computer." });
  return { ok: true, text: "The Claude sign-in page is opening in your browser. Sign in there, then press Check again." };
}

export async function testConnection(): Promise<ActionNote> {
  await requireAdmin("/admin/claude");
  const out = await testClaude();
  refresh();
  return out.ok
    ? { ok: true, text: `Claude answered in ${(out.ms / 1000).toFixed(1)} seconds. The connection works.` }
    : { ok: false, text: out.problem ?? "Claude did not answer." };
}

export async function checkAgain() {
  await requireAdmin("/admin/claude");
  refresh();
}

export async function runNow(): Promise<ActionNote> {
  const admin = await requireAdmin("/admin/claude");
  // A run left "running" by a server restart is closed first.
  await db
    .update(schema.claudeRun)
    .set({ result: "failed", summary: "Stopped when the app restarted.", finishedAt: new Date() })
    .where(and(eq(schema.claudeRun.result, "running"), lt(schema.claudeRun.startedAt, new Date(Date.now() - STUCK_MINUTES * 60_000))));
  const started = await startRun({ userId: admin.id });
  if (started.id === null) return { ok: false, text: started.reason };
  const id = started.id;
  await logActivity({ userId: admin.id, what: `started Claude run #${id}.`, runId: id });
  after(() => executeRun(id));
  refresh();
  return { ok: true, text: `Run #${id} started.` };
}

export async function togglePause() {
  const admin = await requireAdmin("/admin/claude");
  const s = await getPipelineSettings();
  await setPipelineSettings({ ...s, paused: !s.paused }, admin.id);
  await logActivity({ userId: admin.id, what: s.paused ? "resumed Claude." : "paused Claude." });
  refresh();
}

const RULE_NAMES = { release: "Releases", security: "Security advisories", event: "Event reminders" } as const;

export async function setRule(kind: keyof typeof RULE_NAMES, on: boolean) {
  const admin = await requireAdmin("/admin/claude");
  if (!(kind in RULE_NAMES)) return;
  const s = await getPipelineSettings();
  await setPipelineSettings({ ...s, posts: { ...s.posts, [kind]: on } }, admin.id);
  await logActivity({ userId: admin.id, what: `switched ${RULE_NAMES[kind]} to ${on ? "post by itself" : "go to an editor"}.` });
  refresh();
}

const SourceInput = z.object({
  name: z.string().trim().min(2, "Name the source.").max(80),
  url: z.string().trim().url("Paste the feed's full address."),
  kind: z.enum(SOURCE_KINDS),
});

export async function addSource(_prev: ActionNote, form: FormData): Promise<ActionNote> {
  const admin = await requireAdmin("/admin/claude");
  const parsed = SourceInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, text: parsed.error.issues[0]?.message ?? "Check the form." };
  try {
    const items = parseFeed(await fetchText(parsed.data.url));
    if (items.length === 0) return { ok: false, text: "That address is not an RSS or Atom feed." };
  } catch (error) {
    return { ok: false, text: `That feed did not answer: ${(error as Error).message}` };
  }
  const [row] = await db.insert(schema.claudeSource).values(parsed.data).onConflictDoNothing().returning({ id: schema.claudeSource.id });
  if (!row) return { ok: false, text: "That feed is on the list already." };
  await logActivity({ userId: admin.id, what: `added the source "${parsed.data.name}".` });
  refresh();
  return { ok: true, text: `Added. Claude reads it on the next run.` };
}

export async function setSourceActive(id: number, active: boolean) {
  const admin = await requireAdmin("/admin/claude");
  const [row] = await db.update(schema.claudeSource).set({ active }).where(eq(schema.claudeSource.id, id)).returning({ name: schema.claudeSource.name });
  if (row) await logActivity({ userId: admin.id, what: `${active ? "turned on" : "turned off"} the source "${row.name}".` });
  refresh();
}

"use client";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useTransition } from "react";
import {
  type ActionNote,
  addSource,
  checkAgain,
  runNow,
  setRule,
  setSourceActive,
  signInToClaude,
  testConnection,
  togglePause,
} from "@/app/admin/claude/actions";
import { buttonOutline, buttonSolid } from "@/components/ui";

function Note({ note }: { note: ActionNote }) {
  return (
    <p aria-live="polite" className={`min-h-5 text-[15px] ${note ? (note.ok ? "text-body" : "font-semibold text-red-700") : ""}`}>
      {note?.text}
    </p>
  );
}

export function ConnectionButtons({ installed, loggedIn }: { installed: boolean; loggedIn: boolean }) {
  const [signNote, signIn, signing] = useActionState<ActionNote>(signInToClaude, null);
  const [testNote, test, testing] = useActionState<ActionNote>(testConnection, null);
  const [checking, startCheck] = useTransition();
  if (!installed) return null;
  return (
    <div className="mt-4 space-y-2">
      <div className="flex flex-wrap gap-2">
        {loggedIn ? (
          <form action={test}>
            <button type="submit" className={buttonSolid} disabled={testing}>
              {testing ? "Asking Claude…" : "Test the connection"}
            </button>
          </form>
        ) : null}
        <form action={signIn}>
          <button type="submit" className={loggedIn ? buttonOutline : buttonSolid} disabled={signing}>
            {signing ? "Opening…" : loggedIn ? "Sign in again" : "Sign in to Claude"}
          </button>
        </form>
        <button type="button" className={buttonOutline} disabled={checking} onClick={() => startCheck(() => checkAgain())}>
          {checking ? "Checking…" : "Check again"}
        </button>
      </div>
      <Note note={testNote ?? signNote} />
    </div>
  );
}

export function RunControls({ paused, running, connected }: { paused: boolean; running: boolean; connected: boolean }) {
  const [note, run, starting] = useActionState<ActionNote>(runNow, null);
  const [pausing, startPause] = useTransition();
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-2">
        <form action={run}>
          <button type="submit" className={buttonSolid} disabled={!connected || running || starting}>
            {running ? "Running…" : "Run now"}
          </button>
        </form>
        <button type="button" className={buttonOutline} disabled={pausing} onClick={() => startPause(() => togglePause())}>
          {paused ? "Resume" : "Pause"}
        </button>
      </div>
      {note && !note.ok ? <Note note={note} /> : null}
    </div>
  );
}

export function RuleSwitch({ kind, label, on }: { kind: "release" | "security" | "event"; label: string; on: boolean }) {
  const [pending, start] = useTransition();
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <span className="text-[15px] font-semibold">{label}</span>
      <span className="flex items-center gap-3">
        <span className={`text-sm font-semibold ${on ? "text-tick" : "text-warn"}`}>{on ? "Posts by itself" : "Goes to an editor"}</span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={`${label}: ${on ? "posts by itself" : "goes to an editor"}`}
          disabled={pending}
          onClick={() => start(() => setRule(kind, !on))}
          className={`flex h-6 w-11 items-center rounded-full p-0.5 transition-colors ${on ? "justify-end bg-accent" : "justify-start bg-line-strong"}`}
        >
          <span className="h-5 w-5 rounded-full bg-white" />
        </button>
      </span>
    </div>
  );
}

export function SourceSwitch({ id, name, active }: { id: number; name: string; active: boolean }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      aria-label={`Read ${name}`}
      disabled={pending}
      onClick={() => start(() => setSourceActive(id, !active))}
      className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 ${active ? "justify-end bg-accent" : "justify-start bg-line-strong"}`}
    >
      <span className="h-5 w-5 rounded-full bg-white" />
    </button>
  );
}

const field = "w-full rounded-xl border border-line-strong px-3 py-2 text-[15px] outline-none focus:border-accent";

export function AddSourceForm() {
  const [note, action, pending] = useActionState<ActionNote, FormData>(addSource, null);
  return (
    <form action={action} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1.4fr_auto_auto] sm:items-end">
      <label className="text-sm font-bold">
        Name
        <input name="name" required className={field} placeholder="[Event calendar]" />
      </label>
      <label className="text-sm font-bold">
        Feed address (RSS or Atom)
        <input name="url" type="url" required className={field} placeholder="https://" />
      </label>
      <label className="text-sm font-bold">
        Kind
        <select name="kind" className={field} defaultValue="news">
          <option value="release">Releases</option>
          <option value="security">Security advisories</option>
          <option value="event">Events</option>
          <option value="news">News</option>
        </select>
      </label>
      <button type="submit" className={buttonOutline} disabled={pending}>
        {pending ? "Checking the feed…" : "Add a source"}
      </button>
      <div className="sm:col-span-4">
        <Note note={note} />
      </div>
    </form>
  );
}

// While a run is going, the page reads it again every few seconds.
export function RefreshWhile({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(id);
  }, [active, router]);
  return null;
}

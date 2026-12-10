"use client";
// The "Decide" group on a Desk queue card: the buttons, an optional note and rule, and the result read out.
import { Undo2 } from "lucide-react";
import { useActionState, useId, useState } from "react";
import { deskDecide, deskUndo, type DecideState } from "@/app/admin/desk/actions";
import { RULES } from "../thread/rules";
import { buttonOutline, buttonSolid } from "../ui";
import { submitWithoutReset } from "../submit-without-reset";

export type DeskKind = "held" | "report" | "otherReport" | "correction" | "role" | "ai" | "appeal";

export function DecisionForm({
  kind,
  id,
  buttons,
  note,
  rule = false,
}: {
  kind: DeskKind;
  id: number;
  // A label may say "{rule}", filled with the rule chosen below.
  buttons: { value: string; label: string; solid?: boolean }[];
  note?: { label: string; hint?: string; required?: boolean };
  rule?: boolean;
}) {
  const [state, action, pending] = useActionState<DecideState, FormData>(deskDecide, {});
  const [chosen, setChosen] = useState(2);
  const uid = useId();
  return (
    <form action={action} onSubmit={submitWithoutReset(action)} className="mt-4 space-y-3">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      {note || rule ? (
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          {note ? (
            <label className="block">
              <span className="text-sm font-bold">{note.label}</span>
              {note.hint ? <span className="block text-sm text-muted">{note.hint}</span> : null}
              <input
                name="note"
                maxLength={600}
                required={note.required}
                className="mt-1 w-full rounded-xl border border-line-strong px-3 py-2 text-[15px] outline-none focus:border-accent"
              />
            </label>
          ) : null}
          {rule ? (
            <label className="block">
              <span className="text-sm font-bold">Rule, if you remove it</span>
              <select
                name="rule"
                value={chosen}
                onChange={(e) => setChosen(Number(e.target.value))}
                aria-describedby={`${uid}-rule`}
                className="mt-1 block w-full rounded-xl border border-line-strong bg-white px-3 py-2 text-[15px] outline-none focus:border-accent"
              >
                {RULES.map((r) => (
                  <option key={r.n} value={r.n}>
                    Rule {r.n}
                  </option>
                ))}
              </select>
              <span id={`${uid}-rule`} className="mt-1 block max-w-[240px] text-sm text-muted">
                {RULES.find((r) => r.n === chosen)?.text}
              </span>
            </label>
          ) : null}
        </div>
      ) : null}
      <div role="group" aria-label="Decide" className="flex flex-wrap gap-2">
        {buttons.map((b) => (
          <button key={b.value} type="submit" name="decision" value={b.value} disabled={pending} className={b.solid ? buttonSolid : buttonOutline}>
            {b.label.replace("{rule}", String(chosen))}
          </button>
        ))}
      </div>
      <p aria-live="polite" className="text-[15px] empty:hidden">
        {state.error ? <span className="font-semibold text-warn">{state.error}</span> : null}
      </p>
    </form>
  );
}

// Shown once decided: what happened, and Undo for half an hour (appeal decisions are final: no Undo).
export function DoneLine({ kind, id, head, msg, undo = true }: { kind: DeskKind; id: number; head: string; msg: string; undo?: boolean }) {
  const [state, action, pending] = useActionState<DecideState, FormData>(deskUndo, {});
  return (
    <div role="status" className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-wash px-4 py-3">
      <p className="text-[15px] text-body">
        <strong className="text-ink">{head}</strong> {msg}
        {state.error ? <span className="mt-1 block font-semibold text-warn">{state.error}</span> : null}
      </p>
      {undo ? (
        <form action={action} onSubmit={submitWithoutReset(action)}>
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="id" value={id} />
          <button type="submit" disabled={pending} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold text-muted hover:bg-white hover:text-ink">
            <Undo2 aria-hidden className="h-4 w-4" />
            Undo
          </button>
        </form>
      ) : null}
    </div>
  );
}

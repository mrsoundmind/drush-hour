"use client";
import { submitWithoutReset } from "./submit-without-reset";
import { useActionState } from "react";
import { saveEdition, type DeskState } from "@/app/actions";
import { buttonOutline, buttonSolid } from "./ui";

type Story = { id: number; title: string; kind: string; author: string; status: string; kicker: string | null; date: string | null; sameDay?: boolean };

export function DeskEditionForm(props: {
  editionId: number;
  dateLabel: string;
  locked: boolean;
  status: "draft" | "published";
  title: string;
  intro: string;
  lead: number | null;
  picks: number[];
  thisDay: number | null;
  candidates: Story[];
  thisDayOptions: Story[];
}) {
  const [state, action, pending] = useActionState<DeskState, FormData>(saveEdition, {});
  const disabled = props.locked || pending;

  return (
    <form action={action} onSubmit={submitWithoutReset(action)} aria-describedby="edition-status">
      <input type="hidden" name="editionId" value={props.editionId} />
      <fieldset disabled={disabled} className="space-y-5">
        <div className="grid gap-3">
          <label className="block">
            <span className="text-sm font-bold">Edition title</span>
            <input
              name="title"
              defaultValue={props.title}
              maxLength={120}
              placeholder="One line on what the edition is about"
              className="mt-1 w-full rounded-xl border border-line-strong px-3 py-2 text-[15px] outline-none focus:border-accent"
            />
          </label>
          <label className="block">
            <span className="text-sm font-bold">Intro</span>
            <textarea
              name="intro"
              defaultValue={props.intro}
              maxLength={400}
              rows={2}
              placeholder="Optional. Two sentences at most."
              className="mt-1 w-full rounded-xl border border-line-strong px-3 py-2 text-[15px] outline-none focus:border-accent"
            />
          </label>
        </div>

        <fieldset>
          <legend className="text-xs font-bold tracking-wide text-muted uppercase">Lead article</legend>
          <div className="mt-2 space-y-2">
            {props.candidates.map((s) => (
              <label key={s.id} className="flex cursor-pointer gap-3 rounded-xl border border-line px-3 py-2.5 has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
                <input type="radio" name="lead" value={s.id} defaultChecked={props.lead === s.id} className="mt-1 accent-[#4F46E5]" />
                <StoryLine s={s} />
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-xs font-bold tracking-wide text-muted uppercase">Picks, in order</legend>
          <p className="mt-1 text-sm text-muted">Six at most. Members&apos; follows reorder these; they never add to them.</p>
          <div className="mt-2 space-y-2">
            {props.candidates.map((s) => (
              <label key={s.id} className="flex cursor-pointer gap-3 rounded-xl border border-line px-3 py-2.5 has-[:checked]:border-accent">
                <input type="checkbox" name="picks" value={s.id} defaultChecked={props.picks.includes(s.id)} className="mt-1 accent-[#4F46E5]" />
                <StoryLine s={s} />
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-xs font-bold tracking-wide text-muted uppercase">This day in Drupal</legend>
          <div className="mt-2 space-y-2">
            <label className="flex cursor-pointer gap-3 rounded-xl border border-line px-3 py-2.5 has-[:checked]:border-accent">
              <input type="radio" name="thisDay" value="" defaultChecked={!props.thisDay} className="mt-1 accent-[#4F46E5]" />
              <span className="text-[15px]">None tomorrow</span>
            </label>
            {props.thisDayOptions.map((s) => (
              <label key={s.id} className="flex cursor-pointer gap-3 rounded-xl border border-line px-3 py-2.5 has-[:checked]:border-accent">
                <input type="radio" name="thisDay" value={s.id} defaultChecked={props.thisDay === s.id} className="mt-1 accent-[#4F46E5]" />
                <StoryLine s={s} extra={s.sameDay ? "Same day and month" : "Older article"} />
              </label>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <button type="submit" name="intent" value="save" className={buttonOutline}>
            Save draft
          </button>
          {props.status === "published" ? (
            <button type="submit" name="intent" value="unpublish" className={buttonOutline}>
              Back to draft
            </button>
          ) : null}
          <button type="submit" name="intent" value="publish" className={buttonSolid}>
            {props.status === "published" ? "Update published edition" : "Publish for 07:00 UTC"}
          </button>
        </div>
      </fieldset>
      <p id="edition-status" aria-live="polite" className="mt-3 text-[15px]">
        {props.locked ? (
          <span className="font-semibold text-warn">Locked at 06:30 UTC. Changes now need the Editor-in-Chief.</span>
        ) : state.error ? (
          <span className="font-semibold text-warn">{state.error}</span>
        ) : state.saved ? (
          <span className="font-semibold text-tick">{state.saved}</span>
        ) : (
          <span className="text-muted">{props.status === "published" ? "Published. Goes out at 07:00 UTC." : "Draft. Nothing goes out until it is published."}</span>
        )}
      </p>
    </form>
  );
}

function StoryLine({ s, extra }: { s: Story; extra?: string }) {
  return (
    <span className="min-w-0">
      <span className="block text-[15px] font-bold">{s.title}</span>
      <span className="block text-sm text-muted">
        {[s.kicker, s.kind === s.kicker ? null : s.kind, s.author, s.status === "published" ? (s.date ? `published ${s.date}` : "published") : s.status, extra].filter(Boolean).join(" · ")}
      </span>
    </span>
  );
}

"use client";
import { submitWithoutReset } from "./submit-without-reset";
import { useActionState, useRef, useEffect } from "react";
import { createStory, type DeskState } from "@/app/actions";
import { buttonOutline, buttonSolid } from "./ui";

export function DeskStoryForm({ subjects }: { subjects: { slug: string; name: string; kind: string }[] }) {
  const [state, action, pending] = useActionState<DeskState, FormData>(createStory, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.saved) ref.current?.reset();
  }, [state]);
  const field = "mt-1 w-full rounded-xl border border-line-strong px-3 py-2 text-[15px] outline-none focus:border-accent";

  return (
    <form ref={ref} action={action} onSubmit={submitWithoutReset(action)} className="space-y-3">
      <label className="block">
        <span className="text-sm font-bold">Headline</span>
        <input name="title" required maxLength={120} className={field} />
      </label>
      <label className="block">
        <span className="text-sm font-bold">Two-line summary</span>
        <textarea name="summary" required maxLength={280} rows={2} className={field} />
      </label>
      <label className="block">
        <span className="text-sm font-bold">Article</span>
        <span className="block text-sm text-muted">Paragraphs separated by a blank line. Start a subhead with ## . Put anything unconfirmed in [square brackets].</span>
        <textarea name="body" required rows={8} className={field} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="text-sm font-bold">Kind</span>
          <select name="kind" className={field} defaultValue="Report">
            {["Report", "Explainer", "Follow-up", "Tutorial", "Security advisory"].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-bold">Byline</span>
          <input name="author" required maxLength={80} defaultValue="[Reporter name]" className={field} />
        </label>
      </div>
      <fieldset>
        <legend className="text-sm font-bold">Tags</legend>
        <span className="block text-sm text-muted">The first ticked is the kicker. Members who follow any of these get the article.</span>
        <div className="mt-2 flex max-h-44 flex-wrap gap-2 overflow-y-auto rounded-xl border border-line p-2">
          {subjects.map((s) => (
            <label key={s.slug} className="flex cursor-pointer items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
              <input type="checkbox" name="subjects" value={s.slug} className="accent-[#4F46E5]" />
              {s.name}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block">
        <span className="text-sm font-bold">Sources</span>
        <span className="block text-sm text-muted">One per line: label | https://link</span>
        <textarea name="sources" rows={2} className={field} placeholder="Drupal core releases, drupal.org | https://www.drupal.org/project/drupal/releases" />
      </label>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button type="submit" name="status" value="draft" disabled={pending} className={buttonOutline}>
          Save draft
        </button>
        <button type="submit" name="status" value="ready" disabled={pending} className={buttonOutline}>
          Mark ready
        </button>
        <button type="submit" name="status" value="published" disabled={pending} className={buttonSolid}>
          Publish now
        </button>
      </div>
      <p aria-live="polite" className="text-[15px]">
        {state.error ? <span className="font-semibold text-warn">{state.error}</span> : state.saved ? <span className="font-semibold text-tick">{state.saved}</span> : null}
      </p>
    </form>
  );
}

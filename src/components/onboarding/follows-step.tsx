"use client";
// Step 2 of 3 (Onboarding v2): topics and projects to follow. The edition on the right puts what you pick first.
import { ArrowRight, Check } from "lucide-react";
import { useState } from "react";
import { saveFollows } from "@/app/welcome/actions";
import { BackLink, footerRow, Panel, primaryButton, screenMain, TextColumn } from "./steps";
import { SubmitButton } from "./submit-button";
import { PictureRow } from "./welcome-pictures";

export type Choice = { id: number; slug: string; name: string };
export type PreviewItem = {
  key: string;
  title: string;
  topic: string | null;
  imageUrl: string | null;
  readMinutes: number;
  lead: boolean;
  editorPick: boolean;
  matchIds: number[];
};

function Chips({ label, items, has, toggle }: { label: string; items: Choice[]; has: (id: number) => boolean; toggle: (id: number) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2.5 text-[15px] font-bold text-ink">{label}</legend>
      <span className="flex flex-wrap gap-2">
        {items.map((c) => {
          const on = has(c.id);
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(c.id)}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border-[1.5px] px-3.5 text-[15px] font-semibold ${
                on ? "border-accent bg-accent-soft text-accent-deep" : "border-line-strong bg-white text-ink hover:bg-wash"
              }`}
            >
              {on ? <Check aria-hidden className="h-4 w-4" strokeWidth={1.75} /> : null}
              {c.name}
            </button>
          );
        })}
      </span>
    </fieldset>
  );
}

export function FollowsStep({
  topics,
  projects,
  initial,
  preview,
  sample,
  from,
  next,
  backHref,
}: {
  topics: Choice[];
  projects: Choice[];
  initial: number[];
  preview: PreviewItem[];
  sample: boolean;
  from?: string;
  next?: string;
  backHref: string;
}) {
  const [picked, setPicked] = useState<number[]>(initial);
  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const has = (id: number) => picked.includes(id);

  // Lead first, then rows that match a pick, then the rest in their own order. Rows that are only there for a
  // follow show only when they match.
  const matches = (r: PreviewItem) => r.matchIds.some(has);
  const lead = preview.filter((r) => r.lead);
  const followed = preview.filter((r) => !r.lead && matches(r));
  const rest = preview.filter((r) => !r.lead && !matches(r) && r.editorPick);
  const rows = [...lead, ...followed, ...rest].slice(0, 5);

  return (
    <form action={saveFollows} className="flex flex-1 flex-col">
      {from ? <input type="hidden" name="from" value={from} /> : null}
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {picked.map((id) => (
        <input key={id} type="hidden" name="pick" value={id} />
      ))}

      <main className={screenMain}>
        <TextColumn kicker="Step 2 of 3" title="What do you want to follow?" line="Pick a few. What you follow comes first in your edition." step={2} tight>
          <Chips label="Topics" items={topics} has={has} toggle={toggle} />
          <Chips label="Projects" items={projects} has={has} toggle={toggle} />
          <p aria-live="polite" className="text-[15px] font-semibold text-muted">
            {picked.length ? `${picked.length} picked` : "Nothing picked yet"}
          </p>
        </TextColumn>
        <Panel sample={sample} readable zoom="sm:[zoom:1.3] lg:[zoom:1.2] xl:[zoom:1.3]" height="lg:h-[600px]">
          <section aria-labelledby="ob-preview" className="flex flex-col gap-2">
            <h2 id="ob-preview" className="text-[12px] font-bold text-muted">
              Your edition, this morning
            </h2>
            <ol className="flex flex-col gap-2">
              {rows.map((r) => {
                const isFollowed = !r.lead && matches(r);
                return (
                  <li key={r.key} className="flex flex-col">
                    <PictureRow
                      title={r.title}
                      image={r.imageUrl}
                      topic={r.topic}
                      readMinutes={r.readMinutes}
                      tag={r.lead ? "Lead" : isFollowed ? "Followed" : undefined}
                      followed={isFollowed}
                    />
                  </li>
                );
              })}
            </ol>
          </section>
        </Panel>
      </main>

      <div className={footerRow}>
        <BackLink href={backHref} />
        <SubmitButton className={primaryButton} busy="Saving…">
          Continue
          <ArrowRight aria-hidden className="h-[18px] w-[18px]" />
        </SubmitButton>
      </div>
    </form>
  );
}

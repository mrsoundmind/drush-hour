"use client";
// The Sources section under an article (canvas board S1, approved 9 Dec 2026). Citations first; the checked
// passages open behind a button. The passages are the source's own words, cut by the server (lib/story-sources.ts).
import { ChevronDown, ShieldCheck } from "lucide-react";
import { useId, useState } from "react";

export type SourcesProps = {
  sources: { id: number; n: number; title: string; url: string; site: string; date: string | null; passages: { text: string; backs: string }[] }[];
  // "8 Dec 2026" when the check passed and nothing changed since; null otherwise.
  checkedOn: string | null;
  // Admin's preview only: a grey note where the check mark will show once the check passes.
  pendingNote?: string;
};

export function StorySources({ sources, checkedOn, pendingNote }: SourcesProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const headingId = useId();
  const passages = sources.flatMap((s) => s.passages.map((p) => ({ ...p, source: s })));
  const many = sources.length > 1;

  return (
    <section aria-labelledby={headingId} className="mt-3.5 flex flex-col gap-3 border-t border-line pt-4.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 id={headingId} className="text-[19px] font-extrabold tracking-tight text-ink">
          Sources
        </h2>
        {checkedOn ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-green-200 bg-green-50 py-0.5 pr-2.5 pl-2 text-[13px] font-bold text-green-800">
            <ShieldCheck aria-hidden className="h-[15px] w-[15px]" />
            Checked against the source
          </span>
        ) : pendingNote ? (
          <span className="inline-flex items-center rounded-full border border-line bg-wash px-2.5 py-0.5 text-[13px] font-bold text-body">{pendingNote}</span>
        ) : null}
      </div>
      {sources.length ? (
        <ol className="flex flex-col gap-2.5">
          {sources.map((s) => (
            <li key={s.id} className="flex items-start gap-3">
              <span aria-hidden className="grid h-[26px] w-[26px] flex-none place-items-center rounded-full bg-accent-soft text-[13px] font-extrabold text-accent-deep">
                {s.n}
              </span>
              <div className="flex min-w-0 flex-col gap-0.5">
                <a href={s.url} rel="noopener noreferrer" className="text-[15.5px] leading-snug font-bold break-words text-accent-deep hover:underline">
                  {s.title}
                </a>
                <span className="text-[13.5px] text-muted">{[s.site, s.date].filter(Boolean).join(" · ")}</span>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-[15px] text-body">None yet. An article cannot be marked ready without one.</p>
      )}
      {passages.length ? (
        <>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls={panelId}
            className="flex min-h-11 items-center gap-2 self-start rounded-full border border-line-strong bg-white px-4 text-sm font-bold text-ink hover:bg-wash"
          >
            <ChevronDown aria-hidden className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
            <span>{open ? "Hide the checked passages" : `Show the ${passages.length === 1 ? "checked passage" : `${passages.length} checked passages`}`}</span>
          </button>
          <div id={panelId} hidden={!open}>
            <div className="flex flex-col gap-3 rounded-2xl border border-line bg-wash px-4.5 py-4">
              {checkedOn ? (
                <p className="text-sm leading-normal text-body">
                  <strong className="text-ink">Checked on {checkedOn}.</strong> Every statement in this article is backed by a passage from the source, quoted
                  exactly as the source wrote it and at most 35 words long.
                </p>
              ) : (
                <p className="text-sm leading-normal text-body">
                  These passages back parts of the article, quoted exactly as the source wrote them and at most 35 words long. Parts edited since the last
                  check are not shown.
                </p>
              )}
              <ul className="flex flex-col gap-2.5">
                {passages.map((p, i) => (
                  <li key={i} className="flex flex-col gap-1.5 rounded-xl border border-line bg-white px-3.5 py-3">
                    <blockquote className="text-[15px] leading-relaxed text-ink">“{p.text}”</blockquote>
                    <span className="text-[13px] text-muted">
                      {p.backs}
                      {many ? ` · source ${p.source.n}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
              {sources.map((s) => (
                <a key={s.id} href={s.url} rel="noopener noreferrer" className="self-start text-sm font-bold text-accent-deep hover:underline">
                  Read the whole {s.site ? `post on ${s.site}` : "source"}
                </a>
              ))}
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}

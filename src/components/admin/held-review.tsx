"use client";
// Admin, Claude, In the pipeline (canvas board S2, approved 9 Dec 2026): one draft at a time, as it will look when
// published. What the claim check found is marked on the text and explained in numbered cards, in the right column
// on wide screens and under the decision bar otherwise. Edit in place, Check again, Suggest a headline, Approve.
import { Check, Eye, Pencil, RotateCw, Trash2 } from "lucide-react";
import Image from "next/image";
import {
  createContext,
  use,
  useId,
  useRef,
  useState,
  useTransition,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  approveDraft,
  binArticle,
  looksRight,
  unpublishArticle,
  type RowResult,
} from "@/app/admin/actions";
import {
  approveWithReason,
  checkDraftAgain,
  saveDraftText,
  suggestPart,
} from "@/app/admin/claude/review-actions";
import { PicturePanel } from "@/components/admin/picture-panel";
import { toastFrom, useToast } from "@/components/admin/toast";
import { StorySources } from "@/components/story-sources";
import { Avatar } from "@/components/thread/bits";
import { Kicker } from "@/components/ui";
import type {
  Finding,
  ReviewDraft,
  ReviewStatus,
} from "@/lib/admin/held-review";
import { findPassage } from "@/lib/claude/passage-match";

type Texts = { title: string; summary: string; blocks: string[] };
type Edited = { headline: boolean; summary: boolean; blocks: number[] };
type Note = { tone: "error" | "ok" | "busy"; text: string } | null;
type Part = "headline" | "summary" | "body";

const NO_EDITS: Edited = { headline: false, summary: false, blocks: [] };

const BTN =
  "inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50";
const STATUS: Record<ReviewStatus, string> = {
  held: "bg-red-100 text-red-800",
  changed: "bg-amber-100 text-amber-900",
  ready: "bg-green-100 text-green-800",
  unchecked: "bg-wash text-body",
};
const STATUS_TEXT: Record<ReviewStatus, string> = {
  held: "Held",
  changed: "Changed: check again before approving",
  ready: "Ready: every statement is backed",
  unchecked: "Not checked against the source yet",
};

type Ctx = {
  draft: ReviewDraft;
  texts: Texts;
  seed: Texts;
  rev: number;
  editing: boolean;
  edited: Edited;
  status: ReviewStatus;
  statusText: string;
  note: Note;
  pending: boolean;
  suggestions: Record<number, string>;
  used: number[];
  card: { topic: string; src: string };
  toPreview: () => void;
  toEdit: () => void;
  input: (part: Part, index: number, value: string) => void;
  save: () => Promise<boolean>;
  checkAgain: () => void;
  suggest: (n: number, part: "headline" | "summary") => void;
  useSuggestion: (n: number, part: "headline" | "summary") => void;
  act: (fn: () => Promise<RowResult>) => void;
  approveReason: (reason: string) => void;
};

const ReviewContext = createContext<Ctx | null>(null);
const useReview = () => use(ReviewContext);

const textsOf = (d: ReviewDraft): Texts => ({
  title: d.title,
  summary: d.summary,
  blocks: d.blocks,
});
const isEdited = (e: Edited) => e.headline || e.summary || e.blocks.length > 0;

export function ReviewProvider({
  draft,
  card,
  children,
}: {
  draft: ReviewDraft | null;
  card: { topic: string; src: string } | null;
  children: ReactNode;
}) {
  if (!draft || !card) return <>{children}</>;
  return (
    <Provider draft={draft} card={card}>
      {children}
    </Provider>
  );
}

function Provider({
  draft,
  card,
  children,
}: {
  draft: ReviewDraft;
  card: { topic: string; src: string };
  children: ReactNode;
}) {
  const { show } = useToast();
  const key = `${draft.id}:${draft.checkId}:${draft.version}`;
  const [seen, setSeen] = useState(key);
  const [texts, setTexts] = useState(() => textsOf(draft));
  const [seed, setSeed] = useState(() => textsOf(draft));
  const [rev, setRev] = useState(0);
  const [editing, setEditing] = useState(false);
  const [edited, setEdited] = useState<Edited>(NO_EDITS);
  const [dirty, setDirty] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [suggestions, setSuggestions] = useState<Record<number, string>>({});
  const [used, setUsed] = useState<number[]>([]);
  const [pending, start] = useTransition();
  // Saves run one after another, each with the version the last one returned.
  const saving = useRef<Promise<boolean> | null>(null);
  const ver = useRef({ key, v: draft.version });

  // New data from the server (another draft, or a new check): start afresh, keeping the note.
  if (seen !== key) {
    setSeen(key);
    setTexts(textsOf(draft));
    setSeed(textsOf(draft));
    setRev((r) => r + 1);
    setEdited(NO_EDITS);
    setDirty(false);
    setSuggestions({});
    setUsed([]);
    if (seen.split(":")[0] !== String(draft.id)) {
      setEditing(false);
      setNote(null);
    }
  }

  const status: ReviewStatus = isEdited(edited) ? "changed" : draft.status;
  const statusText =
    status === draft.status ? draft.statusText : STATUS_TEXT[status];

  function save(t: Texts = texts, force = false): Promise<boolean> {
    if (!dirty && !force) return saving.current ?? Promise.resolve(true);
    const before = saving.current;
    const run = (async () => {
      if (before) await before;
      const version = ver.current.key === key ? ver.current.v : draft.version;
      const r = await saveDraftText({
        id: draft.id,
        version,
        title: t.title,
        summary: t.summary,
        blocks: t.blocks,
      });
      if (!r.ok) {
        setNote({ tone: "error", text: r.error });
        return false;
      }
      ver.current = { key, v: r.version };
      setDirty(false);
      return true;
    })();
    saving.current = run;
    return run;
  }

  const value: Ctx = {
    draft,
    texts,
    seed,
    rev,
    editing,
    edited,
    status,
    statusText,
    note,
    pending,
    suggestions,
    used,
    card,
    toPreview: () => {
      void save();
      setEditing(false);
    },
    toEdit: () => {
      setSeed(texts);
      setRev((r) => r + 1);
      setEditing(true);
    },
    input: (part, index, raw) => {
      const v = raw.replace(/\s+/g, " ").trim();
      const next =
        part === "headline"
          ? { ...texts, title: v }
          : part === "summary"
            ? { ...texts, summary: v }
            : {
                ...texts,
                blocks: texts.blocks.map((b, i) =>
                  i === index ? (b.startsWith("## ") ? `## ${v}` : v) : b,
                ),
              };
      setTexts(next);
      setDirty(true);
      setNote(null);
      setEdited((e) =>
        part === "body"
          ? e.blocks.includes(index)
            ? e
            : { ...e, blocks: [...e.blocks, index] }
          : { ...e, [part]: true },
      );
    },
    save: () => save(),
    checkAgain: () =>
      start(async () => {
        if (!(await save())) return;
        setNote({
          tone: "busy",
          text: "Checking every statement against the source. This takes about a minute.",
        });
        const r = await checkDraftAgain(draft.id);
        setNote(
          r.ok
            ? { tone: r.outcome === "passed" ? "ok" : "error", text: r.text }
            : { tone: "error", text: r.error },
        );
      }),
    suggest: (n, part) =>
      start(async () => {
        if (!(await save())) return;
        setNote({
          tone: "busy",
          text: `Asking Claude for a ${part} the source backs…`,
        });
        const r = await suggestPart(draft.id, part);
        if (r.ok) {
          setSuggestions((s) => ({ ...s, [n]: r.text }));
          setNote(null);
        } else setNote({ tone: "error", text: r.error });
      }),
    useSuggestion: (n, part) => {
      const text = suggestions[n];
      if (!text) return;
      const next =
        part === "headline"
          ? { ...texts, title: text }
          : { ...texts, summary: text };
      setTexts(next);
      setSeed(next);
      setRev((r) => r + 1);
      setEdited((e) => ({ ...e, [part]: true }));
      setUsed((u) => [...u, n]);
      setNote(null);
      void save(next, true);
    },
    act: (fn) =>
      start(async () => {
        if (!(await save())) return;
        show(toastFrom(await fn()));
        document
          .getElementById("h-queue")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }),
    approveReason: (reason) =>
      start(async () => {
        if (!(await save())) return;
        const r = await approveWithReason(draft.id, reason);
        if (!r.ok) return setNote({ tone: "error", text: r.error });
        show(toastFrom(r));
        document
          .getElementById("h-queue")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }),
  };
  return <ReviewContext value={value}>{children}</ReviewContext>;
}

// ---------------------------------------------------------------------------- the decision bar

export function DecisionBar() {
  const c = useReview();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const ids = useId();
  if (!c) return null;
  const { draft, status, pending, editing } = c;
  const posted = draft.state === "posted";
  const ready = status === "ready";
  const pill = posted
    ? draft.overdue
      ? "bg-red-100 text-red-800"
      : "bg-green-100 text-green-800"
    : STATUS[status];
  const pillText = posted
    ? draft.overdue
      ? "Live · the editor's check is overdue"
      : `Live · check by ${draft.checkByText}`
    : c.statusText;
  const seg = (on: boolean) =>
    `inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3.5 text-sm font-bold ${on ? "bg-white text-ink shadow-[0_0_0_1px_#E2E8F0]" : "text-body"}`;
  return (
    <div
      role="group"
      aria-label="Decide on this draft"
      className="sticky top-0 z-20 flex flex-col gap-2.5 border-y border-line bg-white/95 px-5 py-3 backdrop-blur"
    >
      <div className="flex flex-wrap items-center gap-2 text-[13.5px] text-body">
        <span
          role="status"
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12.5px] font-bold ${pill}`}
        >
          <span
            aria-hidden
            className="h-[7px] w-[7px] rounded-full bg-current"
          />
          {pillText}
        </span>
        <span className="font-semibold text-ink">
          {draft.kind} · AI-drafted
        </span>
        <span aria-hidden>·</span>
        <span>{draft.drafted}</span>
        {draft.from ? (
          <>
            <span aria-hidden>·</span>
            <span>
              From{" "}
              <a
                href={draft.from.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-accent-deep underline"
              >
                {draft.from.name}
              </a>
              {draft.from.via ? `, through ${draft.from.via}` : ""}
            </span>
          </>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="View"
          className="inline-flex rounded-full border border-line bg-wash p-[3px]"
        >
          <button
            type="button"
            aria-pressed={!editing}
            onClick={c.toPreview}
            className={seg(!editing)}
          >
            <Eye aria-hidden className="h-4 w-4" />
            Preview
          </button>
          <button
            type="button"
            aria-pressed={editing}
            onClick={c.toEdit}
            className={seg(editing)}
          >
            <Pencil aria-hidden className="h-[15px] w-[15px]" />
            Edit
          </button>
        </div>
        <span className="flex-1" />
        <button
          type="button"
          disabled={pending}
          onClick={c.checkAgain}
          className={`${BTN} border border-line-strong bg-white text-ink hover:bg-wash`}
        >
          <RotateCw aria-hidden className="h-[15px] w-[15px]" />
          Check again
        </button>
        {posted ? (
          <>
            <button
              type="button"
              disabled={pending}
              onClick={() => c.act(() => looksRight(draft.id))}
              className={`${BTN} bg-accent text-white hover:bg-accent-deep`}
            >
              <Check aria-hidden className="h-[15px] w-[15px]" />
              Looks right
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => c.act(() => unpublishArticle(draft.id))}
              className={`${BTN} border border-red-200 bg-white text-red-700 hover:bg-red-50`}
            >
              <Trash2 aria-hidden className="h-[15px] w-[15px]" />
              Take it down
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={pending}
              aria-expanded={ready ? undefined : asking}
              aria-controls={ready ? undefined : `${ids}-why`}
              onClick={() =>
                ready
                  ? c.act(() => approveDraft(draft.id))
                  : setAsking((v) => !v)
              }
              className={`${BTN} ${ready ? "bg-accent text-white hover:bg-accent-deep" : "border border-line-strong bg-white text-ink hover:bg-wash"}`}
            >
              <Check aria-hidden className="h-[15px] w-[15px]" />
              {ready ? "Approve and publish" : "Approve with a reason"}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => c.act(() => binArticle(draft.id))}
              className={`${BTN} border border-red-200 bg-white text-red-700 hover:bg-red-50`}
            >
              <Trash2 aria-hidden className="h-[15px] w-[15px]" />
              Drop it
            </button>
          </>
        )}
      </div>
      {asking && !ready && !posted ? (
        <div
          id={`${ids}-why`}
          className="flex flex-col gap-2 rounded-xl border border-line bg-wash p-3"
        >
          <label htmlFor={`${ids}-r`} className="text-sm font-bold text-ink">
            Why can it be published as it is?
          </label>
          <p className="text-[13px] text-body">
            The check has not passed. Your reason is kept with the check, for
            the record.
          </p>
          <textarea
            id={`${ids}-r`}
            rows={2}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="rounded-xl border border-line-strong bg-white px-3 py-2 text-[15px]"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => c.approveReason(reason)}
              className={`${BTN} bg-accent text-white hover:bg-accent-deep`}
            >
              Approve and publish
            </button>
            <button
              type="button"
              onClick={() => setAsking(false)}
              className={`${BTN} border border-line-strong bg-white text-ink hover:bg-wash`}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {c.note ? (
        <p
          role={c.note.tone === "error" ? "alert" : "status"}
          className={`text-sm font-semibold ${c.note.tone === "error" ? "text-red-800" : c.note.tone === "ok" ? "text-green-800" : "text-body"}`}
        >
          {c.note.text}
        </p>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------- the article, as it will look

const DOT: Record<Finding["kind"], string> = {
  claim: "bg-red-600",
  rewrite: "bg-amber-700",
  problem: "bg-red-600",
};

function Badge({ f }: { f: Finding }) {
  const label =
    f.kind === "rewrite"
      ? `Finding ${f.n}: Claude rewrote this`
      : `Finding ${f.n}: ${f.title}`;
  return (
    <a
      href={`#find-${f.n}`}
      aria-label={label}
      onClick={(e) => {
        // The cards are in the right column on wide screens and under the decision bar otherwise: go to the one shown.
        const el = [
          ...document.querySelectorAll<HTMLElement>(`[data-finding="${f.n}"]`),
        ].find((x) => x.offsetParent !== null);
        if (!el) return;
        e.preventDefault();
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.focus({ preventScroll: true });
      }}
      className={`ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full align-super text-xs leading-none font-extrabold tracking-normal text-white no-underline ${DOT[f.kind]}`}
    >
      {f.n}
    </a>
  );
}

// The text with each finding's claim marked where it is found, and its number after it.
function Marked({ text, findings }: { text: string; findings: Finding[] }) {
  const spans: { start: number; end: number; f: Finding }[] = [];
  const loose: Finding[] = [];
  for (const f of findings) {
    const hit = f.kind === "claim" ? findPassage(f.mark, text) : null;
    if (hit && !spans.some((s) => hit.start < s.end && hit.end > s.start))
      spans.push({ start: hit.start, end: hit.end, f });
    else loose.push(f);
  }
  spans.sort((a, b) => a.start - b.start);
  const out: ReactNode[] = [];
  let at = 0;
  for (const s of spans) {
    out.push(text.slice(at, s.start));
    out.push(
      <mark
        key={`m${s.f.n}`}
        className="rounded-[3px] bg-yellow-200 px-0.5 text-inherit underline decoration-red-600 decoration-wavy decoration-2 underline-offset-[6px]"
      >
        {text.slice(s.start, s.end)}
      </mark>,
    );
    out.push(<Badge key={`b${s.f.n}`} f={s.f} />);
    at = s.end;
  }
  out.push(text.slice(at));
  for (const f of loose) out.push(<Badge key={`b${f.n}`} f={f} />);
  return <>{out}</>;
}

function NotChecked() {
  return (
    <span className="mb-1 inline-flex self-start rounded-full bg-amber-100 px-2.5 py-0.5 text-[12.5px] font-bold text-amber-900">
      Not checked since the edit
    </span>
  );
}

function TextPart({
  part,
  index = -1,
  as: Tag,
  className,
}: {
  part: Part;
  index?: number;
  as: "h2" | "h3" | "p";
  className: string;
}) {
  const c = useReview()!;
  const { texts, seed, editing, draft, edited } = c;
  const pick = (t: Texts) =>
    part === "headline"
      ? t.title
      : part === "summary"
        ? t.summary
        : (t.blocks[index] ?? "");
  const strip = (t: string) => (t.startsWith("## ") ? t.slice(3) : t);
  const text = strip(pick(texts));
  const sub = part === "body" && pick(texts).startsWith("## ");
  const changed =
    part === "headline"
      ? edited.headline || draft.changed.headline
      : part === "summary"
        ? edited.summary || draft.changed.summary
        : !sub &&
          (edited.blocks.includes(index) ||
            Boolean(draft.changed.blocks[index]));
  const mine = changed
    ? []
    : draft.findings.filter(
        (f) =>
          f.kind !== "problem" &&
          f.part === part &&
          (part !== "body" || f.block === index) &&
          !c.used.includes(f.n),
      );
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    // One paragraph per box, and plain text only: no new lines and no bold or italics.
    if (
      e.key === "Enter" ||
      ((e.metaKey || e.ctrlKey) &&
        ["b", "i", "u"].includes(e.key.toLowerCase()))
    )
      e.preventDefault();
  };
  return (
    <>
      {changed ? <NotChecked /> : null}
      {editing ? (
        <Tag
          key={c.rev}
          contentEditable="plaintext-only"
          suppressContentEditableWarning
          spellCheck
          aria-label={
            part === "headline"
              ? "Headline"
              : part === "summary"
                ? "Summary"
                : sub
                  ? "Subheading"
                  : "Paragraph"
          }
          onInput={(e) => c.input(part, index, e.currentTarget.innerText)}
          onKeyDown={keys}
          onPaste={(e) => {
            e.preventDefault();
            document.execCommand(
              "insertText",
              false,
              e.clipboardData.getData("text/plain").replace(/\s+/g, " "),
            );
          }}
          onBlur={() => void c.save()}
          className={`${className} rounded outline-2 outline-offset-[5px] outline-indigo-300 outline-dashed focus:outline-accent`}
        >
          {strip(pick(seed))}
        </Tag>
      ) : (
        <Tag className={className}>
          <Marked text={text} findings={mine} />
        </Tag>
      )}
    </>
  );
}

export function ArticlePreview() {
  const c = useReview();
  const [picking, setPicking] = useState(false);
  const ids = useId();
  if (!c) return null;
  const { draft, editing, texts } = c;
  return (
    <div className="flex flex-col gap-2.5 pt-4">
      <p className="flex items-center gap-2 px-5 text-[12.5px] font-bold tracking-[0.06em] text-muted uppercase">
        <Eye aria-hidden className="h-4 w-4" />
        {editing
          ? "Editing: as it will look when published"
          : "Preview: as it will look when published"}
      </p>
      {editing ? (
        <p className="mx-5 rounded-xl border border-accent-line bg-accent-soft px-3.5 py-2.5 text-sm leading-normal text-indigo-950">
          <strong>Click any text in the article to change it.</strong> It keeps
          the look it will have when published. A changed paragraph shows as not
          checked until you press Check again. Topic, kind and sources:{" "}
          <a
            href={`/admin/articles/${draft.id}/edit?back=claude`}
            className="font-bold text-accent-deep underline"
          >
            More settings
          </a>
        </p>
      ) : null}
      <div className="border-t border-dashed border-line-strong bg-white">
        <article
          aria-label="Preview of the article"
          className="flex flex-col px-5 pt-5 pb-6"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            {draft.topic ? <Kicker>{draft.topic}</Kicker> : null}
            <span className="font-semibold text-ink">{draft.kind}</span>
            <span aria-hidden>·</span>
            <span>{draft.readMinutes} min read</span>
            <span aria-hidden>·</span>
            <span>
              {draft.state === "posted"
                ? `Published ${draft.drafted}`
                : "Publish date: when you approve"}
            </span>
            <span className="rounded-full border border-line-strong px-2 py-0.5 text-xs font-semibold text-body">
              AI-drafted, checked by an editor
            </span>
          </div>
          <div className="mt-3 flex flex-col">
            <TextPart
              part="headline"
              as="h2"
              className="text-[32px] leading-[38px] font-extrabold tracking-tight text-ink"
            />
          </div>
          <div className="mt-3 flex flex-col">
            <TextPart
              part="summary"
              as="p"
              className="text-lg leading-7 text-body"
            />
          </div>
          <div className="mt-4 flex items-center gap-3 border-b border-line pb-4">
            <Avatar name="Drush Hour" tone="accent" />
            <div className="min-w-0 flex-1 text-sm">
              <span className="block font-bold text-ink">
                By {draft.author}
              </span>
              <span className="block text-muted">Drush Hour newsroom</span>
            </div>
          </div>
          <figure className="relative mt-5">
            {draft.imageUrl ? (
              <Image
                src={draft.imageUrl}
                alt={draft.imageAlt ?? ""}
                width={1200}
                height={628}
                unoptimized
                className="h-auto w-full rounded-xl border border-line"
              />
            ) : (
              <div className="flex aspect-[1200/628] w-full items-center justify-center rounded-xl border border-dashed border-line-strong text-sm font-semibold text-muted">
                No picture yet
              </div>
            )}
            {editing ? (
              <button
                type="button"
                aria-expanded={picking}
                aria-controls={`${ids}-pic`}
                onClick={() => setPicking((v) => !v)}
                className={`${BTN} absolute right-3.5 bottom-3.5 bg-white text-ink shadow-[0_0_0_1px_#CBD5E1]`}
              >
                Change picture
              </button>
            ) : null}
          </figure>
          {picking && editing ? (
            <PicturePanel
              id={`${ids}-pic`}
              row={{
                id: draft.id,
                title: texts.title,
                imageUrl: draft.imageUrl,
                card: c.card,
              }}
              onDone={() => setPicking(false)}
            />
          ) : null}
          <div className="prose-story mt-5 flex flex-col">
            {texts.blocks.map((b, i) =>
              b.startsWith("## ") ? (
                <TextPart
                  key={i}
                  part="body"
                  index={i}
                  as="h3"
                  className="mt-7 mb-2 text-lg font-bold text-ink"
                />
              ) : (
                <TextPart key={i} part="body" index={i} as="p" className="" />
              ),
            )}
          </div>
          <StorySources
            sources={draft.sources}
            checkedOn={c.status === "ready" ? draft.checkedOn : null}
            pendingNote="The check mark shows once every statement is backed"
          />
        </article>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------- what the check found

// The changed words of a rewrite, with a few words either side.
function changedWords(a: string, b: string): { before: string; after: string } {
  const aw = a.split(/\s+/).filter(Boolean);
  const bw = b.split(/\s+/).filter(Boolean);
  let i = 0;
  while (i < aw.length && i < bw.length && aw[i] === bw[i]) i++;
  let j = 0;
  while (
    j < aw.length - i &&
    j < bw.length - i &&
    aw[aw.length - 1 - j] === bw[bw.length - 1 - j]
  )
    j++;
  const from = Math.max(0, i - 3);
  const keep = Math.max(0, j - 3);
  const cut = (w: string[]) => {
    const end = w.length - keep;
    const mid = w.slice(from, end).join(" ");
    if (end - from <= Math.max(0, i - from) + Math.max(0, j - keep)) return "";
    return `${from > 0 ? "…" : ""}${mid}${end < w.length ? "…" : ""}`;
  };
  return { before: cut(aw), after: bw.length - i - j > 0 ? cut(bw) : "" };
}

function FindingCard({ f, inline }: { f: Finding; inline: boolean }) {
  const c = useReview()!;
  const part = f.kind === "problem" ? null : f.part;
  const changedHere =
    part === "headline"
      ? c.edited.headline
      : part === "summary"
        ? c.edited.summary
        : part === "body" && f.kind !== "problem"
          ? c.edited.blocks.includes(f.block)
          : false;
  const used = c.used.includes(f.n);
  const suggestion = c.suggestions[f.n];
  const word = part === "headline" ? "headline" : "summary";
  const dot = used
    ? "bg-green-600"
    : changedHere
      ? "bg-amber-600"
      : DOT[f.kind];
  return (
    <li
      id={inline ? undefined : `find-${f.n}`}
      data-finding={f.n}
      tabIndex={-1}
      className={`flex flex-col gap-2 rounded-[14px] border p-3.5 outline-none focus-visible:ring-2 focus-visible:ring-accent ${used ? "border-green-200" : f.kind === "rewrite" || changedHere ? "border-line" : "border-red-200"}`}
    >
      <div className="flex items-center gap-2">
        <span
          aria-hidden
          className={`flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full text-xs font-extrabold text-white ${dot}`}
        >
          {f.n}
        </span>
        <strong className="text-[15px] leading-snug">
          {used
            ? `${word === "headline" ? "Headline" : "Summary"}: replaced`
            : f.title}
        </strong>
      </div>
      {f.kind === "claim" && used ? (
        <p className="text-sm leading-normal text-green-800">
          Replaced with the suggested {word}. Press Check again to confirm.
        </p>
      ) : f.kind === "claim" && changedHere ? (
        <p className="text-sm leading-normal text-body">
          You changed this. Press Check again to see whether the source backs it
          now.
        </p>
      ) : f.kind === "claim" ? (
        <>
          <p className="text-sm leading-normal text-slate-700">
            “<strong className="text-ink">{f.mark}</strong>”. {f.why}
          </p>
          {f.sourceSays ? (
            <div className="flex flex-col gap-0.5 rounded-[10px] border border-line bg-slate-50 px-3 py-2.5">
              <span className="text-[11.5px] font-bold tracking-[0.06em] text-muted uppercase">
                The source says
              </span>
              <span className="text-sm leading-normal text-slate-800">
                “{f.sourceSays}”
              </span>
            </div>
          ) : null}
          {f.suggest && !suggestion ? (
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                disabled={c.pending}
                onClick={() => c.suggest(f.n, word)}
                className={`${BTN} self-start border border-accent-line bg-accent-soft text-accent-deep hover:bg-indigo-100`}
              >
                Suggest a {word}
              </button>
              <p className="text-[13px] leading-normal text-body">
                One Claude call. The suggestion is checked against the source
                before you see it. Or press Edit and change it yourself.
              </p>
            </div>
          ) : f.suggest && suggestion ? (
            <div className="flex flex-col gap-2 rounded-[10px] border border-accent-line bg-accent-soft px-3 py-2.5">
              <span className="text-[11.5px] font-bold tracking-[0.06em] text-indigo-700 uppercase">
                Suggested {word}, backed by the source
              </span>
              <span
                className={`leading-snug text-indigo-950 ${word === "headline" ? "text-[15px] font-bold" : "text-sm"}`}
              >
                {suggestion}
              </span>
              <button
                type="button"
                onClick={() => c.useSuggestion(f.n, word)}
                className={`${BTN} self-start bg-accent text-white hover:bg-accent-deep`}
              >
                Use this {word}
              </button>
            </div>
          ) : (
            <p className="text-[13px] leading-normal text-body">
              Press Edit and change the paragraph, or take the statement out,
              then press Check again.
            </p>
          )}
        </>
      ) : f.kind === "rewrite" ? (
        <>
          {f.pairs.map((p, i) => {
            const d = changedWords(p.before, p.after);
            return (
              <p key={i} className="text-sm leading-normal text-slate-700">
                <del className="text-muted">{d.before || p.before}</del>
                <br />
                <strong className="text-ink">Now:</strong>{" "}
                {d.after || "removed."}{" "}
                {p.why ? <span className="text-body">{p.why}</span> : null}
              </p>
            );
          })}
          <p className="text-[13.5px] leading-normal text-body">
            Claude made these changes before you saw the draft, and they passed
            the second check. Nothing to do.
          </p>
        </>
      ) : (
        <p className="text-sm leading-normal text-slate-700">{f.text}</p>
      )}
    </li>
  );
}

export function Findings({ inline = false }: { inline?: boolean }) {
  const c = useReview();
  const headingId = useId();
  if (!c) return null;
  const { draft } = c;
  return (
    <section
      aria-labelledby={headingId}
      className={`flex flex-col gap-3 rounded-2xl border border-line bg-white px-[18px] py-4 ${inline ? "mx-5 mt-4 xl:hidden" : ""}`}
    >
      <div className="flex flex-col gap-0.5">
        <h2 id={headingId} className="text-xl font-extrabold tracking-tight">
          What the check found
        </h2>
        <p className="text-[13.5px] leading-normal text-body">
          {draft.against
            ? `${draft.against}${draft.findings.length ? " The numbers match the marks in the article." : ""}`
            : "This draft has not been checked against its source yet. Press Check again."}
        </p>
      </div>
      {draft.findings.length ? (
        <ol className="flex flex-col gap-3">
          {draft.findings.map((f) => (
            <FindingCard key={f.n} f={f} inline={inline} />
          ))}
        </ol>
      ) : draft.against && draft.status === "ready" ? (
        <p className="text-sm font-semibold text-green-800">
          Nothing to fix. Every statement is backed by a passage from the
          source.
        </p>
      ) : null}
      {draft.backedLine ? (
        <p className="text-[13.5px] leading-normal text-body">
          {draft.backedLine}
        </p>
      ) : null}
    </section>
  );
}

export function HowClaudeWorks() {
  return (
    <section
      aria-labelledby="h-how"
      className="flex flex-col gap-2.5 rounded-2xl border border-line bg-white px-5 py-4"
    >
      <h2 id="h-how" className="text-xl font-extrabold tracking-tight">
        How Claude works
      </h2>
      <ul className="flex list-disc flex-col gap-2 pl-[18px] text-[14.5px] leading-normal text-slate-700">
        <li>
          Every statement is checked against the source page before you see it.
        </li>
        <li>
          News always waits for you. Only drupal.org releases and security
          advisories post by themselves, and only when every statement is
          backed.
        </li>
        <li>
          At most 12 drafts a day wait for you. drupal.org advisories and core
          releases do not count.
        </li>
      </ul>
    </section>
  );
}

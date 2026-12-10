"use client";
// The Write and Edit form (Admin-Write board). Headline, summary, article text and source link live in the
// shared draft, so the writing help beside the form can read them and fill them when the editor says so.
import { ArrowLeft, Bot, ImagePlus, Link2, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { saveArticle, type FormState } from "@/app/admin/actions";
import { submitWithoutReset } from "@/components/submit-without-reset";
import { buttonOutline, buttonSolid } from "@/components/ui";
import type { AdminStatus } from "@/lib/admin/article-status";
import { ARTICLE_KINDS } from "@/lib/article-kinds";
import { useDraft } from "./article-draft";

export type FormArticle = {
  id: number;
  version: string;
  status: AdminStatus;
  stateText: string;
  topic: string | null;
  imageUrl: string | null;
  imageAlt: string;
  goLiveAt: string;
  byClaude: boolean;
  kind: string;
  forecastConfidence: string;
  forecastDue: string;
  forecastOutcome: string;
  forecastOutcomeNote: string;
  consentNote: string;
};


const labelCls = "text-[12.5px] font-bold tracking-[0.05em] text-muted uppercase";
const inputCls =
  "min-h-11 w-full rounded-xl border border-line-strong bg-white px-3 text-[15px] text-ink outline-none focus:border-accent aria-[invalid=true]:border-red-600";
const hintCls = "text-[13px] leading-snug text-muted";
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

// back: "claude" when opened from Admin, Claude (In the pipeline). Save, Cancel and the back link return there.
export function ArticleForm({ article, topics, defaultTopic, back }: { article?: FormArticle; topics: string[]; defaultTopic: string | null; back?: "claude" }) {
  const backHref = back === "claude" ? "/admin/claude" : "/admin";
  const { fields, set } = useDraft();
  const [state, action, pending] = useActionState<FormState, FormData>(saveArticle, {});
  const [imageUrl, setImageUrl] = useState(article?.imageUrl ?? "");
  const [imageAlt, setImageAlt] = useState(article?.imageAlt ?? "");
  const [imageErr, setImageErr] = useState("");
  const [imageBusy, setImageBusy] = useState(false);
  const [goLive, setGoLive] = useState(article?.goLiveAt ?? "");
  const [correcting, setCorrecting] = useState(false);
  const [kind, setKind] = useState(article?.kind ?? "Report");
  const kinds = article && !ARTICLE_KINDS.includes(article.kind) ? [...ARTICLE_KINDS, article.kind] : ARTICLE_KINDS;
  const formRef = useRef<HTMLFormElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const ids = useId();
  const errId = `${ids}-err`;
  const imgErrId = `${ids}-imgerr`;

  // After a failed save: focus the field the message is about, or the message itself.
  useEffect(() => {
    if (!state.error) return;
    const el = state.field ? formRef.current?.querySelector<HTMLElement>(`[data-field="${state.field}"]`) : null;
    (el ?? document.getElementById(errId))?.focus();
  }, [state, errId]);

  const bad = (field: string) => (state.error && state.field === field ? { "aria-invalid": true as const, "aria-describedby": errId } : {});

  async function pickImage(file: File | undefined) {
    if (!file) return;
    setImageErr("");
    if (file.type && !IMAGE_TYPES.includes(file.type)) return setImageErr("Choose a JPEG, PNG or WebP picture.");
    if (file.size > 5 * 1024 * 1024) return setImageErr("The picture is over 5 MB. Choose a smaller one.");
    setImageBusy(true);
    try {
      const fd = new FormData();
      fd.append("image", file);
      const res = await fetch("/admin/write/image", { method: "POST", body: fd });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; url?: string; error?: string } | null;
      if (!res.ok || !data?.ok || !data.url) setImageErr(data?.error ?? "The picture could not be added. Try again.");
      else setImageUrl(data.url);
    } catch {
      setImageErr("The picture could not be added. Check your connection and try again.");
    } finally {
      setImageBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const st = article?.status;
  const isNew = !article;
  const live = st === "live";
  const scheduled = st === "scheduled";
  const timed = Boolean(goLive);
  const heading = isNew ? "New article" : st === "review" ? "Review and publish" : "Edit article";

  return (
    <form
      ref={formRef}
      action={action}
      onSubmit={submitWithoutReset(action)}
      noValidate
      aria-labelledby={`${ids}-h`}
      className="flex flex-col overflow-hidden rounded-[20px] border border-line bg-white"
    >
      <div className="flex items-center gap-2 border-b border-line py-2.5 pr-5 pl-2">
        <Link href={backHref} className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-body hover:bg-wash">
          <ArrowLeft aria-hidden className="h-4 w-4" />
          {back === "claude" ? "Back to Claude" : "All articles"}
        </Link>
        {back ? <input type="hidden" name="back" value={back} /> : null}
        <h2 id={`${ids}-h`} className="ml-1 text-[19px] leading-tight font-extrabold tracking-tight">
          {heading}
        </h2>
        <span className="ml-auto text-right text-[13.5px] text-muted">{article?.stateText ?? "Not saved yet"}</span>
      </div>

      <input type="hidden" name="id" value={article?.id ?? ""} />
      <input type="hidden" name="version" value={article?.version ?? ""} />
      <input type="hidden" name="imageUrl" value={imageUrl} />

      <div className="flex flex-col gap-[22px] px-6 pt-[22px] pb-2.5">
        {st === "review" || article?.byClaude ? (
          <p className="flex items-start gap-2 rounded-[14px] border border-accent-line bg-accent-soft px-3.5 py-3 text-[14.5px] leading-snug text-ink">
            <Bot aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-accent-deep" />
            <span>Claude drafted this. Check every fact against the source before you publish it.</span>
          </p>
        ) : null}

        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className={`${labelCls} mb-2.5 p-0`}>Topic</legend>
          <div className="flex flex-wrap gap-2">
            {topics.map((t, i) => (
              <label
                key={t}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-full border border-line-strong bg-white pr-3.5 pl-3 text-sm font-semibold has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent"
              >
                <input
                  type="radio"
                  name="topic"
                  value={t}
                  defaultChecked={(article ? article.topic : defaultTopic) === t}
                  data-field={i === 0 ? "topic" : undefined}
                  className="m-0 h-4 w-4 accent-[#4F46E5]"
                />
                {t}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className={`${labelCls} mb-2.5 p-0`}>Type</legend>
          <div className="flex flex-wrap gap-2">
            {kinds.map((k, i) => (
              <label
                key={k}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-full border border-line-strong bg-white pr-3.5 pl-3 text-sm font-semibold has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent"
              >
                <input
                  type="radio"
                  name="kind"
                  value={k}
                  checked={kind === k}
                  onChange={() => setKind(k)}
                  data-field={i === 0 ? "kind" : undefined}
                  className="m-0 h-4 w-4 accent-[#4F46E5]"
                />
                {k}
              </label>
            ))}
          </div>
        </fieldset>

        {kind === "Forecast" ? (
          <div className="flex flex-col gap-3 rounded-[14px] border border-line bg-wash px-3.5 py-3">
            <p className={hintCls}>A forecast is labelled as one, shows how sure we are and by when it should be known, and is marked right or wrong on /forecasts once it is.</p>
            <div className="flex flex-wrap gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${ids}-conf`} className={labelCls}>
                  Confidence
                </label>
                <select id={`${ids}-conf`} name="forecastConfidence" data-field="forecastConfidence" defaultValue={article?.forecastConfidence || ""} className={`${inputCls} max-w-[200px]`} {...bad("forecastConfidence")}>
                  <option value="">Choose</option>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${ids}-due`} className={labelCls}>
                  Should be known by
                </label>
                <input id={`${ids}-due`} name="forecastDue" data-field="forecastDue" type="date" defaultValue={article?.forecastDue ?? ""} className={`${inputCls} max-w-[220px]`} {...bad("forecastDue")} />
              </div>
            </div>
            {article && article.status === "live" ? (
              <div className="flex flex-col gap-3 border-t border-line pt-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`${ids}-out`} className={labelCls}>
                    Outcome
                  </label>
                  <select id={`${ids}-out`} name="forecastOutcome" defaultValue={article.forecastOutcome || ""} className={`${inputCls} max-w-[220px]`}>
                    <option value="">Waiting</option>
                    <option value="right">Right</option>
                    <option value="partly">Partly right</option>
                    <option value="wrong">Wrong</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`${ids}-outnote`} className={labelCls}>
                    What happened, with a source
                  </label>
                  <textarea id={`${ids}-outnote`} name="forecastOutcomeNote" data-field="forecastOutcomeNote" rows={2} maxLength={500} defaultValue={article.forecastOutcomeNote} className={`${inputCls} py-2`} {...bad("forecastOutcomeNote")} />
                  <span className={hintCls}>Shown on the article and on /forecasts. Wrong calls stay public too.</span>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {kind === "Tribute" ? (
          <div className="flex flex-col gap-1.5 rounded-[14px] border border-line bg-wash px-3.5 py-3">
            <label htmlFor={`${ids}-consent`} className={labelCls}>
              Published with the consent of
            </label>
            <input
              id={`${ids}-consent`}
              name="consentNote"
              data-field="consentNote"
              type="text"
              maxLength={200}
              defaultValue={article?.consentNote ?? ""}
              placeholder="For example: her family, and the Drupal Association"
              className={inputCls}
              {...bad("consentNote")}
            />
            <span className={hintCls}>Tributes go out only with the consent of family or close colleagues. Readers see this line.</span>
          </div>
        ) : null}

        <div className="flex flex-col gap-1">
          <label htmlFor={`${ids}-title`} className={labelCls}>
            Headline
          </label>
          <input
            id={`${ids}-title`}
            name="title"
            data-field="title"
            type="text"
            maxLength={120}
            value={fields.title}
            onChange={(e) => set("title", e.target.value)}
            placeholder="Write a short, plain headline"
            className="w-full border-0 border-b-2 border-line bg-transparent pt-1.5 pb-2.5 text-[26px] font-extrabold tracking-tight text-ink outline-none focus:border-accent aria-[invalid=true]:border-red-600"
            {...bad("title")}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={`${ids}-sum`} className={labelCls}>
            Summary
          </label>
          <textarea
            id={`${ids}-sum`}
            name="summary"
            data-field="summary"
            rows={2}
            maxLength={280}
            value={fields.summary}
            onChange={(e) => set("summary", e.target.value)}
            placeholder="Two lines that say what happened"
            className="w-full resize-none border-0 border-b-2 border-line bg-transparent pt-1.5 pb-2.5 text-[17px] leading-normal text-ink outline-none focus:border-accent aria-[invalid=true]:border-red-600"
            {...bad("summary")}
          />
          <span className={`${hintCls} self-end`}>{fields.summary.length} of 280 characters. It is also the share text.</span>
        </div>

        <div className="grid gap-4 sm:grid-cols-[1.3fr_1fr]">
          <div className="flex flex-col gap-2">
            {imageUrl ? (
              <div className="flex flex-col gap-2 rounded-2xl border border-line bg-wash p-3">
                <Image src={imageUrl} alt={imageAlt || "The picture you added"} width={1200} height={628} unoptimized className="aspect-[1200/628] h-auto w-full rounded-xl border border-line object-cover" />
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => fileRef.current?.click()} disabled={imageBusy} className={buttonOutline}>
                    <ImagePlus aria-hidden className="h-4 w-4" />
                    Replace picture
                  </button>
                  <button type="button" onClick={() => setImageUrl("")} className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-body hover:bg-white">
                    <X aria-hidden className="h-4 w-4" />
                    Remove picture
                  </button>
                </div>
              </div>
            ) : null}
            <label
              htmlFor={`${ids}-pic`}
              className={`${imageUrl ? "sr-only" : "flex"} min-h-[190px] cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line-strong bg-wash p-4 text-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent`}
            >
              <span aria-hidden className="flex h-[52px] w-[52px] items-center justify-center rounded-full bg-accent-soft text-accent-deep">
                <ImagePlus className="h-6 w-6" />
              </span>
              <span className="text-base font-bold">{imageBusy ? "Adding the picture…" : "Add a picture"}</span>
              <span className={hintCls}>1200 × 628 works best. It is also the share preview. JPEG, PNG or WebP, at most 5 MB.</span>
              <input
                ref={fileRef}
                id={`${ids}-pic`}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                data-field="image"
                disabled={imageBusy}
                onChange={(e) => pickImage(e.target.files?.[0])}
                aria-describedby={imageErr ? imgErrId : undefined}
                className="max-w-[230px] text-[13px]"
              />
            </label>
            <p id={imgErrId} role="alert" className="text-sm font-semibold text-red-700">
              {imageErr}
            </p>
          </div>
          <div className="flex flex-col justify-center gap-1.5">
            <label htmlFor={`${ids}-alt`} className={labelCls}>
              Describe the picture
            </label>
            <input
              id={`${ids}-alt`}
              name="imageAlt"
              data-field="imageAlt"
              type="text"
              maxLength={300}
              value={imageAlt}
              onChange={(e) => setImageAlt(e.target.value)}
              placeholder="What the picture shows"
              className={inputCls}
              {...bad("imageAlt")}
            />
            <span className={hintCls}>Read out to people who can&apos;t see it. Needed when there is a picture.</span>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${ids}-body`} className={labelCls}>
            Article
          </label>
          <span id={`${ids}-bodyhint`} className={hintCls}>
            Paragraphs separated by a blank line. Start a subheading with ## and a space. Put anything not yet confirmed in [square brackets].
          </span>
          <textarea
            id={`${ids}-body`}
            name="body"
            data-field="body"
            rows={14}
            value={fields.body}
            onChange={(e) => set("body", e.target.value)}
            placeholder="The article"
            aria-describedby={state.field === "body" && state.error ? `${errId} ${ids}-bodyhint` : `${ids}-bodyhint`}
            aria-invalid={state.field === "body" && state.error ? true : undefined}
            className={`${inputCls} min-h-[170px] resize-y py-3 text-base leading-relaxed`}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${ids}-src`} className={labelCls}>
            Source link
          </label>
          <div className="relative flex items-center">
            <Link2 aria-hidden className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-faint" />
            <input
              id={`${ids}-src`}
              name="sourceUrl"
              data-field="sourceUrl"
              type="url"
              inputMode="url"
              maxLength={2000}
              value={fields.sourceUrl}
              onChange={(e) => set("sourceUrl", e.target.value)}
              placeholder="https://www.drupal.org/project/"
              className={`${inputCls} pl-[38px]`}
              {...bad("sourceUrl")}
            />
          </div>
          <span className={hintCls}>Needed to publish: link to where the facts came from.</span>
        </div>

        {!live ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-at`} className={labelCls}>
              Go live at (UTC){scheduled ? "" : ", optional"}
            </label>
            <input
              id={`${ids}-at`}
              name="goLiveAt"
              data-field="goLiveAt"
              type="datetime-local"
              value={goLive}
              onChange={(e) => setGoLive(e.target.value)}
              className={`${inputCls} max-w-[280px]`}
              {...bad("goLiveAt")}
            />
            <span className={hintCls}>
              {scheduled ? "When it goes live. Change it, then press Save changes." : "Leave it empty to publish at once. Set a time, then press Schedule."}
            </span>
          </div>
        ) : null}

        {live ? (
          <div className="flex flex-col gap-3 rounded-[14px] border border-amber-200 bg-warn-soft px-3.5 py-3">
            <label className="flex items-start gap-2.5 text-[14.5px] leading-snug text-ink">
              <input
                type="checkbox"
                name="correction"
                value="on"
                checked={correcting}
                onChange={(e) => setCorrecting(e.target.checked)}
                className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-[#4F46E5]"
              />
              This is a correction. Show it on the article with today&apos;s date.
            </label>
            {correcting ? (
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${ids}-corr`} className={labelCls}>
                  What was corrected
                </label>
                <textarea
                  id={`${ids}-corr`}
                  name="correctionText"
                  data-field="correctionText"
                  rows={2}
                  maxLength={500}
                  placeholder="For example: An earlier version gave the wrong release date."
                  className={`${inputCls} py-2`}
                  {...bad("correctionText")}
                />
                <span className={hintCls}>Readers see this on the article.</span>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line bg-wash px-6 py-3.5">
        <p id={errId} tabIndex={-1} role="alert" className="mb-1.5 basis-full text-sm font-semibold text-red-700 outline-none empty:mb-0 empty:basis-0">
          {state.error ?? ""}
        </p>
        {isNew || st === "draft" || st === "ready" || st === "review" ? (
          <>
            <button type="submit" name="intent" value="publish" disabled={pending || imageBusy} className={`${buttonSolid} min-h-11 px-[18px]`}>
              {timed ? "Schedule" : "Publish now"}
            </button>
            <button type="submit" name="intent" value={isNew ? "draft" : "save"} disabled={pending || imageBusy} className={`${buttonOutline} min-h-11`}>
              {isNew ? "Save as draft" : "Save changes"}
            </button>
          </>
        ) : scheduled ? (
          <>
            <button type="submit" name="intent" value="save" disabled={pending || imageBusy} className={`${buttonSolid} min-h-11 px-[18px]`}>
              Save changes
            </button>
            <button type="submit" name="intent" value="publishNow" disabled={pending || imageBusy} className={`${buttonOutline} min-h-11`}>
              Publish now
            </button>
          </>
        ) : (
          <button type="submit" name="intent" value="save" disabled={pending || imageBusy} className={`${buttonSolid} min-h-11 px-[18px]`}>
            Save changes
          </button>
        )}
        <Link href={backHref} className="inline-flex min-h-10 items-center rounded-full px-3 text-sm font-semibold text-body hover:bg-white">
          Cancel
        </Link>
        <span aria-live="polite" className="ml-auto text-sm text-muted">
          {pending ? "Saving…" : imageBusy ? "Adding the picture…" : ""}
        </span>
      </div>
    </form>
  );
}

// Today's article cards (Onboarding-Today board): the lead with its Top insight, and the compact picks.
import { ArrowRight, BadgeCheck, MessageCircle, Sparkles } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Kicker, SampleTag, initials } from "@/components/ui";
import { formatShortDate } from "@/lib/dates";
import type { TodayCard } from "@/lib/today";
import { InsightTags } from "./insight-tags";
import { TAGS } from "./tags";

function Meta({ c, label }: { c: TodayCard; label?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
      {c.kicker ? <Kicker>{c.kicker.name}</Kicker> : null}
      {label ? <span className="font-bold text-ink">{label}</span> : null}
      {label || c.kicker ? <span aria-hidden>·</span> : null}
      <span>{c.readMinutes} min read</span>
      {c.publishedAt ? (
        <>
          <span aria-hidden>·</span>
          <time dateTime={c.publishedAt.toISOString()}>{formatShortDate(c.publishedAt)}</time>
        </>
      ) : null}
      {c.isSample ? (
        <span className="ml-auto">
          <SampleTag />
        </span>
      ) : null}
    </div>
  );
}

const OUTCOME_LABEL = { right: "Right", wrong: "Wrong", partly: "Partly" } as const;
const CONFIDENCE_LABEL = { low: "Low", medium: "Medium", high: "High" } as const;

// A Forecast's confidence, when it should be known, how it turned out, and the public track record.
export function ForecastLine({ c }: { c: TodayCard }) {
  const f = c.forecast;
  if (!f) return null;
  const parts = [
    f.confidence ? `${CONFIDENCE_LABEL[f.confidence]} confidence` : null,
    f.outcome ? `Checked: ${OUTCOME_LABEL[f.outcome]}` : f.due ? `Should be known by ${formatShortDate(`${f.due}T12:00:00Z`)}` : "Waiting",
  ].filter(Boolean);
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-body">
      <span className="font-bold text-ink">Forecast</span>
      <span aria-hidden>·</span>
      <span>{parts.join(" · ")}</span>
      <Link href="/forecasts" className="ml-auto flex min-h-11 items-center font-bold text-accent hover:underline">
        See the forecast track record
      </Link>
    </p>
  );
}

// 1200 x 628, the size Admin asks for. Shown only when the article has one (alt text is required with it).
// The image opens the article as the title does. It is left out of the Tab order, so keyboard
// users meet one link per article, the title.
export function ArticleImage({ c }: { c: TodayCard }) {
  if (!c.imageUrl) return null;
  return (
    <Link href={`/articles/${c.slug}`} tabIndex={-1} className="block overflow-hidden rounded-2xl border border-line bg-wash">
      <Image
        src={c.imageUrl}
        alt={c.imageAlt ? `Article image: ${c.imageAlt}` : ""}
        width={1200}
        height={628}
        unoptimized
        className="block aspect-[1200/628] h-auto w-full object-cover transition-opacity hover:opacity-90"
      />
    </Link>
  );
}

function repliesLine(c: TodayCard) {
  if (c.replies === 0) return "No replies yet";
  const n = `${c.replies} ${c.replies === 1 ? "reply" : "replies"}`;
  return c.repliesFromPeople > 0 ? `${n} · ${c.repliesFromPeople} from people in this article` : n;
}

function pickedLine(c: TodayCard, movedUp: boolean) {
  const parts = [c.pickedBy ? `Picked by ${c.pickedBy}.` : null, movedUp ? "Moved up because you follow this." : null].filter(Boolean);
  return parts.length ? <p className="text-sm text-muted">{parts.join(" ")}</p> : null;
}

export function LeadCard({ c, signedIn, viewerId }: { c: TodayCard; signedIn: boolean; viewerId: string | null }) {
  const ins = c.insight;
  return (
    <article className="flex flex-col gap-3 rounded-[20px] border border-line bg-white px-5 pt-5 pb-3">
      <Meta c={c} label="Lead article" />
      <h2 className="text-[26px] leading-tight font-extrabold tracking-tight">
        <Link href={`/articles/${c.slug}`} className="text-ink hover:underline">
          {c.title}
        </Link>
      </h2>
      <p className="text-[15.5px] leading-relaxed text-muted">{c.summary}</p>
      <ForecastLine c={c} />
      <ArticleImage c={c} />
      {pickedLine(c, false)}
      {ins ? (
        <section aria-label="Top insight" className="flex flex-col gap-2.5 rounded-2xl border border-line px-4 pt-3.5 pb-1">
          <div className="flex items-center gap-2">
            <Sparkles aria-hidden className="h-[18px] w-[18px] text-accent" />
            <span className="text-xs font-bold tracking-[0.08em] text-accent uppercase">Top insight</span>
            {ins.onRecord ? (
              <span className="ml-auto flex items-center gap-1.5 rounded-full border border-accent-line bg-accent-soft px-2.5 py-1 text-[12.5px] font-bold text-accent-deep">
                <BadgeCheck aria-hidden className="h-4 w-4" />
                On the record
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-3">
            <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-bold text-accent-deep">
              {initials(ins.authorName)}
            </span>
            <div className="flex min-w-0 flex-col gap-px">
              <span className="flex items-center gap-1.5 text-[15px] font-bold">
                {ins.authorSlug ? (
                  <Link href={`/people/${ins.authorSlug}`} className="text-ink hover:underline">
                    {ins.authorName}
                  </Link>
                ) : (
                  ins.authorName
                )}
                {ins.roleTitle ? (
                  <span title={ins.roleTitle} className="inline-flex shrink-0">
                    <BadgeCheck aria-hidden className="h-[18px] w-[18px] text-tick" />
                    <span className="sr-only">{ins.roleTitle}</span>
                  </span>
                ) : null}
              </span>
              <span className="text-[13.5px] text-muted">
                {ins.role ? <span className="font-semibold text-body">{ins.role}</span> : null}
                {ins.role && ins.detail ? " · " : null}
                {ins.detail}
              </span>
            </div>
          </div>
          <p className="text-[15px] leading-relaxed">{ins.body}</p>
          <InsightTags replyId={ins.replyId} counts={ins.tags} mine={ins.mine} canTag={signedIn && !ins.own && viewerId !== null} />
          {signedIn ? null : (
            <Link href="/sign-in?next=%2F" className="flex min-h-11 items-center text-[14.5px] font-bold text-accent hover:underline">
              Sign in to tag this insight
            </Link>
          )}
        </section>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <MessageCircle aria-hidden className="h-[18px] w-[18px]" />
        <span>{repliesLine(c)}</span>
        <Link href={`/articles/${c.slug}#discussion`} className="ml-auto flex min-h-11 items-center gap-1.5 font-bold text-accent hover:underline">
          Open the thread
          <ArrowRight aria-hidden className="h-4 w-4" />
        </Link>
      </div>
    </article>
  );
}

export function PickCard({ c, movedUp = false }: { c: TodayCard; movedUp?: boolean }) {
  const ins = c.insight;
  // The tag most members pressed, as on the board ("Backed up 4").
  const top = ins ? TAGS.map((t) => ({ ...t, n: ins.tags[t.tag] })).sort((a, b) => b.n - a.n)[0] : null;
  return (
    <article className="flex flex-col gap-2.5 rounded-[20px] border border-line bg-white px-5 py-[18px]">
      <Meta c={c} />
      <h2 className="text-xl leading-snug font-extrabold tracking-tight">
        <Link href={`/articles/${c.slug}`} className="text-ink hover:underline">
          {c.title}
        </Link>
      </h2>
      <p className="text-[15px] leading-relaxed text-muted">{c.summary}</p>
      <ForecastLine c={c} />
      <ArticleImage c={c} />
      {pickedLine(c, movedUp)}
      <div className="flex flex-wrap items-center gap-2.5 text-sm text-muted">
        {ins ? (
          <>
            <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent-soft text-[11px] font-bold text-accent-deep">
              {initials(ins.authorName)}
            </span>
            <span>
              Top insight from <strong className="font-bold text-ink">{ins.authorName}</strong>
            </span>
            {top && top.n > 0 ? (
              <span className="flex items-center gap-1.5 rounded-full border border-line-strong bg-white px-2.5 py-0.5 font-semibold text-ink">
                <top.Icon aria-hidden className="h-4 w-4" />
                {top.label} {top.n}
              </span>
            ) : null}
          </>
        ) : null}
        <Link href={`/articles/${c.slug}#discussion`} className="ml-auto hover:underline">
          {repliesLine(c)}
        </Link>
      </div>
    </article>
  );
}

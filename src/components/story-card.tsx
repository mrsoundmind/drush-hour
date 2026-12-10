import Image from "next/image";
import Link from "next/link";
import { MessageSquare } from "lucide-react";
import type { StoryCardData } from "@/lib/queries";
import { formatShortDate } from "@/lib/dates";
import { Kicker, SampleTag } from "./ui";

export function StoryMeta({ s, label }: { s: StoryCardData; label?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
      {s.kicker ? <Kicker>{s.kicker.name}</Kicker> : null}
      {label ? <span className="font-semibold text-ink">{label}</span> : null}
      <span aria-hidden>·</span>
      <span>{s.readMinutes} min read</span>
      {s.publishedAt ? (
        <>
          <span aria-hidden>·</span>
          <time dateTime={s.publishedAt.toISOString()}>{formatShortDate(s.publishedAt)}</time>
        </>
      ) : null}
      {s.byClaude ? (
        <span className="rounded-full border border-line px-2 py-0.5 text-xs font-semibold text-muted">
          {s.checked ? "AI-drafted, checked by an editor" : "AI-drafted"}
        </span>
      ) : null}
      {s.isSample ? (
        <span className="ml-auto">
          <SampleTag />
        </span>
      ) : null}
    </div>
  );
}

// "12 replies · 3 from people in this article", linking straight to the discussion.
export function ReplyLine({ s }: { s: StoryCardData }) {
  if (!s.replyCount) return null;
  return (
    <p className="mt-3 flex flex-wrap items-center gap-x-2 text-sm text-muted">
      <MessageSquare aria-hidden className="h-4 w-4" />
      <span>
        {s.replyCount} {s.replyCount === 1 ? "reply" : "replies"}
        {s.peopleReplyCount ? ` · ${s.peopleReplyCount} from people in this article` : ""}
      </span>
      <Link href={`/articles/${s.slug}#discussion`} className="font-semibold text-accent hover:underline">
        Open the thread<span className="sr-only"> on {s.title}</span>
      </Link>
    </p>
  );
}

export function StoryCard({ s, label, lead = false, note }: { s: StoryCardData; label?: string; lead?: boolean; note?: string }) {
  return (
    <article className="rounded-2xl border border-line bg-white px-5 py-5">
      <StoryMeta s={s} label={label} />
      {s.imageUrl ? (
        // The image opens the article as the title does; out of the Tab order so the title stays the one link.
        <Link href={`/articles/${s.slug}`} tabIndex={-1} className="mt-3 block">
          <Image src={s.imageUrl} alt={s.imageAlt ?? ""} width={1200} height={628} unoptimized className="h-auto w-full rounded-xl border border-line transition-opacity hover:opacity-90" />
        </Link>
      ) : null}
      <h2 className={`mt-3 font-extrabold tracking-tight text-ink ${lead ? "text-[28px] leading-8" : "text-xl leading-7"}`}>
        <Link href={`/articles/${s.slug}`} className="hover:underline">
          {s.title}
        </Link>
      </h2>
      <p className={`mt-2 text-body ${lead ? "text-[17px] leading-7" : "text-[15px] leading-6"}`}>{s.summary}</p>
      <ReplyLine s={s} />
      {note ? <p className="mt-3 text-sm text-muted">{note}</p> : null}
    </article>
  );
}

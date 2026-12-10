// Session cards in a live room: in progress ("Now"), already over ("Earlier"), and still to come ("Later today").
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, Newspaper, Presentation } from "lucide-react";
import type { SessionView, Speaker } from "@/lib/live";
import { Avatar, PersonName, Tick } from "./bits";
import { ReplyList, ThreadComposer, type ThreadContext } from "./session-thread";
import { AddSlidePhoto, SlidePhotoList } from "./slide-photos";

export type CardContext = {
  eventSlug: string;
  signedIn: boolean;
  viewerName: string | null;
  // The event's programme date, for the speaker's tick.
  tickOn: string | null;
};

export function sessionPath(eventSlug: string, id: number) {
  return `/live/${eventSlug}/sessions/${id}`;
}

function threadContext(s: SessionView, c: CardContext): ThreadContext {
  return {
    eventSlug: c.eventSlug,
    sessionId: s.id,
    signedIn: c.signedIn,
    canPost: c.signedIn && s.open,
    viewerName: c.viewerName,
    signInHref: `/sign-in?next=${encodeURIComponent(sessionPath(c.eventSlug, s.id))}`,
  };
}

function TopicPill({ name }: { name: string | null }) {
  return name ? <span className="ml-auto rounded-full bg-accent-soft px-[11px] py-[5px] text-[13px] font-bold text-accent-deep">{name}</span> : null;
}

export function SessionMeta({ s, label }: { s: SessionView; label: "Now" | "Earlier" | null }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
      {label === "Now" ? (
        <span className="flex items-center gap-[7px] font-extrabold text-ink">
          <span aria-hidden className="h-[17px] w-[17px] rounded-full border-4 border-accent-line bg-accent" />
          Now
        </span>
      ) : label ? (
        <span className="font-bold text-ink">{label}</span>
      ) : null}
      {label ? <span aria-hidden>·</span> : null}
      <span>{s.span}</span>
      {s.place ? (
        <>
          <span aria-hidden>·</span>
          <span>{s.place}</span>
        </>
      ) : null}
      <TopicPill name={s.topic} />
    </div>
  );
}

export function SpeakerRow({ speaker, tickOn }: { speaker: Speaker; tickOn: string | null }) {
  const role = speaker.line?.split(" · ")[0] ?? null;
  const rest = speaker.line?.split(" · ").slice(1).join(" · ") ?? "";
  return (
    <div className="flex items-center gap-2.5">
      <Avatar name={speaker.name} />
      <div className="min-w-0">
        <span className="flex items-center gap-1.5 text-[15px] font-bold">
          <PersonName name={speaker.name} slug={speaker.slug} />
          {speaker.checked && role ? (
            <Tick title={`Role checked by an editor: ${role}, against the event's published programme${tickOn ? ` on ${tickOn}` : ""}`} />
          ) : null}
        </span>
        {speaker.line ? (
          <span className="block text-[13.5px] text-muted">
            <span className="font-semibold text-body">{role}</span>
            {rest ? ` · ${rest}` : ""}
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function SlidesRow({ s }: { s: SessionView }) {
  if (!s.slides) return null;
  return (
    <div className="flex items-center gap-3">
      <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-accent-soft text-accent-deep">
        <Presentation className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold">Slides from {s.speaker?.name ?? "the speaker"}</span>
        <span className="block text-[13.5px] text-muted">
          Posted by the organiser{s.slides.count ? ` · ${s.slides.count} slides` : ""}
        </span>
      </span>
      <a href={s.slides.url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-bold text-accent-deep hover:underline">
        Open slides
        <ArrowRight aria-hidden className="h-4 w-4" />
      </a>
    </div>
  );
}

function ThreadLink({ s, c, children }: { s: SessionView; c: CardContext; children: ReactNode }) {
  return (
    <Link href={sessionPath(c.eventSlug, s.id)} className="flex min-h-11 items-center gap-1.5 self-start text-sm font-bold text-accent-deep hover:underline">
      {children}
      <ArrowRight aria-hidden className="h-4 w-4" />
    </Link>
  );
}

const repliesLabel = (n: number) => `${n} ${n === 1 ? "reply" : "replies"}`;

// A session in progress: slides, photos, the composer and the newest replies.
export function NowCard({ s, c }: { s: SessionView; c: CardContext }) {
  const ctx = threadContext(s, c);
  const headingId = `h-session-${s.id}`;
  return (
    <article id={`session-${s.id}`} aria-labelledby={headingId} className="flex scroll-mt-28 flex-col gap-3.5 rounded-[20px] border border-line bg-white px-5 pt-[18px] pb-2">
      <SessionMeta s={s} label="Now" />
      <h2 id={headingId} className="text-2xl leading-[1.22] font-extrabold tracking-tight">
        <Link href={sessionPath(c.eventSlug, s.id)} className="text-ink hover:underline">
          {s.title}
        </Link>
      </h2>
      {s.speaker ? <SpeakerRow speaker={s.speaker} tickOn={c.tickOn} /> : null}
      <div className="flex flex-col gap-2.5 border-t border-line pt-3">
        <SlidesRow s={s} />
        <SlidePhotoList photos={s.photos} signedIn={c.signedIn} />
        <AddSlidePhoto eventSlug={c.eventSlug} sessionId={s.id} signedIn={c.signedIn} signInHref={ctx.signInHref} />
      </div>
      <ThreadComposer ctx={ctx} label="Add to this session's thread" placeholder="Ask the speaker a question, or add what you know" />
      <ReplyList replies={s.replies} ctx={ctx} />
      <ThreadLink s={s} c={c}>
        Open the session thread ({repliesLabel(s.replyCount)})
      </ThreadLink>
    </article>
  );
}

// A session that has ended: slides, whether it was picked for tomorrow, and its most tagged reply.
export function EarlierCard({ s, c }: { s: SessionView; c: CardContext }) {
  const ctx = threadContext(s, c);
  const headingId = `h-session-${s.id}`;
  return (
    <article id={`session-${s.id}`} aria-labelledby={headingId} className="flex scroll-mt-28 flex-col gap-1.5 rounded-[20px] border border-line bg-white px-5 py-4">
      <SessionMeta s={s} label="Earlier" />
      <h2 id={headingId} className="text-xl leading-tight font-extrabold tracking-tight">
        <Link href={sessionPath(c.eventSlug, s.id)} className="text-ink hover:underline">
          {s.title}
        </Link>
      </h2>
      <p className="text-sm text-muted">{[s.speaker?.name, s.replyCount ? repliesLabel(s.replyCount) : null].filter(Boolean).join(" · ")}</p>
      {s.slides || s.photos.length ? (
        <div className="mt-1.5 flex flex-col gap-2.5 border-t border-line pt-3">
          <SlidesRow s={s} />
          <SlidePhotoList photos={s.photos} signedIn={c.signedIn} />
        </div>
      ) : null}
      {s.picked || s.topReply ? (
        <div className="mt-1.5 flex flex-col gap-2 border-t border-line pt-3">
          {s.picked ? (
            <span className="flex items-center gap-2 text-sm font-bold text-accent-deep">
              <Newspaper aria-hidden className="h-[18px] w-[18px]" />
              Picked for tomorrow&apos;s edition
            </span>
          ) : null}
          {s.topReply ? <ReplyList replies={[s.topReply]} ctx={ctx} /> : null}
        </div>
      ) : null}
      <ThreadLink s={s} c={c}>
        Open the session thread
      </ThreadLink>
    </article>
  );
}

export function LaterList({ sessions, heading }: { sessions: SessionView[]; heading: string }) {
  if (sessions.length === 0) return null;
  return (
    <section aria-labelledby="h-later" className="rounded-[20px] border border-line bg-white px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="h-later" className="text-lg font-extrabold">
          {heading}
        </h2>
        <span className="text-[13.5px] text-muted">Times are local. Each thread opens when its session starts.</span>
      </div>
      <ol className="mt-2 divide-y divide-line">
        {sessions.map((s) => (
          <li key={s.id} id={`session-${s.id}`} className="flex gap-4 py-2.5">
            <span className="w-12 shrink-0 text-[15px] font-bold tabular-nums">{s.start}</span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold">{s.title}</span>
              <span className="block text-[13.5px] text-muted">{[s.speaker?.name, s.place].filter(Boolean).join(" · ")}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

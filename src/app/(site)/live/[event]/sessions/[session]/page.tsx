// One session's whole thread ("Open the session thread"). Replies anchor as #reply-{id}.
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { RoomHost } from "@/components/live/room-host";
import { SessionMeta, SlidesRow, SpeakerRow } from "@/components/live/session-card";
import { ReplyList, ThreadComposer, type ThreadContext } from "@/components/live/session-thread";
import { AddSlidePhoto, SlidePhotoList } from "@/components/live/slide-photos";
import { Columns } from "@/components/shell";
import { SampleTag } from "@/components/ui";
import { formatShortDate } from "@/lib/dates";
import { getSessionThread } from "@/lib/live";
import { getViewer } from "@/lib/viewer";

type Props = { params: Promise<{ event: string; session: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export const metadata = { title: "Session thread" };

export default async function SessionThreadPage({ params, searchParams }: Props) {
  const [{ event: slug, session }, sp, viewer] = await Promise.all([params, searchParams, getViewer()]);
  const sessionId = Number(session);
  if (!Number.isInteger(sessionId) || sessionId <= 0) notFound();
  const page = await getSessionThread(slug, sessionId, viewer);
  if (!page) notFound();
  const { event: ev, session: s } = page;
  const path = `/live/${ev.slug}/sessions/${s.id}`;
  const ctx: ThreadContext = {
    eventSlug: ev.slug,
    sessionId: s.id,
    signedIn: Boolean(viewer),
    canPost: Boolean(viewer) && s.open,
    viewerName: viewer?.name ?? null,
    signInHref: `/sign-in?next=${encodeURIComponent(path)}`,
  };
  // Without JavaScript, the photo form comes back here with its outcome.
  const photo = sp.photo === "added" ? "Photo added. Thank you." : sp.photo === "failed" ? "The photo was not added. Check it is a JPEG, PNG or WebP under 5 MB, with a description." : null;
  const label = s.state === "now" ? "Now" : s.state === "earlier" ? "Earlier" : null;

  const main = (
    <>
      <header className="sticky top-0 z-10 flex items-center gap-3.5 border-b border-line bg-white/95 py-2 pr-5 pl-2.5 backdrop-blur">
        <Link
          href={`/live/${ev.slug}?day=${page.dayN}#session-${s.id}`}
          aria-label={`Back to the room, Day ${page.dayN}`}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink hover:bg-wash"
        >
          <ArrowLeft aria-hidden className="h-[22px] w-[22px]" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] leading-7 font-extrabold tracking-tight">Session thread</h1>
          <p className="text-sm text-muted">
            {ev.name} · Day {page.dayN} · {page.dayLong}
          </p>
        </div>
        {ev.isSample ? <SampleTag /> : null}
      </header>
      <div className="space-y-4 px-3 py-4">
        <article aria-labelledby="h-session" className="flex flex-col gap-3.5 rounded-[20px] border border-line bg-white px-5 pt-[18px] pb-3">
          <SessionMeta s={s} label={label} />
          <h2 id="h-session" className="text-2xl leading-[1.22] font-extrabold tracking-tight">
            {s.title}
          </h2>
          {s.speaker ? <SpeakerRow speaker={s.speaker} tickOn={ev.openedOn ? formatShortDate(ev.openedOn) : null} /> : null}
          {s.slides || s.photos.length || s.open ? (
            <div id="photos" className="flex flex-col gap-2.5 border-t border-line pt-3">
              <SlidesRow s={s} />
              <SlidePhotoList photos={s.photos} signedIn={Boolean(viewer)} />
              {s.open ? <AddSlidePhoto eventSlug={ev.slug} sessionId={s.id} signedIn={Boolean(viewer)} signInHref={ctx.signInHref} /> : null}
              {photo ? (
                <p role="status" className="text-sm text-body">
                  {photo}
                </p>
              ) : null}
            </div>
          ) : null}
          {s.open ? (
            <ThreadComposer ctx={ctx} label="Add to this session's thread" placeholder="Ask the speaker a question, or add what you know" />
          ) : (
            <p className="border-t border-line pt-3.5 text-[15px] text-body">
              The thread opens when the session starts, at {s.start} local time.
            </p>
          )}
          <h3 className="sr-only">Replies</h3>
          {s.replies.length ? (
            <ReplyList replies={s.replies} ctx={ctx} />
          ) : s.open ? (
            <p className="pb-2 text-[15px] text-muted">No replies yet. Ask the speaker a question, or add what you know.</p>
          ) : null}
        </article>
      </div>
    </>
  );

  const rail = (
    <section aria-label="About this room" className="flex flex-col gap-3 rounded-2xl border border-line bg-white px-5 py-4">
      <RoomHost ev={ev} />
      <p className="text-sm leading-relaxed text-body">
        Each session has its own thread. Replies follow the same rules as article threads, and editors pick the best for tomorrow&apos;s edition.
      </p>
      <p className="text-sm text-muted">
        {s.replyCount} {s.replyCount === 1 ? "reply" : "replies"} so far. Times are local.
      </p>
    </section>
  );

  return <Columns main={main} rail={rail} railLabel="About this room" />;
}

// One reply in the thread, with the replies under it (one level of nesting, as on the boards).
import { Clock, ShieldCheck } from "lucide-react";
import { formatShortDate } from "@/lib/dates";
import type { ThreadReply } from "@/lib/thread";
import { Avatar, PersonLine, PersonName, ago } from "./bits";
import { ReplyRow } from "./composer";
import { ReplyMenu } from "./reply-menu";
import { TagGroup } from "./tag-group";

export type ThreadViewer = { signedIn: boolean; editor: boolean; isNew: boolean; postingAs: string };

export function OnRecordBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-accent-line bg-accent-soft px-2 py-0.5 text-xs font-bold text-accent-deep">
      <ShieldCheck aria-hidden className="h-3.5 w-3.5" />
      On the record
    </span>
  );
}

export function ReplyCard({
  r,
  slug,
  storyId,
  viewer,
  now,
  live,
  nested = false,
}: {
  r: ThreadReply;
  slug: string;
  storyId: number;
  viewer: ThreadViewer;
  now: Date;
  live: boolean;
  nested?: boolean;
}) {
  if (r.status === "removed") {
    return (
      <div id={`reply-${r.id}`} className="py-3">
        <p className="text-sm text-muted italic">This reply was removed by an editor under the community rules.</p>
        {r.children.length ? (
          <div className="mt-3 space-y-3 border-l-2 border-line pl-4">
            {r.children.map((c) => (
              <ReplyCard key={c.id} r={c} slug={slug} storyId={storyId} viewer={viewer} now={now} live={live} nested />
            ))}
          </div>
        ) : null}
      </div>
    );
  }
  const when = ago(r.createdAt, now);
  const published = r.status === "published";
  return (
    <article id={`reply-${r.id}`} aria-label={`Reply from ${r.author.name}`} className={`scroll-mt-24 ${nested ? "" : "py-3"}`}>
      <div className="flex gap-3">
        <Avatar name={r.author.name} size={nested ? "sm" : "md"} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <PersonName p={r.author} />
              <PersonLine
                p={r.author}
                extra={
                  <>
                    {" · "}
                    <time dateTime={r.createdAt.toISOString()}>{formatShortDate(r.createdAt)}</time>
                    {when ? ` · ${when}` : null}
                  </>
                }
              />
            </div>
            {published ? (
              <ReplyMenu
                replyId={r.id}
                slug={slug}
                canReport={!r.mine}
                signedIn={viewer.signedIn}
                editor={viewer.editor ? { pinned: r.pinned, onRecord: r.onRecord, canPin: !nested } : null}
              />
            ) : null}
          </div>
          {r.onRecord ? (
            <p className="mt-2">
              <OnRecordBadge />
            </p>
          ) : null}
          {r.status === "held" ? (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-wash px-2.5 py-0.5 text-sm font-semibold text-body">
              <Clock aria-hidden className="h-3.5 w-3.5" />
              Waiting for an editor. Only you can see it until then.
            </p>
          ) : r.status === "sent_back" ? (
            <p className="mt-2 rounded-lg border border-line-strong bg-wash px-3 py-2 text-sm text-body">
              <span className="font-bold text-ink">An editor sent this back. Only you can see it.</span>
              {r.reviewNote ? ` Their note: ${r.reviewNote}` : ""}
            </p>
          ) : null}
          <p className="mt-2 text-[15.5px] leading-6 whitespace-pre-line text-ink">{r.body}</p>
          {published ? (
            <ReplyRow
              tags={<TagGroup replyId={r.id} counts={r.counts} mine={r.myTags} mode={!viewer.signedIn ? "signedOut" : r.mine ? "own" : "member"} />}
              storyId={storyId}
              parentId={r.id}
              authorName={r.author.name}
              signedIn={viewer.signedIn}
              canReply={live}
              isNew={viewer.isNew}
              postingAs={viewer.postingAs}
            />
          ) : null}
          {r.children.length ? (
            <div className="mt-4 space-y-4 border-l-2 border-line pl-4">
              {r.children.map((c) => (
                <ReplyCard key={c.id} r={c} slug={slug} storyId={storyId} viewer={viewer} now={now} live={live} nested />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}

// Replies shown, counting the ones under each.
export function countShown(list: ThreadReply[]): number {
  return list.reduce((n, r) => n + (r.status === "removed" ? 0 : 1) + countShown(r.children), 0);
}

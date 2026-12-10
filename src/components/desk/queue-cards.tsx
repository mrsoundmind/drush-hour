// The Desk's queue cards (App-Desk): one per item, with its "Decide" group, or the decision and Undo once decided.
import Link from "next/link";
import type { ReactNode } from "react";
import { BadgeCheck, CircleAlert, ExternalLink, Flag, MessageSquare, PencilLine, Scale, ShieldCheck, Sparkles } from "lucide-react";
import { formatShortDate, formatTime } from "@/lib/dates";
import { type QueueItem, type TriageView, checkBy, inWords, joined, waiting } from "@/lib/moderation";
import { Avatar, PersonLine, PersonName, TickMark, ago } from "../thread/bits";
import { DecisionForm, DoneLine } from "./decision-form";

function Frame({
  label,
  icon,
  kind,
  context,
  when,
  title,
  children,
  done,
}: {
  label: string;
  icon: ReactNode;
  kind: string;
  context: ReactNode;
  when: string;
  title: ReactNode;
  children: ReactNode;
  done: ReactNode | null;
}) {
  return (
    <article aria-label={label} className="rounded-2xl border border-line bg-white px-5 py-5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
        <span className="inline-flex items-center gap-1.5 font-bold text-ink">
          {icon}
          {kind}
        </span>
        <span aria-hidden>·</span>
        <span>{context}</span>
        <span className="ml-auto font-semibold">{when}</span>
      </div>
      <h3 className="mt-2 text-lg leading-6 font-extrabold">{title}</h3>
      {done ?? children}
    </article>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-[180px_1fr]">
      <dt className="text-sm font-semibold text-muted">{label}</dt>
      <dd className="text-[15px] text-ink">{children}</dd>
    </div>
  );
}

function Rows({ children }: { children: ReactNode }) {
  return <dl className="mt-3 divide-y divide-line rounded-xl border border-line px-4">{children}</dl>;
}

function Note({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-sm text-muted">{children}</p>;
}

const icon = "h-4 w-4";

const VERDICT = { remove: "Remove", keep: "Keep it up", unsure: "Not sure" } as const;

// MO-02: Claude's suggestion, never acted on by itself. A person decides.
function TriageLine({ triage }: { triage: TriageView }) {
  if (!triage) return null;
  return (
    <p className="mt-3 flex flex-wrap items-start gap-x-2 gap-y-1 rounded-xl border border-dashed border-line-strong px-4 py-2.5 text-[15px]">
      <Sparkles aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
      <span className="min-w-0 flex-1 text-body">
        <strong className="text-ink">AI suggestion: {VERDICT[triage.verdict]}</strong>
        {triage.reason ? ` · ${triage.reason}` : null}
      </span>
      <span className="text-sm font-semibold text-muted">An editor decides</span>
    </p>
  );
}

function ReporterNotes({ notes }: { notes: string[] }) {
  if (!notes.length) return null;
  return (
    <div className="mt-3">
      <span className="text-sm font-semibold text-muted">{notes.length === 1 ? "Note from the reporter" : "Notes from the reporters"}</span>
      <ul className="mt-1 space-y-1">
        {notes.map((n, i) => (
          <li key={i} className="border-l-2 border-line pl-3 text-[15px] whitespace-pre-line text-body">
            {n}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function QueueCard({ item, now, youId }: { item: QueueItem; now: Date; youId: string }) {
  const decidedWhen = (at: Date) => {
    const a = ago(at, now);
    return a === "just now" ? "Decided just now" : `Decided ${a ?? formatShortDate(at)}`;
  };
  const doneLine = item.done ? <DoneLine kind={item.kind} id={item.id} head={item.done.head} msg={item.done.msg} undo={item.kind !== "appeal"} /> : null;
  const when = item.done ? decidedWhen(item.done.at) : item.kind === "ai" ? checkBy(item.createdAt, now) : waiting(item.createdAt, now);

  switch (item.kind) {
    case "ai":
      return (
        <Frame
          label="Post that posted itself"
          icon={<ShieldCheck aria-hidden className={icon} />}
          kind="Posted itself"
          context={`${item.storyKind}, AI-drafted`}
          when={when}
          title={
            <Link href={`/articles/${item.slug}`} className="hover:underline">
              {item.title}
            </Link>
          }
          done={doneLine}
        >
          {item.advisory ? (
            <>
              <p className="mt-2 text-[15px] text-body">
                Posted at {formatTime(item.createdAt)}, {Math.max(0, Math.round((item.createdAt.getTime() - item.advisory.publishedAt.getTime()) / 60000))} minutes after drupal.org
                published {item.advisory.advisoryId}.
              </p>
              <Rows>
                <Row label="Project">{item.advisory.project}</Row>
                <Row label="Affected versions">{item.advisory.affected}</Row>
                <Row label="Fixed version">{item.advisory.fixed}</Row>
                <Row label="Risk level">{item.advisory.risk}</Row>
                <Row label="Advisory">
                  <a href={item.advisory.url} rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-accent hover:underline">
                    {item.advisory.advisoryId}
                    <ExternalLink aria-hidden className="h-3.5 w-3.5" />
                  </a>
                </Row>
              </Rows>
            </>
          ) : (
            <>
              <p className="mt-2 text-[15px] text-body">Posted at {formatTime(item.createdAt)} on {formatShortDate(item.createdAt)}. Check it against its source.</p>
              {item.sources.length ? (
                <Rows>
                  {item.sources.map((s) => (
                    <Row key={s.url} label="Source">
                      <a href={s.url} rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold break-all text-accent hover:underline">
                        {s.label}
                        <ExternalLink aria-hidden className="h-3.5 w-3.5 shrink-0" />
                      </a>
                    </Row>
                  ))}
                </Rows>
              ) : null}
            </>
          )}
          <DecisionForm kind="ai" id={item.id} buttons={[{ value: "ok", label: "Looks right", solid: true }]} />
          <Note>Releases, security advisories and event reminders post themselves from the official source. Everything else waits for an editor.</Note>
        </Frame>
      );

    case "correction": {
      const by = item.proposer;
      return (
        <Frame
          label={`Correction proposed by ${by?.name ?? "a member"}`}
          icon={<PencilLine aria-hidden className={icon} />}
          kind="Correction"
          context={
            by ? (
              <>
                Proposed by{" "}
                {by.profileSlug ? (
                  <Link href={`/people/${by.profileSlug}`} className="font-semibold text-ink hover:underline">
                    {by.name}
                  </Link>
                ) : (
                  <span className="font-semibold text-ink">{by.name}</span>
                )}
                {by.inArticle ? ", quoted in this article" : ""}
              </>
            ) : (
              "Proposed by a member"
            )
          }
          when={when}
          title={
            <Link href={`/articles/${item.article.slug}`} className="hover:underline">
              {item.article.title}
            </Link>
          }
          done={doneLine}
        >
          <p className="mt-2 text-[15px] whitespace-pre-line text-body">{item.text}</p>
          {item.proposedTitle ? (
            <Rows>
              <Row label="Headline if accepted">{item.proposedTitle}</Row>
            </Rows>
          ) : null}
          <p className="mt-3 text-[15px]">
            {item.sourceUrl ? (
              <a href={item.sourceUrl} rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-accent hover:underline">
                Source given: {item.sourceLabel ?? item.sourceUrl}
                <ExternalLink aria-hidden className="h-3.5 w-3.5" />
              </a>
            ) : item.sourceLabel ? (
              <span className="text-body">Source given: {item.sourceLabel}</span>
            ) : (
              <span className="text-muted">No source given.</span>
            )}
          </p>
          <DecisionForm
            kind="correction"
            id={item.id}
            note={{ label: "Reason, if you decline", hint: `${by?.name ?? "The member"} reads it.` }}
            buttons={[
              { value: "accept", label: "Accept", solid: true },
              { value: "decline", label: "Decline with a reason" },
            ]}
          />
          <Note>Accepted corrections are logged on the article and earn the proposer fixed Standing.</Note>
        </Frame>
      );
    }

    case "report":
      return (
        <Frame
          label="Report on a reply"
          icon={<Flag aria-hidden className={icon} />}
          kind="Report"
          context={`${item.reporters === 1 ? "1 member" : `${item.reporters} members`} reported a reply as ${item.reasons.join(" and ")}`}
          when={when}
          title={
            <>
              Reply on:{" "}
              {item.on.href ? (
                <Link href={`${item.on.href}#reply-${item.id}`} className="hover:underline">
                  {item.on.title}
                </Link>
              ) : (
                item.on.title
              )}
            </>
          }
          done={doneLine}
        >
          <div className="mt-3 flex gap-3 rounded-xl border border-line px-4 py-3">
            <Avatar name={item.author.name} size="sm" />
            <div className="min-w-0">
              <span className="text-sm">
                <PersonName p={item.author} /> <span className="text-muted">· {item.author.company?.name ?? "Independent"} · {ago(item.replyAt, now) ?? formatShortDate(item.replyAt)}</span>
              </span>
              <p className="mt-1 text-[15px] whitespace-pre-line text-ink">{item.body}</p>
            </div>
          </div>
          <ReporterNotes notes={item.notes} />
          <TriageLine triage={item.triage} />
          <DecisionForm
            kind="report"
            id={item.id}
            rule
            note={{ label: "Note", hint: "Optional. Sent with the decision." }}
            buttons={[
              { value: "remove", label: "Remove under rule {rule}", solid: true },
              { value: "keep", label: "Keep it up" },
            ]}
          />
          <Note>
            The poster is told the rule and can appeal. {item.reporters === 1 ? "The reporter stays" : item.reporters === 2 ? "The two reporters stay" : `The ${inWords(item.reporters)} reporters stay`}{" "}
            anonymous.
          </Note>
        </Frame>
      );

    case "otherReport": {
      const who = item.reporters === 1 ? "Someone" : `${item.reporters} people`;
      return (
        <Frame
          label={`Report on ${item.what}`}
          icon={<Flag aria-hidden className={icon} />}
          kind="Report"
          context={`${who} reported ${item.what} as ${item.reasons.join(" and ")}`}
          when={when}
          title={
            item.href ? (
              item.external ? (
                <a href={item.href} rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 break-all hover:underline">
                  {item.title}
                  <ExternalLink aria-hidden className="h-4 w-4 shrink-0" />
                </a>
              ) : (
                <Link href={item.href} className="break-all hover:underline">
                  {item.title}
                </Link>
              )
            ) : (
              <span className="break-all">{item.title}</span>
            )
          }
          done={doneLine}
        >
          {item.content ? (
            <div className="mt-3 rounded-xl border border-line px-4 py-3">
              {item.content.author ? <span className="text-sm font-bold">{item.content.author}</span> : null}
              <p className="mt-1 text-[15px] whitespace-pre-line text-ink">{item.content.body || "(No details given.)"}</p>
            </div>
          ) : null}
          <ReporterNotes notes={item.notes} />
          <TriageLine triage={item.triage} />
          {item.canRemove ? (
            <DecisionForm
              kind="otherReport"
              id={item.id}
              rule
              note={{ label: "Note", hint: "Optional. Sent with the decision." }}
              buttons={[
                { value: "remove", label: "Remove under rule {rule}", solid: true },
                { value: "keep", label: "Keep it up" },
              ]}
            />
          ) : (
            <DecisionForm
              kind="otherReport"
              id={item.id}
              note={{ label: "Note", hint: "Optional. Sent to the reporter." }}
              buttons={[
                { value: "fixed", label: "Dealt with", solid: true },
                { value: "keep", label: "Keep it up" },
              ]}
            />
          )}
          <Note>
            {item.canRemove
              ? "Removing hides it from Asks. Its author is told the rule and can appeal. "
              : item.external
                ? "This is outside Drush Hour. Act where you can, for example by reporting it to the site, then mark it dealt with. "
                : "Change or remove it where it lives, then mark it dealt with. "}
            {item.reporters === 1 ? "The reporter stays anonymous." : "The reporters stay anonymous."}
          </Note>
        </Frame>
      );
    }

    case "appeal": {
      const mine = item.done === null && item.firstBy.id !== null && item.firstBy.id === youId;
      return (
        <Frame
          label={`Appeal from ${item.member.name}`}
          icon={<Scale aria-hidden className={icon} />}
          kind="Appeal"
          context={
            <>
              {item.item.kind === "standing" ? "A declined role check" : "A removal"} · Decided first by <span className="font-semibold text-ink">{item.firstBy.id === youId ? "you" : item.firstBy.name}</span>
              {item.item.decidedAt ? `, ${formatShortDate(item.item.decidedAt)}` : ""}
            </>
          }
          when={when}
          title={
            item.item.href ? (
              <Link href={item.item.href} className="hover:underline">
                {item.item.what}
              </Link>
            ) : (
              item.item.what
            )
          }
          done={doneLine}
        >
          {mine ? (
            <p className="mt-2 rounded-lg bg-warn-soft px-3 py-2 text-sm font-semibold text-warn">You made the first decision. Leave this for another editor if you can.</p>
          ) : null}
          <div className="mt-3 flex gap-3 rounded-xl border border-line px-4 py-3">
            <Avatar name={item.member.name} size="sm" />
            <div className="min-w-0">
              <PersonName p={item.member} />
              {item.item.quote ? <p className="mt-1 text-[15px] whitespace-pre-line text-ink">{item.item.quote}</p> : null}
            </div>
          </div>
          <Rows>
            <Row label="First decision">{item.item.decision}</Row>
            <Row label={`Why ${item.member.name} appeals`}>
              <span className="whitespace-pre-line">{item.text}</span>
            </Row>
          </Rows>
          <DecisionForm
            kind="appeal"
            id={item.id}
            note={{ label: `Note to ${item.member.name}`, hint: "Needed. Say why, in a sentence or two.", required: true }}
            buttons={[
              { value: "overturn", label: item.item.kind === "standing" ? "Overturn: confirm the role" : "Overturn: put it back", solid: true },
              { value: "uphold", label: "Uphold the decision" },
            ]}
          />
          <Note>Overturning restores it at once. Either way the member is told, and the decision is final.</Note>
        </Frame>
      );
    }

    case "held":
      return (
        <Frame
          label="First reply from a new member"
          icon={<MessageSquare aria-hidden className={icon} />}
          kind="First reply"
          context={`New member, ${item.position} of 3 held for review`}
          when={when}
          title={
            <>
              On:{" "}
              {item.on.href ? (
                <Link href={item.on.href} className="hover:underline">
                  {item.on.title}
                </Link>
              ) : (
                item.on.title
              )}
            </>
          }
          done={doneLine}
        >
          <div className="mt-3 flex gap-3 rounded-xl border border-line px-4 py-3">
            <Avatar name={item.author.name} size="sm" />
            <div className="min-w-0">
              <span className="text-sm">
                <PersonName p={item.author} />{" "}
                <span className="text-muted">
                  · {item.author.headline ?? item.author.company?.name ?? "Independent"} · {joined(item.author.joinedAt, now)}
                </span>
              </span>
              {item.inReplyTo ? <span className="block text-sm text-muted">In reply to {item.inReplyTo}</span> : null}
              <p className="mt-1 text-[15px] whitespace-pre-line text-ink">{item.body}</p>
            </div>
          </div>
          <TriageLine triage={item.triage} />
          <DecisionForm
            kind="held"
            id={item.id}
            rule
            note={{ label: `Note to ${item.author.name}`, hint: "Needed to send it back. Optional when you remove it." }}
            buttons={[
              { value: "publish", label: "Publish", solid: true },
              { value: "send_back", label: "Send back with a note" },
              { value: "remove", label: "Remove under rule {rule}" },
            ]}
          />
          <Note>A new member&apos;s first three replies are read before they go live.</Note>
        </Frame>
      );

    case "role":
      return (
        <Frame
          label={`Role check for ${item.member.name}`}
          icon={<BadgeCheck aria-hidden className={icon} />}
          kind="Role check"
          context={
            <>
              Asked by{" "}
              {item.member.profileSlug ? (
                <Link href={`/people/${item.member.profileSlug}`} className="font-semibold text-ink hover:underline">
                  {item.member.name}
                </Link>
              ) : (
                <span className="font-semibold text-ink">{item.member.name}</span>
              )}
            </>
          }
          when={when}
          title={item.role}
          done={doneLine}
        >
          <Rows>
            <Row label="Checked against">{item.checkedAgainst}</Row>
            {item.evidenceUrl ? (
              <Row label="Evidence">
                <a href={item.evidenceUrl} rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold break-all text-accent hover:underline">
                  {item.evidenceUrl}
                  <ExternalLink aria-hidden className="h-3.5 w-3.5 shrink-0" />
                </a>
              </Row>
            ) : null}
          </Rows>
          <div className="mt-3">
            <span className="text-sm font-semibold text-muted">How it shows once confirmed</span>
            <div className="mt-2 flex gap-3 rounded-xl border border-line px-4 py-3">
              <Avatar name={item.member.name} size="sm" />
              <div>
                <span className="font-bold">
                  {item.member.name}
                  <TickMark tick={{ label: item.role, title: `Role checked by an editor: ${item.role}, against ${item.checkedAgainst}` }} />
                </span>
                <PersonLine p={{ ...item.member, tick: { label: item.role, title: "" }, headline: null }} />
              </div>
            </div>
          </div>
          <DecisionForm
            kind="role"
            id={item.id}
            note={{ label: "What would prove it, if you can't confirm", hint: `${item.member.name} reads it.` }}
            buttons={[
              { value: "confirm", label: "Confirm the role", solid: true },
              { value: "decline", label: "Can't confirm" },
            ]}
          />
        </Frame>
      );
  }
}

export function EmptyQueue({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 rounded-2xl border border-line bg-white px-5 py-4 text-[15px] text-body">
      <CircleAlert aria-hidden className="h-4 w-4 text-muted" />
      {children}
    </p>
  );
}

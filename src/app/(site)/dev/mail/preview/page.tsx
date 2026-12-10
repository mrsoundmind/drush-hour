// Development only: the three member emails, built for one member exactly as they would be sent (App-Email).
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { EmailFrame } from "@/components/email/email-frame";
import { Card, SampleTag, buttonSolid } from "@/components/ui";
import { formatShortDate, formatTime } from "@/lib/dates";
import { advisoryForEmail, buildMorningEmail, buildSecurityEmail, buildWeeklyEmail, latestAdvisoryFor, memberByEmail, visitedThisWeek, type BuiltEmail, type EmailKind } from "@/lib/email";
import { getViewer } from "@/lib/viewer";

export const metadata = { title: "Email previews", robots: { index: false } };

const KINDS: { kind: EmailKind; label: string; when: string }[] = [
  { kind: "morning", label: "Morning edition", when: "07:00 UTC daily, for members who chose it" },
  { kind: "weekly", label: "Weekly digest", when: "Saturdays at 08:00 UTC, only for members who did not visit that week" },
  { kind: "security", label: "Security alert", when: "As soon as an advisory for a followed project is posted" },
];

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function EmailPreviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const kind = (KINDS.find((k) => k.kind === one(params.kind))?.kind ?? "morning") as EmailKind;
  const viewer = await getViewer();
  const email = (one(params.user) ?? viewer?.email ?? "priya@example.com").trim().toLowerCase().slice(0, 200);
  const storyParam = Number(one(params.story));

  const userId = await memberByEmail(email);
  const [u] = userId
    ? await db.select({ name: schema.user.name, morning: schema.user.emailMorning, weekly: schema.user.emailWeekly, lastSeenAt: schema.user.lastSeenAt }).from(schema.user).where(eq(schema.user.id, userId))
    : [];

  let mail: BuiltEmail | null = null;
  let empty = "";
  const notes: string[] = [];
  if (userId && u) {
    if (kind === "morning") {
      mail = await buildMorningEmail(userId);
      empty = "Today's edition is not published yet, so there is nothing to send.";
      if (!u.morning) notes.push(`${u.name} has the morning edition switched off, so this would not be sent.`);
    } else if (kind === "weekly") {
      mail = await buildWeeklyEmail(userId);
      empty = "No articles were published this week, so there is no digest.";
      if (!u.weekly) notes.push(`${u.name} has the weekly digest switched off, so this would not be sent.`);
      if (visitedThisWeek(u.lastSeenAt))
        notes.push(`${u.name} visited on ${formatShortDate(u.lastSeenAt!)} at ${formatTime(u.lastSeenAt!)}, so this week's digest skips them.`);
    } else {
      const storyId = Number.isInteger(storyParam) && storyParam > 0 ? storyParam : await latestAdvisoryFor(userId);
      mail = storyId ? await buildSecurityEmail(userId, storyId) : null;
      empty = "No security advisory yet. One is created when a security article with a drupal.org SA- link is published and alertFollowers runs.";
      if (mail && storyId) {
        const a = await advisoryForEmail(storyId);
        const [f] = a ? await db.select({ s: schema.follow.subjectId }).from(schema.follow).where(and(eq(schema.follow.userId, userId), eq(schema.follow.subjectId, a.subjectId))) : [];
        if (a && !f) notes.push(`${u.name} does not follow ${a.followed}, so this alert would not be sent to them.`);
      }
    }
  }

  const info = KINDS.find((k) => k.kind === kind)!;
  const href = (k: EmailKind) => `/dev/mail/preview?kind=${k}&user=${encodeURIComponent(email)}`;

  return (
    <main className="min-h-screen min-w-0 flex-1 border-l border-line bg-gap px-6 py-10">
      <div className="mx-auto max-w-[720px] space-y-4">
        <Card className="px-6 py-6">
          <h1 className="text-2xl font-extrabold">Email previews</h1>
          <p className="mt-1 text-[15px] text-body">
            Development only. Each email is built for one member, as it would be sent. <Link href="/dev/mail" className="font-bold text-accent hover:underline">Back to the dev mailbox</Link>
          </p>
          <nav aria-label="Email kinds" className="mt-4 flex flex-wrap gap-2">
            {KINDS.map((k) => (
              <Link
                key={k.kind}
                href={href(k.kind)}
                aria-current={k.kind === kind ? "page" : undefined}
                className={
                  k.kind === kind
                    ? "rounded-full bg-accent px-4 py-2 text-sm font-bold text-white"
                    : "rounded-full border border-line-strong bg-white px-4 py-2 text-sm font-bold text-ink hover:bg-wash"
                }
              >
                {k.label}
              </Link>
            ))}
          </nav>
          <form action="/dev/mail/preview" className="mt-4 flex flex-wrap items-end gap-2">
            <input type="hidden" name="kind" value={kind} />
            <div className="min-w-[240px] flex-1">
              <label htmlFor="preview-user" className="text-sm font-bold text-ink">
                Member&apos;s email
              </label>
              <input
                id="preview-user"
                name="user"
                type="email"
                defaultValue={email}
                required
                className="mt-1 w-full rounded-xl border border-line-strong px-3 py-2 text-[15px] focus-visible:outline-2 focus-visible:outline-accent"
              />
            </div>
            <button type="submit" className={buttonSolid}>
              Show
            </button>
          </form>
          <p className="mt-2 text-sm text-muted">Seeded people: priya@example.com, leah@example.com, editor@example.com.</p>
        </Card>

        {!userId ? (
          <Card className="px-6 py-5">
            <p role="status" className="text-[15px] text-body">
              No member uses {email}. Try one of the seeded people.
            </p>
          </Card>
        ) : !mail ? (
          <Card className="px-6 py-5">
            <p className="text-sm font-bold text-muted">{info.label}</p>
            <p role="status" className="mt-1 text-[15px] text-body">
              {empty}
            </p>
          </Card>
        ) : (
          <>
            <Card className="px-6 py-5" label="Envelope">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-bold text-muted">
                  {info.label} · {info.when}
                </p>
                {mail.isSample ? (
                  <span className="ml-auto">
                    <SampleTag />
                  </span>
                ) : null}
              </div>
              <dl className="mt-3 grid grid-cols-[120px_1fr] gap-x-4 gap-y-2 text-[15px]">
                <dt className="text-muted">Subject</dt>
                <dd className="font-bold text-ink">{mail.subject}</dd>
                <dt className="text-muted">From</dt>
                <dd>{mail.from}</dd>
                <dt className="text-muted">To</dt>
                <dd>
                  {mail.to.name} &lt;{mail.to.email}&gt;
                </dd>
                <dt className="text-muted">When</dt>
                <dd>
                  {formatShortDate(mail.sendAt)}, {formatTime(mail.sendAt)} UTC
                </dd>
                <dt className="text-muted">Unsubscribe</dt>
                <dd>
                  <a href={mail.unsubscribeUrl} title="Sent in the email's header, so mail apps show a one-click unsubscribe" className="font-bold text-accent hover:underline">
                    Unsubscribe
                  </a>
                </dd>
                <dt className="text-muted">Inbox preview</dt>
                <dd className="text-body">{mail.preheader}</dd>
              </dl>
              {notes.length ? (
                <ul className="mt-3 space-y-1" aria-label="Why this would not be sent">
                  {notes.map((n) => (
                    <li key={n} className="rounded-xl border border-warn/40 bg-warn-soft px-3 py-2 text-sm text-ink">
                      {n}
                    </li>
                  ))}
                </ul>
              ) : null}
            </Card>

            <EmailFrame html={mail.html} title={`${info.label}: ${mail.subject}`} />

            <Card className="px-6 py-4">
              <details>
                <summary className="cursor-pointer text-sm font-bold text-ink">Plain text</summary>
                <pre className="mt-3 overflow-x-auto text-[13px] leading-relaxed whitespace-pre-wrap text-body">{mail.text}</pre>
              </details>
              <details className="mt-3 border-t border-line pt-3">
                <summary className="cursor-pointer text-sm font-bold text-ink">Headers</summary>
                <pre className="mt-3 overflow-x-auto text-[13px] leading-relaxed whitespace-pre-wrap text-body">
                  {Object.entries(mail.headers)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join("\n")}
                </pre>
              </details>
            </Card>
          </>
        )}
      </div>
    </main>
  );
}

// Your appeals (MO-03): each appeal, what it was about, and how it was decided. Members only.
import Link from "next/link";
import { Scale } from "lucide-react";
import { ModerationRail } from "@/components/report/moderation-rail";
import { SignInLink } from "@/components/report/sign-in-link";
import { Columns } from "@/components/shell";
import { Card, PageHeader } from "@/components/ui";
import { formatShortDate } from "@/lib/dates";
import { myAppeals } from "@/lib/moderation";
import { getViewer } from "@/lib/viewer";

export const metadata = { title: "Your appeals" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const STATUS = {
  open: { label: "Waiting for an editor", cls: "border-line-strong text-body" },
  upheld: { label: "Decision kept", cls: "border-line-strong text-ink" },
  overturned: { label: "Overturned", cls: "border-accent-line bg-accent-soft text-accent-deep" },
} as const;

export default async function AppealsPage({ searchParams }: Props) {
  const [viewer, sp] = await Promise.all([getViewer(), searchParams]);
  const sent = typeof sp.sent === "string" ? Number(sp.sent) : null;
  const list = viewer ? await myAppeals(viewer.id) : [];

  const main = (
    <>
      <PageHeader title="Your appeals" sub="Another editor looks again" />
      <div className="space-y-3 px-3 py-3">
        {!viewer ? (
          <Card className="px-6 py-5" label="Sign in">
            <p className="text-[15px] text-body">
              <SignInLink next="/appeals">Sign in to see your appeals</SignInLink>. Free, and no password.
            </p>
          </Card>
        ) : (
          <>
            {sent && list.some((a) => a.id === sent) ? (
              <p role="status" className="rounded-2xl border border-accent-line bg-accent-soft px-5 py-3 text-[15px] font-semibold text-accent-deep">
                Your appeal is sent. Another editor will look at it, and you will be told what they decide.
              </p>
            ) : null}
            <Card className="px-6 py-5" label="About appeals">
              <p className="text-[15px] leading-7 text-body">
                You can appeal once against a removal of your reply, question or answer, or against a role check that was not confirmed. The link to appeal is in the
                notice you got. Another editor, not the one who decided first where possible, decides and tells you why.
              </p>
            </Card>
            {list.length === 0 ? (
              <Card className="px-6 py-5" label="No appeals">
                <p className="text-[15px] text-body">You have not appealed anything.</p>
              </Card>
            ) : (
              list.map((a) => {
                const st = STATUS[a.status];
                return (
                  <article key={a.id} id={`appeal-${a.id}`} aria-label={`Appeal: ${a.item.what}`} className="scroll-mt-24 rounded-2xl border border-line bg-white px-6 py-5">
                    <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
                      <Scale aria-hidden className="h-4 w-4" />
                      <span>Sent {formatShortDate(a.createdAt)}</span>
                      <span className={`ml-auto rounded-full border px-2.5 py-0.5 text-xs font-bold ${st.cls}`}>{st.label}</span>
                    </div>
                    <h2 className="mt-2 text-lg leading-6 font-extrabold">
                      {a.item.href && a.status !== "upheld" ? (
                        <Link href={a.item.href} className="hover:underline">
                          {a.item.what}
                        </Link>
                      ) : (
                        a.item.what
                      )}
                    </h2>
                    {a.item.quote ? <p className="mt-2 border-l-2 border-line pl-3 text-[15px] whitespace-pre-line text-body">{a.item.quote}</p> : null}
                    <dl className="mt-3 divide-y divide-line rounded-xl border border-line px-4">
                      <div className="grid gap-1 py-2 sm:grid-cols-[170px_1fr]">
                        <dt className="text-sm font-semibold text-muted">First decision</dt>
                        <dd className="text-[15px]">{a.item.decision}</dd>
                      </div>
                      <div className="grid gap-1 py-2 sm:grid-cols-[170px_1fr]">
                        <dt className="text-sm font-semibold text-muted">Your appeal</dt>
                        <dd className="text-[15px] whitespace-pre-line">{a.text}</dd>
                      </div>
                      {a.status !== "open" ? (
                        <div className="grid gap-1 py-2 sm:grid-cols-[170px_1fr]">
                          <dt className="text-sm font-semibold text-muted">Decided{a.decidedAt ? ` ${formatShortDate(a.decidedAt)}` : ""}</dt>
                          <dd className="text-[15px]">
                            <strong>{a.status === "overturned" ? (a.item.ref.t === "role" ? "Overturned: your role is confirmed." : "Overturned: it is back up.") : "The decision stands."}</strong>{" "}
                            {a.decisionNote}
                          </dd>
                        </div>
                      ) : null}
                    </dl>
                  </article>
                );
              })
            )}
          </>
        )}
      </div>
    </>
  );
  return <Columns main={main} rail={<ModerationRail current="/appeals" />} railLabel="How moderation works" />;
}

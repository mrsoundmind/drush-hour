// Appeal a decision (MO-03). Every removal notice and declined role check links here with the item:
// /appeals/new?reply=812, ?ask=, ?answer=, ?role=. Members only, and only for their own items.
import Link from "next/link";
import { AppealForm } from "@/components/report/appeal-form";
import { ModerationRail } from "@/components/report/moderation-rail";
import { SignInLink } from "@/components/report/sign-in-link";
import { Columns } from "@/components/shell";
import { Card, PageHeader } from "@/components/ui";
import { formatShortDate } from "@/lib/dates";
import { type AppealRef, appealView } from "@/lib/moderation";
import { getViewer } from "@/lib/viewer";

export const metadata = { title: "Appeal a decision" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const KINDS = ["reply", "ask", "answer", "role"] as const;

function refFrom(sp: Record<string, string | string[] | undefined>): AppealRef | null {
  for (const t of KINDS) {
    const v = sp[t];
    const n = typeof v === "string" ? Number(v) : NaN;
    if (Number.isInteger(n) && n > 0 && n < 2 ** 31) return { t, id: n };
  }
  return null;
}

export default async function NewAppealPage({ searchParams }: Props) {
  const [viewer, sp] = await Promise.all([getViewer(), searchParams]);
  const ref = refFrom(sp);
  const here = ref ? `/appeals/new?${ref.t}=${ref.id}` : "/appeals/new";
  const view = viewer && ref ? await appealView(ref) : null;
  const mine = Boolean(view && viewer && view.ownerId === viewer.id);

  let body: React.ReactNode;
  if (!viewer) {
    body = (
      <p className="text-[15px] text-body">
        <SignInLink next={here}>Sign in to appeal</SignInLink>. Free, and no password.
      </p>
    );
  } else if (!ref || !view || !mine) {
    body = (
      <p className="text-[15px] text-body">
        There is nothing here you can appeal. Use the link in the notice about your removed post or role check, or see{" "}
        <Link href="/appeals" className="font-semibold text-accent hover:underline">
          your appeals
        </Link>
        .
      </p>
    );
  } else {
    body = (
      <>
        <h2 className="text-lg leading-6 font-extrabold">{view.href ? <Link href={view.href} className="hover:underline">{view.what}</Link> : view.what}</h2>
        {view.quote ? <p className="mt-2 border-l-2 border-line pl-3 text-[15px] whitespace-pre-line text-body">{view.quote}</p> : null}
        <p className="mt-3 text-[15px] text-body">
          <strong className="text-ink">The decision{view.decidedAt ? `, ${formatShortDate(view.decidedAt)}` : ""}:</strong> {view.decision}
        </p>
        {view.appealable ? (
          <AppealForm t={ref.t} id={ref.id} />
        ) : (
          <p className="mt-4 rounded-xl bg-wash px-4 py-3 text-[15px] text-body">
            {ref.t === "role" ? "This role check is not declined" : "This is not removed"}, so there is nothing to appeal.{" "}
            <Link href="/appeals" className="font-semibold text-accent hover:underline">
              Your appeals
            </Link>
          </p>
        )}
      </>
    );
  }

  const main = (
    <>
      <PageHeader title="Appeal a decision" sub="Another editor looks again" />
      <div className="space-y-3 px-3 py-3">
        <Card className="px-6 py-6" label="Appeal a decision">
          {body}
        </Card>
        <p className="px-2 text-sm text-muted">
          You can appeal each decision once. It is read against the{" "}
          <Link href="/community-rules" className="font-semibold text-accent hover:underline">
            community rules
          </Link>
          . If it is overturned, your post goes back up at once.
        </p>
      </div>
    </>
  );
  return <Columns main={main} rail={<ModerationRail current="/appeals" />} railLabel="How moderation works" />;
}

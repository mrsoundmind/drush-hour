// Report a problem (MO-01): anything on Drush Hour, or anywhere else, by its link, including illegal content.
// Members only: signed out, one line to sign in. The Report button on each post goes to the
// same Desk queue.
import { ModerationRail } from "@/components/report/moderation-rail";
import { ReportPageForm } from "@/components/report/report-page-form";
import { SignInLink } from "@/components/report/sign-in-link";
import { Columns } from "@/components/shell";
import { Card, PageHeader } from "@/components/ui";
import { getViewer } from "@/lib/viewer";

export const metadata = { title: "Report a problem" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ReportPage({ searchParams }: Props) {
  const [viewer, sp] = await Promise.all([getViewer(), searchParams]);
  const raw = typeof sp.url === "string" ? sp.url.slice(0, 2000) : "";
  const here = raw ? `/report?url=${encodeURIComponent(raw)}` : "/report";
  const main = (
    <>
      <PageHeader title="Report a problem" sub="An editor reads every report" />
      <div className="space-y-3 px-3 py-3">
        <Card className="px-6 py-6" label="Report a problem">
          <p className="text-[15.5px] leading-7 text-body">
            Use this for anything that breaks the community rules, for illegal content, or for a problem on a page that has no Report button. To report a reply, question or
            answer, you can also use the Report button next to it.
          </p>
          {viewer ? (
            <ReportPageForm url={raw} />
          ) : (
            <p className="mt-4 rounded-xl bg-wash px-4 py-3 text-[15px] text-body">
              <SignInLink next={here}>Sign in to report</SignInLink>. Free, and no password: we email you a link.
            </p>
          )}
          <p className="mt-5 border-t border-line pt-4 text-sm text-muted">
            The person who posted it will not see who reported it. If what you report is illegal, we take it down as soon as an editor confirms it, and report it where the
            law requires it.
          </p>
        </Card>
      </div>
    </>
  );
  return <Columns main={main} rail={<ModerationRail current="/report" />} railLabel="How moderation works" />;
}

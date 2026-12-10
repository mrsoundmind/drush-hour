// Settings: the page a "Confirm your new sign-in email" link opens. It changes nothing until the member presses
// the button, signed in as the account that asked, so a mail scanner opening the link does no harm.
import Link from "next/link";
import { ConfirmEmailForm } from "@/components/settings/account-forms";
import { Columns } from "@/components/shell";
import { Card, PageHeader } from "@/components/ui";
import { EMAIL_CHANGE_PROBLEM, checkEmailChange } from "@/lib/account";
import { requireViewer } from "@/lib/viewer";

export const metadata = { title: "Confirm your new email", robots: { index: false, follow: false } };

export default async function ConfirmEmailPage({ searchParams }: PageProps<"/settings/email">) {
  const sp = await searchParams;
  const token = typeof sp.t === "string" ? sp.t : "";
  const viewer = await requireViewer(`/settings/email?t=${encodeURIComponent(token)}`);
  const check = await checkEmailChange(token, viewer.id);

  const main = (
    <>
      <PageHeader title="Confirm your new email" sub="Settings, Account" />
      <div className="px-3 py-3">
        <Card className="px-5 py-5" label="New sign-in email">
          {check.ok ? (
            <>
              <h2 className="text-lg font-extrabold">Sign in with {check.to} from now on?</h2>
              <p className="mt-2 text-[15px] text-body">
                You sign in with {viewer.email} now. After this, sign-in links go to {check.to}, and links already sent to {viewer.email} stop working.
                We also tell {viewer.email} that it changed.
              </p>
              <ConfirmEmailForm token={token} to={check.to} />
            </>
          ) : (
            <>
              <h2 className="text-lg font-extrabold">This link cannot change your email</h2>
              <p role="alert" className="mt-2 text-[15px] text-body">
                {EMAIL_CHANGE_PROBLEM[check.why]}
              </p>
            </>
          )}
          <p className="mt-4">
            <Link href="/settings#account" className="text-sm font-bold text-accent-deep hover:underline">
              Back to Settings
            </Link>
          </p>
        </Card>
      </div>
    </>
  );
  return <Columns main={main} rail={null} railLabel="About this page" />;
}

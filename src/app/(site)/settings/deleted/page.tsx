// Where "Delete my account" lands (AC-04). Signed out by then; nothing here saves anything.
import { Columns } from "@/components/shell";
import { ButtonLink, Card, PageHeader } from "@/components/ui";

export const metadata = { title: "Account deleted", robots: { index: false, follow: false } };

export default function AccountDeletedPage() {
  const main = (
    <>
      <PageHeader title="Your account is deleted" />
      <div className="px-3 py-3">
        <Card className="px-5 py-5" label="Account deleted">
          <p role="status" className="text-[17px] font-bold text-ink">
            Your Drush Hour account and everything personal in it are gone, and you are signed out on every browser.
          </p>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[15px] text-body">
            <li>Your published replies, answers and questions stay in their threads, shown as &ldquo;Former member&rdquo;.</li>
            <li>No more emails come from us, apart from any already on their way.</li>
            <li>You can read Drush Hour without an account, and join again at any time with a new account.</li>
          </ul>
          <div className="mt-4 flex flex-wrap gap-3">
            <ButtonLink href="/" variant="solid">
              Go to Today
            </ButtonLink>
          </div>
          <p className="mt-4 text-sm text-muted">Something not right? Tell us at [support address].</p>
        </Card>
      </div>
    </>
  );
  return <Columns main={main} rail={null} railLabel="About this page" />;
}

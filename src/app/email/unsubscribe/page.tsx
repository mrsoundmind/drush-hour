// Unsubscribe (App-Email): opened from the link at the foot of an email. Turns off that one email without signing
// in. Opening the page changes nothing (mail scanners open links); the button does it. Mail apps' own one-click
// unsubscribe posts to ./one-click instead (RFC 8058).
import Link from "next/link";
import { UnsubscribeForm } from "@/components/email/unsubscribe-form";
import { Card } from "@/components/ui";
import { describeChoice, verifyUnsubscribeToken } from "@/lib/email";

export const metadata = { title: "Unsubscribe", robots: { index: false, follow: false } };

// "priya@example.com" shows as "p•••@example.com", so a forwarded link does not show the whole address.
function mask(email: string) {
  const [local, domain] = email.split("@");
  return domain ? `${local.slice(0, 1)}•••@${domain}` : "•••";
}

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const raw = Array.isArray(sp.t) ? sp.t[0] : sp.t;
  const token = verifyUnsubscribeToken(raw);
  const info = token ? await describeChoice(token.userId, token.choice) : null;

  return (
    <main className="min-h-screen bg-gap px-6 py-14">
      <p className="mx-auto mb-4 max-w-[520px] text-[22px] font-extrabold tracking-tight">
        <Link href="/" className="text-accent hover:underline">
          Drush Hour
        </Link>
      </p>
      <Card className="mx-auto max-w-[520px] px-8 py-8">
        {!token ? (
          <>
            <h1 className="text-[26px] font-extrabold tracking-tight">This link does not work</h1>
            <p className="mt-2 text-[15px] text-body">It may have been copied only in part. Try the link in the email again, or change every email choice in Settings.</p>
          </>
        ) : !info ? (
          <>
            <h1 className="text-[26px] font-extrabold tracking-tight">Nothing to turn off</h1>
            <p className="mt-2 text-[15px] text-body">The account or the project this link was for no longer exists.</p>
          </>
        ) : !info.on ? (
          <>
            <h1 className="text-[26px] font-extrabold tracking-tight">{info.already}</h1>
            <p className="mt-2 text-[15px] text-body">
              {mask(info.email)} does not get {info.what}. Nothing has changed.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-[26px] font-extrabold tracking-tight">Stop {info.what}?</h1>
            <p className="mt-2 text-[15px] text-body">
              This turns off {info.what} for {mask(info.email)}. Every other email stays as it is, and you do not need to sign in.
            </p>
            {info.note ? <p className="mt-2 text-[15px] text-body">{info.note}</p> : null}
            <UnsubscribeForm token={raw!} button={info.button} />
          </>
        )}
        <p className="mt-6 border-t border-line pt-4 text-sm text-muted">
          To change every email at once, open{" "}
          <Link href="/settings" className="font-bold text-accent hover:underline">
            Email settings
          </Link>{" "}
          (you will be asked to sign in).
        </p>
      </Card>
    </main>
  );
}

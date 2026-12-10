// Admin sign-in (Admin-SignIn board): staff only, separate from the member sign-in.
import { redirect } from "next/navigation";
import { AdminBar } from "@/components/admin/frame";
import { CodeForm, PasswordForm } from "@/components/admin/sign-in-forms";
import { TestEditorLogin } from "@/components/admin/test-editor-login";
import { Card } from "@/components/ui";
import { getAdmin, IDLE_MINUTES, readStep } from "@/lib/admin/session";
import { testEditorEnabled } from "@/lib/admin/test-editor";

export const metadata = { title: "Sign in" };

function safeNext(v: unknown) {
  return typeof v === "string" && v.startsWith("/admin") && !v.startsWith("//") ? v : "/admin";
}

export default async function AdminSignInPage({ searchParams }: PageProps<"/admin/sign-in">) {
  const [admin, sp, stepUser] = await Promise.all([getAdmin(), searchParams, readStep()]);
  const next = safeNext(sp.next);
  if (admin) redirect(next);
  const onCode = sp.step === "code" && Boolean(stepUser);

  return (
    <>
      <AdminBar />
      <main className="px-6 py-14">
        <Card className="mx-auto max-w-[460px] px-8 py-8">
          {sp.out ? <p className="mb-4 rounded-xl bg-wash px-4 py-3 text-[15px] text-body">You are signed out of Admin. Drush Hour is unchanged.</p> : null}
          <h1 className="text-[26px] font-extrabold tracking-tight">{onCode ? "Enter your code" : "Sign in to Admin"}</h1>
          <p className="mt-2 text-[15px] text-body">
            {onCode ? "Step 2 of 2: the 6-digit code from your authenticator app." : "Step 1 of 2: your staff email and password."}
          </p>
          <div className="mt-6">{onCode ? <CodeForm next={next} /> : <PasswordForm next={next} />}</div>
          {onCode ? (
            <p className="mt-5 text-sm text-muted">Lost your authenticator? Ask another admin to reset it. We never send codes by text message.</p>
          ) : (
            <p className="mt-5 text-sm text-muted">
              Staff accounts are made by an admin. Your member account does not work here, and this one does not work on Drush Hour. The session ends
              after {IDLE_MINUTES} minutes without activity.
            </p>
          )}
          <p className="mt-3 text-sm text-muted">[Passkey sign-in comes later: it needs one more package installed.]</p>
        </Card>
        {testEditorEnabled() ? <TestEditorLogin next={next} /> : null}
      </main>
    </>
  );
}

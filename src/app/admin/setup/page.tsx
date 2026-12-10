// First Admin sign-in from an invite link (npm run admin:invite): a password and an authenticator.
import { and, eq, gt, isNull } from "drizzle-orm";
import { io } from "next/cache";
import { AdminBar } from "@/components/admin/frame";
import { SetupForm } from "@/components/admin/sign-in-forms";
import { Card } from "@/components/ui";
import { db, schema } from "@/db";
import { groupedKey, otpauthUri, sha256 } from "@/lib/admin/crypto";

export const metadata = { title: "Set up your sign-in" };

export default async function AdminSetupPage({ searchParams }: PageProps<"/admin/setup">) {
  await io();
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token : "";
  const [invite] = token
    ? await db
        .select({ secret: schema.adminInvite.totpSecret, email: schema.user.email })
        .from(schema.adminInvite)
        .innerJoin(schema.user, eq(schema.user.id, schema.adminInvite.userId))
        .where(and(eq(schema.adminInvite.id, sha256(token)), isNull(schema.adminInvite.usedAt), gt(schema.adminInvite.expiresAt, new Date())))
    : [];

  return (
    <>
      <AdminBar />
      <main className="px-6 py-14">
        <Card className="mx-auto max-w-[520px] px-8 py-8">
          {!invite ? (
            <>
              <h1 className="text-[26px] font-extrabold tracking-tight">This link does not work</h1>
              <p className="mt-2 text-[15px] text-body">It has expired or was used already. Ask another admin for a new one.</p>
            </>
          ) : (
            <>
              <h1 className="text-[26px] font-extrabold tracking-tight">Set up your Admin sign-in</h1>
              <p className="mt-2 text-[15px] text-body">For {invite.email}. You will sign in with a password and a code from an authenticator app.</p>
              <ol className="mt-5 list-decimal space-y-2 pl-5 text-[15px] text-body">
                <li>Open your authenticator app and add an account by typing a key.</li>
                <li>
                  Type this key:
                  <span className="mt-1 block rounded-xl bg-wash px-3 py-2 font-mono text-base tracking-wider text-ink select-all">{groupedKey(invite.secret)}</span>
                  <a href={otpauthUri(invite.secret, invite.email)} className="mt-1 inline-block text-sm font-bold text-accent hover:underline">
                    Or open it in an authenticator app on this device
                  </a>
                </li>
                <li>Choose a password and enter the code the app shows.</li>
              </ol>
              <div className="mt-6">
                <SetupForm token={token} />
              </div>
            </>
          )}
        </Card>
      </main>
    </>
  );
}

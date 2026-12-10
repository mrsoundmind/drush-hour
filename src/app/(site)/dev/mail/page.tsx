// Development only: sign-in links and other mail that would have been emailed.
import { desc } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { Card } from "@/components/ui";
import { formatShortDate, formatTime } from "@/lib/dates";

export const metadata = { title: "Dev mailbox", robots: { index: false } };

export default async function DevMailPage() {
  if (process.env.NODE_ENV === "production") notFound();
  const mail = await db.select().from(schema.devOutbox).orderBy(desc(schema.devOutbox.id)).limit(20);
  return (
    <main className="min-h-screen min-w-0 flex-1 border-l border-line bg-gap px-6 py-10">
      <Card className="mx-auto max-w-[640px] px-6 py-6">
        <h1 className="text-2xl font-extrabold">Dev mailbox</h1>
        <p className="mt-1 text-[15px] text-body">Development only. Sign-in links and other mail land here instead of being emailed.</p>
        <a href="/dev/mail/preview" className="mt-2 inline-block font-bold text-accent hover:underline">
          Preview the member emails
        </a>
        <ul className="mt-4 divide-y divide-line">
          {mail.map((m) => (
            <li key={m.id} className="py-3">
              <p className="text-sm text-muted">
                To {m.to} · {formatShortDate(m.createdAt)}, {formatTime(m.createdAt)}
              </p>
              {/* Only sign-in links say "Sign in as"; alerts, digests and Admin notices show their subject. */}
              <a href={m.url} className="font-bold text-accent hover:underline">
                {m.url.includes("/api/auth/") ? `Sign in as ${m.to}` : m.subject}
              </a>
            </li>
          ))}
          {mail.length === 0 ? <li className="py-3 text-body">Nothing yet. Ask for a link on the sign-in page.</li> : null}
        </ul>
        <p className="mt-4 text-sm text-muted">
          Seeded people: editor@example.com (editor), priya@example.com (member with follows), leah@example.com (member, no follows yet).
        </p>
      </Card>
    </main>
  );
}

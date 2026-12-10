// Sign-in (AC-01; canvas board S3, approved 9 Dec 2026): email link or GitHub, and on this computer only, the two test
// accounts. No member menu here: the logo sits top left, and rows of real headlines and topics drift behind the card.
// drupal.org linking waits on the Drupal Association.
import { and, desc, eq, isNotNull, lte, ne } from "drizzle-orm";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DemoLogins } from "@/components/demo-logins";
import { SignInForm } from "@/components/sign-in-form";
import { db, schema } from "@/db";
import { githubEnabled } from "@/lib/auth";
import { demoLoginsEnabled } from "@/lib/demo-logins";
import { getViewer } from "@/lib/viewer";

export const metadata = { title: "Sign in" };
// The page reads the session (getViewer) before it renders, so a navigation here ("Switch demo account" in the
// gear menu) waits for it on the current page, as Welcome does, instead of Next.js warning about uncached data.
export const instant = false;

// Only same-site paths, so the link in an email can never send someone elsewhere.
function safeNext(v: unknown) {
  return typeof v === "string" && v.startsWith("/") && !v.startsWith("//")
    ? v
    : "/";
}

const ROWS = [
  ["l", 110, 0],
  ["r", 140, 17],
  ["l", 125, 34],
  ["r", 150, 51],
  ["l", 118, 68],
  ["r", 135, 85],
  ["l", 128, 102],
  ["r", 110, 9],
  ["l", 140, 136],
  ["r", 125, 28],
] as const;

// The drifting rows: the latest real published articles (kind and headline) and the topics, as on the board.
async function backdrop() {
  const [articles, topics] = await Promise.all([
    db
      .select({ title: schema.story.title, kind: schema.story.kind })
      .from(schema.story)
      .where(
        and(
          eq(schema.story.status, "published"),
          eq(schema.story.isSample, false),
          isNotNull(schema.story.publishedAt),
          lte(schema.story.publishedAt, new Date()),
        ),
      )
      .orderBy(desc(schema.story.publishedAt))
      .limit(8),
    db
      .select({ name: schema.subject.name })
      .from(schema.subject)
      .where(
        and(eq(schema.subject.kind, "topic"), ne(schema.subject.name, "Other")),
      )
      .orderBy(schema.subject.name),
  ]);
  if (!articles.length && !topics.length) return [];
  return ROWS.map(([dir, seconds, delay], r) => {
    const items: ({ kind: string; title: string } | { topic: string })[] = [];
    for (let g = 0; g < 4; g++) {
      if (articles.length) items.push(articles[(r * 2 + g) % articles.length]);
      if (topics.length) {
        items.push({ topic: topics[(r * 3 + g * 2) % topics.length].name });
        items.push({ topic: topics[(r * 3 + g * 2 + 1) % topics.length].name });
      }
    }
    return { dir, seconds, delay, items };
  });
}

export default async function SignInPage({
  searchParams,
}: PageProps<"/sign-in">) {
  const [viewer, sp] = await Promise.all([getViewer(), searchParams]);
  const next = safeNext(sp.next);
  const demo = demoLoginsEnabled();
  // "Switch demo account" in the gear menu comes here while signed in.
  const switching = sp.switch === "1" && demo;
  if (viewer && !switching) redirect(next);
  const rows = await backdrop();
  const fade =
    "linear-gradient(90deg, transparent, #000 12%, #000 88%, transparent)";

  return (
    <main className="relative min-h-screen overflow-hidden bg-gap px-6 pt-24 pb-16">
      {rows.length ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-[92px] bottom-0 z-0 flex flex-col justify-evenly overflow-hidden opacity-[0.42]"
          style={{ maskImage: fade, WebkitMaskImage: fade }}
        >
          {rows.map((row, r) => (
            <div
              key={r}
              className="dh-row flex w-max gap-3.5 pr-3.5"
              style={{
                animation: `dh-drift-${row.dir} ${row.seconds}s linear infinite`,
                animationDelay: `-${row.delay}s`,
              }}
            >
              {/* Twice over, so the row loops without a seam. */}
              {[...row.items, ...row.items].map((it, i) =>
                "topic" in it ? (
                  <span
                    key={i}
                    className="flex-none rounded-full bg-accent/[0.08] px-4 py-[9px] text-[15px] font-bold whitespace-nowrap text-accent"
                  >
                    {it.topic}
                  </span>
                ) : (
                  <span
                    key={i}
                    className="inline-flex flex-none items-center gap-2 rounded-full border border-line bg-white px-4 py-[9px] text-[15px] whitespace-nowrap text-muted"
                  >
                    <strong className="text-xs tracking-[0.06em] text-indigo-500 uppercase">
                      {it.kind}
                    </strong>
                    {it.title}
                  </span>
                ),
              )}
            </div>
          ))}
        </div>
      ) : null}
      <Link
        href="/"
        aria-label="Drush Hour, Today"
        className="absolute top-5 left-6 z-[2] flex min-h-[52px] items-center rounded-2xl border border-line bg-white px-4"
      >
        <Image src="/wordmark.svg" alt="" width={170} height={32} priority />
      </Link>
      <div className="relative z-[1] mx-auto flex max-w-[440px] flex-col rounded-[20px] border border-line bg-white p-8">
        {sp.demo === "failed" ? (
          <p
            role="alert"
            className="mb-4 rounded-xl bg-warn-soft px-3 py-2 text-sm font-semibold text-warn"
          >
            That test sign-in did not go through. Try again.
          </p>
        ) : null}
        <h1 className="text-[26px] font-extrabold tracking-tight">
          {switching ? "Switch demo account" : "Sign in to Drush Hour"}
        </h1>
        <p className="mt-2 text-[15px] leading-normal text-slate-700">
          Follow what you work on, and search every article. No password to
          remember.
        </p>
        <div className="mt-6">
          <SignInForm
            next={next}
            github={githubEnabled}
            devMail={process.env.NODE_ENV !== "production"}
          />
        </div>
        {demo ? <DemoLogins next={next} /> : null}
      </div>
    </main>
  );
}

// Settings (AC-01, AC-04, DS-03): the member's account, profile, email choices, follows, feeds, their data and
// signing out. Reached from the gear on the name card. Account and data actions stay here (decision 7); the profile
// links back. Signed out, it sends the visitor to sign in first, so no form here is ever shown to a visitor.
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { Download, Rss } from "lucide-react";
import { EmailSwitch } from "@/components/notifications/email-switch";
import { EditProfileForm } from "@/components/profile/edit-profile-form";
import { EmailForm, NameForm } from "@/components/settings/account-forms";
import { DeleteAccount } from "@/components/settings/delete-account";
import { FeedLink } from "@/components/settings/feed-link";
import { Columns } from "@/components/shell";
import { SignOutButtons } from "@/components/sign-out-buttons";
import { ButtonLink, Card, PageHeader, buttonOutline } from "@/components/ui";
import { db, schema } from "@/db";
import { getAccountSettings } from "@/lib/account";
import { formatLongDate, utcDate } from "@/lib/dates";
import { feedTokenFor, followsFeedUrl, subjectFeedPath } from "@/lib/feeds";
import { confirmedRoles, ensureProfile } from "@/lib/profiles";
import { requireViewer } from "@/lib/viewer";

export const metadata = { title: "Settings", robots: { index: false, follow: false } };

const KIND_LABEL: Record<string, string> = { module: "Project", version: "Drupal version", topic: "Topic", company: "Company", person: "Person", event: "Event" };

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const viewer = await requireViewer("/settings");
  const sp = await searchParams;
  const [settings, profile, [prefs], ticks, feed, followed] = await Promise.all([
    getAccountSettings(viewer.id),
    ensureProfile(viewer.id),
    db
      .select({
        headline: schema.user.headline,
        bio: schema.user.bio,
        emailMorning: schema.user.emailMorning,
        emailWeekly: schema.user.emailWeekly,
        emailReplies: schema.user.emailReplies,
      })
      .from(schema.user)
      .where(eq(schema.user.id, viewer.id))
      .limit(1),
    confirmedRoles([viewer.id]),
    feedTokenFor(viewer.id),
    db
      .select({ name: schema.subject.name, slug: schema.subject.slug, kind: schema.subject.kind })
      .from(schema.follow)
      .innerJoin(schema.subject, eq(schema.subject.id, schema.follow.subjectId))
      .where(eq(schema.follow.userId, viewer.id))
      .orderBy(asc(schema.subject.name)),
  ]);
  const others = Math.max(0, settings.activeSessions - 1);
  const emailChanged = sp.email === "changed";

  const rows: [string, string][] = [
    ["Name", viewer.name],
    ["Email", viewer.email],
    ["Signs in with", settings.github ? "Email link or GitHub" : "Email link"],
    ["Role", viewer.role === "editor" ? "Editor" : "Member"],
    ["Member since", formatLongDate(utcDate(settings.memberSince))],
  ];

  const main = (
    <>
      <PageHeader title="Settings" sub="Your account on Drush Hour." />
      <div className="space-y-3 px-3 py-3">
        <Card className="px-5 py-5" label="Account">
          <h2 id="account" className="scroll-mt-24 text-lg font-extrabold">
            Account
          </h2>
          {emailChanged ? (
            <p role="status" className="mt-2 rounded-xl bg-accent-soft px-3 py-2 text-[15px] font-semibold text-accent-deep">
              Your sign-in email is now {viewer.email}. Sign-in links go there from now on.
            </p>
          ) : null}
          <dl className="mt-2 divide-y divide-line">
            {rows.map(([term, value]) => (
              <div key={term} className="flex gap-4 py-2.5 text-[15px]">
                <dt className="w-36 shrink-0 text-muted">{term}</dt>
                <dd className="min-w-0 break-words font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 grid gap-5 border-t border-line pt-4 sm:grid-cols-2">
            <NameForm name={viewer.name} />
            <EmailForm email={viewer.email} />
          </div>
        </Card>

        <Card className="scroll-mt-24 px-5 py-5" label="Edit profile">
          <div id="profile" className="scroll-mt-24 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold">Edit profile</h2>
            <Link href={`/people/${profile.slug}`} className="text-sm font-bold text-accent-deep hover:underline">
              See your profile
            </Link>
          </div>
          <EditProfileForm headline={prefs?.headline ?? ""} bio={prefs?.bio ?? ""} tickRole={ticks.get(viewer.id)?.role ?? null} />
        </Card>

        <Card className="px-5 py-5" label="Email">
          <h2 id="email" className="scroll-mt-24 text-lg font-extrabold">
            Email
          </h2>
          <p className="mt-1 text-[15px] text-body">Every email is off until you turn it on, except security alerts.</p>
          <div className="mt-1 divide-y divide-line">
            <div className="flex items-center justify-between gap-4 py-3">
              <span>
                <span className="block text-[15px] font-bold">Security alerts</span>
                <span className="block text-sm text-muted">For projects you follow. Always on, here and by email.</span>
              </span>
              <span className="shrink-0 text-sm font-bold text-muted">Always on</span>
            </div>
            <EmailSwitch name="emailMorning" label="Morning edition" hint="Every day at 07:00 UTC" on={prefs?.emailMorning ?? false} />
            <EmailSwitch name="emailWeekly" label="Weekly digest" hint="Only if you missed a week" on={prefs?.emailWeekly ?? false} />
            <EmailSwitch name="emailReplies" label="Replies by email" hint="When someone replies to you or answers your question" on={prefs?.emailReplies ?? false} />
          </div>
        </Card>

        <Card className="px-5 py-5" label="Follows">
          <h2 className="text-lg font-extrabold">Follows</h2>
          <p className="mt-2 text-[15px] text-body">
            {settings.follows
              ? `You follow ${settings.follows} ${settings.follows === 1 ? "topic, person or project" : "topics, people and projects"}. They decide what comes first on Today.`
              : "You do not follow anything yet. Follows decide what comes first on Today."}
          </p>
          <div className="mt-3">
            <ButtonLink href="/follows">Edit follows</ButtonLink>
          </div>
        </Card>

        <Card className="px-5 py-5" label="Your RSS feed">
          <h2 id="feeds" className="scroll-mt-24 text-lg font-extrabold">
            Your RSS feed
          </h2>
          <p className="mt-1 text-[15px] text-body">
            Read the articles about what you follow in any feed reader.{" "}
            {settings.follows ? "It changes as your follows change." : "Follow topics or projects first, or the feed stays empty."}
          </p>
          <FeedLink url={feed ? followsFeedUrl(feed.token) : null} />
          <details className="mt-4 border-t border-line pt-3">
            <summary className="cursor-pointer text-[15px] font-bold text-ink">Public feeds</summary>
            <ul className="mt-2 space-y-1.5 text-[15px]">
              <li>
                <a href="/rss.xml" className="inline-flex items-center gap-1.5 font-bold text-accent-deep hover:underline">
                  <Rss aria-hidden className="h-4 w-4" />
                  Every article (RSS)
                </a>
              </li>
              <li>
                <a href="/feed.json" className="inline-flex items-center gap-1.5 font-bold text-accent-deep hover:underline">
                  <Rss aria-hidden className="h-4 w-4" />
                  Every article (JSON Feed)
                </a>
              </li>
              {followed.map((f) => (
                <li key={f.slug}>
                  <a href={subjectFeedPath(f.slug)} className="inline-flex items-center gap-1.5 font-bold text-accent-deep hover:underline">
                    <Rss aria-hidden className="h-4 w-4" />
                    {f.name}
                  </a>{" "}
                  <span className="text-sm text-muted">{KIND_LABEL[f.kind] ?? "Subject"}</span>
                </li>
              ))}
            </ul>
          </details>
        </Card>

        <Card className="px-5 py-5" label="Your data">
          <h2 id="data" className="scroll-mt-24 text-lg font-extrabold">
            Your data
          </h2>
          <p className="mt-1 text-[15px] text-body">
            One file with everything Drush Hour holds about you: your account, profile, follows, replies, answers, questions, tags, Standing receipts,
            thank-you notes, bids, notifications, email choices and searches.
          </p>
          <div className="mt-3">
            <a href="/settings/data" download className={buttonOutline}>
              <Download aria-hidden className="h-4 w-4" />
              Download your data
            </a>
          </div>
          <div id="delete" className="mt-5 scroll-mt-24 border-t border-line pt-4">
            <h3 className="text-[15px] font-extrabold">Delete your account</h3>
            <p className="mt-1 mb-3 text-[15px] text-body">Deletes your account and everything personal. Your published replies and answers stay, as &ldquo;Former member&rdquo;.</p>
            <DeleteAccount email={viewer.email} isEditor={viewer.role === "editor"} />
          </div>
        </Card>

        <Card className="px-5 py-5" label="Sign out">
          <h2 className="text-lg font-extrabold">Sign out</h2>
          <p className="mt-2 text-[15px] text-body">
            {others > 0
              ? `You are signed in on this browser and ${others} other ${others === 1 ? "browser" : "browsers"}.`
              : "You are signed in on this browser only."}{" "}
            Signing out keeps your follows and searches; sign in again with an email link.
          </p>
          <div className="mt-4">
            <SignOutButtons otherSessions={others} />
          </div>
        </Card>
      </div>
    </>
  );

  const rail = (
    <Card className="px-5 py-5" label="Help">
      <h2 className="text-lg font-extrabold">Help</h2>
      <ul className="mt-2 space-y-2 text-[15px]">
        <li>
          <Link href="/?tour=1" className="font-bold text-accent-deep hover:underline">
            Take the tour again
          </Link>
          <span className="block text-sm text-muted">The walk around Today, from the first step.</span>
        </li>
        <li>
          <Link href="/notifications" className="font-bold text-accent-deep hover:underline">
            Notifications
          </Link>
          <span className="block text-sm text-muted">The same email switches are there too.</span>
        </li>
        <li>
          <a href="#data" className="font-bold text-accent-deep hover:underline">
            Download or delete your data
          </a>
          <span className="block text-sm text-muted">Under UK GDPR you can have a copy, or have it deleted, at any time.</span>
        </li>
      </ul>
    </Card>
  );

  return <Columns main={main} rail={rail} railLabel="About settings" />;
}

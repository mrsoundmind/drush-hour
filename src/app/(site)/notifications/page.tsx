// Notifications (App-Notifications): what happened to your work, your follows and your safety, from the last
// 7 days, with security alerts first. Reading the page marks what it shows as read.
import Link from "next/link";
import { and, desc, eq, gte, isNull, or, sql } from "drizzle-orm";
import { ShieldAlert } from "lucide-react";
import { HeaderSearch } from "@/components/asks/header-search";
import { EmailSwitch } from "@/components/notifications/email-switch";
import { NotificationsView, type NotificationRow } from "@/components/notifications/notifications-view";
import { Columns } from "@/components/shell";
import { Card } from "@/components/ui";
import { db, schema } from "@/db";
import { ensureProfile, isSampleUser } from "@/lib/profiles";
import { ensureLastMonthRecap, recordTagReceipts } from "@/lib/standing";
import { requireViewer } from "@/lib/viewer";

export const metadata = { title: "Notifications" };

const { notification, user, follow, subject } = schema;

const when = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

// The last seven days, counted from this request.
function daysAgo(days: number) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

export default async function NotificationsPage() {
  const viewer = await requireViewer("/notifications");
  // Standing that arrived since the last look: tag receipts, and last month's recap.
  await recordTagReceipts({ userId: viewer.id });
  await ensureLastMonthRecap(viewer.id);

  const since = daysAgo(7);
  const [rows, [prefs], [projects], profile] = await Promise.all([
    db
      .select()
      .from(notification)
      .where(and(eq(notification.userId, viewer.id), or(gte(notification.createdAt, since), isNull(notification.readAt))))
      // Unread security alerts first, then newest first.
      .orderBy(sql`(${notification.readAt} is null and ${notification.kind} = 'security') desc`, desc(notification.createdAt))
      .limit(150),
    db.select({ weekly: user.emailWeekly, replies: user.emailReplies }).from(user).where(eq(user.id, viewer.id)).limit(1),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(follow)
      .innerJoin(subject, eq(subject.id, follow.subjectId))
      .where(and(eq(follow.userId, viewer.id), eq(subject.kind, "module"))),
    ensureProfile(viewer.id),
  ]);

  const list: NotificationRow[] = rows.map((n) => ({
    id: n.id,
    kind: n.kind,
    title: n.title,
    body: n.body,
    href: n.href,
    data: n.data ?? null,
    unread: n.readAt === null,
    time: `${when.format(n.createdAt)} UTC`,
    dateTime: n.createdAt.toISOString(),
  }));
  const count = projects?.n ?? 0;

  const main = <NotificationsView rows={list} sample={isSampleUser(viewer.id)} profileHref={`/people/${profile.slug}`} />;

  const rail = (
    <>
      <HeaderSearch signedIn />
      <Card className="px-5 py-5" label="What reaches you">
        <h2 className="text-lg font-extrabold">What reaches you</h2>
        <div className="mt-2 divide-y divide-line">
          <div className="flex items-start gap-3 py-3">
            <ShieldAlert aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-warn" />
            <span>
              <span className="block text-[15px] font-bold">Security alerts, always on</span>
              <span className="block text-sm text-muted">
                Here and by email, for the {count} {count === 1 ? "project" : "projects"} you follow
              </span>
            </span>
          </div>
          <EmailSwitch name="emailWeekly" label="Weekly digest by email" hint="Only in weeks you do not visit" on={prefs?.weekly ?? false} />
          <EmailSwitch name="emailReplies" label="Replies by email" hint="When someone replies to you" on={prefs?.replies ?? false} />
        </div>
        <p className="mt-2">
          <Link href="/follows" className="text-sm font-bold text-accent hover:underline">
            Edit follows
          </Link>
        </p>
      </Card>
      <Card className="px-5 py-5" label="What you will not get">
        <h2 className="text-lg font-extrabold">What you will not get</h2>
        <p className="mt-2 text-[15px] text-body">
          No &ldquo;people you may know&rdquo;, no trending posts and no counts of who viewed you. Notifications here are about your work, your follows and your safety.
        </p>
      </Card>
    </>
  );

  return <Columns main={main} rail={rail} railLabel="Alert settings" />;
}

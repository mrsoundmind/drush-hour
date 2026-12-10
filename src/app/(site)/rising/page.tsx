// Rising: "Show the full list" from Today's Rising card. This week's Standing gained in one topic, with the
// receipts behind every point. This week only (the last 7 days, UTC): there is no all-time leaderboard.
import Link from "next/link";
import { FollowButton } from "@/components/follow-button";
import { Avatar, PersonName } from "@/components/profile/person";
import { HowStandingIsEarned, RailCard, ReceiptRow, plural } from "@/components/profile/profile-parts";
import { ShowMore } from "@/components/profile/profile-tabs";
import { Columns } from "@/components/shell";
import { Card, PageHeader, SampleTag } from "@/components/ui";
import { formatShortDate, utcDate } from "@/lib/dates";
import { firstName, isSampleUser } from "@/lib/profiles";
import { getRisingPage } from "@/lib/today";
import { getViewer } from "@/lib/viewer";

export const metadata = { title: "Rising this week" };

const RECEIPTS_SHOWN = 3;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function RisingPage({ searchParams }: Props) {
  const [sp, viewer] = await Promise.all([searchParams, getViewer()]);
  const raw = Array.isArray(sp.topic) ? sp.topic[0] : sp.topic;
  const topicSlug = raw && /^[a-z0-9-]{1,80}$/.test(raw) ? raw : null;
  const page = await getRisingPage(topicSlug, viewer?.id ?? null);
  const span = `${formatShortDate(page.since)} to ${formatShortDate(`${utcDate()}T12:00:00Z`)}`;
  const sample = page.rows.some((r) => isSampleUser(r.userId));

  const main = (
    <>
      <PageHeader title={page.topic ? `Rising in ${page.topic.name}` : "Rising this week"} sub={`This week only: ${span}, UTC`}>
        {sample ? <SampleTag /> : null}
      </PageHeader>
      <div className="space-y-3 px-3 py-3">
        {page.topics.length ? (
          <nav aria-label="Topics with Standing earned this week" className="px-2">
            <ul className="flex flex-wrap gap-2">
              {page.topics.map((t) => {
                const on = t.slug === page.topic?.slug;
                return (
                  <li key={t.slug}>
                    <Link
                      href={`/rising?topic=${encodeURIComponent(t.slug)}`}
                      aria-current={on ? "page" : undefined}
                      className={`inline-flex min-h-11 items-center rounded-full border px-3.5 text-sm font-semibold ${
                        on ? "border-accent-line bg-accent-soft text-accent-deep" : "border-line-strong bg-white text-ink hover:bg-wash"
                      }`}
                    >
                      {t.name}
                      <span className="ml-1.5 font-normal text-muted">{plural(t.members, "member", "members")}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        ) : null}

        {page.rows.length === 0 ? (
          <Card className="px-5 py-6">
            <h2 className="text-lg font-extrabold">{page.topic ? `Nobody has earned Standing in ${page.topic.name} this week yet` : "Nobody has earned Standing this week yet"}</h2>
            <p className="mt-1 text-[15px] text-body">
              Standing comes from what other members got from someone&apos;s work: tags on replies, editors&apos; picks, accepted corrections and answers marked as the
              solution. The list fills as the week goes on.
            </p>
            {page.topics.length && page.topic && !page.topics.some((t) => t.slug === page.topic?.slug) ? (
              <p className="mt-2 text-[15px] text-body">Choose one of the topics above to see who is rising in it.</p>
            ) : null}
          </Card>
        ) : (
          <Card as="div" className="px-5 py-2">
            <p className="py-3 text-[15px] text-body">
              {plural(page.rows.length, "member", "members")} earned Standing in {page.topic?.name} in the last 7 days, most first. Every point links to what earned it
              and why it counted.
              {viewer ? null : (
                <>
                  {" "}
                  <Link href={`/sign-in?next=${encodeURIComponent(`/rising?topic=${page.topic?.slug ?? ""}`)}`} className="font-bold text-accent hover:underline">
                    Sign in to follow members
                  </Link>
                  .
                </>
              )}
            </p>
            <ol aria-label={`Rising in ${page.topic?.name} this week`} className="divide-y divide-line border-t border-line">
              {page.rows.map((r) => {
                const own = viewer?.id === r.userId;
                const first = firstName(r.name);
                return (
                  <li key={r.userId} id={`member-${r.userId}`} className="py-4">
                    <div className="flex items-center gap-3">
                      <Avatar initials={r.initials} />
                      <div className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <PersonName name={r.name} slug={r.slug} />
                          {r.isNew ? <span className="rounded-full bg-accent-soft px-2 text-[11.5px] font-bold text-accent-deep">New in {page.topic?.name}</span> : null}
                          {own ? <span className="text-sm text-muted">(you)</span> : null}
                        </span>
                        {r.byline ? <span className="block truncate text-sm text-muted">{r.byline}</span> : null}
                      </div>
                      <span className="shrink-0 text-right">
                        <span className="block text-[18px] font-extrabold text-accent-deep">+{r.points}</span>
                        <span className="block text-xs text-muted">this week</span>
                      </span>
                      {viewer && r.subjectId && !own ? <FollowButton subjectId={r.subjectId} name={r.name} followed={r.followed} /> : null}
                    </div>
                    {r.receipts.length ? (
                      <div className="mt-1 pl-12">
                        <ShowMore
                          initial={RECEIPTS_SHOWN}
                          moreLabel={`Show all ${plural(r.receipts.length, "receipt", "receipts")} for ${first}`}
                          ids={r.receipts.map((x) => `receipt-${x.id}`)}
                          className="divide-y divide-line"
                          items={r.receipts.map((x) => (
                            <ReceiptRow key={x.id} r={x} own={own} first={first} />
                          ))}
                        />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </Card>
        )}
      </div>
    </>
  );

  const rail = (
    <>
      <RailCard title="How Rising works" id="h-how-rising">
        <p className="mt-2 text-[15px] text-body">
          Rising lists who earned the most Standing in one topic in the last 7 days. It is this week only: there is no all-time leaderboard, and the list moves
          on every day.
        </p>
        <p className="mt-2 text-[15px] text-body">Standing belongs to people, per topic. Every point has a receipt, shown here and on their profile.</p>
        <p className="mt-3">
          <Link href="/" className="text-[15px] font-bold text-accent-deep hover:underline">
            Back to Today
          </Link>
        </p>
      </RailCard>
      <HowStandingIsEarned />
    </>
  );

  return <Columns main={main} rail={rail} railLabel="How Rising works" />;
}

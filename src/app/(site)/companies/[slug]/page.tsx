// A company page (App-Company): where a company and its people appear, built from public mentions. A verified
// (paid) page adds the company's own About text, links and a Hiring link. Never Standing, ranking or coverage.
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import { ExternalLink } from "lucide-react";
import { requestVerification } from "@/app/(site)/companies/[slug]/actions";
import { HeaderSearch } from "@/components/asks/header-search";
import { FollowButton } from "@/components/follow-button";
import { Avatar, PersonName, Tick } from "@/components/profile/person";
import { MoreMenu, RequestButton } from "@/components/profile/profile-actions";
import { RailCard, plural } from "@/components/profile/profile-parts";
import { ShowMore } from "@/components/profile/profile-tabs";
import { ReportButton } from "@/components/report/report-button";
import { Columns } from "@/components/shell";
import { Card, SampleTag } from "@/components/ui";
import { db, schema } from "@/db";
import { formatShortDate, utcDate } from "@/lib/dates";
import { initialsOf, personCards } from "@/lib/profiles";
import { weekTopTopic } from "@/lib/standing";
import { getViewer } from "@/lib/viewer";

const { subject, company, user, follow, story, storySubject, eventSession, event } = schema;

type Props = { params: Promise<{ slug: string }> };

async function findCompany(raw: string) {
  const slug = decodeURIComponent(raw).toLowerCase();
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const [row] = await db
    .select({ s: subject, co: company })
    .from(subject)
    .leftJoin(company, eq(company.subjectId, subject.id))
    .where(and(eq(subject.slug, slug), eq(subject.kind, "company")))
    .limit(1);
  return row ?? null;
}

export async function generateMetadata({ params }: Props) {
  const row = await findCompany((await params).slug);
  return { title: row ? row.s.name : "Company" };
}

function possessive(name: string) {
  return name.endsWith("s") ? `${name}'` : `${name}'s`;
}

function hostOf(url: string) {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

type Mention = { key: string; kind: "Article" | "Session"; when: Date; label: string; title: string; href: string; line: string; isSample: boolean };

export default async function CompanyPage({ params }: Props) {
  const [{ slug: raw }, viewer] = await Promise.all([params, getViewer()]);
  const row = await findCompany(raw);
  if (!row) notFound();
  const { s, co } = row;
  const here = `/companies/${s.slug}`;
  const signedIn = Boolean(viewer);
  const verified = Boolean(co?.verifiedAt);

  // People here: members who list the company and confirmed it with a work email. A to Z, never by Standing.
  const members = co
    ? await db
        .select({ id: user.id })
        .from(user)
        .where(and(eq(user.companyId, co.id), isNotNull(user.workEmailVerifiedAt)))
    : [];
  const ids = members.map((m) => m.id);
  const [cards, week, personSubjects, followed] = await Promise.all([
    personCards(ids),
    weekTopTopic(ids),
    ids.length
      ? db
          .select({ id: subject.id, userId: subject.userId, name: subject.name })
          .from(subject)
          .where(and(eq(subject.kind, "person"), inArray(subject.userId, ids)))
      : Promise.resolve([] as { id: number; userId: string | null; name: string }[]),
    viewer
      ? db
          .select({ userId: follow.userId })
          .from(follow)
          .where(and(eq(follow.userId, viewer.id), eq(follow.subjectId, s.id)))
          .then((r) => r.length > 0)
      : Promise.resolve(false),
  ]);
  const people = [...cards.values()].sort((a, b) => a.name.localeCompare(b.name, "en-GB"));

  // In articles and sessions: the company or its people, newest first.
  const subjectIds = [s.id, ...personSubjects.map((p) => p.id)];
  const nameOf = (id: number) => (id === s.id ? s.name : (personSubjects.find((p) => p.id === id)?.name ?? s.name));
  const [articleRows, sessionRows] = await Promise.all([
    db
      .select({
        storyId: story.id,
        slug: story.slug,
        title: story.title,
        publishedAt: story.publishedAt,
        isSample: story.isSample,
        subjectId: storySubject.subjectId,
        note: storySubject.note,
        role: storySubject.role,
      })
      .from(storySubject)
      .innerJoin(story, eq(story.id, storySubject.storyId))
      .where(and(inArray(storySubject.subjectId, subjectIds), eq(story.status, "published"), isNull(story.deletedAt), lte(story.publishedAt, new Date())))
      .orderBy(desc(story.publishedAt), asc(storySubject.subjectId)),
    db
      .select({
        id: eventSession.id,
        title: eventSession.title,
        startsAt: eventSession.startsAt,
        speakerSubjectId: eventSession.speakerSubjectId,
        speakerLabel: eventSession.speakerLabel,
        eventName: subject.name,
        eventSlug: subject.slug,
        startsOn: event.startsOn,
      })
      .from(eventSession)
      .innerJoin(event, eq(event.id, eventSession.eventId))
      .innerJoin(subject, eq(subject.id, event.subjectId))
      .where(inArray(eventSession.speakerSubjectId, subjectIds))
      .orderBy(desc(eventSession.startsAt)),
  ]);
  const seen = new Set<number>();
  const mentions: Mention[] = [];
  for (const a of articleRows) {
    if (seen.has(a.storyId) || !a.publishedAt) continue;
    seen.add(a.storyId);
    // The company's own line wins; otherwise the line about one of its people.
    const best = articleRows.find((x) => x.storyId === a.storyId && x.subjectId === s.id && x.note) ?? a;
    const who = nameOf(best.subjectId);
    mentions.push({
      key: `a${a.storyId}`,
      kind: "Article",
      when: a.publishedAt,
      label: `Article · ${formatShortDate(a.publishedAt)}`,
      title: a.title,
      href: `/articles/${a.slug}`,
      line: best.note ?? (best.role ? `${who}: ${best.role}` : `Names ${who}.`),
      isSample: a.isSample,
    });
  }
  for (const x of sessionRows) {
    const day = Math.round((Date.parse(`${utcDate(x.startsAt)}T00:00:00Z`) - Date.parse(`${x.startsOn}T00:00:00Z`)) / 86400000) + 1;
    const speaker = x.speakerSubjectId ? nameOf(x.speakerSubjectId) : (x.speakerLabel ?? s.name);
    mentions.push({
      key: `s${x.id}`,
      kind: "Session",
      when: x.startsAt,
      label: `Session · ${x.eventName} · Day ${day}, ${formatShortDate(x.startsAt)}`,
      title: x.title,
      href: `/live/${x.eventSlug}?day=${day}#session-${x.id}`,
      line: `${speaker} speaking.`,
      isSample: true,
    });
  }
  mentions.sort((a, b) => b.when.getTime() - a.when.getTime());

  const sample = Boolean(co?.domain?.endsWith(".example")) || people.some((p) => p.isSample) || mentions.some((m) => m.isSample);
  const verifiedTitle = co?.verifiedAt
    ? `Paid verified page. An editor checked the company's domain and registration on ${formatShortDate(co.verifiedAt)}. It buys a richer page, not Standing, ranking or coverage.`
    : "";
  const facts = [s.description, plural(people.length, "person here", "people here"), `in ${plural(mentions.length, "article or session", "articles and sessions")}`]
    .filter(Boolean)
    .join(" · ");

  const main = (
    <>
      <header className="sticky top-0 z-10 border-b border-line bg-white/95 px-5 py-4 backdrop-blur">
        <h1 className="text-[22px] leading-7 font-extrabold tracking-tight">{s.name}</h1>
        <p className="text-sm text-muted">Company page</p>
      </header>
      <div className="space-y-3 px-3 py-3">
        <Card className="px-5 py-5" label={`About ${s.name}`}>
          <div className="flex items-start justify-between gap-3">
            <span aria-hidden className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-accent-soft text-xl font-extrabold text-accent-deep">
              {initialsOf(s.name)}
            </span>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {sample ? <SampleTag /> : null}
              <MoreMenu path={here} target={{ kind: "company", id: s.id }} signedIn={signedIn} subject="company page" />
              {viewer ? (
                <FollowButton subjectId={s.id} name={s.name} followed={followed} />
              ) : (
                <Link href={`/sign-in?next=${encodeURIComponent(here)}`} className="text-sm font-bold text-accent hover:underline">
                  Sign in to follow
                </Link>
              )}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-[22px] font-extrabold tracking-tight">{s.name}</span>
            {verified ? (
              <span title={verifiedTitle} className="inline-flex items-center rounded-full border border-accent-line bg-accent-soft px-2.5 py-0.5 text-[12.5px] font-bold text-accent-deep">
                Verified company
                <span className="sr-only">. {verifiedTitle}</span>
              </span>
            ) : null}
          </div>
          <p className="text-[15px] text-muted">{facts}</p>
          {verified && co ? (
            <>
              {co.about ? (
                <p className="mt-3 text-[15px] text-body">
                  {co.about} <span className="text-sm text-muted">Written by {s.name}</span>
                </p>
              ) : null}
              <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-body">
                {co.city ? <span>{co.city}</span> : null}
                {co.website ? (
                  <a href={co.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold hover:underline">
                    {hostOf(co.website)}
                    <ExternalLink aria-hidden className="h-3.5 w-3.5" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                ) : null}
                {co.careersUrl ? (
                  <a href={co.careersUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-accent-deep hover:underline">
                    Hiring: see open roles
                    <ExternalLink aria-hidden className="h-3.5 w-3.5" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                ) : null}
              </p>
              {co.careersUrl ? <p className="mt-1 text-sm text-muted">The Hiring link opens {possessive(s.name)} own careers page. Drush Hour doesn&apos;t list jobs.</p> : null}
            </>
          ) : (
            <p className="mt-3 text-[15px] text-body">
              Built from public articles, interviews and sessions that mention {s.name}. Nobody from the company has added to it.
            </p>
          )}
          <p className="mt-3 text-sm text-muted">
            Companies have no Standing and no ranking. Standing belongs to people, for what others got from their work, and shows on their own profiles.
          </p>
        </Card>

        <Card className="px-5 py-5" label="People here">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold">People here</h2>
            {sample ? <SampleTag /> : null}
          </div>
          <p className="mt-1 text-[15px] text-body">
            Members who list {s.name} on their profile and confirmed it with a work email. Listed A to Z, never by Standing.
          </p>
          {people.length ? (
            <ul className="mt-2 divide-y divide-line">
              {people.map((p) => {
                const w = week.get(p.userId);
                return (
                  <li key={p.userId} className="flex items-center justify-between gap-3 py-3">
                    <span className="flex min-w-0 items-center gap-3">
                      <Avatar initials={p.initials} />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5">
                          <PersonName name={p.name} slug={p.slug} />
                          {p.tick ? <Tick title={p.tick.title} className="h-4 w-4" /> : null}
                        </span>
                        <span className="block text-sm text-muted">{p.role ?? "Member"}</span>
                      </span>
                    </span>
                    {w ? (
                      <span className="shrink-0 text-right">
                        <span className="block text-[15px] font-extrabold text-accent-deep">+{w.points}</span>
                        <span className="block text-xs text-muted">{w.topic}, this week</span>
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-[15px] text-muted">No member has confirmed a work email at {s.name} yet.</p>
          )}
        </Card>

        <Card className="px-5 py-5" label="In articles and sessions">
          <h2 className="text-lg font-extrabold">In articles and sessions</h2>
          <p className="mt-1 text-[15px] text-body">
            Where {s.name} or its people appear, newest first. Each item links to its source, so you can check who built what.
          </p>
          {mentions.length ? (
            <ShowMore
              initial={5}
              moreLabel={`See all ${mentions.length}`}
              className="mt-1 divide-y divide-line"
              items={mentions.map((m) => (
                <div key={m.key} className="py-3">
                  <span className="block text-[13px] font-semibold text-muted">{m.label}</span>
                  <Link href={m.href} className="text-[16px] font-bold text-ink hover:underline">
                    {m.title}
                  </Link>
                  <p className="text-sm text-body">{m.line}</p>
                </div>
              ))}
            />
          ) : (
            <p className="mt-3 text-[15px] text-muted">No published article or session mentions {s.name} yet.</p>
          )}
        </Card>
      </div>
    </>
  );

  const rail = (
    <>
      <HeaderSearch signedIn={signedIn} />
      <RailCard title="About this page" id="h-about-page">
        <p className="mt-2 text-[15px] text-body">
          {verified && co?.verifiedAt
            ? `${s.name} pays for a verified page, since ${formatShortDate(co.verifiedAt)}. That adds their own About text, their links and a Hiring link.`
            : `This is a basic page. ${s.name} has not added to it.`}
        </p>
        <p className="mt-2 text-[15px] text-body">
          {verified ? "It doesn't buy Standing, ranking or coverage. " : "A verified page never buys Standing, ranking or coverage. "}The people list and the articles
          are built the same way for every company.
        </p>
        <div className="mt-2">
          {signedIn ? (
            <ReportButton target={{ kind: "company", id: s.id }} label={`Report a mistake on ${possessive(s.name)} page`} />
          ) : (
            <Link href={`/sign-in?next=${encodeURIComponent(here)}`} className="text-[15px] font-bold text-accent hover:underline">
              Sign in to report a mistake
            </Link>
          )}
        </div>
      </RailCard>
      {!verified ? (
        <RailCard title={`Work at ${s.name}?`} id="h-work-at">
          <p className="mt-2 text-[15px] text-body">A verified page adds your own About text, your links and a Hiring link to your careers page. [Price.]</p>
          <p className="mt-2 text-[15px] text-body">It doesn&apos;t buy Standing, ranking or coverage. Your people earn Standing on their own profiles either way.</p>
          <div className="mt-3">
            <RequestButton action={requestVerification.bind(null, s.id)} label="Verify this company" signedIn={signedIn} next={here} />
          </div>
          <p className="mt-2 text-sm text-muted">We check your domain and company registration first.</p>
        </RailCard>
      ) : null}
    </>
  );

  return <Columns main={main} rail={rail} railLabel="About this page" />;
}

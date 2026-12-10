// Today (MD-02), built on the Onboarding-Today board (decision 1): the daily edition, finite, ordered by editors and
// by follows, ending with "You're caught up". Search sits in the centre header; the tour runs here on a first visit.
import { CheckCheck } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SlidersIcon } from "@/components/icons";
import { Columns } from "@/components/shell";
import { SponsoredSlot } from "@/components/sponsored-slot";
import { LeadCard, PickCard } from "@/components/today/cards";
import { FromYesterday } from "@/components/today/from-yesterday";
import { LivePanel } from "@/components/today/live-events";
import { OpenAsksCard, RisingCard, YourFollows } from "@/components/today/rail";
import { TodaySearch } from "@/components/today/search-box";
import { ThisDayPanel } from "@/components/today/this-day";
import { TodayTabs } from "@/components/today/today-tabs";
import { TopSlot } from "@/components/today/top-slot";
import { Tour } from "@/components/tour/tour";
import { ButtonLink, Card } from "@/components/ui";
import { utcDate } from "@/lib/dates";
import { getYesterdaysRoom } from "@/lib/live";
import { getRunningSponsor, openAuctionDate } from "@/lib/sponsor";
import {
  eventOnToday,
  getEdition,
  getFollowChips,
  getLiveEvents,
  getMemberFlags,
  getOpenAsks,
  getRising,
  getTopCards,
  isSampleMode,
} from "@/lib/today";
import { getViewer } from "@/lib/viewer";

export const metadata = { title: "Today" };

export default async function TodayPage({ searchParams }: PageProps<"/">) {
  const [viewer, sp] = await Promise.all([getViewer(), searchParams]);
  const flags = viewer ? await getMemberFlags(viewer.id) : null;
  // A member who has not finished joining starts with the welcome steps.
  if (viewer && flags && !flags.onboardedAt) redirect("/welcome");

  const [ed, sponsor, live, sample, rising, asks, chips, yesterday] = await Promise.all([
    getEdition(viewer?.id ?? null),
    getRunningSponsor(),
    getLiveEvents(viewer?.id ?? null),
    isSampleMode(),
    getRising(viewer?.id ?? null),
    getOpenAsks(),
    viewer ? getFollowChips(viewer.id) : null,
    getYesterdaysRoom(),
  ]);
  const top = viewer ? await getTopCards({ id: viewer.id, name: flags?.name ?? viewer.name }, { sample, eventName: eventOnToday(live) }) : [];

  // One row (canvas board E4, approved 5 Dec): a greeting where the date was, search across the row, and Edit follows
  // beside it. A greeting does not name the page, so the page keeps its heading for screen readers.
  const firstName = (flags?.name ?? viewer?.name ?? "").trim().split(/\s+/)[0];
  const greeting = viewer ? (firstName ? `Welcome back, ${firstName}` : "Welcome back") : "What's new in Drupal";
  const header = (
    <div className="flex items-center gap-3 px-5 pt-3 pb-2.5">
      <h1 className="sr-only">Today&apos;s edition</h1>
      <p className="min-w-0 max-w-[40%] flex-[0_1_auto] truncate text-xl leading-tight font-extrabold tracking-[-0.02em] text-ink" title={greeting}>
        {greeting}
      </p>
      <TodaySearch signedIn={Boolean(viewer)} />
      {viewer ? (
        <div className="shrink-0">
          <ButtonLink href="/follows">
            <SlidersIcon className="h-[18px] w-[18px]" />
            Edit follows
          </ButtonLink>
        </div>
      ) : null}
    </div>
  );

  const editionPanel = (
    <div className="space-y-4 px-3 py-4">
      {sp.notice === "staff-only" ? (
        <Card className="px-5 py-4 text-[15px]" label="Notice">
          That is for Drush Hour editors only.
        </Card>
      ) : null}

      {viewer && top.length ? <TopSlot cards={top} /> : null}

      {!ed ? (
        <Card className="px-5 py-6">
          <h2 className="text-xl font-extrabold">No edition has been published yet</h2>
          <p className="mt-2 text-body">Editors build each edition on the Desk. It locks at 06:30 UTC and goes out at 07:00 UTC.</p>
        </Card>
      ) : (
        <>
          {/* No "not out yet" or "put together automatically" notices, as on the App-Today board. */}

          {/* SP-01, SP-04: one sponsored line at the top, set apart from the articles and never part of the edition.
              Always there: on a day nobody won it shows the open spot (board T1), and a line that starts at 00:00 UTC
              appears live. */}
          <SponsoredSlot ad={sponsor} openDate={openAuctionDate()} />

          {/* No edition title or intro above the lead, as on the App-Today board. Editors still write them on the
              Desk. */}

          {ed.lead ? <LeadCard c={ed.lead} signedIn={Boolean(viewer)} viewerId={viewer?.id ?? null} /> : null}

          {ed.picks.map((c) => (
            <PickCard key={c.id} c={c} movedUp={c.movedUp} />
          ))}

          {/* LV-04: only when a room was open yesterday. */}
          {yesterday ? <FromYesterday room={yesterday} /> : null}

          {viewer && ed.followCount === 0 ? (
            <Card className="px-5 py-5" label="Follow topics">
              <h2 className="text-lg font-extrabold">Make the edition yours</h2>
              <p className="mt-1 text-[15px] text-body">
                Follow a few topics, versions or projects and the articles about them come first, with the ones editors did not pick added at
                the end.
              </p>
              <div className="mt-3">
                <ButtonLink href="/follows" variant="solid">
                  Choose what to follow
                </ButtonLink>
              </div>
            </Card>
          ) : null}

          {ed.fromFollows.length ? (
            <section aria-labelledby="from-follows" className="space-y-4">
              <h2 id="from-follows" className="px-3 pt-2 text-xs font-bold tracking-[0.06em] text-muted uppercase">
                From your follows
              </h2>
              {ed.fromFollows.map((c) => (
                <PickCard key={c.id} c={c} />
              ))}
            </section>
          ) : null}

          <section aria-labelledby="caught-up" className="flex flex-col items-center gap-2.5 px-5 pt-11 pb-14 text-center">
            <span aria-hidden className="grid h-[52px] w-[52px] place-items-center rounded-full border border-line bg-wash text-accent-deep">
              <CheckCheck className="h-6 w-6" />
            </span>
            <h2 id="caught-up" className="text-2xl font-extrabold tracking-tight">
              You&apos;re caught up
            </h2>
            <p className="max-w-[440px] text-[15px] leading-relaxed text-muted">
              Tomorrow&apos;s edition arrives at 07:00 UTC. Until then, see what members are asking about Drupal.
            </p>
            <Link href="/asks" className="flex min-h-11 items-center gap-1.5 text-[15px] font-bold text-accent hover:underline">
              See open Asks
              <span aria-hidden>→</span>
            </Link>
            {viewer ? null : (
              <Link href="/sign-in" className="text-[15px] font-bold text-accent hover:underline">
                Sign in to put the articles you follow first
              </Link>
            )}
          </section>
        </>
      )}
    </div>
  );

  const main = (
    <>
      <TodayTabs
        top={header}
        edition={editionPanel}
        day={<ThisDayPanel day={ed?.thisDay ?? null} editionDate={ed?.date ?? utcDate()} />}
        live={<LivePanel live={live} sample={sample} signedIn={Boolean(viewer)} />}
      />
      {viewer ? (
        <Suspense fallback={null}>
          <Tour autoStart={!flags?.tourDoneAt} />
        </Suspense>
      ) : null}
    </>
  );

  const rail = (
    <>
      {chips ? <YourFollows names={chips.names} projects={chips.projects} /> : null}
      {rising ? <RisingCard rising={rising} viewerId={viewer?.id ?? null} /> : null}
      <OpenAsksCard asks={asks} />
    </>
  );

  return <Columns main={main} rail={rail} railLabel="Your follows, Rising and Open Asks" />;
}

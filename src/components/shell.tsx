import Image from "next/image";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { HEADLINE_MAX, LINE_MAX, getAuctionView } from "@/lib/sponsor";
import { unreadCount } from "@/lib/notify";
import { profileSlug } from "@/lib/profiles";
import { standingLine } from "@/lib/standing";
import { getViewer } from "@/lib/viewer";
import { LiveBid, LiveBidSkeleton } from "./live-bid";
import { NavLinks, ProfileCard } from "./nav";

// Bid lives only here, under the menu, so it is in the same place on every screen and everyone can watch it.
// It streams in on its own, so the page never waits for the auction.
async function LiveBidSlot({ viewerId }: { viewerId: string | null }) {
  const view = await getAuctionView(viewerId);
  return <LiveBid initial={view} signedIn={viewerId !== null} headlineMax={HEADLINE_MAX} lineMax={LINE_MAX} />;
}

// The menu's contents are 248 px wide and sit centred in the menu column. Past 1622 px wide (the old widths: menu 248, a 1000 px centre and a 374 px right
// column, kept so the menu sits where it did), the menu column takes half of the extra width and the centre column,
// which has no cap since 5 Dec, takes the rest. So the menu's contents sit away from the window's edge and nothing
// opens up between the centre and right columns.
// 100% is the layout's own width (at most 1920 px), so a classic scrollbar does not throw it off.
const MENU_COLUMN = { flexBasis: "calc(248px + max(0px, (100% - 1622px) / 2))" };
const MENU = "mx-auto flex min-h-full w-[248px] flex-col px-2.5 pt-4 pb-6";

// Three columns at desktop widths, after the canvas: menu, the page, and the page's own right column.
export async function Shell({ children }: { children: ReactNode }) {
  const viewer = await getViewer();
  // The name card opens the member's own profile and shows their top Standing (Profile is not a menu item).
  const [unread, slug, standing] = viewer
    ? await Promise.all([unreadCount(viewer.id), profileSlug(viewer.id), standingLine(viewer.id)])
    : [0, null, null];
  return (
    <div className="mx-auto flex min-h-screen max-w-[1920px] justify-between">
      <div className="sticky top-0 h-screen shrink-0 grow-0 overflow-y-auto" style={MENU_COLUMN}>
        <div className={MENU}>
          <Link href="/" className="mb-6 ml-3 block w-[200px]" aria-label="Drush Hour, Today">
            <Image src="/wordmark.svg" alt="" width={200} height={38} priority />
          </Link>
          <NavLinks isEditor={viewer?.role === "editor"} signedIn={Boolean(viewer)} unread={unread} />
          <div className="mt-5">
            <Suspense fallback={<LiveBidSkeleton />}>
              <LiveBidSlot viewerId={viewer?.id ?? null} />
            </Suspense>
          </div>
          {/* Pinned to the foot of the menu, as on the boards. */}
          <div className="mt-auto pt-6">
            {viewer ? (
              <ProfileCard name={viewer.name} sub={viewer.role === "editor" ? (standing && standing !== "New member" ? `Editor · ${standing}` : "Editor") : (standing ?? "Member")} href={slug ? `/people/${slug}` : null} />
            ) : (
              <Link
                href="/sign-in"
                className="flex w-full items-center justify-center rounded-full bg-accent px-4 py-3 text-base font-bold text-white hover:bg-accent-deep"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>
      </div>
      {children}
    </div>
  );
}

export function ShellFallback() {
  return (
    <div className="mx-auto flex min-h-screen max-w-[1920px] justify-between" aria-busy="true">
      <div className="shrink-0 grow-0" style={MENU_COLUMN}>
        <div className={MENU}>
          <span className="ml-3 block w-[200px]">
            <Image src="/wordmark.svg" alt="Drush Hour" width={200} height={38} priority />
          </span>
        </div>
      </div>
      <MainSkeleton />
      <div className={SPACER} />
    </div>
  );
}

// The centre column and the right column. The centre takes all the width the two side columns leave, with no cap,
// so there is no empty strip between it and the right column. The right column keeps the left column's 10 px on both sides of its cards, and its cards stay 330 px
// wide. At 1440 px wide that is 248 / 842 / 350.
// The centre's left grey strip is 40 px plus the cards' own 12 px, as on the canvas. The page header pulls back over it so it still spans the column.
const MAIN = "min-h-screen min-w-0 flex-[1_1_600px] border-x border-line bg-gap pl-10 [&>header]:-ml-10";
// Below 1200 px the three columns no longer fit (248 + 600 + 350), so the right column gives way and the page keeps
// its width. Everything in it is also reachable from the page itself (Edit follows, Rising, Asks).
const ASIDE = "sticky top-0 hidden max-h-screen flex-[0_0_350px] space-y-4 self-start overflow-y-auto pt-2.5 px-2.5 pb-8 min-[1200px]:block";
const SPACER = "hidden flex-[0_0_350px] min-[1200px]:block";

export function Columns({ main, rail, railLabel }: { main: ReactNode; rail?: ReactNode; railLabel?: string }) {
  return (
    <>
      <main className={MAIN}>{main}</main>
      {rail ? (
        <aside aria-label={railLabel} className={ASIDE}>
          {rail}
        </aside>
      ) : (
        <div aria-hidden className={SPACER} />
      )}
    </>
  );
}

export function MainSkeleton() {
  return (
    <div aria-busy="true" className={MAIN}>
      <div className="-ml-10 h-[73px] border-b border-line bg-white" />
      <div className="space-y-3 px-3 py-3">
        <div className="h-48 rounded-2xl border border-line bg-white" />
        <div className="h-32 rounded-2xl border border-line bg-white" />
      </div>
    </div>
  );
}

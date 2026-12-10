// The welcome (Onboarding v2): three slides, one for each thing Drush Hour is for: curated news, reputation
// (Standing) and status (the Standing card). The features themselves are left to the tour after joining.
// Each slide has its own URL (/welcome, ?slide=2, ?slide=3), so Back, refresh and the browser's back button work.
// Nothing is saved. Server-safe: no hooks.
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { BackLink, footerRow, Panel, primaryButton, quietButton, screenMain, TextColumn } from "./steps";
import { EditionPicture, ReceiptPicture, StandingCardPicture } from "./welcome-pictures";

// Slide 1's article rows need their full 320 px: between 1024 and 1280 px wide the column is narrow, so the picture is
// scaled less there instead of being squeezed (which cut off the read times).
const SLIDES: { kicker: string; title: string; line: string; picture: ReactNode; zoom?: string }[] = [
  {
    kicker: "Welcome to Drush Hour",
    title: "Drupal news you can finish.",
    line: "Editors pick the day's articles and put what you follow first. Read to the end and you're caught up.",
    picture: <EditionPicture />,
    zoom: "sm:[zoom:1.3] lg:[zoom:1.2] xl:[zoom:1.6]",
  },
  {
    kicker: "Standing",
    // A non-breaking hyphen keeps "know-how" on one line.
    title: "Your know‑how, on the record.",
    line: "Standing is your reputation in a topic. It grows when your replies and answers help other members.",
    picture: <ReceiptPicture />,
  },
  {
    kicker: "Standing card",
    title: "Status you can't buy.",
    line: "Your Standing card shows what you've done, and every point on it links to the proof.",
    picture: <StandingCardPicture />,
  },
];

export function WelcomeSlides({ slide, backHref, nextHref, skipHref }: { slide: 1 | 2 | 3; backHref?: string; nextHref: string; skipHref: string }) {
  const s = SLIDES[slide - 1];
  return (
    <div className="flex flex-1 flex-col">
      <main className={screenMain}>
        <TextColumn kicker={s.kicker} title={s.title} line={s.line} big />
        <Panel sample zoom={s.zoom}>
          {s.picture}
        </Panel>
      </main>
      <nav aria-label="Welcome" className={footerRow}>
        <BackLink href={backHref} />
        <span className="flex items-center gap-3 sm:gap-7">
          <Link href={skipHref} className={quietButton}>
            Skip intro
          </Link>
          <span aria-hidden className="hidden items-center gap-2 sm:flex">
            {[1, 2, 3].map((k) => (
              <span key={k} className={`h-2 rounded-full ${k === slide ? "w-7 bg-accent" : "w-2 bg-[#CBD5E1]"}`} />
            ))}
          </span>
          <span className="sr-only">Slide {slide} of 3</span>
          <Link href={nextHref} className={primaryButton}>
            {slide < 3 ? "Next" : "Get started"}
            <ArrowRight aria-hidden className="h-[18px] w-[18px]" />
          </Link>
        </span>
      </nav>
    </div>
  );
}

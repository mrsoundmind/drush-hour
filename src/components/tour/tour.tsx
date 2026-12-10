"use client";
// The first-visit tour on Today (Onboarding-Today and Tour-2 to -6): six steps, a dimmed backdrop with a hole
// over the real element, and a tooltip beside it. It starts by itself until the member finishes or skips it,
// and again whenever the URL carries ?tour=1 ("Take the tour again" in the gear menu). Every demo is local:
// nothing is searched, bid, voted or sent.
import { ArrowUp, Check, ShieldAlert } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { createPortal } from "react-dom";
import { markTourDone } from "@/app/welcome/actions";
import { bidDialogOpen, bidPanel, menuLink, setGearMenu, startBadgeDemo, startBidDemo, tourTargets, type BidDemo } from "./targets";

const STEPS = [
  {
    title: "Today's edition",
    body: "Editors pick the day's Drupal articles, and your follows put them in order. It ends when you're caught up.",
  },
  { title: "Search with sources", body: "Ask a question in plain words. The answer links to the articles it comes from." },
  { title: "Bid for the top spot", body: "Bid for the sponsored line at the top of Today. Every bid shows here, live." },
  {
    title: "Asks",
    body: "Ask anything about Drupal. Members vote, and you mark the answer that solved it. Its author earns Standing.",
  },
  { title: "Notifications", body: "Replies, solutions and security alerts for the projects you follow land here." },
  {
    title: "Your profile and settings",
    body: "Your name opens your profile. The gear holds Settings, Take the tour again and Sign out.",
  },
] as const;
const LAST = STEPS.length;
const DEMO_QUESTION = "Is Drupal 7 still supported?";

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const noop = () => () => {};
const searchBox = () => document.querySelector<HTMLInputElement>("#dh-search");

type Box = { left: number; top: number; right: number; bottom: number };

export function Tour({ autoStart }: { autoStart: boolean }) {
  const onClient = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  const [step, setStep] = useState<number | null>(autoStart ? 1 : null);
  const [, startTransition] = useTransition();

  // ?tour=1 starts the tour again at step 1, without touching tourDoneAt. The parameter is then dropped from
  // the address, so a reload does not start it a third time.
  const replay = useSearchParams().get("tour") === "1";
  const [seenReplay, setSeenReplay] = useState(false);
  if (replay !== seenReplay) {
    setSeenReplay(replay);
    if (replay) setStep(1);
  }
  useEffect(() => {
    if (!replay) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("tour");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [replay]);

  // Focus goes back where it was when the tour ends.
  const returnTo = useRef<Element | null>(null);
  const running = step !== null;
  useEffect(() => {
    if (running) returnTo.current = document.activeElement;
  }, [running]);

  const end = useCallback(() => {
    setStep(null);
    const back = returnTo.current;
    window.setTimeout(() => {
      if (back instanceof HTMLElement && back.isConnected && back.getClientRects().length) back.focus({ preventScroll: true });
    }, 0);
    // Fire and forget: the page does not wait for the save.
    if (autoStart) startTransition(() => void markTourDone());
  }, [autoStart]);

  // Escape ends the tour, except while the bid dialog is open (it closes the dialog instead).
  useEffect(() => {
    if (!running) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !bidDialogOpen()) end();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [running, end]);

  if (!onClient || step === null) return null;
  return createPortal(
    <Overlay step={step} onBack={() => setStep(Math.max(1, step - 1))} onNext={() => (step === LAST ? end() : setStep(step + 1))} onEnd={end} />,
    document.body,
  );
}

function Overlay({ step, onBack, onNext, onEnd }: { step: number; onBack: () => void; onNext: () => void; onEnd: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrimRefs = useRef<(HTMLDivElement | null)[]>([]);
  const ringRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLElement>(null);
  const arrowRef = useRef<HTMLSpanElement>(null);
  // The first placement jumps straight into place; later ones glide.
  const placed = useRef(false);

  // Positions are written straight to the nodes, so scrolling and resizing never re-render the tooltip.
  const place = useCallback(() => {
    const root = rootRef.current;
    const tip = tipRef.current;
    const ring = ringRef.current;
    const arrow = arrowRef.current;
    if (!root || !tip || !ring || !arrow) return;
    // The tour steps aside while the bid dialog is open, and comes back when it closes.
    root.style.display = bidDialogOpen() ? "none" : "";
    if (bidDialogOpen()) return;

    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const moving = reducedMotion() || !placed.current ? "none" : "left 220ms ease, top 220ms ease, width 220ms ease, height 220ms ease";

    let target: Box | null = null;
    for (const el of tourTargets(step)) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      target = target
        ? { left: Math.min(target.left, r.left), top: Math.min(target.top, r.top), right: Math.max(target.right, r.right), bottom: Math.max(target.bottom, r.bottom) }
        : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    }
    const hole = target
      ? { left: Math.max(0, target.left - 6), top: Math.max(0, target.top - 6), right: Math.min(vw, target.right + 6), bottom: Math.min(vh, target.bottom + 6) }
      : null;

    const rects: [number, number, number, number][] = hole
      ? [
          [0, 0, vw, hole.top],
          [0, hole.bottom, vw, Math.max(0, vh - hole.bottom)],
          [0, hole.top, hole.left, hole.bottom - hole.top],
          [hole.right, hole.top, Math.max(0, vw - hole.right), hole.bottom - hole.top],
        ]
      : [
          [0, 0, vw, vh],
          [0, 0, 0, 0],
          [0, 0, 0, 0],
          [0, 0, 0, 0],
        ];
    scrimRefs.current.forEach((el, i) => {
      if (!el) return;
      const [l, t, w, h] = rects[i];
      Object.assign(el.style, { left: `${l}px`, top: `${t}px`, width: `${w}px`, height: `${h}px`, transition: moving });
    });
    if (hole) {
      Object.assign(ring.style, {
        display: "",
        left: `${hole.left}px`,
        top: `${hole.top}px`,
        width: `${hole.right - hole.left}px`,
        height: `${hole.bottom - hole.top}px`,
        transition: moving,
      });
    } else ring.style.display = "none";

    const w = Math.min(360, vw - 24);
    tip.style.width = `${w}px`;
    const h = tip.offsetHeight;
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)));
    let left: number;
    let top: number;
    if (!target) {
      left = (vw - w) / 2;
      top = (vh - h) / 2;
      arrow.style.display = "none";
    } else if (step <= 2) {
      // Below the target, centred on it, the arrow on the top edge.
      const cx = (target.left + target.right) / 2;
      left = clamp(cx - w / 2, 12, vw - 12 - w);
      top = clamp(target.bottom + 14, 12, vh - 12 - h);
      Object.assign(arrow.style, {
        display: "",
        top: "-7px",
        left: `${clamp(cx - left, 18, w - 18) - 6}px`,
        borderWidth: "1px 0 0 1px",
      });
    } else {
      // To the right of the target, top-aligned, the arrow on the left edge.
      left = clamp(target.right + 16, 12, vw - 12 - w);
      top = clamp(target.top, 12, vh - 12 - h);
      const cy = (target.top + target.bottom) / 2;
      Object.assign(arrow.style, {
        display: left >= target.right ? "" : "none",
        left: "-7px",
        top: `${clamp(cy - top, 18, h - 18) - 6}px`,
        borderWidth: "0 0 1px 1px",
      });
    }
    Object.assign(tip.style, { left: `${left}px`, top: `${top}px`, visibility: "visible", transition: moving === "none" ? "none" : "left 220ms ease, top 220ms ease" });
    placed.current = true;
  }, [step]);

  // Re-measure on resize, any scroll, layout changes and re-renders, and twice after each step change.
  useEffect(() => {
    let frame = 0;
    const soon = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    place();
    const timers = [window.setTimeout(place, 30), window.setTimeout(place, 260)];
    window.addEventListener("resize", soon);
    window.addEventListener("scroll", soon, true);
    const resize = new ResizeObserver(soon);
    for (const el of tourTargets(step)) resize.observe(el);
    if (tipRef.current) resize.observe(tipRef.current);
    const mutations = new MutationObserver(soon);
    mutations.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open", "aria-expanded", "hidden"] });
    return () => {
      cancelAnimationFrame(frame);
      timers.forEach(clearTimeout);
      window.removeEventListener("resize", soon);
      window.removeEventListener("scroll", soon, true);
      resize.disconnect();
      mutations.disconnect();
    };
  }, [place, step]);

  // Each step opens with focus on its main button, and its target scrolled into view.
  useEffect(() => {
    const [first] = tourTargets(step);
    first?.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
    const t = window.setTimeout(() => document.getElementById("tour-next")?.focus({ preventScroll: true }), 60);
    return () => clearTimeout(t);
  }, [step]);

  // Clicks inside the tour stay inside it: they do not count as "outside" for the gear menu on step 6.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const stop = (e: Event) => e.stopPropagation();
    root.addEventListener("pointerdown", stop);
    return () => root.removeEventListener("pointerdown", stop);
  }, []);

  const s = STEPS[step - 1];
  const scrim = "fixed z-40 bg-[rgba(15,23,42,0.55)]";
  return (
    <div ref={rootRef}>
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          aria-hidden
          ref={(el) => {
            scrimRefs.current[i] = el;
          }}
          className={scrim}
        />
      ))}
      <div ref={ringRef} aria-hidden className="pointer-events-none fixed z-40 rounded-2xl border-[3px] border-[#A5B4FC]" />
      <section
        ref={tipRef}
        id="tour-tip"
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        style={{ visibility: "hidden", left: 0, top: 0 }}
        className="fixed z-[41] w-[360px] rounded-[18px] border border-[#E5E7EB] bg-white px-[18px] pt-4 pb-3.5 text-ink"
      >
        <span ref={arrowRef} aria-hidden className="absolute h-3 w-3 rotate-45 border-solid border-[#E5E7EB] bg-white" />
        <div className="flex min-h-8 items-center gap-2">
          <p aria-live="polite" className="text-[13px] font-bold text-accent-deep">
            Tour · {step} of {LAST}
          </p>
          {step >= 2 && step <= 5 ? (
            <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11.5px] font-bold text-accent-deep">Demo</span>
          ) : null}
          {step < LAST ? (
            <button type="button" onClick={onEnd} className="ml-auto min-h-8 rounded-lg px-2 text-[13.5px] font-semibold text-muted hover:text-ink">
              Skip tour
            </button>
          ) : null}
        </div>
        <h2 id="tour-title" className="mt-1.5 text-[19px] leading-tight font-extrabold tracking-tight">
          {s.title}
        </h2>
        <p id="tour-body" className="mt-1.5 text-[15px] leading-normal text-body">
          {s.body}
        </p>
        <StepExtra key={step} step={step} />
        <div className="mt-3.5 flex items-center gap-2">
          <ol aria-label="Tour steps" className="mr-auto flex items-center gap-1.5">
            {STEPS.map((x, i) => (
              <li
                key={x.title}
                aria-current={i + 1 === step ? "step" : undefined}
                className={`h-[7px] rounded-full ${i + 1 === step ? "w-[18px] bg-accent" : i + 1 < step ? "w-[7px] bg-[#A5B4FC]" : "w-[7px] bg-[#E2E8F0]"}`}
              >
                <span className="sr-only">
                  Step {i + 1}
                  {i + 1 < step ? ", done" : i + 1 === step ? ", current" : ""}
                </span>
              </li>
            ))}
          </ol>
          {step > 1 ? (
            <button type="button" onClick={onBack} className="min-h-11 rounded-full border border-line-strong px-4 text-[14.5px] font-bold hover:bg-wash">
              Back
            </button>
          ) : null}
          <button
            id="tour-next"
            type="button"
            onClick={onNext}
            className="min-h-11 rounded-full bg-accent px-5 text-[14.5px] font-bold text-white hover:bg-accent-deep"
          >
            {step === LAST ? "Finish" : "Next"}
          </button>
        </div>
      </section>
    </div>
  );
}

// The step's own content and demo. Keyed by step, so going Back and forward starts each demo afresh.
function StepExtra({ step }: { step: number }) {
  switch (step) {
    case 1:
      return <p className="mt-2 text-sm font-semibold text-accent-deep">Try it: press Live events above.</p>;
    case 2:
      return <SearchDemo />;
    case 3:
      return <BidDemoBox />;
    case 4:
      return <AsksDemo />;
    case 5:
      return <NotificationDemo />;
    case 6:
      return <GearOpen />;
    default:
      return null;
  }
}

function SearchDemo() {
  // The question is typed into the real search box, never submitted, and cleared when the step ends.
  useEffect(() => {
    const input = searchBox();
    if (!input) return;
    const timers: number[] = [];
    if (reducedMotion()) input.value = DEMO_QUESTION;
    else
      for (let i = 1; i <= DEMO_QUESTION.length; i++) timers.push(window.setTimeout(() => (input.value = DEMO_QUESTION.slice(0, i)), 400 + i * 45));
    return () => {
      timers.forEach(clearTimeout);
      input.value = "";
    };
  }, []);
  return (
    <div className="mt-3 rounded-[14px] border border-line bg-wash px-3.5 py-3">
      <p className="text-[14.5px] leading-snug font-semibold">Drupal 7 reached end of life on 5 January 2025.</p>
      <ul className="mt-2 flex flex-wrap gap-1.5 text-[12.5px] font-semibold text-accent-deep">
        <li className="rounded-full border border-accent-line bg-white px-2.5 py-0.5">1 · Drush Hour article</li>
        <li className="rounded-full border border-accent-line bg-white px-2.5 py-0.5">2 · drupal.org</li>
      </ul>
    </div>
  );
}

function BidDemoBox() {
  const demo = useRef<BidDemo | null>(null);
  const [amounts, setAmounts] = useState<{ incoming: number; mine: number } | null>(null);
  const [placed, setPlaced] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(
      () => {
        const d = startBidDemo(bidPanel(), reducedMotion());
        demo.current = d;
        d.showIncoming();
        setAmounts({ incoming: d.incoming, mine: d.mine });
      },
      reducedMotion() ? 0 : 900,
    );
    return () => {
      clearTimeout(t);
      demo.current?.cleanup();
      demo.current = null;
    };
  }, []);

  if (!amounts) return <p className="mt-2 min-h-11 text-sm text-muted">Watch the panel on the left.</p>;
  return (
    <div className="mt-2.5 space-y-2">
      <p role="status" className="text-sm font-semibold text-accent-deep">
        A demo bid of ${amounts.incoming} just came in.
      </p>
      {placed ? (
        <p role="status" className="flex items-center gap-1.5 text-sm font-semibold text-accent-deep">
          <ArrowUp aria-hidden className="h-4 w-4" />
          Your demo bid leads. Nothing was sent.
        </p>
      ) : (
        <button
          type="button"
          onClick={() => {
            demo.current?.placeMine();
            setPlaced(true);
          }}
          className="min-h-11 rounded-full border border-accent-line bg-accent-soft px-4 text-[14.5px] font-bold text-accent-deep hover:bg-white"
        >
          Place a demo bid of ${amounts.mine}
        </button>
      )}
    </div>
  );
}

function AsksDemo() {
  const [voted, setVoted] = useState(false);
  const [solved, setSolved] = useState(false);
  return (
    <div className="mt-3 rounded-[14px] border border-line px-3.5 py-3">
      <div className="flex items-start gap-3">
        <button
          type="button"
          aria-label="Upvote this question"
          aria-pressed={voted}
          onClick={() => setVoted((v) => !v)}
          className={`flex min-h-11 min-w-11 flex-col items-center justify-center rounded-xl border text-[13px] font-bold ${voted ? "border-accent bg-accent-soft text-accent-deep" : "border-line-strong text-ink hover:bg-wash"}`}
        >
          <ArrowUp aria-hidden className="h-4 w-4" />
          {voted ? 25 : 24}
        </button>
        <p className="text-[14.5px] leading-snug font-bold">How do you keep config apart between dev and production?</p>
      </div>
      <div className="mt-2.5 border-t border-line pt-2.5">
        <p className="text-sm leading-snug text-body">Use Config Split, one split per environment.</p>
        <div className="mt-1.5 flex items-center gap-2">
          <span className="text-[13px] font-semibold text-muted">Tomás Herrera</span>
          <button
            type="button"
            aria-pressed={solved}
            onClick={() => setSolved((v) => !v)}
            className={`ml-auto flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-bold ${solved ? "border-tick bg-white text-tick" : "border-line-strong hover:bg-wash"}`}
          >
            {solved ? <Check aria-hidden className="h-4 w-4" /> : null}
            {solved ? "Solution" : "Mark as solution"}
          </button>
        </div>
        <p role="status" className="text-[13.5px] font-semibold text-ink empty:hidden">
          {solved ? (
            <span className="mt-1.5 flex items-center gap-1.5">
              <Check aria-hidden className="h-4 w-4 shrink-0 text-tick" />
              Marked as the solution. Tomás earns 20 Standing in Site building.
            </span>
          ) : null}
        </p>
      </div>
    </div>
  );
}

function NotificationDemo() {
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    let undo: (() => void) | null = null;
    const t = window.setTimeout(
      () => {
        undo = startBadgeDemo(menuLink("/notifications", "notifications"), reducedMotion());
        setArrived(true);
      },
      reducedMotion() ? 0 : 700,
    );
    return () => {
      clearTimeout(t);
      undo?.();
    };
  }, []);
  return (
    <div role="status" className="mt-3 min-h-[58px]">
      {arrived ? (
        <div className="flex items-start gap-3 rounded-[14px] border border-line bg-wash px-3.5 py-2.5">
          <ShieldAlert aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-accent-deep" />
          <span className="flex flex-col">
            <span className="text-[14.5px] font-bold">Security update for Webform</span>
            <span className="text-[13px] text-muted">drupal.org advisory · just now</span>
          </span>
        </div>
      ) : null}
    </div>
  );
}

function GearOpen() {
  // The gear menu opens on this step and closes when the member leaves it. The short wait lets the menu's own
  // state settle, so opening and closing in quick succession never leaves it the wrong way round.
  useEffect(() => {
    const t = window.setTimeout(() => setGearMenu(true), 0);
    return () => {
      clearTimeout(t);
      window.setTimeout(() => setGearMenu(false), 0);
    };
  }, []);
  return null;
}

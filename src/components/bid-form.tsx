"use client";
// Bid form (SP-01, SP-02), the sponsored line itself, and the Desk's reject and take-down form (SP-03).
// The line lives here, in a browser-safe file, so the form's preview is exactly what runs at the top of Today.
// Only signed-in members ever get the bid form; signed-out visitors see a "Sign in to bid" line instead (live-bid.tsx).
import { ArrowRight } from "lucide-react";
import Image from "next/image";
import { useActionState, useRef, useState } from "react";
import { placeBid, reviewBid, type BidState, type ReviewState } from "@/app/actions";
import { submitWithoutReset } from "./submit-without-reset";
import { SampleTag, buttonOutline, buttonSolid, initials } from "./ui";

// ---------------------------------------------------------------------------
// The sponsored line (SP-02, SP-04): the sponsor's words in Drush Hour's own template (Onboarding-Today board).
// Labelled Sponsored and set apart from articles: smaller type, no kicker, no byline, and the link is marked
// rel="sponsored". The logo, when there is one, sits where the initials would.
// ---------------------------------------------------------------------------

export type LineAd = { sponsorName: string; headline: string; line: string; logoUrl?: string | null; isSample?: boolean };

// onBid: only on Today's running line, which shows "Bid for this spot" as on the App-Today board. The bid form's
// preview leaves it out.
export function SponsoredLine({ ad, href, onBid }: { ad: LineAd; href: string | null; onBid?: () => void }) {
  const headline = ad.headline || "Your headline";
  const name = ad.sponsorName || "[Sponsor name]";
  return (
    <aside aria-label="Sponsored" className="flex gap-3.5 rounded-[20px] border border-line bg-white px-5 pt-4 pb-2.5">
      {ad.logoUrl ? (
        <Image
          src={ad.logoUrl}
          alt={`${name} logo`}
          width={44}
          height={44}
          unoptimized
          className="h-11 w-11 shrink-0 rounded-xl border border-line bg-white object-contain"
        />
      ) : (
        <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line bg-wash text-sm font-extrabold text-ink">
          {initials(ad.sponsorName || "?")}
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <div className="flex items-center gap-2 text-sm text-muted">
          <span className="min-w-0 truncate">
            Today is presented by <strong className="font-bold text-ink">{name}</strong>
          </span>
          {ad.isSample ? <SampleTag /> : null}
          <span className="ml-auto shrink-0 rounded-md border border-line-strong px-[7px] py-0.5 text-[11px] font-bold tracking-[0.06em] text-muted uppercase">
            Sponsored
          </span>
        </div>
        <span className="text-[15.5px] font-bold break-words">{headline}</span>
        <span className="text-[14.5px] leading-snug break-words text-muted">{ad.line || "One line about the offer."}</span>
        <div className="flex items-center gap-3">
          {href ? (
            // Through /go/sponsor/[id], which counts the click (SP-05) and sends the reader on. No cookies, no trackers.
            <a href={href} target="_blank" rel="sponsored noopener noreferrer" className="flex min-h-11 w-fit items-center gap-1.5 text-sm font-bold text-accent hover:underline">
              Learn more
              <span className="sr-only">: {headline} (opens in a new tab)</span>
              <ArrowRight aria-hidden className="h-4 w-4" />
            </a>
          ) : (
            <span className="flex min-h-11 items-center gap-1.5 text-sm font-bold text-accent">
              Learn more
              <ArrowRight aria-hidden className="h-4 w-4" />
            </span>
          )}
          {onBid ? (
            <button type="button" onClick={onBid} className="ml-auto flex min-h-11 items-center text-[13.5px] font-semibold text-muted hover:text-ink hover:underline">
              Bid for this spot
            </button>
          ) : null}
        </div>
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// The bid form
// ---------------------------------------------------------------------------

type Ad = { sponsorName: string; headline: string; line: string; url: string };
type Logo = { url: string; token: string };
type LogoStatus = { kind: "busy" | "ok" | "error"; text: string } | null;

// The same as LOGO_MAX_BYTES in src/lib/sponsor.ts, which a browser file cannot import. The server checks again.
const LOGO_MAX = 1024 * 1024;
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];

const field = "mt-1 w-full rounded-xl border border-line-strong bg-white px-3 py-2 text-[15px] outline-none focus:border-accent";

export function BidForm({
  minNextCents,
  lastAd,
  headlineMax,
  lineMax,
  onSaved,
}: {
  minNextCents: number;
  lastAd: (Ad & { logoUrl: string | null }) | null;
  headlineMax: number;
  lineMax: number;
  // Called once the bid is in, so the panel can show the bidder's new standing straight away.
  onSaved: (message: string) => Promise<void>;
}) {
  const [state, action, pending] = useActionState<BidState, FormData>(async (prev, formData) => {
    const result = await placeBid(prev, formData);
    if (result.saved) await onSaved(result.saved);
    return result;
  }, {});
  const minDollars = minNextCents / 100;
  const [amount, setAmount] = useState(String(minDollars));
  const [ad, setAd] = useState<Ad>(
    lastAd ? { sponsorName: lastAd.sponsorName, headline: lastAd.headline, line: lastAd.line, url: lastAd.url } : { sponsorName: "", headline: "", line: "", url: "" },
  );
  // A logo used on an earlier bid needs no signature: the server checks that this member used it before.
  const [logo, setLogo] = useState<Logo | null>(lastAd?.logoUrl ? { url: lastAd.logoUrl, token: "" } : null);
  const [logoStatus, setLogoStatus] = useState<LogoStatus>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // When someone else bids, the minimum rises: move the amount up with it.
  const [seenMin, setSeenMin] = useState(minDollars);
  if (seenMin !== minDollars) {
    setSeenMin(minDollars);
    if (Number(amount) < minDollars) setAmount(String(minDollars));
  }

  const set = (k: keyof Ad) => (e: React.ChangeEvent<HTMLInputElement>) => setAd((a) => ({ ...a, [k]: e.target.value }));
  const whole = /^\d+$/.test(amount) ? Number(amount).toLocaleString("en-GB") : null;

  async function pickLogo(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    const fail = (text: string) => {
      setLogoStatus({ kind: "error", text });
      input.value = "";
    };
    if (!LOGO_TYPES.includes(file.type)) return fail("Choose a PNG, JPEG or WebP file.");
    if (file.size > LOGO_MAX) return fail("The logo is over 1 MB. Choose a smaller file.");
    setLogoStatus({ kind: "busy", text: "Adding the logo…" });
    const body = new FormData();
    body.set("logo", file);
    try {
      const res = await fetch("/api/auction/logo", { method: "POST", body, headers: { accept: "application/json" } });
      const data = (await res.json()) as { ok: boolean; url?: string; token?: string; error?: string };
      if (!data.ok || !data.url) return fail(data.error ?? "The logo could not be added. Try again.");
      const added = { url: data.url, token: data.token ?? "" };
      setLogo(added);
      input.value = "";
      // Say so when it is not square: it still shows, inside a square.
      const img = new window.Image();
      img.onload = () =>
        setLogoStatus({
          kind: "ok",
          text: img.naturalWidth === img.naturalHeight ? "Logo added." : "Logo added. It is not square, so it is shown inside a square.",
        });
      img.onerror = () => setLogoStatus({ kind: "ok", text: "Logo added." });
      img.src = added.url;
    } catch {
      fail("The logo did not arrive. Check your connection and try again.");
    }
  }

  return (
    <form action={action} onSubmit={submitWithoutReset(action)} className="space-y-4" aria-describedby="bid-status">
      <div>
        <label htmlFor="amount" className="text-sm font-bold">
          Your bid, in US dollars
        </label>
        <div className="mt-1 flex items-center gap-2">
          <span aria-hidden className="text-lg font-bold text-muted">$</span>
          <input
            id="amount"
            name="amount"
            type="number"
            inputMode="numeric"
            min={minDollars}
            step={1}
            required
            autoFocus
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-36 rounded-xl border border-line-strong bg-white px-3 py-2 text-lg font-bold outline-none focus:border-accent"
          />
          <span className="text-sm text-muted">At least ${minDollars.toLocaleString("en-GB")}. Whole dollars.</span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3">
        <div>
          <label htmlFor="sponsorName" className="text-sm font-bold">
            Sponsor name
          </label>
          <input id="sponsorName" name="sponsorName" required maxLength={60} value={ad.sponsorName} onChange={set("sponsorName")} className={field} />
        </div>
        <div>
          <label htmlFor="headline" className="flex justify-between text-sm font-bold">
            Headline <span className="font-normal text-muted">{ad.headline.length}/{headlineMax}</span>
          </label>
          <input id="headline" name="headline" required maxLength={headlineMax} value={ad.headline} onChange={set("headline")} className={field} />
        </div>
        <div>
          <label htmlFor="line" className="flex justify-between text-sm font-bold">
            Line <span className="font-normal text-muted">{ad.line.length}/{lineMax}</span>
          </label>
          <input id="line" name="line" required maxLength={lineMax} value={ad.line} onChange={set("line")} className={field} />
        </div>
        <div>
          <label htmlFor="url" className="text-sm font-bold">
            Link
          </label>
          <input id="url" name="url" type="url" required placeholder="https://" value={ad.url} onChange={set("url")} className={field} />
        </div>
        <div>
          <label htmlFor="logo" className="text-sm font-bold">
            Logo <span className="font-normal text-muted">(optional)</span>
          </label>
          <p id="logo-help" className="text-sm text-muted">
            Square, PNG, JPEG or WebP, up to 1 MB. Without one, the line shows the sponsor&apos;s initials.
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {/* No name: the file goes to /api/auction/logo as soon as it is picked; the form carries its address. */}
            <input
              ref={fileInput}
              id="logo"
              type="file"
              accept={LOGO_TYPES.join(",")}
              aria-describedby="logo-help logo-status"
              onChange={(e) => void pickLogo(e.currentTarget)}
              className="text-sm file:mr-3 file:rounded-full file:border file:border-line-strong file:bg-white file:px-3 file:py-1.5 file:text-sm file:font-bold file:text-ink hover:file:bg-wash"
            />
            {logo ? (
              <button
                type="button"
                onClick={() => {
                  setLogo(null);
                  setLogoStatus({ kind: "ok", text: "Logo removed. The line shows the sponsor's initials." });
                  if (fileInput.current) fileInput.current.value = "";
                }}
                className={buttonOutline}
              >
                Remove logo
              </button>
            ) : null}
          </div>
          <p id="logo-status" aria-live="polite" className="mt-1 text-sm">
            {logoStatus ? <span className={logoStatus.kind === "error" ? "font-semibold text-warn" : "text-body"}>{logoStatus.text}</span> : null}
          </p>
          <input type="hidden" name="logoUrl" value={logo?.url ?? ""} />
          <input type="hidden" name="logoToken" value={logo?.token ?? ""} />
        </div>
      </div>

      <div>
        <p className="text-xs font-bold tracking-wide text-muted uppercase">Preview at the top of Today</p>
        <div className="mt-2 rounded-2xl bg-gap p-2">
          <SponsoredLine ad={{ ...ad, logoUrl: logo?.url ?? null }} href={null} />
        </div>
      </div>

      <label className="flex items-start gap-2.5 text-sm text-body">
        <input type="checkbox" name="agree" required className="mt-0.5 h-4 w-4 accent-accent" />
        <span>
          My bid is binding. If it is the highest bid at 00:00 UTC, my line runs at the top of Today for that whole day and I pay this
          amount. We&apos;ll send an invoice after it runs.
        </span>
      </label>

      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending || logoStatus?.kind === "busy"} className={buttonSolid}>
          {pending ? "Placing bid…" : whole ? `Place bid of $${whole}` : "Place bid"}
        </button>
      </div>
      <p id="bid-status" aria-live="polite" className="text-sm">
        {state.error ? <span className="font-semibold text-warn">{state.error}</span> : null}
        {state.saved ? <span className="font-semibold text-ink">{state.saved}</span> : null}
      </p>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Desk (SP-03): reject a bid, or take down the running line. A reason is required; the bidder is told it.
// Rendered on the Desk only, behind the Admin sign-in, and the action checks the Admin session again.
// ---------------------------------------------------------------------------

export function BidDecisionForm({ bidId, takeDown, label }: { bidId: number; takeDown: boolean; label: string }) {
  const [state, action, pending] = useActionState<ReviewState, FormData>(reviewBid, {});
  const verb = takeDown ? "Take down" : "Reject";
  const id = `reason-${takeDown ? "down" : "reject"}-${bidId}`;
  return (
    <form action={action} onSubmit={submitWithoutReset(action)} className="mt-2">
      <input type="hidden" name="bidId" value={bidId} />
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="sr-only">
          Reason for {label}, shown to the bidder
        </label>
        <input
          id={id}
          name="reason"
          required
          minLength={3}
          maxLength={200}
          placeholder="Reason, shown to the bidder"
          aria-describedby={`${id}-status`}
          className="min-w-0 flex-1 rounded-full border border-line-strong px-3 py-1.5 text-sm outline-none focus:border-accent"
        />
        <button type="submit" disabled={pending} className={takeDown ? buttonSolid : buttonOutline}>
          {pending ? (takeDown ? "Taking down…" : "Rejecting…") : verb}
        </button>
      </div>
      <p id={`${id}-status`} aria-live="polite" className="mt-1 text-sm">
        {state.error ? <span className="font-semibold text-warn">{state.error}</span> : null}
        {state.saved ? <span className="font-semibold text-ink">{state.saved}</span> : null}
      </p>
    </form>
  );
}

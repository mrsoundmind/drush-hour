"use client";
// The Notifications list with its four tabs (All, Security, Standing, Replies). Tabs filter in place.
// "Answered your question" shows under All and Replies (decision 8). Report outcomes, thank-you notes, sponsor
// news and appeal decisions show under All only. Every row links somewhere real: its own link, else a sensible
// page for its kind.
import Link from "next/link";
import { useEffect, useRef, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import { Award, BadgeCheck, CheckCheck, ExternalLink, Flag, Heart, Megaphone, MessageSquare, Scale, ShieldAlert } from "lucide-react";
import { markAllRead, markSeen } from "@/app/(site)/notifications/actions";
import { buttonOutline } from "@/components/ui";

export type NotificationRow = {
  id: number;
  kind: string;
  title: string;
  body: string;
  href: string | null;
  data: unknown;
  unread: boolean;
  time: string;
  dateTime: string;
};

// The extra parts a notification may carry in `data` (notify() callers fill what applies).
export type NotificationData = {
  tags?: Partial<Record<"helped" | "backed" | "new" | "changed", number>>;
  on?: { title: string; href: string };
  ask?: string;
  quote?: string;
  actor?: { name: string; slug?: string | null; byline?: string | null; tick?: string | null } | null;
  actions?: { label: string; href: string; external?: boolean }[];
  chip?: { label: string; href: string };
};

const TAG_LABELS = { helped: "Helped me", backed: "Backed up", new: "New to me", changed: "Changed my view" } as const;

type Tab = "all" | "sec" | "standing" | "replies";
const TABS: { key: Tab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "sec", label: "Security" },
  { key: "standing", label: "Standing" },
  { key: "replies", label: "Replies" },
];

function category(kind: string): Tab | "other" {
  if (kind === "security") return "sec";
  if (kind === "standing" || kind === "recap") return "standing";
  if (kind === "reply" || kind === "answer") return "replies";
  return "other";
}

// Thread replies (src/lib/thread.ts) send their own shape: authorName, role, affiliation, articleTitle, slug.
type ThreadData = { replyId?: number; slug?: string; articleTitle?: string; authorName?: string; role?: string | null; affiliation?: string | null };

function asData(d: unknown): NotificationData {
  if (!d || typeof d !== "object") return {};
  const x = d as NotificationData & ThreadData;
  if (x.authorName && !x.actor) {
    return {
      ...x,
      actor: { name: x.authorName, byline: [x.role, x.affiliation].filter(Boolean).join(" · ") || null },
      on: x.on ?? (x.slug && x.articleTitle ? { title: x.articleTitle, href: `/articles/${x.slug}${x.replyId ? `#reply-${x.replyId}` : ""}` } : undefined),
    };
  }
  return x;
}

function isExternal(href: string) {
  return /^https?:\/\//.test(href);
}

// Where a kind leads when its row carries no link of its own.
function fallbackHref(kind: string, profileHref: string | null): { label: string; href: string } | null {
  switch (kind) {
    case "standing":
      return profileHref ? { label: "See your receipts", href: `${profileHref}#receipts` } : null;
    case "recap":
      return profileHref ? { label: "See your month", href: `${profileHref}#receipts` } : null;
    case "answer":
      return { label: "Open Asks", href: "/asks" };
    case "report_outcome":
      return { label: "How reports are handled", href: "/how-replies-are-checked" };
    case "thanks":
      return profileHref ? { label: "See your thank-you notes", href: `${profileHref}#notes` } : null;
    case "sponsor":
      return { label: "See your bids", href: "/?bid=open" };
    case "appeal":
      return { label: "See your appeals", href: "/appeals" };
    case "security":
      return { label: "Projects you follow", href: "/follows" };
    default:
      return null;
  }
}

const LINK_LABEL: Record<string, string> = {
  standing: "See the receipt",
  recap: "See your month",
  answer: "Open Asks",
  reply: "Reply",
  report_outcome: "See what was decided",
  thanks: "See the note",
  sponsor: "See your bids",
  appeal: "See your appeals",
};

function defaultActions(n: NotificationRow, profileHref: string | null): NonNullable<NotificationData["actions"]> {
  if (!n.href) {
    const f = fallbackHref(n.kind, profileHref);
    // Security rows always show "Projects you follow" as their chip already.
    return f && n.kind !== "security" ? [f] : [];
  }
  if (n.kind === "security") {
    const host = isExternal(n.href) ? new URL(n.href).hostname.replace(/^www\./, "") : "";
    return [{ label: host === "drupal.org" ? "Read the advisory on drupal.org" : "Read the advisory", href: n.href, external: isExternal(n.href) }];
  }
  return [{ label: LINK_LABEL[n.kind] ?? "Open", href: n.href, external: isExternal(n.href) }];
}

const actionCls = "inline-flex h-8 items-center gap-1.5 rounded-full border border-line-strong bg-white px-3.5 text-[13.5px] font-bold text-ink hover:bg-wash";

function Icon({ n, d }: { n: NotificationRow; d: NotificationData }) {
  const base = "grid h-10 w-10 shrink-0 place-items-center rounded-full";
  if (n.kind === "security")
    return (
      <span aria-hidden className={`${base} border border-warn/30 bg-warn-soft text-warn`}>
        <ShieldAlert className="h-5 w-5" />
      </span>
    );
  if (n.kind === "standing" || n.kind === "recap")
    return (
      <span aria-hidden className={`${base} border border-accent-line text-accent`}>
        <Award className="h-5 w-5" />
      </span>
    );
  if ((n.kind === "reply" || n.kind === "answer") && d.actor?.name)
    return (
      <span aria-hidden className={`${base} bg-accent-soft text-sm font-bold text-accent-deep`}>
        {initials(d.actor.name)}
      </span>
    );
  if (n.kind === "report_outcome")
    return (
      <span aria-hidden className={`${base} border border-line-strong text-muted`}>
        <Flag className="h-5 w-5" />
      </span>
    );
  if (n.kind === "thanks")
    return (
      <span aria-hidden className={`${base} border border-accent-line text-accent`}>
        <Heart className="h-5 w-5" />
      </span>
    );
  if (n.kind === "sponsor")
    return (
      <span aria-hidden className={`${base} border border-line-strong text-muted`}>
        <Megaphone className="h-5 w-5" />
      </span>
    );
  if (n.kind === "appeal")
    return (
      <span aria-hidden className={`${base} border border-line-strong text-muted`}>
        <Scale className="h-5 w-5" />
      </span>
    );
  return (
    <span aria-hidden className={`${base} border border-line-strong text-muted`}>
      <MessageSquare className="h-5 w-5" />
    </span>
  );
}

function initials(name: string) {
  const w = name.replace(/\[|\]/g, "").split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "?") + (w.length > 1 ? w[w.length - 1][0] : "")).toUpperCase();
}

function Title({ n, d }: { n: NotificationRow; d: NotificationData }) {
  const a = d.actor;
  if (a?.name && n.title.startsWith(a.name)) {
    const rest = n.title.slice(a.name.length).trim();
    return (
      <span className="flex flex-wrap items-center gap-x-1.5 text-[15px]">
        {a.slug ? (
          <Link href={`/people/${a.slug}`} className="font-bold text-ink hover:underline">
            {a.name}
          </Link>
        ) : (
          <span className="font-bold">{a.name}</span>
        )}
        {a.tick ? (
          <span title={a.tick} className="inline-flex text-tick">
            <BadgeCheck aria-hidden className="h-4 w-4" strokeWidth={2.2} />
            <span className="sr-only">{a.tick}</span>
          </span>
        ) : null}
        <span className={n.kind === "reply" ? "text-body" : "font-bold"}>{rest}</span>
      </span>
    );
  }
  return <span className="text-[15px] font-bold">{n.title}</span>;
}

function Body({ n, d }: { n: NotificationRow; d: NotificationData }) {
  let content: ReactNode = n.body || null;
  if (n.kind === "answer" && d.ask) {
    content = (
      <>
        On <strong>{d.ask}</strong> If it solves it, mark it as the solution.
      </>
    );
  } else if (d.quote && d.on) {
    content = (
      <>
        &ldquo;{d.quote}&rdquo; · on{" "}
        <Link href={d.on.href} className="font-semibold text-accent-deep hover:underline">
          {d.on.title}
        </Link>
      </>
    );
  } else if (d.on) {
    content = (
      <>
        On{" "}
        <Link href={d.on.href} className="font-semibold text-accent-deep hover:underline">
          {d.on.title}
        </Link>
        {n.body.endsWith(".") ? "." : ""}
      </>
    );
  }
  return content ? <p className="text-[14.5px] leading-6 text-body">{content}</p> : null;
}

function Row({ n, profileHref }: { n: NotificationRow; profileHref: string | null }) {
  const d = asData(n.data);
  const actions = d.actions?.length ? d.actions : defaultActions(n, profileHref);
  const tags = d.tags ? (Object.entries(d.tags) as [keyof typeof TAG_LABELS, number][]).filter(([, v]) => v > 0) : [];
  return (
    <li className={`flex gap-3 py-4 pr-5 pl-3 ${n.unread ? "bg-accent-soft/60" : ""}`}>
      <span aria-hidden className={`mt-4 h-2 w-2 shrink-0 rounded-full ${n.unread ? "bg-accent" : "bg-transparent"}`} />
      <Icon n={n} d={d} />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {n.unread ? <span className="sr-only">Unread. </span> : null}
            <Title n={n} d={d} />
            {d.actor?.byline ? <span className="block text-[13.5px] text-muted">{d.actor.byline}</span> : null}
          </div>
          <time dateTime={n.dateTime} className="shrink-0 text-[13px] text-muted">
            {n.time}
          </time>
        </div>
        <Body n={n} d={d} />
        {tags.length ? (
          <span className="flex flex-wrap gap-x-3.5 gap-y-1 text-[13.5px] text-body">
            {tags.map(([k, v]) => (
              <span key={k}>
                {TAG_LABELS[k] ?? k} <span className="font-bold text-ink">{v}</span>
              </span>
            ))}
          </span>
        ) : null}
        {actions.length || d.chip || n.kind === "security" ? (
          <div className="flex flex-wrap gap-2 pt-1">
            {actions.map((x) =>
              x.external ? (
                <a key={x.href + x.label} href={x.href} target="_blank" rel="noreferrer" className={actionCls}>
                  {x.label}
                  <ExternalLink aria-hidden className="h-3.5 w-3.5" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              ) : (
                <Link key={x.href + x.label} href={x.href} className={actionCls}>
                  {x.label}
                </Link>
              ),
            )}
            {d.chip ? (
              <Link href={d.chip.href} className={actionCls}>
                {d.chip.label}
              </Link>
            ) : n.kind === "security" ? (
              <Link href="/follows" className={actionCls}>
                Projects you follow
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}

export function NotificationsView({ rows, sample, profileHref }: { rows: NotificationRow[]; sample: boolean; profileHref: string | null }) {
  const [tab, setTab] = useState<Tab>("all");
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const shown = rows.filter((n) => tab === "all" || category(n.kind) === tab);
  const fresh = shown.filter((n) => n.unread);
  const earlier = shown.filter((n) => !n.unread);
  const unread = rows.filter((n) => n.unread).length;

  // Reading the page marks these as read; this view keeps showing them as new until the next visit.
  const seen = useRef(false);
  useEffect(() => {
    if (seen.current) return;
    seen.current = true;
    const ids = rows.filter((n) => n.unread).map((n) => n.id);
    if (ids.length) void markSeen(ids);
  }, [rows]);

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const j = (i + d + TABS.length) % TABS.length;
    setTab(TABS[j].key);
    refs.current[j]?.focus();
  };

  return (
    <>
      <header className="sticky top-0 z-10 border-b border-line bg-white/95 px-5 pt-4 backdrop-blur">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-[22px] leading-7 font-extrabold tracking-tight">Notifications</h1>
            <p className="text-sm text-muted">{unread ? `${unread} new` : "Nothing new"} · security alerts always come first</p>
          </div>
          <MarkAllButton disabled={unread === 0} />
        </div>
        <div role="tablist" aria-label="Notification types" className="mt-2 flex gap-6">
          {TABS.map((t, i) => {
            const on = t.key === tab;
            return (
              <button
                key={t.key}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`tab-${t.key}`}
                aria-selected={on}
                aria-controls="notifications-panel"
                tabIndex={on ? 0 : -1}
                onClick={() => setTab(t.key)}
                onKeyDown={(e) => onKey(e, i)}
                className={`relative py-3 text-[15px] ${on ? "font-bold text-ink" : "font-medium text-muted hover:text-ink"}`}
              >
                {t.label}
                <span aria-hidden className={`absolute inset-x-0 bottom-0 h-1 rounded ${on ? "bg-accent" : "bg-transparent"}`} />
              </button>
            );
          })}
        </div>
      </header>
      <div id="notifications-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="px-3 py-3">
        <div className="overflow-hidden rounded-2xl border border-line bg-white">
          {shown.length === 0 ? (
            <p className="px-5 py-8 text-[15px] text-muted">
              {tab === "all" ? "Nothing in the last 7 days. Notifications here are about your work, your follows and your safety." : "Nothing of this kind in the last 7 days."}
            </p>
          ) : null}
          {fresh.length ? (
            <>
              <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-2.5">
                <h2 className="text-[15px] font-bold text-muted">New</h2>
                {sample ? <SampleBadge /> : null}
              </div>
              <ul aria-label="New notifications" className="divide-y divide-line border-y border-line">
                {fresh.map((n) => (
                  <Row key={n.id} n={n} profileHref={profileHref} />
                ))}
              </ul>
            </>
          ) : null}
          {earlier.length ? (
            <>
              <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-2.5">
                <h2 className="text-[15px] font-bold text-muted">Earlier this week</h2>
                {sample && !fresh.length ? <SampleBadge /> : null}
              </div>
              <ul aria-label="Earlier notifications" className="divide-y divide-line border-t border-line">
                {earlier.map((n) => (
                  <Row key={n.id} n={n} profileHref={profileHref} />
                ))}
              </ul>
            </>
          ) : null}
        </div>
        <p className="px-2 py-5 text-sm text-muted">
          That is everything from the last 7 days. Older notifications are in your receipts and replies on{" "}
          {profileHref ? (
            <Link href={profileHref} className="font-semibold text-accent hover:underline">
              your profile
            </Link>
          ) : (
            "your profile"
          )}
          .
        </p>
      </div>
    </>
  );
}

function SampleBadge() {
  return (
    <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-line-strong px-2 py-0.5 text-xs font-medium text-muted">
      Sample data
    </span>
  );
}

export function MarkAllButton({ disabled }: { disabled: boolean }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState(false);
  return (
    <span className="inline-flex items-center gap-2">
      <span role="status" className="text-sm font-semibold text-accent-deep empty:hidden">
        {done ? "All marked as read." : ""}
      </span>
      <button
        type="button"
        disabled={disabled || pending}
        onClick={() =>
          start(async () => {
            await markAllRead();
            setDone(true);
          })
        }
        className={buttonOutline}
      >
        <CheckCheck aria-hidden className="h-4 w-4" />
        Mark all as read
      </button>
    </span>
  );
}

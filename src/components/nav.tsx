"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bell, Compass, House, LogOut, MessageCircleQuestion, Search, Settings, ShieldCheck, Users } from "lucide-react";
import { useSignOut } from "./sign-out-buttons";
import { initials } from "./ui";

// Menu icons are Lucide (ISC licence), as on the canvas. Only screens that exist in this build are in the menu,
// so no item leads nowhere. Bid is not a menu item: it is the live panel under the menu (live-bid.tsx).
// Order as on the boards: Today, Notifications, Asks, Search, then Admin for editors. The Desk is inside Admin.
export function NavLinks({ isEditor, signedIn, unread = 0 }: { isEditor: boolean; signedIn: boolean; unread?: number }) {
  const path = usePathname();
  const items = [
    { href: "/", label: "Today", Icon: House, match: (p: string) => p === "/" || p.startsWith("/articles") },
    ...(signedIn ? [{ href: "/notifications", label: "Notifications", Icon: Bell, match: (p: string) => p.startsWith("/notifications") }] : []),
    { href: "/asks", label: "Asks", Icon: MessageCircleQuestion, match: (p: string) => p.startsWith("/asks") },
    { href: "/search", label: "Search", Icon: Search, match: (p: string) => p.startsWith("/search") },
  ];
  if (isEditor) {
    // Admin has its own sign-in; this only links to it. The Desk is there too.
    items.push({ href: "/admin", label: "Admin", Icon: ShieldCheck, match: () => false });
  }

  return (
    <nav aria-label="Main">
      <ul className="space-y-1">
        {items.map(({ href, label, Icon, match }) => {
          const current = match(path);
          return (
            <li key={href}>
              <Link
                href={href}
                data-tour={label === "Asks" ? "asks" : label === "Notifications" ? "notifications" : undefined}
                aria-current={current ? "page" : undefined}
                className={`flex items-center gap-3.5 rounded-full px-3 py-2.5 text-[15.5px] hover:bg-wash ${current ? "font-extrabold" : "font-medium"}`}
              >
                <Icon aria-hidden className="h-[21px] w-[21px]" strokeWidth={current ? 2.4 : 1.8} />
                {label}
                {label === "Notifications" && unread > 0 ? (
                  <span className="rounded-full bg-accent px-1.5 text-xs font-bold text-white">
                    {unread}
                    <span className="sr-only">, {unread} new</span>
                  </span>
                ) : null}
                {label === "Desk" || label === "Admin" ? <span className="text-xs font-medium text-muted">Staff</span> : null}
              </Link>
            </li>
          );
        })}
        {signedIn ? null : (
          <li className="px-3 pt-2 text-sm text-muted">Sign in to follow topics and search the articles.</li>
        )}
      </ul>
    </nav>
  );
}

// The name card at the foot of the menu. Its gear opens a short menu, with words, for Settings and Sign out:
// an unlabelled sign-out icon was too easy to miss. Escape or a click elsewhere closes it.
export function ProfileCard({ name, sub, href }: { name: string; sub: string; href: string | null }) {
  const { busy, signOut } = useSignOut();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const gear = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      gear.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const item = "flex w-full items-center gap-3 px-4 py-2.5 text-[15px] font-semibold hover:bg-wash disabled:opacity-50";
  return (
    <div ref={wrap} className="relative">
      {open ? (
        <div id="account-menu" className="absolute right-0 bottom-full left-0 mb-2 overflow-hidden rounded-2xl border border-line-strong bg-white py-1.5">
          <Link href="/settings" onClick={() => setOpen(false)} className={item}>
            <Settings aria-hidden className="h-[18px] w-[18px] text-muted" />
            Settings
          </Link>
          <Link href="/?tour=1" onClick={() => setOpen(false)} className={item}>
            <Compass aria-hidden className="h-[18px] w-[18px] text-muted" />
            Take the tour again
          </Link>
          {process.env.NODE_ENV !== "production" ? (
            <Link href="/sign-in?switch=1" onClick={() => setOpen(false)} className={item}>
              <Users aria-hidden className="h-[18px] w-[18px] text-muted" />
              Switch demo account
            </Link>
          ) : null}
          <button type="button" onClick={signOut} disabled={busy} className={item}>
            <LogOut aria-hidden className="h-[18px] w-[18px] text-muted" />
            {busy ? "Signing out…" : "Sign out"}
          </button>
        </div>
      ) : null}
      <div data-tour="name-card" className="flex items-center gap-2.5 rounded-full border border-line py-2 pr-1.5 pl-2">
        <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink text-sm font-bold text-white">
          {initials(name)}
        </span>
        <span className="min-w-0 flex-1">
          {href ? (
            <Link href={href} className="block truncate text-[15px] font-bold hover:underline" title={`${name}: your profile`}>
              {name}
            </Link>
          ) : (
            <span className="block truncate text-[15px] font-bold" title={name}>
              {name}
            </span>
          )}
          <span className="block truncate text-sm text-muted">{sub}</span>
        </span>
        <button
          ref={gear}
          type="button"
          data-tour="gear"
          aria-label="Settings and sign out"
          title="Settings and sign out"
          aria-expanded={open}
          aria-controls={open ? "account-menu" : undefined}
          onClick={() => setOpen((o) => !o)}
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-wash hover:text-ink ${open ? "bg-wash text-ink" : "text-muted"}`}
        >
          <Settings aria-hidden className="h-[19px] w-[19px]" strokeWidth={2} />
        </button>
      </div>
    </div>
  );
}

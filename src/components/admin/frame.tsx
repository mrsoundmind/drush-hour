import { Bot, Clock, ExternalLink, LayoutDashboard, LogOut, type LucideIcon, Newspaper, Trash2 } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { adminSignOut } from "@/app/admin/auth-actions";
import { AdminLogo } from "./logo";

export type AdminTab = "articles" | "desk" | "claude" | "bin" | "activity";

// The dark bar on the Admin sign-in and setup screens, before anyone is signed in (Admin-SignIn board):
// the white logo straight on navy, Admin, Staff only, and a way back for members.
export function AdminBar() {
  return (
    <header className="bg-[#0F172A] text-white">
      <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-4 px-6 py-3">
        <span className="flex items-center gap-3">
          <Link href="/admin" className="flex items-center py-1.5">
            <AdminLogo className="block h-auto w-[170px]" />
          </Link>
          <span className="text-xl font-extrabold tracking-[-0.02em]">Admin</span>
          <span className="rounded-full border border-[#475569] px-2.5 py-0.5 text-[12.5px] font-bold text-[#C7D2FE]">Staff only</span>
        </span>
        <Link href="/" className="flex min-h-11 items-center rounded-full border border-[#475569] px-4 text-sm font-bold text-white hover:bg-white/[0.06]">
          Not staff? Go to Drush Hour
        </Link>
      </div>
    </header>
  );
}

const TABS: { key: AdminTab; label: string; href: string; icon: LucideIcon }[] = [
  { key: "articles", label: "Articles", href: "/admin", icon: Newspaper },
  // The editors' queue, tomorrow's edition and the sponsor review. It moved here from the member site.
  { key: "desk", label: "Desk", href: "/admin/desk", icon: LayoutDashboard },
  { key: "claude", label: "Claude", href: "/admin/claude", icon: Bot },
  { key: "bin", label: "Bin", href: "/admin/bin", icon: Trash2 },
  { key: "activity", label: "Activity", href: "/admin/activity", icon: Clock },
];

// Every signed-in Admin screen: the dark staff menu on the left (canvas Admin boards), the screen in the
// middle, and an optional right column. No member menu and no member search here.
export function AdminFrame({
  name,
  active,
  counts,
  banner,
  children,
  aside,
}: {
  name: string;
  active: AdminTab;
  counts?: Partial<Record<AdminTab, number>>;
  banner?: ReactNode;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="flex min-h-screen">
      <nav
        aria-label="Admin"
        className="sticky top-0 flex h-screen w-[264px] shrink-0 flex-col gap-1 overflow-y-auto bg-[#0F172A] px-4 pt-[18px] pb-5 text-[#E2E8F0]"
      >
        <div className="flex flex-col items-start gap-3 px-1">
          <Link href="/admin" className="py-1.5">
            <AdminLogo className="block h-auto w-[170px]" />
          </Link>
          <span className="flex items-center gap-2">
            <span className="text-xl font-extrabold tracking-tight text-white">Admin</span>
            <span className="rounded-full border border-[#475569] px-2.5 py-0.5 text-[12.5px] font-bold text-[#C7D2FE]">Staff only</span>
          </span>
        </div>
        <ul className="mt-[22px] flex flex-col gap-[3px]">
          {TABS.map((t) => {
            const on = t.key === active;
            const Icon = t.icon;
            return (
              <li key={t.key}>
                <Link
                  href={t.href}
                  aria-current={on ? "page" : undefined}
                  className={`flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-[15.5px] ${on ? "bg-white/[0.12] font-bold text-white" : "font-medium text-[#CBD5E1] hover:bg-white/[0.06]"}`}
                >
                  <Icon aria-hidden className="h-5 w-5 shrink-0" />
                  {t.label}
                  {counts?.[t.key] !== undefined ? <span className="ml-auto text-[13px] font-semibold text-[#94A3B8]">{counts[t.key]}</span> : null}
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="mt-3.5 border-t border-[#1E293B] pt-3.5">
          <Link href="/" className="flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-[15px] font-semibold text-[#CBD5E1] hover:bg-white/[0.06]">
            <ExternalLink aria-hidden className="h-[19px] w-[19px] shrink-0" />
            Open Drush Hour
          </Link>
        </div>
        <div className="mt-auto flex flex-col gap-3 rounded-2xl bg-[#1E293B] p-3">
          <div className="flex items-center gap-3">
            <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[15px] font-extrabold text-[#0F172A]">
              {name.replace(/[^\p{L}\p{N}]/gu, "").charAt(0).toUpperCase() || "?"}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-[15px] font-bold text-white">{name}</span>
              <span className="text-[13.5px] text-[#94A3B8]">Editor</span>
            </span>
          </div>
          <form action={adminSignOut}>
            <button
              type="submit"
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full border border-[#475569] text-[14.5px] font-semibold text-white hover:bg-white/[0.06]"
            >
              <LogOut aria-hidden className="h-[17px] w-[17px]" />
              Sign out of Admin
            </button>
          </form>
        </div>
      </nav>
      <div className="min-w-0 flex-1">
        {banner}
        <div className="mx-auto flex max-w-[1120px] gap-6 px-6 py-6">
          <main className="min-w-0 flex-1">{children}</main>
          {aside ? <aside className="hidden w-[320px] shrink-0 space-y-4 xl:block">{aside}</aside> : null}
        </div>
      </div>
    </div>
  );
}

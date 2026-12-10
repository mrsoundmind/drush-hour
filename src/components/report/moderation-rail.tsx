// The right column on the moderation pages: where to read the rules, how replies are checked, reporting, appeals.
import Link from "next/link";
import { Card } from "../ui";

const LINKS = [
  { href: "/community-rules", label: "Community rules", note: "Six short rules every removal cites." },
  { href: "/how-replies-are-checked", label: "How replies are checked", note: "Who reads what, and when." },
  { href: "/report", label: "Report a problem", note: "Anything on Drush Hour, or illegal content." },
  { href: "/appeals", label: "Your appeals", note: "Ask another editor to look again." },
] as const;

export function ModerationRail({ current }: { current: (typeof LINKS)[number]["href"] }) {
  return (
    <Card className="px-5 py-5" label="Moderation">
      <h2 className="text-xl font-extrabold">How moderation works</h2>
      <ul className="mt-3 space-y-3">
        {LINKS.map((l) => (
          <li key={l.href}>
            {l.href === current ? (
              <span aria-current="page" className="block font-bold text-ink">
                {l.label}
              </span>
            ) : (
              <Link href={l.href} className="block font-bold text-accent hover:underline">
                {l.label}
              </Link>
            )}
            <span className="block text-sm text-muted">{l.note}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 border-t border-line pt-3 text-sm text-muted">People make every decision. Each one is logged with its reason, and the member it affects is told.</p>
    </Card>
  );
}

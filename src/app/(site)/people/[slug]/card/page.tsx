// The Standing card (App-Share), as a page sized for sharing: the last 12 months per topic and the marks, with a
// line signed by Drush Hour. ?c={credential} checks a shared copy against its signature.
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { ArrowLeft, CircleCheck, ExternalLink, TriangleAlert } from "lucide-react";
import { CopyButton } from "@/components/profile/profile-actions";
import { RailCard, StandingCardFace, plural, type CardFace } from "@/components/profile/profile-parts";
import { Columns } from "@/components/shell";
import { PageHeader, SampleTag, buttonOutline, buttonSolid } from "@/components/ui";
import { db, schema } from "@/db";
import { formatShortDate } from "@/lib/dates";
import { cardCode, firstName, isSampleUser, personCard, verifyCard } from "@/lib/profiles";
import { standingCard } from "@/lib/standing";
import { getViewer } from "@/lib/viewer";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

async function findClaimed(raw: string) {
  const slug = decodeURIComponent(raw).toLowerCase();
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const [row] = await db
    .select()
    .from(schema.subject)
    .where(and(eq(schema.subject.slug, slug), eq(schema.subject.kind, "person")))
    .limit(1);
  return row?.userId ? row : null;
}

export async function generateMetadata({ params }: Props) {
  const s = await findClaimed((await params).slug);
  return { title: s ? `${s.name}'s Standing card` : "Standing card" };
}

export default async function CardPage({ params, searchParams }: Props) {
  const [{ slug: raw }, sp, viewer] = await Promise.all([params, searchParams, getViewer()]);
  const s = await findClaimed(raw);
  if (!s?.userId) notFound();
  const here = `/people/${s.slug}`;
  const first = firstName(s.name);
  const own = viewer?.id === s.userId;
  const [person, current] = await Promise.all([personCard(s.userId), standingCard(s.userId, s.slug, s.name)]);
  if (!person) notFound();

  // A shared copy: check its signature, and that it is this person's card.
  const c = typeof sp.c === "string" ? sp.c : null;
  const shared = c ? verifyCard(c) : null;
  const check: "none" | "valid" | "invalid" = !c ? "none" : shared && shared.s === s.slug ? "valid" : "invalid";
  const shown = check === "valid" && shared ? { payload: shared, token: c! } : { payload: current.payload, token: current.token };
  const changed =
    check === "valid" && shared ? JSON.stringify([shared.t, shared.m]) !== JSON.stringify([current.payload.t, current.payload.m]) : false;

  const face: CardFace = {
    name: shown.payload.n,
    initials: person.initials,
    byline: person.byline,
    tick: person.tick,
    topics: shown.payload.t,
    marks: shown.payload.m,
    slug: s.slug,
    issued: shown.payload.d,
    code: cardCode(shown.token),
  };
  const credentialPath = `${here}/card?c=${shown.token}`;
  const site = (process.env.BETTER_AUTH_URL ?? "http://localhost:3071").replace(/\/$/, "");
  const linkedIn = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(`${site}${credentialPath}`)}`;

  const main = (
    <>
      <PageHeader title="Standing card" sub={`${s.name} · signed by Drush Hour`} />
      <div className="space-y-3 px-3 py-3">
        <div className="flex items-center justify-between gap-3 px-2">
          <Link href={here} className="inline-flex items-center gap-2 py-1 text-[15px] font-bold text-ink hover:underline">
            <ArrowLeft aria-hidden className="h-[18px] w-[18px]" />
            {own ? "Back to your profile" : `Back to ${first}'s profile`}
          </Link>
          {isSampleUser(s.userId) ? <SampleTag /> : null}
        </div>

        {check === "valid" ? (
          <p role="status" className="flex items-start gap-2 rounded-2xl border border-accent-line bg-accent-soft px-5 py-3 text-[15px] text-accent-deep">
            <CircleCheck aria-hidden className="mt-0.5 h-[18px] w-[18px] shrink-0" />
            <span>
              <strong>The credential checks out.</strong> Drush Hour signed these numbers for {s.name} on {formatShortDate(`${shown.payload.d}T12:00:00Z`)}.
              {changed ? " Standing has changed since then: the profile shows today's numbers and every receipt." : " They match today's numbers."}
            </span>
          </p>
        ) : check === "invalid" ? (
          <p role="alert" className="flex items-start gap-2 rounded-2xl border border-warn bg-warn-soft px-5 py-3 text-[15px] text-ink">
            <TriangleAlert aria-hidden className="mt-0.5 h-[18px] w-[18px] shrink-0 text-warn" />
            <span>
              <strong>This credential does not match Drush Hour&apos;s signature.</strong> The numbers in that link may have been changed. The card below is {s.name}&apos;s
              card as of today.
            </span>
          </p>
        ) : null}

        <StandingCardFace c={face} />

        <section aria-labelledby="h-credential" className="rounded-2xl border border-line bg-white px-5 py-5">
          <h2 id="h-credential" className="text-lg font-extrabold">
            The signed line
          </h2>
          <p className="mt-2 text-[15px] text-body">
            Drush Hour signs the card&apos;s numbers and date with a key only the server holds. The code {face.code} on the card is the start of that signature. A copy
            whose numbers were edited no longer matches, and the credential link says so.
          </p>
          <p className="mt-2 text-sm text-muted">
            {face.topics.length ? `${plural(face.topics.length, "topic", "topics")} over the last 12 months. ` : ""}Every point links to a receipt on the profile.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {own ? (
              <a href={linkedIn} target="_blank" rel="noopener noreferrer" className={buttonSolid}>
                Share on LinkedIn
                <ExternalLink aria-hidden className="h-4 w-4" />
                <span className="sr-only">(opens LinkedIn in a new tab)</span>
              </a>
            ) : null}
            <CopyButton path={credentialPath} label="Copy credential link" done="Credential link copied" />
            <Link href={`${here}#receipts`} className={buttonOutline}>
              See the receipts
            </Link>
          </div>
          {own ? (
            <p className="mt-3 text-sm text-muted">LinkedIn shows the link with your name. To post the card as a picture, take a screenshot of the card above.</p>
          ) : null}
        </section>
      </div>
    </>
  );

  const rail = viewer ? (
    <RailCard title="What the card shows" id="h-what">
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[15px] text-body">
        <li>Standing in up to three topics over the last 12 months, with the level in each.</li>
        <li>On the record picks, accepted corrections, solutions and thank-you notes.</li>
        <li>No overall score and no ranking. Standing cannot be bought.</li>
      </ul>
    </RailCard>
  ) : (
    <RailCard title="Join Drush Hour" id="h-join">
      <p className="mt-2 text-[15px] text-body">
        Editors pick the day&apos;s Drupal articles, and members earn Standing for what others got from their work. If you join from {first}&apos;s card and take part,{" "}
        {first} earns 5 Standing, once.
      </p>
      <p className="mt-3">
        <Link href={`${here}/card/join`} prefetch={false} className="text-[15px] font-bold text-accent hover:underline">
          Sign in to join Drush Hour
        </Link>
      </p>
    </RailCard>
  );

  return <Columns main={main} rail={rail} railLabel="About the Standing card" />;
}

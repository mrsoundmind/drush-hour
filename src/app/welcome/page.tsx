// Joining (Onboarding v2, big headings): /welcome is the welcome, three slides at /welcome, ?slide=2 and ?slide=3,
// then ?step=1 (name), 2 (follows) and 3 (emails). Where you are lives in the URL, so Back, refresh and the
// browser's back button all work. Each step saves as it goes; the slides save nothing.
import { redirect } from "next/navigation";
import { EmailsStep } from "@/components/onboarding/emails-step";
import { FollowsStep, type PreviewItem } from "@/components/onboarding/follows-step";
import { NameStep } from "@/components/onboarding/name-step";
import { WelcomeSlides } from "@/components/onboarding/welcome-slides";
import { WelcomeFrame } from "@/components/onboarding/welcome-frame";
import { followedAmong, getEditionPreview, getMemberFlags, getOnboardingSubjects, primarySubjectOf, type ChoiceSubject } from "@/lib/today";
import { requireViewer } from "@/lib/viewer";
import { reachedStep } from "@/lib/welcome-progress";

export const metadata = { title: "Welcome" };
// Moving between screens keeps the current one in place until the next is ready, instead of flashing a skeleton.
export const instant = false;

type Search = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const SLUG = /^[a-z0-9-]{1,200}$/;
const PATH = /^\/(?![/\\])[^\s\\]{0,300}$/;

// The board's five rows, used when no edition has been published yet. Each lists the picks that move it up.
// Images and read times are the seed articles' own.
const IMG = "/images/articles";
const SAMPLE_ROWS: { title: string; topic: string; image: string; readMinutes: number; lead?: boolean; matches: string[] }[] = [
  {
    title: "Drupal CMS 2.2.10 fixes installer failure after core 11.4.13",
    topic: "Drupal CMS",
    image: `${IMG}/drupal-cms-2-2-10-fixes-installer-failure.svg`,
    readMinutes: 1,
    lead: true,
    matches: [],
  },
  {
    title: "Drupal Association plans one website as the GitLab migration advances",
    topic: "Community",
    image: `${IMG}/drupal-association-plans-one-website.svg`,
    readMinutes: 3,
    matches: ["community"],
  },
  {
    title: "LocalGov Drupal seeks funding for a shared FOI disclosure module",
    topic: "LocalGov Drupal",
    image: `${IMG}/localgov-drupal-seeks-funding-for-foi-module.svg`,
    readMinutes: 2,
    matches: ["localgov-drupal", "site-building"],
  },
  {
    title: "WCAG 2.2 session at [DrupalCon name]: what changes for Drupal admin themes",
    topic: "Accessibility",
    image: `${IMG}/wcag-2-2-session-admin-themes.svg`,
    readMinutes: 2,
    matches: ["accessibility", "front-end", "gin"],
  },
  {
    title: "Security update for [module name]: [risk level] risk",
    topic: "Security",
    image: `${IMG}/security-update-module-placeholder.svg`,
    readMinutes: 1,
    matches: ["security", "drupal-core"],
  },
];

function url(step: number, from?: string, next?: string, slide = 1) {
  const q = new URLSearchParams();
  if (step > 0) q.set("step", String(step));
  else if (slide > 1) q.set("slide", String(slide));
  if (from) q.set("from", from);
  if (next) q.set("next", next);
  const s = q.toString();
  return s ? `/welcome?${s}` : "/welcome";
}

export default async function WelcomePage({ searchParams }: { searchParams: Search }) {
  const viewer = await requireViewer("/welcome");
  const [flags, sp] = await Promise.all([getMemberFlags(viewer.id), searchParams]);
  // Joining happens once: a member who has finished goes to Today.
  if (!flags || flags.onboardedAt) redirect("/");

  const raw = Number(one(sp.step) ?? 0);
  const step = Number.isInteger(raw) && raw >= 0 && raw <= 3 ? raw : 0;
  const fromRaw = one(sp.from);
  const nextRaw = one(sp.next);
  const from = fromRaw && SLUG.test(fromRaw) ? fromRaw : undefined;
  const next = nextRaw && PATH.test(nextRaw) ? nextRaw : undefined;
  // A step opened by its address before the earlier ones are done goes back to the furthest step reached.
  if (step > 1) {
    const reached = await reachedStep(viewer.id);
    if (step > reached) redirect(url(reached, from, next));
  }
  const rawSlide = Number(one(sp.slide) ?? 1);
  const slide = (Number.isInteger(rawSlide) && rawSlide >= 1 && rawSlide <= 3 ? rawSlide : 1) as 1 | 2 | 3;
  // Back from step 1 goes to the last slide.
  const back = step === 1 ? url(0, from, next, 3) : url(Math.max(0, step - 1), from, next);

  let body;
  if (step === 0) {
    body = (
      <WelcomeSlides
        slide={slide}
        backHref={slide > 1 ? url(0, from, next, slide - 1) : undefined}
        nextHref={slide < 3 ? url(0, from, next, slide + 1) : url(1, from, next)}
        skipHref={url(1, from, next)}
      />
    );
  } else if (step === 1) {
    // An email sign-in has no real name yet: Better Auth may fill it with the address's first part.
    const local = flags.email.split("@")[0];
    const initial = flags.name.trim() && flags.name.trim().toLowerCase() !== local.toLowerCase() ? flags.name.trim() : "";
    body = <NameStep initial={initial} from={from} next={next} backHref={back} />;
  } else if (step === 2) {
    const [{ topics, projects }, preview] = await Promise.all([getOnboardingSubjects(), getEditionPreview()]);
    const all: ChoiceSubject[] = [...topics, ...projects];
    const ids = all.map((s) => s.id);
    const already = await followedAmong(viewer.id, ids);
    let initial = already;
    if (initial.length === 0 && from) {
      const primary = await primarySubjectOf(from);
      if (primary && ids.includes(primary)) initial = [primary];
    }
    const bySlug = new Map(all.map((s) => [s.slug, s.id]));
    const items: PreviewItem[] = preview
      ? preview.map((r) => ({
          key: `a${r.id}`,
          title: r.title,
          topic: r.topic,
          imageUrl: r.imageUrl,
          readMinutes: r.readMinutes,
          lead: r.lead,
          editorPick: r.editorPick,
          matchIds: r.subjectIds,
        }))
      : SAMPLE_ROWS.map((r, i) => ({
          key: `s${i}`,
          title: r.title,
          topic: r.topic,
          imageUrl: r.image,
          readMinutes: r.readMinutes,
          lead: Boolean(r.lead),
          editorPick: true,
          matchIds: r.matches.map((m) => bySlug.get(m)).filter((x): x is number => x !== undefined),
        }));
    const sample = !preview || preview.some((r) => r.isSample);
    const plain = (s: ChoiceSubject) => ({ id: s.id, slug: s.slug, name: s.name });
    body = (
      <FollowsStep
        topics={topics.map(plain)}
        projects={projects.map(plain)}
        initial={initial}
        preview={items}
        sample={sample}
        from={from}
        next={next}
        backHref={back}
      />
    );
  } else {
    const { projects } = await getOnboardingSubjects();
    const mine = new Set(await followedAmong(viewer.id, projects.map((p) => p.id)));
    body = <EmailsStep projects={projects.filter((p) => mine.has(p.id)).map((p) => p.name)} from={from} next={next} backHref={back} />;
  }

  return (
    <WelcomeFrame from={from}>{body}</WelcomeFrame>
  );
}

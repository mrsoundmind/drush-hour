// Settings (AC-01, AC-04): what the signed-in member can see about their own account, everything Drush Hour holds
// about them as one download, and deleting the account.
import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, asc, count, desc, eq, gt, inArray, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { utcDate } from "@/lib/dates";
import { absUrl } from "@/lib/feeds";
import { AUCTION_CHANNEL } from "@/lib/sponsor";

const {
  user,
  account,
  session,
  verification,
  devOutbox,
  follow,
  subject,
  story,
  storySubject,
  correction,
  archiveQuestion,
  sponsorBid,
  adminCredential,
  reply,
  replyTag,
  ask,
  askAnswer,
  askVote,
  answerVote,
  askSave,
  standingReceipt,
  thankYouNote,
  honour,
  dismissal,
  roleCheck,
  notification,
  report,
  appeal,
  feedToken,
  company,
  profileRequest,
  event,
  eventSession,
  eventPresence,
  slidePhoto,
  emailSend,
} = schema;

export async function getAccountSettings(userId: string) {
  const now = new Date();
  const [[row], providers, [sessions], [follows]] = await Promise.all([
    db.select({ createdAt: user.createdAt }).from(user).where(eq(user.id, userId)).limit(1),
    db.select({ providerId: account.providerId }).from(account).where(eq(account.userId, userId)),
    db
      .select({ n: count() })
      .from(session)
      .where(and(eq(session.userId, userId), gt(session.expiresAt, now))),
    db.select({ n: count() }).from(follow).where(eq(follow.userId, userId)),
  ]);
  return {
    memberSince: row?.createdAt ?? now,
    github: providers.some((p) => p.providerId === "github"),
    // Includes this browser.
    activeSessions: sessions?.n ?? 1,
    follows: follows?.n ?? 0,
  };
}

// ---------------------------------------------------------------------------
// The former-member placeholder. A deleted member's public replies, answers and questions stay in their threads,
// so other people's replies under them still make sense; they move to this one account and read "Former member".
// It has an address nobody can receive mail at, so nobody can ever sign in as it, and it has no profile.
// ---------------------------------------------------------------------------

export const FORMER_MEMBER_ID = "former-member";
export const FORMER_MEMBER_NAME = "Former member";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function ensureFormerMember(tx: Tx) {
  const now = new Date();
  await tx
    .insert(user)
    .values({
      id: FORMER_MEMBER_ID,
      name: FORMER_MEMBER_NAME,
      // Random and on a reserved domain (RFC 2606), so a sign-in link can never be asked for or delivered.
      email: `former-member.${randomBytes(12).toString("hex")}@drush-hour.invalid`,
      emailVerified: false,
      role: "member",
      onboardedAt: now,
      tourDoneAt: now,
    })
    .onConflictDoNothing({ target: user.id });
}

// ---------------------------------------------------------------------------
// Download your data (AC-04): everything about the member, as JSON. Other people appear only by their public name.
// Secrets (sign-in tokens, the private feed link, Admin password and authenticator) are never in it.
// ---------------------------------------------------------------------------

const replyUrl = (r: { id: number; storySlug: string | null; eventSlug: string | null; sessionId: number | null }) =>
  r.storySlug
    ? absUrl(`/articles/${r.storySlug}#reply-${r.id}`)
    : r.eventSlug && r.sessionId
      ? absUrl(`/live/${r.eventSlug}/sessions/${r.sessionId}#reply-${r.id}`)
      : null;

export async function exportAccountData(userId: string) {
  const [u] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      image: user.image,
      role: user.role,
      onboardedAt: user.onboardedAt,
      tourDoneAt: user.tourDoneAt,
      emailMorning: user.emailMorning,
      emailWeekly: user.emailWeekly,
      emailReplies: user.emailReplies,
      lastSeenAt: user.lastSeenAt,
      headline: user.headline,
      bio: user.bio,
      githubLogin: user.githubLogin,
      companyId: user.companyId,
      workEmail: user.workEmail,
      workEmailVerifiedAt: user.workEmailVerifiedAt,
      referredBy: user.referredBy,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!u) return null;
  const replyRows = db
    .select({
      id: reply.id,
      storySlug: story.slug,
      storyTitle: story.title,
      sessionId: reply.sessionId,
      sessionTitle: eventSession.title,
      eventSlug: subject.slug,
      parentId: reply.parentId,
      body: reply.body,
      status: reply.status,
      reviewNote: reply.reviewNote,
      pinnedAt: reply.pinnedAt,
      onRecordAt: reply.onRecordAt,
      createdAt: reply.createdAt,
      updatedAt: reply.updatedAt,
    })
    .from(reply)
    .leftJoin(story, eq(story.id, reply.storyId))
    .leftJoin(eventSession, eq(eventSession.id, reply.sessionId))
    .leftJoin(event, eq(event.id, eventSession.eventId))
    .leftJoin(subject, eq(subject.id, event.subjectId));

  const [
    companyRow,
    referrer,
    providers,
    sessions,
    profile,
    follows,
    replies,
    tags,
    asks,
    answers,
    askVotes,
    answerVotes,
    saves,
    receipts,
    notesSent,
    notesReceived,
    bids,
    notifications,
    dismissals,
    roleChecks,
    reports,
    appeals,
    searches,
    corrections,
    requests,
    presence,
    photos,
    emails,
    feed,
    admin,
  ] = await Promise.all([
    u.companyId ? db.select({ name: subject.name }).from(company).innerJoin(subject, eq(subject.id, company.subjectId)).where(eq(company.id, u.companyId)) : [],
    u.referredBy ? db.select({ name: user.name }).from(user).where(eq(user.id, u.referredBy)) : [],
    db.select({ provider: account.providerId, createdAt: account.createdAt }).from(account).where(eq(account.userId, userId)),
    db
      .select({
        createdAt: session.createdAt,
        expiresAt: session.expiresAt,
        ipAddress: session.ipAddress,
        userAgent: session.userAgent,
      })
      .from(session)
      .where(eq(session.userId, userId))
      .orderBy(desc(session.createdAt)),
    db
      .select({
        slug: subject.slug,
        name: subject.name,
        claimedAt: subject.claimedAt,
      })
      .from(subject)
      .where(and(eq(subject.userId, userId), eq(subject.kind, "person"))),
    db
      .select({
        name: subject.name,
        slug: subject.slug,
        kind: subject.kind,
        followedAt: follow.createdAt,
      })
      .from(follow)
      .innerJoin(subject, eq(subject.id, follow.subjectId))
      .where(eq(follow.userId, userId))
      .orderBy(asc(follow.createdAt)),
    replyRows.where(eq(reply.userId, userId)).orderBy(asc(reply.createdAt)),
    db
      .select({
        replyId: replyTag.replyId,
        tag: replyTag.tag,
        createdAt: replyTag.createdAt,
      })
      .from(replyTag)
      .where(eq(replyTag.userId, userId))
      .orderBy(asc(replyTag.createdAt)),
    db
      .select({
        id: ask.id,
        title: ask.title,
        body: ask.body,
        topic: subject.name,
        solutionAnswerId: ask.solutionAnswerId,
        createdAt: ask.createdAt,
      })
      .from(ask)
      .innerJoin(subject, eq(subject.id, ask.topicId))
      .where(eq(ask.userId, userId))
      .orderBy(asc(ask.createdAt)),
    db
      .select({
        id: askAnswer.id,
        askId: askAnswer.askId,
        askTitle: ask.title,
        body: askAnswer.body,
        createdAt: askAnswer.createdAt,
      })
      .from(askAnswer)
      .innerJoin(ask, eq(ask.id, askAnswer.askId))
      .where(eq(askAnswer.userId, userId))
      .orderBy(asc(askAnswer.createdAt)),
    db.select({ askId: askVote.askId, value: askVote.value }).from(askVote).where(eq(askVote.userId, userId)),
    db.select({ answerId: answerVote.answerId, value: answerVote.value }).from(answerVote).where(eq(answerVote.userId, userId)),
    db.select({ askId: askSave.askId, createdAt: askSave.createdAt }).from(askSave).where(eq(askSave.userId, userId)),
    db
      .select({
        topic: subject.name,
        kind: standingReceipt.kind,
        points: standingReceipt.points,
        why: standingReceipt.why,
        detail: standingReceipt.detail,
        createdAt: standingReceipt.createdAt,
      })
      .from(standingReceipt)
      .innerJoin(subject, eq(subject.id, standingReceipt.topicId))
      .where(eq(standingReceipt.userId, userId))
      .orderBy(asc(standingReceipt.createdAt)),
    db
      .select({
        to: user.name,
        body: thankYouNote.body,
        createdAt: thankYouNote.createdAt,
      })
      .from(thankYouNote)
      .innerJoin(user, eq(user.id, thankYouNote.toUserId))
      .where(eq(thankYouNote.fromUserId, userId))
      .orderBy(asc(thankYouNote.createdAt)),
    db
      .select({
        from: user.name,
        body: thankYouNote.body,
        createdAt: thankYouNote.createdAt,
      })
      .from(thankYouNote)
      .innerJoin(user, eq(user.id, thankYouNote.fromUserId))
      .where(eq(thankYouNote.toUserId, userId))
      .orderBy(asc(thankYouNote.createdAt)),
    db
      .select({
        date: sponsorBid.date,
        amountCents: sponsorBid.amountCents,
        sponsorName: sponsorBid.sponsorName,
        headline: sponsorBid.headline,
        line: sponsorBid.line,
        url: sponsorBid.url,
        logoUrl: sponsorBid.logoUrl,
        impressions: sponsorBid.impressions,
        clicks: sponsorBid.clicks,
        review: sponsorBid.review,
        reviewNote: sponsorBid.reviewNote,
        createdAt: sponsorBid.createdAt,
      })
      .from(sponsorBid)
      .where(eq(sponsorBid.userId, userId))
      .orderBy(asc(sponsorBid.createdAt)),
    db
      .select({
        kind: notification.kind,
        title: notification.title,
        body: notification.body,
        href: notification.href,
        createdAt: notification.createdAt,
        readAt: notification.readAt,
      })
      .from(notification)
      .where(eq(notification.userId, userId))
      .orderBy(desc(notification.createdAt)),
    db.select({ key: dismissal.key, createdAt: dismissal.createdAt }).from(dismissal).where(eq(dismissal.userId, userId)),
    db
      .select({
        role: roleCheck.role,
        checkedAgainst: roleCheck.checkedAgainst,
        evidenceUrl: roleCheck.evidenceUrl,
        status: roleCheck.status,
        note: roleCheck.note,
        createdAt: roleCheck.createdAt,
        decidedAt: roleCheck.decidedAt,
      })
      .from(roleCheck)
      .where(eq(roleCheck.userId, userId))
      .orderBy(asc(roleCheck.createdAt)),
    db
      .select({
        reason: report.reason,
        replyId: report.replyId,
        askId: report.askId,
        askAnswerId: report.askAnswerId,
        url: report.url,
        status: report.status,
        decisionNote: report.decisionNote,
        createdAt: report.createdAt,
        decidedAt: report.decidedAt,
      })
      .from(report)
      .where(eq(report.reporterId, userId))
      .orderBy(asc(report.createdAt)),
    db
      .select({
        kind: appeal.kind,
        text: appeal.text,
        status: appeal.status,
        decisionNote: appeal.decisionNote,
        createdAt: appeal.createdAt,
        decidedAt: appeal.decidedAt,
      })
      .from(appeal)
      .where(eq(appeal.userId, userId))
      .orderBy(asc(appeal.createdAt)),
    db
      .select({
        question: archiveQuestion.question,
        answered: archiveQuestion.covered,
        createdAt: archiveQuestion.createdAt,
      })
      .from(archiveQuestion)
      .where(eq(archiveQuestion.userId, userId))
      .orderBy(asc(archiveQuestion.createdAt)),
    db
      .select({
        article: story.title,
        text: correction.text,
        status: correction.status,
        decisionNote: correction.decisionNote,
        createdAt: correction.createdAt,
      })
      .from(correction)
      .innerJoin(story, eq(story.id, correction.storyId))
      .where(eq(correction.proposedByUserId, userId))
      .orderBy(asc(correction.createdAt)),
    db
      .select({
        kind: profileRequest.kind,
        profile: subject.name,
        evidence: profileRequest.evidence,
        status: profileRequest.status,
        createdAt: profileRequest.createdAt,
      })
      .from(profileRequest)
      .innerJoin(subject, eq(subject.id, profileRequest.subjectId))
      .where(or(eq(profileRequest.userId, userId), eq(profileRequest.email, u.email))),
    db
      .select({ event: subject.name, since: eventPresence.createdAt })
      .from(eventPresence)
      .innerJoin(event, eq(event.id, eventPresence.eventId))
      .innerJoin(subject, eq(subject.id, event.subjectId))
      .where(eq(eventPresence.userId, userId)),
    db
      .select({
        session: eventSession.title,
        imageUrl: slidePhoto.imageUrl,
        imageAlt: slidePhoto.imageAlt,
        removedAt: slidePhoto.removedAt,
        createdAt: slidePhoto.createdAt,
      })
      .from(slidePhoto)
      .innerJoin(eventSession, eq(eventSession.id, slidePhoto.sessionId))
      .where(eq(slidePhoto.userId, userId)),
    db
      .select({
        kind: emailSend.kind,
        key: emailSend.key,
        sentAt: emailSend.sentAt,
      })
      .from(emailSend)
      .where(eq(emailSend.userId, userId))
      .orderBy(desc(emailSend.sentAt)),
    db.select({ createdAt: feedToken.createdAt }).from(feedToken).where(eq(feedToken.userId, userId)),
    db.select({ createdAt: adminCredential.createdAt }).from(adminCredential).where(eq(adminCredential.userId, userId)),
  ]);

  return {
    about: "Everything Drush Hour holds about you, as of exportedAt. Other people appear only by their public name.",
    format: "drush-hour-export/1",
    exportedAt: new Date().toISOString(),
    account: {
      id: u.id,
      name: u.name,
      email: u.email,
      emailVerified: u.emailVerified,
      image: u.image,
      role: u.role,
      memberSince: u.createdAt,
      updatedAt: u.updatedAt,
      lastSeenAt: u.lastSeenAt,
      onboardedAt: u.onboardedAt,
      tourDoneAt: u.tourDoneAt,
      githubLogin: u.githubLogin,
      workEmail: u.workEmail,
      workEmailConfirmedAt: u.workEmailVerifiedAt,
      company: companyRow[0]?.name ?? null,
      joinedThrough: referrer[0]?.name ?? null,
      signsInWith: ["Email link", ...providers.map((p) => (p.provider === "github" ? "GitHub" : p.provider))],
      adminAccess: admin[0] ? { since: admin[0].createdAt } : null,
    },
    profile: {
      url: profile[0] ? absUrl(`/people/${profile[0].slug}`) : null,
      name: profile[0]?.name ?? null,
      headline: u.headline,
      bio: u.bio,
    },
    emailChoices: {
      morningEdition: u.emailMorning,
      weeklyDigest: u.emailWeekly,
      repliesByEmail: u.emailReplies,
      securityAlerts: "Always on, for projects you follow",
    },
    signedInBrowsers: sessions,
    follows,
    replies: replies.map((r) => ({
      id: r.id,
      url: replyUrl(r),
      on: r.storyTitle ?? r.sessionTitle,
      inReplyTo: r.parentId,
      body: r.body,
      status: r.status,
      reviewNote: r.reviewNote,
      topInsight: Boolean(r.pinnedAt),
      onTheRecord: Boolean(r.onRecordAt),
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    })),
    tagsYouGave: tags,
    asks: asks.map((a) => ({ ...a, url: absUrl(`/asks/${a.id}`) })),
    answers: answers.map((a) => ({ ...a, url: absUrl(`/asks/${a.askId}`) })),
    votes: { asks: askVotes, answers: answerVotes },
    savedAsks: saves,
    standingReceipts: receipts,
    thankYouNotes: { sent: notesSent, received: notesReceived },
    sponsorBids: bids.map(({ amountCents, ...b }) => ({
      ...b,
      amount: `$${(amountCents / 100).toFixed(0)}`,
    })),
    notifications,
    closedCards: dismissals,
    roleChecks,
    reportsYouMade: reports,
    appeals,
    searches,
    correctionsYouProposed: corrections,
    profileRequests: requests,
    showingAtEvents: presence,
    slidePhotos: photos,
    emailsSent: emails,
    privateFeedLink: feed[0]
      ? {
          madeAt: feed[0].createdAt,
          note: "The link itself is left out: it works like a password. Copy it from Settings.",
        }
      : null,
  };
}

// ---------------------------------------------------------------------------
// Delete your account (AC-04)
// ---------------------------------------------------------------------------

export type DeletedAccount = {
  kept: {
    replies: number;
    answers: number;
    asks: number;
    notes: number;
    photos: number;
    bids: number;
  };
  withdrawnBids: number;
};

/**
 * Deletes the member for good, in one transaction:
 * - Public contributions stay, as "Former member": published (and removed) replies, Asks questions and answers,
 *   thank-you notes they wrote, slide photos, and sponsor bids for days that have run or are running.
 * - Everything else personal goes: the account, sign-ins, sessions in every browser, follows, tags, votes, saves,
 *   Standing, notifications, searches, role checks, appeals, held replies, open bids, the private feed, email
 *   records, pending sign-in links, and the profile (an editorially named profile stays, unclaimed, like any other).
 */
export async function deleteAccount(userId: string, now: Date = new Date()): Promise<DeletedAccount | null> {
  if (userId === FORMER_MEMBER_ID) return null;
  return db.transaction((tx) => deleteAccountIn(tx, userId, now));
}

// The same, inside a transaction the caller holds (the self-check runs it and rolls back).
export async function deleteAccountIn(tx: Tx, userId: string, now: Date = new Date()): Promise<DeletedAccount | null> {
  if (userId === FORMER_MEMBER_ID) return null;
  const [u] = await tx.select({ id: user.id, email: user.email }).from(user).where(eq(user.id, userId)).for("update");
  if (!u) return null;
  await ensureFormerMember(tx);
  const to = { userId: FORMER_MEMBER_ID };

  const replies = await tx
    .update(reply)
    .set(to)
    .where(and(eq(reply.userId, userId), inArray(reply.status, ["published", "removed"])))
    .returning({ id: reply.id });
  const answers = await tx.update(askAnswer).set(to).where(eq(askAnswer.userId, userId)).returning({ id: askAnswer.id });
  const asks = await tx.update(ask).set(to).where(eq(ask.userId, userId)).returning({ id: ask.id });
  const notes = await tx
    .update(thankYouNote)
    .set({ fromUserId: FORMER_MEMBER_ID })
    .where(eq(thankYouNote.fromUserId, userId))
    .returning({ id: thankYouNote.id });
  const photos = await tx.update(slidePhoto).set(to).where(eq(slidePhoto.userId, userId)).returning({ id: slidePhoto.id });

  // Bids: a day that has run or is running stays on the record; a bid in an auction still open is withdrawn.
  const today = utcDate(now);
  const withdrawn = await tx
    .delete(sponsorBid)
    .where(and(eq(sponsorBid.userId, userId), gt(sponsorBid.date, today)))
    .returning({ date: sponsorBid.date });
  const bids = await tx.update(sponsorBid).set(to).where(eq(sponsorBid.userId, userId)).returning({ id: sponsorBid.id });
  for (const date of new Set(withdrawn.map((b) => b.date))) await tx.execute(sql`select pg_notify(${AUCTION_CHANNEL}, ${date})`);

  // Accepted corrections keep their text, with the proposer's name taken off.
  await tx.update(correction).set({ proposedBy: FORMER_MEMBER_NAME }).where(eq(correction.proposedByUserId, userId));
  // Reports they made stay for the Desk, without who made them.
  await tx.update(report).set({ reporterEmail: null }).where(eq(report.reporterId, userId));
  await tx.delete(profileRequest).where(or(eq(profileRequest.userId, userId), eq(profileRequest.email, u.email)));

  // The profile: gone, unless articles, honours or events name the person, which are editorial and stay.
  const [profile] = await tx
    .select({ id: subject.id })
    .from(subject)
    .where(and(eq(subject.userId, userId), eq(subject.kind, "person")));
  if (profile) {
    const [named] = await tx.execute<{ named: boolean }>(sql`select (
      exists (select 1 from ${storySubject} where ${storySubject.subjectId} = ${profile.id})
      or exists (select 1 from ${honour} where ${honour.subjectId} = ${profile.id})
      or exists (select 1 from ${event} where ${event.hostSubjectId} = ${profile.id})
      or exists (select 1 from ${eventSession} where ${eventSession.speakerSubjectId} = ${profile.id})
    ) as named`);
    if (named?.named) await tx.update(subject).set({ userId: null, claimedAt: null }).where(eq(subject.id, profile.id));
    else await tx.delete(subject).where(eq(subject.id, profile.id));
  }

  // Pending sign-in links would make the account again; development mail copies hold the address.
  const needle = `"email":${JSON.stringify(u.email.toLowerCase())}`;
  await tx.delete(verification).where(sql`position(${needle} in lower(${verification.value})) > 0`);
  await tx.delete(devOutbox).where(eq(sql`lower(${devOutbox.to})`, u.email.toLowerCase()));

  // Everything else hangs off the user row and goes with it: sessions, follows, tags, votes, receipts,
  // notifications, searches, role checks, appeals, held replies, the feed link, email records and Admin access.
  await tx.delete(user).where(eq(user.id, userId));

  return {
    kept: {
      replies: replies.length,
      answers: answers.length,
      asks: asks.length,
      notes: notes.length,
      photos: photos.length,
      bids: bids.length,
    },
    withdrawnBids: withdrawn.length,
  };
}

// ---------------------------------------------------------------------------
// Changing your name and sign-in email (Settings, Account)
// ---------------------------------------------------------------------------

// The public name lives on the profile too; the profile's link (slug) stays the same, so shared links keep working.
export async function changeName(userId: string, name: string) {
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.update(user).set({ name, updatedAt: now }).where(eq(user.id, userId));
    await tx
      .update(subject)
      .set({ name })
      .where(and(eq(subject.userId, userId), eq(subject.kind, "person")));
  });
}

// A new sign-in email takes effect only from a link sent to it: proof the member can read that inbox. The link is
// signed, lasts an hour, and works once, because it names the address it changes from.
const EMAIL_LINK_MINUTES = 60;
type EmailChange = { u: string; from: string; to: string; exp: number };

function emailSecret() {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET is not set.");
  return s;
}
function emailSign(payload: string) {
  return createHmac("sha256", emailSecret()).update(`email-change|${payload}`).digest("base64url");
}

export function emailChangeToken(userId: string, from: string, to: string, now: Date = new Date()) {
  const payload = Buffer.from(
    JSON.stringify({
      u: userId,
      from,
      to,
      exp: now.getTime() + EMAIL_LINK_MINUTES * 60_000,
    } satisfies EmailChange),
  ).toString("base64url");
  return `${payload}.${emailSign(payload)}`;
}

export const EMAIL_CHANGE_PROBLEM: Record<"invalid" | "expired" | "other-account" | "used" | "taken", string> = {
  invalid: "This link is not complete. Open it from the email again, or ask for a new one in Settings.",
  expired: "This link is more than an hour old. Ask for a new one in Settings.",
  "other-account": "This link is for another account. Sign out, sign in as the account that asked for it, and open the link again.",
  used: "This link has been used, or your email changed since it was sent. Ask for a new one in Settings if you still need it.",
  taken: "Another account uses that email now. Choose another in Settings.",
};

export type EmailChangeCheck =
  | { ok: true; to: string }
  | {
      ok: false;
      why: "invalid" | "expired" | "other-account" | "used" | "taken";
    };

export async function checkEmailChange(token: string | null | undefined, userId: string, now: Date = new Date()): Promise<EmailChangeCheck> {
  if (!token || token.length > 1000) return { ok: false, why: "invalid" };
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return { ok: false, why: "invalid" };
  const want = Buffer.from(emailSign(payload));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return { ok: false, why: "invalid" };
  let c: EmailChange;
  try {
    c = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as EmailChange;
  } catch {
    return { ok: false, why: "invalid" };
  }
  if (typeof c.exp !== "number" || c.exp < now.getTime()) return { ok: false, why: "expired" };
  if (c.u !== userId) return { ok: false, why: "other-account" };
  const [u] = await db.select({ email: user.email }).from(user).where(eq(user.id, userId)).limit(1);
  if (!u || u.email !== c.from) return { ok: false, why: "used" };
  const [taken] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(sql`lower(${user.email})`, c.to.toLowerCase()))
    .limit(1);
  if (taken) return { ok: false, why: "taken" };
  return { ok: true, to: c.to };
}

export async function emailInUse(email: string) {
  const [taken] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(sql`lower(${user.email})`, email.toLowerCase()))
    .limit(1);
  return Boolean(taken);
}

// Applies a checked change. Pending sign-in links for the old address stop working.
export async function applyEmailChange(userId: string, from: string, to: string) {
  return db.transaction(async (tx) => {
    const rows = await tx
      .update(user)
      .set({ email: to, emailVerified: true, updatedAt: new Date() })
      .where(and(eq(user.id, userId), eq(user.email, from)))
      .returning({ id: user.id });
    if (rows.length === 0) return false;
    const needle = `"email":${JSON.stringify(from.toLowerCase())}`;
    await tx.delete(verification).where(sql`position(${needle} in lower(${verification.value})) > 0`);
    return true;
  });
}

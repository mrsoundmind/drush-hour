// Takes the sample data out of a database that now has real data (real-data plan, 8 Dec 2026). A dry run by default:
// it does the whole removal inside one transaction, counts every table before and after, and rolls it back, so the
// numbers it prints include everything that goes with a sample row. --apply does the same and keeps it.
//
//   npm run db:remove-samples              dry run
//   npm run db:remove-samples -- --apply   removes them
//
// What counts as sample:
//  - people with an @example.com address (every seeded person), with all they wrote, followed and did;
//  - articles marked is_sample, with their sources, replies, corrections and edition places;
//  - sponsor bids marked is_sample;
//  - editions with no real article left in them;
//  - made-up profiles, companies and events (person, company and event subjects that are not a real member's own
//    profile), and any subject whose name is a [placeholder], unless something real still points at it;
//  - dev mailbox messages to sample people.
// Kept: real articles (Bin included), topics and versions, real Drupal projects, Claude's sources, runs and checks,
// the Admin activity log, the test accounts (@drushhour.test) and sponsor days. The test accounts lose their follows
// of made-up subjects, so those follows do not keep the subjects (the Full demo account follows some, board S3a).
//
// --apply refuses unless a real editor (not @example.com, and not a test account on a .test or .invalid address) can
// sign in to Admin, so Admin stays reachable once the seeded editor is gone. Running it twice changes nothing the
// second time.
import { sql } from "drizzle-orm";
import { db } from "@/db";

const apply = process.argv.includes("--apply");
const SAMPLE_PEOPLE = sql`select id from "user" where email like '%@example.com'`;

class DryRun extends Error {}

type Counts = Map<string, number>;

async function counts(tx: Pick<typeof db, "execute">): Promise<Counts> {
  const rows = (await tx.execute(sql`
    select c.relname as name,
      (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %I', c.relname), false, true, '')))[1]::text::int as n
    from pg_class c join pg_namespace s on s.oid = c.relnamespace
    where s.nspname = 'public' and c.relkind = 'r' and c.relname not like '\\_\\_drizzle%'
    order by 1`)) as unknown as { name: string; n: number }[];
  return new Map(rows.map((r) => [r.name, r.n]));
}

async function main() {
  const [editor] = (await db.execute(sql`
    select count(*)::int as n from "user" u join admin_credential c on c.user_id = u.id
    where u.role = 'editor' and u.email not like '%@example.com' and u.email not like '%.test' and u.email not like '%.invalid'`)) as unknown as { n: number }[];
  if (apply && editor.n === 0) {
    console.error(
      "Not removed. No real editor can sign in to Admin yet, and the sample editor is about to go.\n" +
        "Run `npm run admin:invite -- <your email>`, set your password and authenticator, sign in to Admin once, then run this again.",
    );
    process.exit(1);
  }

  let before: Counts = new Map();
  let after: Counts = new Map();
  try {
    await db.transaction(async (tx) => {
      before = await counts(tx);
      // Editions whose every article is a sample: decided before the articles go.
      await tx.execute(sql`
        create temp table sample_edition on commit drop as
        select e.id from edition e
        where not exists (select 1 from edition_item i join story s on s.id = i.story_id where i.edition_id = e.id and not s.is_sample)`);
      await tx.execute(sql`delete from story where is_sample`);
      await tx.execute(sql`delete from sponsor_bid where is_sample`);
      await tx.execute(sql`delete from dev_outbox where "to" like '%@example.com'`);
      await tx.execute(sql`delete from "user" where id in (${SAMPLE_PEOPLE})`);
      await tx.execute(sql`delete from edition where id in (select id from sample_edition)`);
      await tx.execute(sql`
        delete from follow
        where user_id in (select id from "user" where email like '%@drushhour.test')
          and subject_id in (select id from subject where (kind in ('person', 'company', 'event') and user_id is null) or name like '[%')`);
      // Made-up subjects, unless something real still points at them. Their events and sessions go first: a
      // session can point at a subject twice (its event's subject and its speaker), which one delete cannot untangle.
      await tx.execute(sql`
        create temp table sample_subject on commit drop as
        select s.id from subject s
        where ((s.kind in ('person', 'company', 'event') and s.user_id is null) or s.name like '[%')
          and not exists (select 1 from story_subject x where x.subject_id = s.id)
          and not exists (select 1 from follow x where x.subject_id = s.id)
          and not exists (select 1 from ask x where x.topic_id = s.id)
          and not exists (select 1 from standing_receipt x where x.topic_id = s.id)
          and not exists (select 1 from security_advisory x where x.subject_id = s.id)`);
      await tx.execute(sql`delete from event_session where event_id in (select id from event where subject_id in (select id from sample_subject))`);
      await tx.execute(sql`delete from event where subject_id in (select id from sample_subject)`);
      await tx.execute(sql`delete from subject where id in (select id from sample_subject)`);
      after = await counts(tx);
      if (!apply) throw new DryRun();
    });
  } catch (error) {
    if (!(error instanceof DryRun)) throw error;
  }

  console.log(apply ? "Removed the sample data.\n" : "Dry run: nothing was changed. This is what --apply would remove.\n");
  const changed = [...before].filter(([name, n]) => (after.get(name) ?? n) !== n);
  if (!changed.length) console.log("No sample data left.");
  for (const [name, n] of changed) {
    const left = after.get(name) ?? n;
    console.log(`${name.padEnd(22)} ${String(n - left).padStart(5)} removed, ${left} left`);
  }
  if (!apply && editor.n === 0) console.log("\n--apply will refuse until a real editor can sign in to Admin (npm run admin:invite).");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

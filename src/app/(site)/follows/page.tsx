// Follows (MD-01): modules, Drupal versions, topics, companies, people and events.
import { FollowButton } from "@/components/follow-button";
import { Columns } from "@/components/shell";
import { Card, PageHeader, SampleTag, initials } from "@/components/ui";
import { getFollowBoard } from "@/lib/queries";
import { requireViewer } from "@/lib/viewer";

export const metadata = { title: "Follows" };

export default async function FollowsPage() {
  const viewer = await requireViewer("/follows");
  const groups = await getFollowBoard(viewer.id);
  const count = groups.reduce((n, g) => n + g.subjects.filter((s) => s.followed).length, 0);

  const main = (
    <>
      <PageHeader title="Follows" sub={count === 1 ? "You follow 1 thing" : `You follow ${count} things`} />
      <div className="space-y-3 px-3 py-3">
        {groups.map((g) =>
          g.subjects.length === 0 ? null : (
            <Card key={g.kind} className="px-5 py-5" label={g.title}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-extrabold">{g.title}</h2>
                  <p className="mt-1 text-sm text-muted">{g.note}</p>
                </div>
                <SampleTag />
              </div>
              {g.kind === "topic" || g.kind === "version" ? (
                <ul className="mt-4 flex flex-wrap gap-2">
                  {g.subjects.map((s) => (
                    <li key={s.id} className="flex items-center gap-2 rounded-full border border-line py-1 pr-1 pl-3">
                      <span className="text-[15px] font-semibold">{s.name}</span>
                      <FollowButton subjectId={s.id} name={s.name} followed={s.followed} />
                    </li>
                  ))}
                </ul>
              ) : (
                <ul className="mt-3 divide-y divide-line">
                  {g.subjects.map((s) => (
                    <li key={s.id} className="flex items-center gap-3 py-2.5">
                      <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-bold text-accent-deep">
                        {initials(s.name)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold">{s.name}</span>
                        {s.description ? <span className="block truncate text-sm text-muted">{s.description}</span> : null}
                      </span>
                      <FollowButton subjectId={s.id} name={s.name} followed={s.followed} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ),
        )}
      </div>
    </>
  );

  const rail = (
    <Card className="px-5 py-5">
      <h2 className="text-xl font-extrabold">What following changes</h2>
      <dl className="mt-3 space-y-3 text-[15px]">
        <div>
          <dt className="font-bold">Your 07:00 edition</dt>
          <dd className="text-body">Editors pick the articles; your follows decide which come first. It still ends with You&apos;re caught up.</dd>
        </div>
        <div>
          <dt className="font-bold">Articles editors did not pick</dt>
          <dd className="text-body">Up to five from your follows are added after the picks, never more.</dd>
        </div>
      </dl>
      <p className="mt-4 text-sm text-muted">There is no feed of everything. Nothing here is ranked by clicks.</p>
    </Card>
  );

  return <Columns main={main} rail={rail} railLabel="What following changes" />;
}

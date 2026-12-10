// "Use a test account" on the sign-in page (canvas boards S3 and S3a; development only): one button per test account. A
// plain form POST to /api/demo-sign-in, so the sign-in finishes with a full page load and its cookie is set.
import { TEST_ACCOUNTS } from "@/lib/demo-logins";

export function DemoLogins({ next }: { next: string }) {
  return (
    <section
      aria-labelledby="test-h"
      className="mt-6 flex flex-col gap-1 border-t border-line pt-5"
    >
      <h2 id="test-h" className="text-base font-extrabold">
        Use a test account
      </h2>
      <p className="text-sm leading-normal text-body">
        On this computer only. The first two start empty. Full demo comes with
        everything filled in.
      </p>
      <ul className="mt-2.5 divide-y divide-line overflow-hidden rounded-2xl border border-line">
        {TEST_ACCOUNTS.map((m, i) => (
          <li key={m.email}>
            <form
              method="post"
              action="/api/demo-sign-in"
              className={`flex items-center gap-3 px-3.5 py-3 ${m.kind === "filled" ? "bg-[#F5F7FF]" : ""}`}
            >
              <input type="hidden" name="email" value={m.email} />
              <input type="hidden" name="next" value={next} />
              <span
                aria-hidden
                className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-[13.5px] font-bold text-white ${m.kind === "filled" ? "bg-tick" : i === 0 ? "bg-accent" : "bg-ink"}`}
              >
                {m.initials}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-px">
                <span className="text-[15px] font-bold">{m.name}</span>
                <span className="text-sm leading-snug text-body">{m.what}</span>
              </span>
              <button
                type="submit"
                className="min-h-10 shrink-0 rounded-full border border-line-strong bg-white px-3.5 text-sm font-bold text-ink hover:bg-wash"
              >
                Sign in<span className="sr-only"> as {m.name}</span>
              </button>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}

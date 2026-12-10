// What an Admin page shows while it loads: the dark staff menu on the left and grey blocks where the content goes.
export function AdminLoading({ label = "Loading" }: { label?: string }) {
  return (
    <div aria-busy="true" aria-label={label} className="flex min-h-screen">
      <div className="sticky top-0 h-screen w-[264px] shrink-0 bg-[#0F172A]" />
      <div className="min-w-0 flex-1">
        <div className="mx-auto flex max-w-[1120px] gap-6 px-6 py-6">
          <div className="min-w-0 flex-1 space-y-4">
            <div className="h-10 w-2/3 animate-pulse rounded-full bg-line/60" />
            <div className="overflow-hidden rounded-2xl border border-line bg-white">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex gap-4 border-t border-line px-5 py-4 first:border-t-0">
                  <div className="h-[84px] w-[128px] shrink-0 animate-pulse rounded-[14px] bg-gap" />
                  <div className="flex-1 space-y-3 py-1">
                    <div className="h-4 w-1/3 animate-pulse rounded bg-gap" />
                    <div className="h-5 w-4/5 animate-pulse rounded bg-gap" />
                    <div className="h-8 w-1/2 animate-pulse rounded-full bg-gap" />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="hidden w-[320px] shrink-0 xl:block">
            <div className="h-[220px] rounded-2xl border border-line bg-white" />
          </div>
        </div>
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function PortalLoading({label}:{label:string}) {
  return <div role="status" className="min-h-screen bg-page">
    <div className="h-14 bg-navy" />
    <div className="mx-auto max-w-6xl p-5 sm:p-8">
      <p className="text-base font-semibold text-navy">{label}…</p>
      <div aria-hidden="true" className="mt-5 grid gap-4 motion-safe:animate-pulse sm:grid-cols-2 lg:grid-cols-3">
        {[0,1,2].map(i=><div key={i} className="rounded-xl border border-line bg-white p-5">
          <div className="mb-4 h-5 w-2/3 rounded bg-slate-200" />
          <div className="h-16 rounded bg-slate-100" />
        </div>)}
      </div>
    </div>
  </div>;
}

// Each page renders per request. This boundary shows a plain frame at once while the page loads.
export default function Loading() {
  return <main aria-busy="true" className="min-h-screen bg-gap px-6 py-14" />;
}

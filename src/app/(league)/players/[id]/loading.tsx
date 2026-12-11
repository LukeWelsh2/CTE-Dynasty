// The player page's placeholder: a neutral band, the tab strip and a few rows.
export default function Loading() {
  return (
    <div className="mx-auto max-w-3xl max-md:-mx-4 max-md:-mt-4" aria-busy="true" aria-label="Loading player">
      <div className="h-[196px] animate-pulse bg-track md:rounded-t-card" />
      <div className="flex h-12 items-center gap-6 border-b border-line px-4">
        {[64, 76, 44, 40, 60].map((w, i) => (
          <span key={i} className="h-3 animate-pulse rounded-chip bg-sunken" style={{ width: w }} />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2 px-4 pt-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[72px] animate-pulse rounded-tile bg-sunken" />
        ))}
      </div>
      <div className="space-y-3 px-4 pt-6">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-10 animate-pulse rounded-md bg-sunken" />
        ))}
      </div>
    </div>
  );
}

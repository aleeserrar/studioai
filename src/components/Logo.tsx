// StudioAI wordmark: a dark rounded square with a spark, then "Studio" + "AI" in mint.
export function Logo({ big = false }: { big?: boolean }) {
  const box = big ? 'h-10 w-10 rounded-xl' : 'h-7 w-7 rounded-lg'
  return (
    <span className={`inline-flex items-center gap-2 font-bold tracking-tight ${big ? 'text-3xl' : 'text-[17px]'}`}>
      <span aria-hidden className={`grid place-items-center bg-ink text-paper ${box}`}>
        <svg viewBox="0 0 24 24" className={big ? 'h-6 w-6' : 'h-4 w-4'} fill="currentColor">
          <path d="M12 2l2.2 6.3L20.5 10.5l-6.3 2.2L12 19l-2.2-6.3L3.5 10.5l6.3-2.2z" />
          <circle cx="19" cy="19" r="2" />
        </svg>
      </span>
      <span>
        Studio<span className="text-mint">AI</span>
      </span>
    </span>
  )
}

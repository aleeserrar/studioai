// StudioAI wordmark: an accent square with a spark, then "StudioAI".
export function Logo({ big = false }: { big?: boolean }) {
  const box = big ? 'h-9 w-9 rounded-[10px]' : 'h-7 w-7 rounded-lg'
  return (
    <span className={`inline-flex items-center gap-2 font-semibold tracking-[-0.01em] text-ink ${big ? 'text-2xl' : 'text-[15px]'}`}>
      <span aria-hidden className={`grid place-items-center bg-mint text-white ${box}`}>
        <svg viewBox="0 0 24 24" className={big ? 'h-5 w-5' : 'h-4 w-4'} fill="currentColor">
          <path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z" />
        </svg>
      </span>
      StudioAI
    </span>
  )
}

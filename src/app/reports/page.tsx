'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useApp } from '@/components/AppProvider'
import { Icon } from '@/components/Icon'
import type { ReportMeta } from '@/lib/store'

export default function Reports() {
  const { store, user } = useApp()
  const [list, setList] = useState<ReportMeta[] | null>(null)

  useEffect(() => {
    if (user) store.listReports().then(setList, () => setList([]))
  }, [store, user])

  const tone = (x: number | null | undefined) => ((x ?? 0) >= 7.5 ? 'bg-ok/12 text-ok' : (x ?? 0) >= 5.5 ? 'bg-med/12 text-med' : 'bg-high/12 text-high')

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">Rapports</h1>
          <p className="mt-1 text-muted">Tes avis design, du plus récent au plus ancien.</p>
        </div>
        <Link href="/" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-mint px-3.5 text-sm font-semibold text-white hover:bg-mint-dark">
          <Icon name="review" size={16} />
          Nouvel avis
        </Link>
      </div>

      {list === null && (
        <ul className="mt-6 space-y-2" aria-busy>
          {[0, 1, 2].map((k) => (
            <li key={k} className="h-[68px] animate-pulse rounded-xl border border-edge bg-surface" />
          ))}
        </ul>
      )}

      {list?.length === 0 && (
        <div className="mt-6 rounded-xl border border-dashed border-edge bg-surface px-6 py-12 text-center">
          <span className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-accent-soft text-link">
            <Icon name="review" />
          </span>
          <p className="mt-3 font-medium">Aucun avis pour l’instant</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
            Dans l’assistant, dépose ou colle (⌘V) un visuel, puis clique sur Design : le rapport apparaîtra ici.
          </p>
        </div>
      )}

      {!!list?.length && (
        <ul className="mt-6 overflow-hidden rounded-xl border border-edge bg-surface">
          {list.map((r) => (
            <li key={r.id} className="border-b border-edge last:border-b-0">
              <Link href={`/reports/view?id=${r.id}`} className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-sunken">
                <span className={`tabular grid h-10 w-12 shrink-0 place-items-center rounded-lg text-[15px] font-semibold ${tone(r.score)}`}>
                  {r.score ?? '–'}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">{r.file}</span>
                <span className="tabular text-xs text-muted">
                  {new Date(r.createdAt).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}

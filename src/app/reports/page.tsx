'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useApp } from '@/components/AppProvider'
import type { ReportMeta } from '@/lib/store'

export default function Reports() {
  const { store, user } = useApp()
  const [list, setList] = useState<ReportMeta[] | null>(null)

  useEffect(() => {
    if (user) store.listReports().then(setList, () => setList([]))
  }, [store, user])

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold">🎨 Avis design</h1>
      <p className="mt-1 text-sm text-muted">Dépose ou colle une image dans la bulle de l’assistant, puis clique sur 🎨 Design.</p>
      <ul className="mt-6 divide-y divide-edge rounded-2xl border border-edge bg-white">
        {list === null && <li className="p-4 text-muted">…</li>}
        {list?.length === 0 && <li className="p-4 text-muted">Aucun avis pour l’instant.</li>}
        {list?.map((r) => (
          <li key={r.id}>
            <Link href={`/reports/view?id=${r.id}`} className="flex items-center gap-4 p-4 hover:bg-paper">
              <span
                className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-sm font-bold text-white ${
                  (r.score ?? 0) >= 7.5 ? 'bg-mint' : (r.score ?? 0) >= 5.5 ? 'bg-med' : 'bg-high'
                }`}
              >
                {r.score ?? '–'}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">{r.file}</span>
              <span className="text-xs text-muted">{new Date(r.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}

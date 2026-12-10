'use client'
// One design review: image + exact measurements, score, criteria, strengths, fixes. Download as PDF or Markdown.
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import type { CritiqueReport } from '@/lib/critique'
import type { StoredReport } from '@/lib/store'
import { useApp } from './AppProvider'

const CRIT_FR: Record<string, string> = {
  'Message & purpose': 'Message et objectif',
  'Visual hierarchy': 'Hiérarchie visuelle',
  'Composition & balance': 'Composition et équilibre',
  Typography: 'Typographie',
  'Color & contrast': 'Couleur et contraste',
  'Craft & consistency': 'Finition et cohérence',
  'Scalability (small sizes)': 'Lisibilité en petit',
  'Simplicity & memorability': 'Simplicité, mémorisation',
  Distinctiveness: 'Singularité',
  Usability: 'Utilisabilité',
}
const KIND_FR: Record<string, string> = {
  logo: 'Logo',
  'poster / flyer': 'Affiche / flyer',
  'social media post': 'Post réseaux sociaux',
  'UI / web screen': 'Écran UI / web',
  illustration: 'Illustration',
  photo: 'Photo',
  packaging: 'Packaging',
  'presentation slide': 'Slide de présentation',
  other: 'Autre',
}
const PRIO: Record<string, [string, string]> = {
  high: ['Haute', 'bg-high border-l-high'],
  medium: ['Moyenne', 'bg-med border-l-med'],
  low: ['Basse', 'bg-low border-l-low'],
}
const wcagFr = (w: string) => (w === 'fails' ? 'insuffisant' : w === 'AA large text / graphics only' ? 'AA grand texte / graphisme' : w)
const wcagCls = (w: string) => (w === 'AA' || w === 'AAA' ? 'text-mint' : w === 'fails' ? 'text-high' : 'text-med')
const pct = (x?: number) => `${Math.round((x || 0) * 100)} %`

export function toMarkdown(r: CritiqueReport) {
  const m = r.measured
  const L: string[] = []
  L.push(`# Avis design — ${r.file}`, '', `**${r.score}/10** · ${KIND_FR[r.kind] || r.kind} · ${new Date(r.at).toLocaleString('fr-FR')}`, '', r.verdict, '')
  L.push('## Ce que je vois', '', r.seen, '')
  if (r.context) L.push(`Contexte donné : ${r.context}`, '')
  else if (r.purposeAssumed) L.push(`Objectif supposé : ${r.purposeAssumed}`, '')
  L.push('## Mesures', '', `- Taille : ${m.pixels} · fond ${m.background} · espace vide ${pct(m.emptySpaceShare)}`)
  if (m.palette.length) L.push(`- Palette : ${m.palette.map((c) => `${c.hex} (${pct(c.share)})`).join(', ')}`)
  for (const c of m.contrastVsBackground.filter((x) => x.ratio >= 1.5)) L.push(`- Contraste ${c.color} sur ${m.background} : ${c.ratio}:1 (${wcagFr(c.wcag)})`)
  L.push('', '## Critères')
  for (const c of r.criteria) L.push(`- ${CRIT_FR[c.name] || c.name} : ${c.score}/5 — ${c.comment} (${c.evidence})`)
  L.push('', '## Points forts')
  for (const s of r.strengths) L.push(`- ${s.point} (${s.evidence})`)
  L.push('', '## À corriger, par priorité')
  for (const i of r.issues) L.push(`- [${PRIO[i.priority]?.[0] || i.priority}] ${i.problem} — ${i.where}. Pourquoi : ${i.why}. Correction : ${i.fix}`)
  if (r.uncertain.length) L.push('', '## Ce que je ne peux pas juger', ...r.uncertain.map((u) => `- ${u}`))
  L.push('', `_Note = moyenne des critères × 2 · ${r.model} · StudioAI_`)
  return L.join('\n') + '\n'
}

function download(name: string, text: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

export function ReportView() {
  const { store, user } = useApp()
  const id = useSearchParams().get('id') || ''
  const router = useRouter()
  const [data, setData] = useState<StoredReport | null | undefined>(undefined)

  useEffect(() => {
    if (user && id) store.getReport(id).then(setData, () => setData(null))
  }, [store, user, id])

  if (data === undefined) return <div className="p-10 text-center text-muted">…</div>
  if (!data) return <div className="p-10 text-center text-muted">Rapport introuvable.</div>
  const r = data.report
  const m = r.measured
  const base = r.file.replace(/\.[^.]+$/, '')

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="no-print mb-5 flex flex-wrap items-center gap-2">
        <Link href="/reports" className="text-sm text-muted hover:text-ink">
          ← Tous les avis
        </Link>
        <div className="ml-auto flex gap-2">
          <button
            onClick={() => {
              const old = document.title
              document.title = `Avis design - ${base}` // the PDF's default file name
              window.print()
              document.title = old
            }}
            className="rounded-lg bg-mint px-3 py-1.5 text-sm font-semibold text-white hover:bg-mint-dark"
          >
            ⬇ PDF
          </button>
          <button onClick={() => download(`Avis design - ${base}.md`, toMarkdown(r))} className="rounded-lg border border-edge bg-white px-3 py-1.5 text-sm hover:bg-paper">
            ⬇ Markdown
          </button>
          <button onClick={() => navigator.clipboard.writeText(toMarkdown(r))} className="rounded-lg border border-edge bg-white px-3 py-1.5 text-sm hover:bg-paper">
            ⧉ Copier
          </button>
          <button
            onClick={async () => {
              if (!confirm('Supprimer cet avis ?')) return
              await store.deleteReport(data.id)
              router.replace('/reports')
            }}
            className="rounded-lg border border-edge px-3 py-1.5 text-sm text-muted hover:text-high"
            title="Supprimer"
          >
            🗑
          </button>
        </div>
      </div>

      <h1 className="print-only mb-3 text-lg font-bold">
        Avis design — {r.file} · {new Date(r.at).toLocaleDateString('fr-FR')}
      </h1>

      <div className="report-grid grid items-start gap-7 md:grid-cols-[minmax(240px,34%)_1fr]">
        <aside className="md:sticky md:top-20">
          {data.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={data.imageUrl}
              alt=""
              className="mb-4 max-h-[46vh] w-full rounded-xl border border-edge bg-[repeating-conic-gradient(#f1e9dc_0%_25%,#fff_0%_50%)] bg-[length:16px_16px] object-contain"
            />
          )}
          <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-muted">Mesures (exactes)</h2>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {m.palette.map((c) => (
              <div key={c.hex} className="flex flex-col items-center text-[10px] text-muted" title={`${c.hex} · ${pct(c.share)}`}>
                <i className="mb-0.5 block h-8 w-8 rounded-lg border border-black/10" style={{ background: c.hex }} />
                {c.hex}
              </div>
            ))}
          </div>
          <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[12.5px]">
            {(
              [
                ['Taille', m.pixels],
                ['Format', m.nearestFormat === 'none (custom ratio)' ? `ratio ${m.aspect} (sur mesure)` : `${m.nearestFormat} (${m.aspect})`],
                ['Fond', m.background],
                ['Espace vide', pct(m.emptySpaceShare)],
                m.weightCenter && [
                  'Poids visuel',
                  `${m.weightCenter.x < 0.45 ? 'à gauche' : m.weightCenter.x > 0.55 ? 'à droite' : 'centré'}, ${
                    m.weightCenter.y < 0.45 ? 'en haut' : m.weightCenter.y > 0.55 ? 'en bas' : 'au milieu'
                  } (${m.weightCenter.x} ; ${m.weightCenter.y})`,
                ],
                m.contentBox && ['Marges', `G ${pct(m.contentBox.left)} · D ${pct(m.contentBox.right)} · H ${pct(m.contentBox.top)} · B ${pct(m.contentBox.bottom)}`],
                ['Symétrie G/D', String(m.leftRightSymmetry)],
                ['Saturation moy.', pct(m.meanSaturation)],
              ].filter(Boolean) as [string, string][]
            ).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <h2 className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-muted">Contraste avec le fond</h2>
          <p className="mb-2 text-[11.5px] text-muted">Ratio WCAG de chaque couleur sur le fond. Texte courant : 4,5:1 minimum ; grand texte et pictos : 3:1.</p>
          <table className="w-full text-xs">
            <tbody>
              {m.contrastVsBackground
                .filter((c) => c.ratio >= 1.5)
                .map((c) => (
                  <tr key={c.color} className="avoid-break border-b border-edge">
                    <td className="py-1">
                      <span className="rounded-md border border-black/10 px-1.5 font-semibold" style={{ background: m.background, color: c.color }}>
                        Aa
                      </span>
                    </td>
                    <td>{c.color}</td>
                    <td>{c.ratio}:1</td>
                    <td className={`font-semibold ${wcagCls(c.wcag)}`}>{wcagFr(c.wcag)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </aside>

        <article>
          <div className="report-top avoid-break mb-2 flex items-center gap-5">
            <div
              className={`grid h-24 w-24 shrink-0 place-items-center rounded-full text-3xl font-bold text-white ${
                (r.score ?? 0) >= 7.5 ? 'bg-mint' : (r.score ?? 0) >= 5.5 ? 'bg-med' : 'bg-high'
              }`}
            >
              <span>
                {r.score ?? '–'}
                <small className="block text-center text-xs font-medium opacity-85">/10</small>
              </span>
            </div>
            <div>
              <div className="text-xs uppercase tracking-widest text-muted">{KIND_FR[r.kind] || r.kind}</div>
              <p className="mt-1 text-[15.5px] font-medium" dir="auto">
                {r.verdict}
              </p>
            </div>
          </div>

          <Section title="Ce que je vois">
            <p dir="auto">{r.seen}</p>
            <p className="mt-1 text-muted" dir="auto">
              {r.context ? `Contexte donné : ${r.context}` : r.purposeAssumed ? `Objectif supposé : ${r.purposeAssumed}` : ''}
            </p>
          </Section>

          <Section title="Critères">
            {r.criteria.map((c) => (
              <div key={c.name} className="avoid-break grid grid-cols-1 gap-x-3 border-b border-dashed border-edge py-2 last:border-0 sm:grid-cols-[180px_90px_1fr]">
                <div className="font-semibold">{CRIT_FR[c.name] || c.name}</div>
                <div className="flex gap-1 pt-1" title={`${c.score}/5`}>
                  {[1, 2, 3, 4, 5].map((i) => (
                    <i
                      key={i}
                      className={`block h-3 w-3 rounded-full ${i <= c.score ? (c.score <= 2 ? 'bg-high' : c.score === 3 ? 'bg-med' : 'bg-mint') : 'bg-edge'}`}
                    />
                  ))}
                </div>
                <div dir="auto">
                  {c.comment}
                  <div className="text-[12.5px] text-muted">↳ {c.evidence}</div>
                </div>
              </div>
            ))}
          </Section>

          <Section title="Points forts">
            <ul className="list-disc space-y-1 pl-5">
              {r.strengths.map((s, i) => (
                <li key={i} className="avoid-break" dir="auto">
                  {s.point}
                  <div className="text-[12.5px] text-muted">↳ {s.evidence}</div>
                </li>
              ))}
            </ul>
          </Section>

          <Section title="À corriger, par priorité">
            {r.issues.length === 0 && <p className="text-muted">Rien d’important à corriger.</p>}
            {r.issues.map((i, k) => (
              <div key={k} className={`avoid-break my-2 rounded-lg border border-l-4 border-edge bg-white p-3 ${PRIO[i.priority]?.[1].split(' ')[1]}`} dir="auto">
                <div className="flex items-baseline gap-2 font-semibold">
                  <span className={`shrink-0 rounded px-1.5 text-[10.5px] uppercase tracking-wide text-white ${PRIO[i.priority]?.[1].split(' ')[0]}`}>
                    {PRIO[i.priority]?.[0]}
                  </span>
                  {i.problem}
                </div>
                <div className="mt-1 text-[12.5px] text-muted">📍 {i.where}</div>
                <div className="text-[12.5px] text-muted">Pourquoi : {i.why}</div>
                <div className="mt-2 rounded-md bg-mint/10 px-2.5 py-1.5">
                  <b className="text-mint">→ </b>
                  {i.fix}
                </div>
              </div>
            ))}
          </Section>

          {r.uncertain.length > 0 && (
            <Section title="Ce que je ne peux pas juger">
              <ul className="list-disc space-y-1 pl-5 text-muted">
                {r.uncertain.map((u, i) => (
                  <li key={i}>{u}</li>
                ))}
              </ul>
            </Section>
          )}

          <footer className="border-t border-edge pt-3 text-[11.5px] text-muted">
            {r.file} · {new Date(r.at).toLocaleString('fr-FR')} · {r.model} · note = moyenne des critères × 2
          </footer>
        </article>
      </div>
    </main>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-edge py-4">
      <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-muted">{title}</h2>
      {children}
    </section>
  )
}

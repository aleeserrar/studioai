'use client'
// One design review: image + exact measurements, score, criteria, strengths, fixes. Download as PDF or Markdown.
import { Icon } from '@/components/Icon'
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
  high: ['Critique', 'bg-high border-l-high'],
  medium: ['Modéré', 'bg-med border-l-med'],
  low: ['Mineur', 'bg-low border-l-low'],
}
const STAGE_FR: Record<string, string> = { exploration: 'Exploration', refinement: 'En affinage', final: 'Version finale' }
const WCAG_FR: Record<string, string> = {
  '1.4.1': 'Utilisation de la couleur',
  '1.4.3': 'Contraste du texte',
  '1.4.4': 'Taille du texte',
  '1.4.11': 'Contraste des éléments graphiques',
  '1.4.12': 'Espacement du texte',
  '2.5.5': 'Taille des zones tactiles',
}
const wcagName = (c: string) => `WCAG ${c}${WCAG_FR[c] ? ` · ${WCAG_FR[c]}` : ''}`
const wcagFr = (w: string) => (w === 'fails' ? 'insuffisant' : w === 'AA large text / graphics only' ? 'AA grand texte / graphisme' : w)
const wcagCls = (w: string) => (w === 'AA' || w === 'AAA' ? 'text-ok' : w === 'fails' ? 'text-high' : 'text-med')
const pct = (x?: number) => `${Math.round((x || 0) * 100)} %`
const ROLE_FR: Record<string, string> = {
  headline: 'Titre',
  subtitle: 'Sous-titre',
  body: 'Texte',
  caption: 'Légende',
  'button / call to action': 'Bouton',
  'logo / brand': 'Logo',
  label: 'Étiquette',
  other: 'Autre',
}
const EDGE_FR = { left: 'à gauche', centre: 'au centre', right: 'à droite' } as const
const SIZE_FR = { ok: 'lisible', small: 'petit', 'too small': 'trop petit' } as const
const sizeCls = (v: string) => (v === 'ok' ? 'text-ok' : v === 'small' ? 'text-med' : 'text-high')
const isHex = (v: string) => /^#[0-9a-f]{3,8}$/i.test(v.trim())

/** "from → to" chip; colours get a swatch. */
function Change({ property, from, to }: { property: string; from: string; to: string }) {
  const sw = (v: string) => (isHex(v) ? <i className="inline-block h-3 w-3 rounded-sm border border-edge align-[-1px]" style={{ background: v.trim() }} /> : null)
  return (
    <span className="inline-flex flex-wrap items-center gap-1 rounded-md border border-edge bg-surface px-2 py-0.5 text-[12px]">
      <span className="text-muted">{property} :</span>
      {sw(from)}
      <s className="text-muted">{from}</s>→{sw(to)}
      <b>{to}</b>
    </span>
  )
}

export function toMarkdown(r: CritiqueReport) {
  const m = r.measured
  const L: string[] = []
  L.push(`# Avis design — ${r.file}`, '', `**${r.score}/10** · ${KIND_FR[r.kind] || r.kind} · ${new Date(r.at).toLocaleString('fr-FR')}`, '', r.verdict, '')
  if (r.issues.length) {
    L.push('## Les priorités', '')
    r.issues.slice(0, 3).forEach((i, k) => L.push(`${k + 1}. **${i.problem}** — ${i.fix}`))
    L.push('')
  }
  L.push('## Ce que je vois', '', r.seen, '')
  if (r.context) L.push(`Contexte donné : ${r.context}`, '')
  else if (r.purposeAssumed) L.push(`Objectif supposé : ${r.purposeAssumed}`, '')
  if (r.stage) L.push(`Stade : ${STAGE_FR[r.stage] || r.stage}`, '')
  const f = r.firstImpression
  if (f) {
    L.push('## Première impression (2 secondes)', '', `- L’œil va d’abord sur : ${f.eyeFirst}${f.correct ? ' (c’est le bon élément)' : ` — il devrait aller sur : ${f.shouldBe}`}`)
    L.push(`- Objectif compris tout de suite : ${f.purposeClear ? 'oui' : 'non'}`, `- Ressenti : ${f.feeling}`)
    if (r.readingOrder?.length) L.push(`- Ordre de lecture : ${r.readingOrder.join(' → ')}`)
    L.push('')
  }
  L.push('## Mesures', '', `- Taille : ${m.pixels} · fond ${m.background} · espace vide ${pct(m.emptySpaceShare)}`)
  if (m.palette.length) L.push(`- Palette : ${m.palette.map((c) => `${c.hex} (${pct(c.share)})`).join(', ')}`)
  for (const c of m.contrastVsBackground.filter((x) => x.ratio >= 1.5)) L.push(`- Contraste ${c.color} sur ${m.background} : ${c.ratio}:1 (${wcagFr(c.wcag)})`)
  for (const z of m.regions || []) L.push(`- Zone ${z.zone} : ${z.ink} sur ${z.background}, ${z.ratio}:1 (${wcagFr(z.wcag)})`)
  if (r.textCheck) {
    L.push('', `## Texte sur un téléphone (${r.textCheck.phoneWidth} px de large)`, '')
    for (const t of r.textCheck.sizes) L.push(`- ${ROLE_FR[t.role] || t.role} « ${t.text} » : ligne ≈ ${t.linePx} px (${SIZE_FR[t.verdict]})`)
    for (const a of r.textCheck.alignments) L.push(`- Alignés ${EDGE_FR[a.edge]} (${pct(a.at)}) : ${a.texts.join(' · ')}`)
    for (const n of r.textCheck.nearMisses) L.push(`- Presque alignés ${EDGE_FR[n.edge]} (écart ${pct(n.gap)}) : « ${n.a} » et « ${n.b} »`)
  }
  if (r.textContrast?.length || r.targetCheck?.items.length) {
    L.push('', '## Accessibilité (WCAG 2.1 AA)', '')
    for (const c of r.textContrast || [])
      L.push(`- Contraste « ${c.text} » : ${c.ink} sur ${c.background}, ${c.ratio}:1 (minimum ${c.required}:1) ${c.pass ? '✅' : '❌'}`)
    for (const t of r.targetCheck?.items || []) L.push(`- Zone tactile « ${t.label} » : ${t.width} × ${t.height} px (minimum 44 × 44) ${t.verdict === 'ok' ? '✅' : '❌'}`)
  }
  L.push('', '## Critères')
  for (const c of r.criteria) L.push(`- ${CRIT_FR[c.name] || c.name} : ${c.score}/5 — ${c.comment} (${c.evidence})`)
  L.push('', '## Points forts')
  for (const s of r.strengths) L.push(`- ${s.point} (${s.evidence})`)
  L.push('', '## À corriger, par priorité')
  for (const i of r.issues) {
    L.push(`- [${PRIO[i.priority]?.[0] || i.priority}${i.wcag ? ` · ${wcagName(i.wcag)}` : ''}] ${i.problem} — ${i.where}. Pourquoi : ${i.why}. Correction : ${i.fix}`)
    for (const v of i.fixValues || []) L.push(`  - ${v.property} : ${v.from} → ${v.to}`)
  }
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
        <Link href="/reports" className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted hover:bg-sunken hover:text-ink">
          <Icon name="arrowLeft" size={16} />
          Rapports
        </Link>
        <div className="ml-auto flex gap-2">
          <button
            onClick={() => {
              const old = document.title
              document.title = `Avis design - ${base}` // the PDF's default file name
              window.print()
              document.title = old
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-mint px-3.5 text-sm font-semibold text-white hover:bg-mint-dark"
          >
            <Icon name="download" size={16} />
            PDF
          </button>
          <button
            onClick={() => download(`Avis design - ${base}.md`, toMarkdown(r))}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-edge bg-surface px-3 text-sm font-medium hover:bg-sunken"
          >
            <Icon name="download" size={16} />
            Markdown
          </button>
          <button
            onClick={() => navigator.clipboard.writeText(toMarkdown(r))}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-edge bg-surface px-3 text-sm font-medium hover:bg-sunken"
          >
            <Icon name="copy" size={16} />
            Copier
          </button>
          <button
            onClick={async () => {
              if (!confirm('Supprimer cet avis ?')) return
              await store.deleteReport(data.id)
              router.replace('/reports')
            }}
            className="grid h-9 w-9 place-items-center rounded-lg border border-edge bg-surface text-muted hover:border-high/40 hover:text-high"
            title="Supprimer"
          >
            <Icon name="trash" size={16} label="Supprimer" />
          </button>
        </div>
      </div>

      <h1 className="print-only mb-3 text-lg font-bold">
        Avis design — {r.file} · {new Date(r.at).toLocaleDateString('fr-FR')}
      </h1>

      <div className="report-grid grid items-start gap-7 md:grid-cols-[minmax(240px,34%)_1fr]">
        <aside className="md:sticky md:top-6">
          {data.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={data.imageUrl}
              alt=""
              className="mb-4 max-h-[46vh] w-full rounded-xl border border-edge bg-[repeating-conic-gradient(var(--c-sunken)_0%_25%,var(--c-surface)_0%_50%)] bg-[length:16px_16px] object-contain"
            />
          )}
          <h2 className="mb-2 text-[13px] font-semibold text-ink">Mesures (exactes)</h2>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {m.palette.map((c) => (
              <div key={c.hex} className="flex flex-col items-center text-[10px] text-muted" title={`${c.hex} · ${pct(c.share)}`}>
                <i className="mb-0.5 block h-8 w-8 rounded-lg border border-edge" style={{ background: c.hex }} />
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
                m.marginBalance && [
                  'Équilibre des marges',
                  `écart G/D ${pct(m.marginBalance.horizontal)} · H/B ${pct(m.marginBalance.vertical)}${m.marginBalance.horizontal > 0.05 ? ' (déséquilibré)' : ''}`,
                ],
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
          <h2 className="mb-1 text-[13px] font-semibold text-ink">Contraste avec le fond</h2>
          <p className="mb-2 text-[11.5px] text-muted">Ratio WCAG de chaque couleur sur le fond. Texte courant : 4,5:1 minimum ; grand texte et pictos : 3:1.</p>
          <table className="w-full text-xs">
            <tbody>
              {m.contrastVsBackground
                .filter((c) => c.ratio >= 1.5)
                .map((c) => (
                  <tr key={c.color} className="avoid-break border-b border-edge">
                    <td className="py-1">
                      <span className="rounded-md border border-edge px-1.5 font-semibold" style={{ background: m.background, color: c.color }}>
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
          {!!m.regions?.length && (
            <>
              <h2 className="mb-1 mt-4 text-[13px] font-semibold text-ink">Contraste par zone</h2>
              <p className="mb-2 text-[11.5px] text-muted">Mesuré dans chaque zone (grille 4×4) : utile pour le texte posé sur une photo ou un dégradé. Zones les plus faibles d’abord.</p>
              <table className="w-full text-xs">
                <tbody>
                  {m.regions.map((z) => (
                    <tr key={z.zone} className="avoid-break border-b border-edge">
                      <td className="py-1">
                        <span className="rounded-md border border-edge px-1.5 font-semibold" style={{ background: z.background, color: z.ink }}>
                          Aa
                        </span>
                      </td>
                      <td>{z.zone}</td>
                      <td>{z.ratio}:1</td>
                      <td className={`font-semibold ${wcagCls(z.wcag)}`}>{wcagFr(z.wcag)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </aside>

        <article>
          <div className="report-top avoid-break mb-6 flex items-start gap-5 rounded-xl border border-edge bg-surface p-5">
            <div
              className={`tabular flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-xl ${
                (r.score ?? 0) >= 7.5 ? 'bg-ok/12 text-ok' : (r.score ?? 0) >= 5.5 ? 'bg-med/12 text-med' : 'bg-high/12 text-high'
              }`}
            >
              <span className="text-3xl font-semibold leading-none tracking-[-0.02em]">{r.score ?? '–'}</span>
              <span className="mt-1 text-xs font-medium opacity-80">sur 10</span>
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-semibold leading-snug tracking-[-0.015em]" dir="auto">
                {r.verdict}
              </h1>
              <p className="mt-1.5 text-sm text-muted">
                {KIND_FR[r.kind] || r.kind}
                {r.stage ? ` · ${STAGE_FR[r.stage] || r.stage}` : ''} · {r.file} · {new Date(r.at).toLocaleDateString('fr-FR', { dateStyle: 'medium' })}
              </p>
            </div>
          </div>

          {r.issues.length > 0 && (
            <section className="avoid-break mb-6">
              <h2 className="mb-2 text-[13px] font-semibold text-ink">Les priorités</h2>
              <ol className="space-y-2">
                {r.issues.slice(0, 3).map((i, k) => (
                  <li key={k} className="flex gap-3" dir="auto">
                    <span className="tabular grid h-6 w-6 shrink-0 place-items-center rounded-full bg-mint text-[12px] font-semibold text-white">{k + 1}</span>
                    <span>
                      <b className="font-semibold">{i.problem}</b>
                      <span className="block text-[13px] text-muted">{i.fix}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <Section title="Ce que je vois">
            <p dir="auto">{r.seen}</p>
            <p className="mt-1 text-muted" dir="auto">
              {r.context ? `Contexte donné : ${r.context}` : r.purposeAssumed ? `Objectif supposé : ${r.purposeAssumed}` : ''}
            </p>
          </Section>

          {r.firstImpression && (
            <Section title="Première impression (2 secondes)">
              <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-[14px] sm:grid-cols-[170px_1fr]">
                <dt className="text-muted">L’œil va d’abord sur</dt>
                <dd dir="auto">
                  <Verdict ok={r.firstImpression.correct} />
                  {r.firstImpression.eyeFirst}
                  {!r.firstImpression.correct && <span className="block text-[13px] text-muted">Il devrait aller sur : {r.firstImpression.shouldBe}</span>}
                </dd>
                <dt className="text-muted">Objectif compris</dt>
                <dd>
                  <Verdict ok={r.firstImpression.purposeClear} />
                  {r.firstImpression.purposeClear ? 'Oui, tout de suite' : 'Non, pas au premier coup d’œil'}
                </dd>
                <dt className="text-muted">Ressenti</dt>
                <dd dir="auto">{r.firstImpression.feeling}</dd>
                {!!r.readingOrder?.length && (
                  <>
                    <dt className="text-muted">Ordre de lecture</dt>
                    <dd className="flex flex-wrap items-center gap-1.5" dir="auto">
                      {r.readingOrder.map((e, k) => (
                        <span key={k} className="inline-flex items-center gap-1.5">
                          {k > 0 && <span className="text-muted">→</span>}
                          <span className="rounded-md border border-edge bg-surface px-2 py-0.5 text-[13px]">
                            <span className="tabular mr-1 text-muted">{k + 1}</span>
                            {e}
                          </span>
                        </span>
                      ))}
                    </dd>
                  </>
                )}
              </dl>
            </Section>
          )}

          {r.textCheck && r.textCheck.sizes.length > 0 && (
            <Section title={`Texte sur un téléphone (${r.textCheck.phoneWidth} px de large)`}>
              <p className="mb-2 text-[12.5px] text-muted">
                Hauteur d’une ligne quand le visuel s’affiche en pleine largeur sur un téléphone, calculée à partir des blocs de texte repérés (estimation à ±15 %).
                Conseillé : 13 px minimum pour le texte, 18 px pour un titre.
              </p>
              <table className="w-full text-[13px]">
                <tbody>
                  {r.textCheck.sizes.map((t, i) => (
                    <tr key={i} className="avoid-break border-b border-dashed border-edge">
                      <td className="py-1 pr-2 text-muted">{ROLE_FR[t.role] || t.role}</td>
                      <td className="pr-2" dir="auto">
                        « {t.text} »
                      </td>
                      <td className="whitespace-nowrap pr-2">≈ {t.linePx} px</td>
                      <td className={`font-semibold ${sizeCls(t.verdict)}`}>{SIZE_FR[t.verdict]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(r.textCheck.alignments.length > 0 || r.textCheck.nearMisses.length > 0) && (
                <ul className="mt-3 space-y-1 text-[13px]">
                  {r.textCheck.alignments.map((a, i) => (
                    <li key={`a${i}`}>
                      <Icon name="check" size={15} className="inline align-[-3px] text-ok" /> Alignés {EDGE_FR[a.edge]} ({pct(a.at)}) : {a.texts.join(' · ')}
                    </li>
                  ))}
                  {r.textCheck.nearMisses.map((n, i) => (
                    <li key={`n${i}`}>
                      <span className="font-semibold text-med">!</span> Presque alignés {EDGE_FR[n.edge]} (écart {pct(n.gap)}) : « {n.a} » et « {n.b} » — à aligner exactement ?
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          )}

          {(!!r.textContrast?.length || !!r.targetCheck?.items.length) && (
            <Section title="Accessibilité (WCAG 2.1 AA)">
              {!!r.textContrast?.length && (
                <>
                  <p className="mb-2 text-[12.5px] text-muted">
                    Contraste mesuré dans chaque bloc de texte (critère 1.4.3) : 4,5:1 minimum, 3:1 pour un grand texte (24 px, ou 18,7 px en gras).
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px]">
                      <thead>
                        <tr className="text-left text-[12px] text-muted">
                          <th className="py-1 pr-2 font-medium">Texte</th>
                          <th className="pr-2 font-medium">Couleurs</th>
                          <th className="pr-2 font-medium">Ratio</th>
                          <th className="pr-2 font-medium">Minimum</th>
                          <th className="font-medium">Résultat</th>
                        </tr>
                      </thead>
                      <tbody>
                        {r.textContrast.map((c, k) => (
                          <tr key={k} className="avoid-break border-t border-dashed border-edge">
                            <td className="py-1.5 pr-2" dir="auto">
                              <span className="text-muted">{ROLE_FR[c.role] || c.role}</span> « {c.text} »
                            </td>
                            <td className="whitespace-nowrap pr-2">
                              <span className="mr-1.5 rounded-md border border-edge px-1.5 font-semibold" style={{ background: c.background, color: c.ink }}>
                                Aa
                              </span>
                              <span className="text-[12px] text-muted">
                                {c.ink} / {c.background}
                              </span>
                            </td>
                            <td className="tabular whitespace-nowrap pr-2">{c.ratio}:1</td>
                            <td className="tabular whitespace-nowrap pr-2 text-muted">{c.required}:1</td>
                            <td className={`whitespace-nowrap font-semibold ${c.pass ? 'text-ok' : 'text-high'}`}>{c.pass ? 'conforme' : 'insuffisant'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              {!!r.targetCheck?.items.length && (
                <>
                  <p className="mb-2 mt-4 text-[12.5px] text-muted">
                    Zones tactiles (critère 2.5.5), à la taille d’affichage ({r.targetCheck.displayWidth} px de large) : 44 × 44 px minimum.
                  </p>
                  <table className="w-full text-[13px]">
                    <tbody>
                      {r.targetCheck.items.map((t, k) => (
                        <tr key={k} className="avoid-break border-t border-dashed border-edge">
                          <td className="py-1.5 pr-2" dir="auto">
                            {t.label}
                          </td>
                          <td className="tabular whitespace-nowrap pr-2">
                            {t.width} × {t.height} px
                          </td>
                          <td className={`whitespace-nowrap font-semibold ${sizeCls(t.verdict)}`}>{t.verdict === 'ok' ? 'conforme' : SIZE_FR[t.verdict]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </Section>
          )}

          <Section title="Critères">
            {r.criteria.map((c) => (
              <div key={c.name} className="avoid-break grid grid-cols-1 gap-x-3 border-b border-dashed border-edge py-2 last:border-0 sm:grid-cols-[180px_90px_1fr]">
                <div className="font-semibold">{CRIT_FR[c.name] || c.name}</div>
                <div className="flex gap-1 pt-1" title={`${c.score}/5`}>
                  {[1, 2, 3, 4, 5].map((i) => (
                    <i
                      key={i}
                      className={`block h-3 w-3 rounded-full ${i <= c.score ? (c.score <= 2 ? 'bg-high' : c.score === 3 ? 'bg-med' : 'bg-ok') : 'bg-edge'}`}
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
              <div key={k} className="avoid-break my-2 rounded-xl border border-edge bg-surface p-4" dir="auto">
                <div className="flex items-baseline gap-2 font-semibold">
                  <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-white ${PRIO[i.priority]?.[1].split(' ')[0]}`}>
                    {PRIO[i.priority]?.[0]}
                  </span>
                  {i.problem}
                </div>
                {i.wcag && (
                  <span className="mt-1.5 inline-block rounded-md border border-edge px-1.5 py-0.5 text-[11.5px] font-medium text-muted">{wcagName(i.wcag)}</span>
                )}
                <div className="mt-1 text-[12.5px] text-muted">{i.where}</div>
                <div className="text-[12.5px] text-muted">Pourquoi : {i.why}</div>
                <div className="mt-3 rounded-lg bg-accent-soft px-3 py-2">
                  <b className="text-link">→ </b>
                  {i.fix}
                  {!!i.fixValues?.length && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {i.fixValues.map((v, j) => (
                        <Change key={j} {...v} />
                      ))}
                    </div>
                  )}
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

function Verdict({ ok }: { ok: boolean }) {
  return ok ? (
    <Icon name="check" size={15} className="mr-1 inline align-[-3px] text-ok" label="oui" />
  ) : (
    <span className="mr-1 font-semibold text-high" aria-label="non">
      !
    </span>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-edge py-4">
      <h2 className="mb-2 text-[13px] font-semibold text-ink">{title}</h2>
      {children}
    </section>
  )
}

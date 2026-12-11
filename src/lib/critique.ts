// Design review: same method as the desktop app. Measure first, fixed rubric with anchors, every point backed by
// something visible or measured, structured JSON output, score computed here (mean of criteria × 2).
import Anthropic from '@anthropic-ai/sdk'
import { client, FALLBACK, MODELS, noCredit } from './claude'
import {
  checkTargets,
  checkText,
  forClaude,
  loadImage,
  measure,
  scaled,
  textContrast,
  toBase64,
  type Facts,
  type Target,
  type TargetCheck,
  type TextBlock,
  type TextCheck,
  type TextContrast,
} from './analyze'
import type { Lang } from './i18n'

export const CRITERIA = [
  'Message & purpose',
  'Visual hierarchy',
  'Composition & balance',
  'Typography',
  'Color & contrast',
  'Craft & consistency',
  'Scalability (small sizes)',
  'Simplicity & memorability',
  'Distinctiveness',
  'Usability',
] as const

export const KINDS = ['logo', 'poster / flyer', 'social media post', 'UI / web screen', 'illustration', 'photo', 'packaging', 'presentation slide', 'other'] as const

export const STAGES = ['exploration', 'refinement', 'final'] as const

export type CritiqueReport = {
  kind: (typeof KINDS)[number]
  seen: string
  purposeAssumed: string
  /** how finished the design is: sets what the review insists on (older reports: absent) */
  stage?: (typeof STAGES)[number]
  /** the 2-second test: what is seen first, and whether that is right for the purpose (older reports: absent) */
  firstImpression?: { eyeFirst: string; shouldBe: string; correct: boolean; purposeClear: boolean; feeling: string }
  /** the order in which the eye goes through the elements */
  readingOrder?: string[]
  criteria: { name: (typeof CRITERIA)[number]; score: number; evidence: string; comment: string }[]
  strengths: { point: string; evidence: string }[]
  issues: {
    priority: 'high' | 'medium' | 'low'
    problem: string
    where: string
    why: string
    fix: string
    /** the exact values to change, e.g. colour #9A9A9A → #3D3D3D, size 14 px → 18 px (older reports: absent) */
    fixValues?: { property: string; from: string; to: string }[]
    /** WCAG 2.1 success criterion for an accessibility problem, e.g. "1.4.3"; '' otherwise */
    wcag?: string
  }[]
  /** text located by Claude (boxes as shares of the image); sizes and alignments computed by the app */
  textBlocks?: TextBlock[]
  textCheck?: TextCheck
  /** contrast measured inside each text block (WCAG 1.4.3) */
  textContrast?: TextContrast[]
  /** interactive elements located by Claude (UI screens); sizes computed by the app (WCAG 2.5.5) */
  targets?: Target[]
  targetCheck?: TargetCheck
  verdict: string
  summary: string
  uncertain: string[]
  // added by the app
  score: number | null
  measured: Facts
  file: string
  context: string
  model: string
  at: number
}

const obj = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({
  type: 'object',
  additionalProperties: false,
  properties,
  required,
})
const str = { type: 'string' }

const SCHEMA = obj({
  kind: { type: 'string', enum: KINDS },
  seen: { type: 'string', description: 'objective description of what is visible, text quoted exactly as read' },
  purposeAssumed: str,
  stage: { type: 'string', enum: STAGES, description: 'how finished the design is, from the context or what you see' },
  firstImpression: obj({
    eyeFirst: { type: 'string', description: 'the element that draws the eye first, within 2 seconds' },
    shouldBe: { type: 'string', description: 'the element that should draw the eye first, given the purpose' },
    correct: { type: 'boolean', description: 'true if eyeFirst is the right element' },
    purposeClear: { type: 'boolean', description: 'the purpose is understood within 2 seconds' },
    feeling: { type: 'string', description: 'the emotional reaction, in a few words' },
  }),
  readingOrder: { type: 'array', description: 'the elements in the order the eye reads them (3 to 6)', items: str },
  criteria: {
    type: 'array',
    items: obj({
      name: { type: 'string', enum: CRITERIA },
      score: { type: 'integer', enum: [1, 2, 3, 4, 5] },
      evidence: { type: 'string', description: 'the visible element or measured fact this score rests on' },
      comment: str,
    }),
  },
  strengths: { type: 'array', items: obj({ point: str, evidence: str }) },
  issues: {
    type: 'array',
    items: obj({
      priority: { type: 'string', enum: ['high', 'medium', 'low'] },
      problem: str,
      where: { type: 'string', description: 'location in the design' },
      why: { type: 'string', description: 'design principle or measurement behind it' },
      fix: { type: 'string', description: 'concrete change: sizes, hex colours, spacing, positions' },
      fixValues: {
        type: 'array',
        description: 'each value to change: current value and the value to use (hex colours, px, %, pt, ratios, positions). Empty if the fix is not a value.',
        items: obj({ property: str, from: str, to: str }),
      },
      wcag: {
        type: 'string',
        description:
          'for an accessibility problem, the WCAG 2.1 criterion number: 1.4.3 text contrast, 1.4.11 contrast of icons, controls and graphics, 1.4.1 information given by colour only, 1.4.4 text too small to read, 2.5.5 touch target too small, 1.4.12 line or letter spacing too tight. Empty string otherwise.',
      },
    }),
  },
  targets: {
    type: 'array',
    description: 'UI screens only: every tappable or clickable element (buttons, links, icons, fields, tabs), max 12, boxes as shares of the image size. Empty for other kinds.',
    items: obj({ label: str, x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' } }),
  },
  textBlocks: {
    type: 'array',
    description: 'every distinct block of text in the design, top to bottom (max 12); empty if there is no text',
    items: obj({
      text: { type: 'string', description: 'the text as read (first words if long)' },
      role: { type: 'string', enum: ['headline', 'subtitle', 'body', 'caption', 'button / call to action', 'logo / brand', 'label', 'other'] },
      x: { type: 'number', description: 'left edge of the block, share of the image width (0–1)' },
      y: { type: 'number', description: 'top edge, share of the image height (0–1)' },
      w: { type: 'number', description: 'width, share of the image width' },
      h: { type: 'number', description: 'height, share of the image height' },
      lines: { type: 'integer', description: 'number of text lines in the block' },
    }),
  },
  verdict: str,
  summary: { type: 'string', description: 'two short sentences for a chat bubble' },
  uncertain: { type: 'array', items: str },
})

const LANG: Record<Lang, string> = {
  darija:
    'Write every text field in Moroccan Darija with Latin letters only (Arabizi, digits 3/7/9 for ع/ح/ق; never Arabic script, not even one letter). Keep standard design terms in French or English. Quoted text from the design stays as written.',
  fr: 'Write every text field in French.',
  en: 'Write every text field in English.',
  ar: 'Write every text field in Moroccan Darija with Arabic script; keep standard design terms in French or English.',
}

function system(lang: Lang) {
  return [
    'You are a senior art director and graphic designer reviewing a design for a colleague. You are precise, fair and concrete. Never flatter, never invent.',
    '',
    'Method (follow it every time, in this order):',
    '1. Describe what is objectively visible. Quote any text exactly as you read it; if a word is unreadable, say so.',
    '2. Identify the kind of design and its likely purpose. If the user gave context, it wins. Otherwise state your assumption in purposeAssumed.',
    '   Set stage: exploration (a sketch or first draft: judge structure, hierarchy and idea; do not insist on pixel polish), refinement (direction set: judge hierarchy, type, colour and consistency), final (ready to ship: everything counts, polish and accessibility included). Without a hint from the user, judge from what you see.',
    '   First impression, the 2-second test: what draws the eye first, what should draw it first given the purpose, whether the purpose is clear at once, the emotional reaction. Then list readingOrder: the path of the eye through the main elements.',
    '3. Score only the criteria that apply, 1 to 5, using these anchors:',
    '   5 = professional level, nothing notable to fix · 4 = good, minor issues · 3 = works but has clear issues · 2 = weak, hurts the design · 1 = broken.',
    '   Always score: Message & purpose, Visual hierarchy (skip for a logo without text hierarchy), Composition & balance, Color & contrast, Craft & consistency.',
    '   Typography only if there is text. For logos also: Scalability (small sizes), Simplicity & memorability, Distinctiveness. For UI screens also: Usability.',
    '4. List strengths and issues. Each one must point to a specific visible element or a measured number. Order issues by impact.',
    '5. Each fix must be actionable: give sizes, ratios, hex colours, spacing or positions, not vague advice ("make it pop", "modernise it" are forbidden).',
    '   Fill fixValues with every value to change, from the current value to the corrected one (e.g. "text colour" #9A9A9A → #3D3D3D, "headline size" ≈ 4 % of the height → 7 %, "left margin" 3 % → 8 %).',
    '   When you correct a colour for contrast, pick a value that reaches the WCAG threshold against the measured background, in the same hue.',
    '6. Locate every block of text in textBlocks as precisely as you can (box edges as shares of the image size). The app turns them into real sizes on a phone, measures the contrast inside each box and checks alignments, so tight boxes matter.',
    '   For UI screens, also locate every tappable element in targets: the app checks they are at least 44 × 44 px (WCAG 2.5.5).',
    '7. Accessibility (WCAG 2.1 AA): check text contrast, contrast of icons and controls, information carried by colour only, text size and, for UI, touch targets. For each accessibility issue give the criterion number in wcag; leave wcag empty for other issues.',
    '   Priority: high = blocks or misleads people (unreadable text, purpose unclear, unusable control); medium = clearly weakens the design; low = polish.',
    '',
    'Facts and honesty:',
    '- The app measured the image for you (JSON after the images). Use those numbers for colours, contrast, empty space, balance and format; never estimate a contrast ratio yourself.',
    '  contrastVsBackground gives the WCAG ratio of every visible colour (even small ones such as text) against the dominant background; contrastPairs compares the main colours with each other. Decide which colour is the text. Thresholds: 4.5:1 body text, 3:1 large text (≥ 24 px or 19 px bold) and graphics, 7:1 AAA.',
    '  regions: contrast measured zone by zone (4×4 grid): the zone background and the colour that stands out most there (often text). Use it for text placed on photos, gradients or coloured areas, where the global palette misleads.',
    '  marginBalance: difference between opposite margins (0 = balanced).',
    '  weightCenter: where the visual weight sits (0.5, 0.5 = centred; y grows downward). contentBox: margins between the content and the edges, as a share of width/height. emptySpaceShare: share of the background colour. leftRightSymmetry: 1 = mirror-symmetric.',
    '  The second image is the same design at 64 px: use it to judge legibility and scalability at small sizes.',
    '- Name a typeface only if you are sure; otherwise describe it (e.g. "geometric sans-serif, similar to Futura").',
    '- Do not invent facts about a brand, its history or its audience. Do not judge people shown in a photo, only the design choices.',
    '- If the image is too small, blurry or cropped to judge something, put it in uncertain instead of guessing.',
    '- Judge the design against its purpose and medium, not against your personal taste. Separate taste ("could") from errors ("should").',
    '',
    LANG[lang],
    'summary: 2 short sentences for a chat bubble: the main strength and the most important fix.',
  ].join('\n')
}

const BASE = ['Message & purpose', 'Visual hierarchy', 'Composition & balance', 'Typography', 'Color & contrast', 'Craft & consistency']
const FOR_KIND: Record<string, string[]> = {
  logo: ['Message & purpose', 'Composition & balance', 'Typography', 'Color & contrast', 'Craft & consistency', 'Scalability (small sizes)', 'Simplicity & memorability', 'Distinctiveness'],
  'UI / web screen': [...BASE, 'Usability'],
}

export function overall(criteria: { score: number }[]) {
  const s = criteria.map((c) => c.score).filter((n) => n >= 1 && n <= 5)
  return s.length ? Math.round((s.reduce((a, b) => a + b, 0) / s.length) * 20) / 10 : null
}

export type CritiqueResult =
  | { ok: true; report: CritiqueReport; image: Blob }
  | { ok: false; error: 'noKey' | 'badKey' | 'noCredit' | 'rateLimit' | 'noImage' | 'failed'; detail?: string }

export async function critique(opts: {
  key: string
  file: Blob
  fileName: string
  context: string
  lang: Lang
  onStatus: (s: 'measuring' | 'looking') => void
}): Promise<CritiqueResult> {
  if (!opts.key) return { ok: false, error: 'noKey' }
  opts.onStatus('measuring')
  let img: HTMLImageElement
  try {
    img = await loadImage(opts.file)
  } catch {
    return { ok: false, error: 'noImage' }
  }
  const facts = measure(img)
  const full = scaled(img, 1568)
  const tiny = scaled(img, 64)

  opts.onStatus('looking')
  try {
    const sent = await forClaude(full)
    const msg = await client(opts.key)
      .beta.messages.stream({
        ...FALLBACK,
        model: MODELS.opus,
        max_tokens: 32000,
        system: system(opts.lang),
        output_config: { effort: 'high', format: { type: 'json_schema', schema: SCHEMA } },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: sent.media_type, data: sent.data } },
              { type: 'image', source: { type: 'base64', media_type: 'image/png', data: toBase64(tiny) } },
              {
                type: 'text',
                text: [
                  opts.context ? `Context from the user: ${opts.context.slice(0, 600)}` : 'No context given by the user.',
                  `File name: ${opts.fileName}`,
                  'Measured facts (computed by the app, exact):',
                  JSON.stringify(facts),
                  'Review this design following your method.',
                ].join('\n'),
              },
            ],
          },
        ],
      })
      .finalMessage()
    if (msg.stop_reason === 'refusal' || msg.stop_reason === 'max_tokens') return { ok: false, error: 'failed', detail: msg.stop_reason }
    const textBlock = msg.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    const parsed = JSON.parse(textBlock?.text || '{}') as CritiqueReport
    if (!Array.isArray(parsed.criteria)) return { ok: false, error: 'failed', detail: 'bad shape' }
    const ok = new Set(FOR_KIND[parsed.kind] || BASE)
    const seen = new Set<string>()
    parsed.criteria = parsed.criteria.filter((c) => ok.has(c.name) && !seen.has(c.name) && !!seen.add(c.name))
    const order = { high: 0, medium: 1, low: 2 }
    parsed.issues = (parsed.issues || []).sort((a, b) => order[a.priority] - order[b.priority])
    const report: CritiqueReport = {
      ...parsed,
      score: overall(parsed.criteria),
      measured: facts,
      file: opts.fileName,
      context: opts.context,
      model: MODELS.opus,
      at: Date.now(),
    }
    const blocks = (parsed.textBlocks || []).filter((b) => b.w > 0 && b.h > 0 && b.x >= 0 && b.y >= 0 && b.x + b.w <= 1.02 && b.y + b.h <= 1.02)
    if (blocks.length) {
      report.textCheck = checkText(blocks, facts.aspect)
      report.textContrast = textContrast(img, blocks, report.textCheck)
    }
    const targets = (parsed.targets || []).filter((b) => b.w > 0 && b.h > 0 && b.x >= 0 && b.y >= 0 && b.x + b.w <= 1.02 && b.y + b.h <= 1.02)
    if (parsed.kind === 'UI / web screen' && targets.length) report.targetCheck = checkTargets(targets, facts.aspect)
    return { ok: true, report, image: sent.blob }
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return { ok: false, error: 'badKey' }
    if (noCredit(e)) return { ok: false, error: 'noCredit' }
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: 'rateLimit' }
    console.error('[critique]', e)
    return { ok: false, error: 'failed', detail: e instanceof Error ? e.message : String(e) }
  }
}

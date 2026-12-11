// Measured facts about a design, computed in the browser (same method as the desktop helper):
// palette (median cut), WCAG contrast, empty space, visual weight, margins, symmetry, format.
// Deterministic: the same image always gives the same numbers.

export type Facts = {
  pixels: string
  aspect: number
  nearestFormat: string
  transparentShare: number
  palette: { hex: string; share: number }[]
  mainColorCount: number
  background: string
  contrastVsBackground: { color: string; share: number; ratio: number; wcag: string }[]
  contrastPairs: { a: string; b: string; ratio: number; wcag: string }[]
  meanLuminance: number
  meanSaturation: number
  contentShare: number
  emptySpaceShare: number
  weightCenter?: { x: number; y: number }
  contentBox?: { left: number; top: number; right: number; bottom: number }
  leftRightSymmetry: number
  /** contrast measured zone by zone (4×4 grid): catches text over photos and gradients that the global palette misses */
  regions?: { zone: string; background: string; ink: string; inkShare: number; ratio: number; wcag: string }[]
  /** |left − right| and |top − bottom| margins, as a share of width / height */
  marginBalance?: { horizontal: number; vertical: number }
}

/** Text blocks located by Claude, turned into sizes and alignments by the app. */
export type TextBlock = { text: string; role: string; x: number; y: number; w: number; h: number; lines: number }
export type TextCheck = {
  phoneWidth: number
  sizes: { text: string; role: string; linePx: number; verdict: 'ok' | 'small' | 'too small' }[]
  alignments: { edge: 'left' | 'centre' | 'right'; at: number; texts: string[] }[]
  nearMisses: { a: string; b: string; edge: 'left' | 'centre' | 'right'; gap: number }[]
}

/** WCAG 1.4.3, measured inside each text block: its background, its ink, the ratio and the threshold that applies. */
export type TextContrast = { text: string; role: string; ink: string; background: string; ratio: number; large: boolean; required: number; pass: boolean }
/** WCAG 2.5.5: an interactive element and its size where the design is shown (CSS px). */
export type Target = { label: string; x: number; y: number; w: number; h: number }
export type TargetCheck = { displayWidth: number; items: { label: string; width: number; height: number; verdict: 'ok' | 'small' | 'too small' }[] }

type RGB = [number, number, number]

const r2 = (x: number) => Math.round(x * 100) / 100
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const luminance = ([r, g, b]: RGB) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
export function contrast(a: RGB, b: RGB) {
  const l1 = luminance(a)
  const l2 = luminance(b)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}
const wcag = (r: number) => (r >= 7 ? 'AAA' : r >= 4.5 ? 'AA' : r >= 3 ? 'AA large text / graphics only' : 'fails')
const hex = (c: RGB) => '#' + c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase()
const dist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

function medianCut(pts: RGB[], n: number): RGB[][] {
  const boxes: RGB[][] = [pts]
  while (boxes.length < n) {
    let bi = -1
    let best = 0
    let axis = 0
    boxes.forEach((b, i) => {
      if (b.length < 2) return
      for (let a = 0; a < 3; a++) {
        let mn = 1
        let mx = 0
        for (const p of b) {
          if (p[a] < mn) mn = p[a]
          if (p[a] > mx) mx = p[a]
        }
        const score = (mx - mn) * Math.sqrt(b.length)
        if (score > best) {
          best = score
          bi = i
          axis = a
        }
      }
    })
    if (bi < 0 || best < 0.02) break
    const sorted = [...boxes[bi]].sort((p, q) => p[axis] - q[axis])
    const mid = sorted.length >> 1
    boxes[bi] = sorted.slice(0, mid)
    boxes.push(sorted.slice(mid))
  }
  return boxes
}

/** Draws `src` with its long side at most `max` px; returns the canvas. */
export function scaled(src: CanvasImageSource & { width: number; height: number }, max: number, background?: string) {
  const s = Math.min(1, max / Math.max(src.width, src.height))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(src.width * s))
  c.height = Math.max(1, Math.round(src.height * s))
  const x = c.getContext('2d', { willReadFrequently: true })!
  if (background) {
    x.fillStyle = background
    x.fillRect(0, 0, c.width, c.height)
  }
  x.imageSmoothingQuality = 'high'
  x.drawImage(src, 0, 0, c.width, c.height)
  return c
}

export function measure(img: CanvasImageSource & { width: number; height: number }): Facts {
  const c = scaled(img, 160)
  const { width: w, height: h } = c
  const px = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data
  const total = w * h
  const opaque: RGB[] = []
  let transparent = 0
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) {
      transparent++
      continue
    }
    opaque.push([px[i] / 255, px[i + 1] / 255, px[i + 2] / 255]) // canvas data is not premultiplied
  }

  let palette: { c: RGB; share: number }[] = []
  if (opaque.length) {
    for (const b of medianCut(opaque, 20)) {
      const m: RGB = [0, 1, 2].map((a) => b.reduce((s, p) => s + p[a], 0) / b.length) as RGB
      palette.push({ c: m, share: b.length / total })
    }
    palette.sort((a, b) => b.share - a.share)
    const merged: typeof palette = []
    for (const p of palette) {
      const j = merged.findIndex((m) => dist(m.c, p.c) < 0.09)
      if (j >= 0) {
        const s = merged[j].share + p.share
        merged[j] = { c: [0, 1, 2].map((a) => (merged[j].c[a] * merged[j].share + p.c[a] * p.share) / s) as RGB, share: s }
      } else merged.push(p)
    }
    palette = merged.sort((a, b) => b.share - a.share)
  }
  const main = palette.filter((p) => p.share >= 0.02)
  const bg: RGB = palette[0]?.c ?? [1, 1, 1]

  const pairs: Facts['contrastPairs'] = []
  const top = main.slice(0, 5)
  for (let i = 0; i < top.length; i++)
    for (let j = i + 1; j < top.length; j++) {
      const r = contrast(top[i].c, top[j].c)
      pairs.push({ a: hex(top[i].c), b: hex(top[j].c), ratio: r2(r), wcag: wcag(r) })
    }
  const vsBg = palette
    .slice(1)
    .filter((p) => p.share >= 0.003)
    .slice(0, 10)
    .map((p) => {
      const r = contrast(p.c, bg)
      return { color: hex(p.c), share: r2(p.share), ratio: r2(r), wcag: wcag(r) }
    })

  let ink = 0
  let sx = 0
  let sy = 0
  let minX = w
  let minY = h
  let maxX = 0
  let maxY = 0
  let lum = 0
  let sat = 0
  let n = 0
  let mirror = 0
  const manyTransparent = transparent > total / 10
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const j = (y * w + (w - 1 - x)) * 4
      mirror += (Math.abs(px[i] - px[j]) + Math.abs(px[i + 1] - px[j + 1]) + Math.abs(px[i + 2] - px[j + 2])) / 255 / 3
      if (px[i + 3] < 128) continue
      const col: RGB = [px[i] / 255, px[i + 1] / 255, px[i + 2] / 255]
      lum += luminance(col)
      const mx = Math.max(...col)
      sat += mx === 0 ? 0 : (mx - Math.min(...col)) / mx
      n++
      if (manyTransparent || dist(col, bg) > 0.12) {
        ink++
        sx += x
        sy += y
        minX = Math.min(minX, x)
        maxX = Math.max(maxX, x)
        minY = Math.min(minY, y)
        maxY = Math.max(maxY, y)
      }
    }

  const ratio = img.width / img.height
  const formats: [string, number][] = [
    ['1:1 square', 1],
    ['4:5 portrait (Instagram)', 0.8],
    ['9:16 story / phone', 0.5625],
    ['16:9 landscape / slide', 16 / 9],
    ['A-series portrait (A4, A3…)', 1 / Math.SQRT2],
    ['A-series landscape', Math.SQRT2],
    ['3:2', 1.5],
    ['2:3', 2 / 3],
    ['1.91:1 link preview (Open Graph)', 1.91],
  ]
  const nearest = formats.reduce((a, b) => (Math.abs(b[1] - ratio) < Math.abs(a[1] - ratio) ? b : a))
  const facts: Facts = {
    pixels: `${img.width}×${img.height}`,
    aspect: r2(ratio),
    nearestFormat: Math.abs(nearest[1] - ratio) / nearest[1] < 0.02 ? nearest[0] : 'none (custom ratio)',
    transparentShare: r2(transparent / total),
    palette: palette.slice(0, 10).map((p) => ({ hex: hex(p.c), share: r2(p.share) })),
    mainColorCount: main.length,
    background: hex(bg),
    contrastVsBackground: vsBg,
    contrastPairs: pairs,
    meanLuminance: r2(n ? lum / n : 0),
    meanSaturation: r2(n ? sat / n : 0),
    contentShare: r2(ink / total),
    emptySpaceShare: r2(Math.max(0, 1 - ink / total - transparent / total)),
    leftRightSymmetry: r2(Math.max(0, 1 - (mirror / total) * 4)),
  }
  const zones = regionContrast(img)
  if (zones.length) facts.regions = zones
  if (ink) {
    facts.weightCenter = { x: r2(sx / ink / w), y: r2(sy / ink / h) }
    facts.contentBox = { left: r2(minX / w), top: r2(minY / h), right: r2((w - 1 - maxX) / w), bottom: r2((h - 1 - maxY) / h) }
    facts.marginBalance = {
      horizontal: r2(Math.abs(facts.contentBox.left - facts.contentBox.right)),
      vertical: r2(Math.abs(facts.contentBox.top - facts.contentBox.bottom)),
    }
  }
  return facts
}

/** Loads a File/Blob (PNG, JPEG, WebP, GIF, SVG, AVIF…) as an image the canvas can read. */
export async function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    // SVG without width/height: give it a sensible size
    if (!img.naturalWidth || !img.naturalHeight) {
      img.width = 1000
      img.height = 1000
    } else {
      img.width = img.naturalWidth
      img.height = img.naturalHeight
    }
    // an SVG is drawn at its own (often tiny) size: redraw it large so details survive
    if (file.type === 'image/svg+xml' && Math.max(img.width, img.height) < 1600) {
      const k = 1600 / Math.max(img.width, img.height)
      img.width = Math.round(img.width * k)
      img.height = Math.round(img.height * k)
    }
    return img
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
  }
}

export const toBlob = (c: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas'))), 'image/png'))

export const toBase64 = (c: HTMLCanvasElement) => c.toDataURL('image/png').split(',')[1]

/**
 * The picture as Claude will receive it: PNG when small (sharp text and flat colours), otherwise JPEG, lowered until
 * it fits Anthropic's 5 MB per image (with a margin: base64 adds a third).
 */
export async function forClaude(c: HTMLCanvasElement): Promise<{ media_type: 'image/png' | 'image/jpeg'; data: string; blob: Blob }> {
  const LIMIT = 3_600_000 // bytes before base64 (~4.8 MB once encoded)
  const png = await toBlob(c)
  if (png.size <= LIMIT) return { media_type: 'image/png', data: c.toDataURL('image/png').split(',')[1], blob: png }
  // JPEG has no transparency: put the design on white first
  let src = c
  for (const [side, quality] of [[0, 0.9], [0, 0.8], [1280, 0.8], [1024, 0.75], [800, 0.7]] as const) {
    if (side) src = scaled(c, side, '#ffffff')
    else if (src === c) src = scaled(c, Math.max(c.width, c.height), '#ffffff')
    const jpg = await new Promise<Blob>((resolve, reject) => src.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas'))), 'image/jpeg', quality))
    if (jpg.size <= LIMIT) return { media_type: 'image/jpeg', data: src.toDataURL('image/jpeg', quality).split(',')[1], blob: jpg }
  }
  throw new Error('image too large')
}

const ZONE_ROWS = ['haut', 'milieu-haut', 'milieu-bas', 'bas']
const ZONE_COLS = ['gauche', 'centre-gauche', 'centre-droit', 'droite']

/**
 * For each cell of a 4×4 grid: its own background (most common colour) and the colour that stands out most from it
 * (≥ 1.5 % of the cell, the likely text or icon), with their WCAG ratio. Weakest cells first.
 */
function regionContrast(img: CanvasImageSource & { width: number; height: number }) {
  const c = scaled(img, 400, '#ffffff')
  const { width: w, height: h } = c
  const px = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data
  const out: NonNullable<Facts['regions']> = []
  for (let r = 0; r < 4; r++)
    for (let k = 0; k < 4; k++) {
      const x0 = Math.floor((k * w) / 4), x1 = Math.floor(((k + 1) * w) / 4)
      const y0 = Math.floor((r * h) / 4), y1 = Math.floor(((r + 1) * h) / 4)
      const buckets = new Map<number, { n: number; s: [number, number, number] }>()
      let total = 0
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 4
          const key = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4)
          const b = buckets.get(key) || { n: 0, s: [0, 0, 0] }
          b.n++
          b.s[0] += px[i]
          b.s[1] += px[i + 1]
          b.s[2] += px[i + 2]
          buckets.set(key, b)
          total++
        }
      const list = [...buckets.values()].map((b) => ({ share: b.n / total, c: b.s.map((v) => v / b.n / 255) as RGB })).sort((a, b) => b.share - a.share)
      const bg = list[0]
      if (!bg || bg.share < 0.25) continue // busy photo area: no single background to judge against
      let best: { c: RGB; share: number; ratio: number } | null = null
      for (const it of list.slice(1)) {
        if (it.share < 0.015 || dist(it.c, bg.c) < 0.25) continue
        const ratio = contrast(it.c, bg.c)
        if (!best || ratio > best.ratio) best = { ...it, ratio }
      }
      if (!best) continue
      out.push({ zone: `${ZONE_ROWS[r]} ${ZONE_COLS[k]}`, background: hex(bg.c), ink: hex(best.c), inkShare: r2(best.share), ratio: r2(best.ratio), wcag: wcag(best.ratio) })
    }
  return out.sort((a, b) => a.ratio - b.ratio).slice(0, 8)
}

/**
 * Sizes and alignments from the text blocks Claude located (boxes as shares of the image): line height once the design
 * is shown full width on a phone, shared edges, and edges that almost line up (likely a mistake).
 */
export function checkText(blocks: TextBlock[], aspect: number, phoneWidth = 390): TextCheck {
  const shownHeight = phoneWidth / aspect
  const sizes = blocks.map((b) => {
    const linePx = Math.round((b.h / Math.max(1, b.lines)) * shownHeight * 10) / 10
    const min = /^(headline|logo)/i.test(b.role) ? 18 : 13
    return { text: b.text.slice(0, 60), role: b.role, linePx, verdict: (linePx >= min ? 'ok' : linePx >= min * 0.75 ? 'small' : 'too small') as 'ok' | 'small' | 'too small' }
  })
  const edgeOf = (b: TextBlock, e: 'left' | 'centre' | 'right') => (e === 'left' ? b.x : e === 'right' ? b.x + b.w : b.x + b.w / 2)
  const alignments: TextCheck['alignments'] = []
  const nearMisses: TextCheck['nearMisses'] = []
  for (const e of ['left', 'centre', 'right'] as const) {
    const used = new Set<number>()
    blocks.forEach((b, i) => {
      if (used.has(i)) return
      const group = blocks.map((o, j) => [o, j] as const).filter(([o]) => Math.abs(edgeOf(o, e) - edgeOf(b, e)) <= 0.008)
      if (group.length >= 2) {
        group.forEach(([, j]) => used.add(j))
        alignments.push({ edge: e, at: r2(edgeOf(b, e)), texts: group.map(([o]) => o.text.slice(0, 30)) })
      }
    })
    for (let i = 0; i < blocks.length; i++)
      for (let j = i + 1; j < blocks.length; j++) {
        const gap = Math.abs(edgeOf(blocks[i], e) - edgeOf(blocks[j], e))
        if (gap > 0.008 && gap <= 0.025) nearMisses.push({ a: blocks[i].text.slice(0, 30), b: blocks[j].text.slice(0, 30), edge: e, gap: r2(gap) })
      }
  }
  return { phoneWidth, sizes, alignments: alignments.filter((a) => a.texts.length >= 2), nearMisses: nearMisses.slice(0, 6) }
}

/**
 * Contrast of each text block, measured in its own box: the most common colour is its background, and among the
 * colours covering at least 3 % of the box, the one that stands out most is the ink. Large text (WCAG: ≥ 24 px, or
 * ≥ 18.7 px bold, approximated by headlines) needs 3:1, other text 4.5:1. Font size ≈ line height on a phone ÷ 1.2.
 */
export function textContrast(img: CanvasImageSource & { width: number; height: number }, blocks: TextBlock[], check?: TextCheck): TextContrast[] {
  const c = scaled(img, 900)
  const x = c.getContext('2d', { willReadFrequently: true })!
  const out: TextContrast[] = []
  blocks.forEach((b, i) => {
    const x0 = Math.max(0, Math.floor(b.x * c.width) - 2)
    const y0 = Math.max(0, Math.floor(b.y * c.height) - 2)
    const w = Math.min(c.width - x0, Math.ceil(b.w * c.width) + 4)
    const h = Math.min(c.height - y0, Math.ceil(b.h * c.height) + 4)
    if (w < 3 || h < 3) return
    const px = x.getImageData(x0, y0, w, h).data
    const buckets = new Map<number, { n: number; r: number; g: number; b: number }>()
    for (let k = 0; k < px.length; k += 4) {
      if (px[k + 3] < 128) continue
      const key = ((px[k] >> 4) << 8) | ((px[k + 1] >> 4) << 4) | (px[k + 2] >> 4)
      const v = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0 }
      v.n++
      v.r += px[k]
      v.g += px[k + 1]
      v.b += px[k + 2]
      buckets.set(key, v)
    }
    const all = [...buckets.values()].sort((p, q) => q.n - p.n)
    const total = all.reduce((t, v) => t + v.n, 0)
    if (!total) return
    const rgb = (v: { n: number; r: number; g: number; b: number }): RGB => [v.r / v.n / 255, v.g / v.n / 255, v.b / v.n / 255]
    const bg = rgb(all[0])
    let ink: RGB | null = null
    let best = 1
    for (const v of all.slice(1)) {
      if (v.n / total < 0.03) break
      const r = contrast(rgb(v), bg)
      if (r > best) {
        best = r
        ink = rgb(v)
      }
    }
    if (!ink) return
    const font = (check?.sizes[i]?.linePx ?? 0) / 1.2
    // a button's box is often the whole button, not its text: buttons always get the body-text threshold
    const large = !/button/i.test(b.role) && (font >= 24 || (/^(headline|logo)/i.test(b.role) && font >= 18.7))
    const required = large ? 3 : 4.5
    const ratio = r2(best)
    out.push({ text: b.text.slice(0, 60), role: b.role, ink: hex(ink), background: hex(bg), ratio, large, required, pass: ratio >= required })
  })
  return out
}

/** Size of each interactive element where it is shown: phone width for a portrait screen, 1440 px for a wide one. */
export function checkTargets(targets: Target[], aspect: number): TargetCheck {
  const displayWidth = aspect < 1 ? 390 : 1440
  const displayHeight = displayWidth / aspect
  return {
    displayWidth,
    items: targets.slice(0, 12).map((t) => {
      const width = Math.round(t.w * displayWidth)
      const height = Math.round(t.h * displayHeight)
      const side = Math.min(width, height)
      return { label: t.label.slice(0, 50), width, height, verdict: side >= 44 ? 'ok' : side >= 24 ? 'small' : 'too small' }
    }),
  }
}

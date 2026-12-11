// Avatar drawn by Claude (with the user's own key): an animated SVG character in the style of the ready-made ones.
// The SVG is cleaned before use (allow-listed tags and attributes, no script, no external link) and shown with <img>.
import Anthropic from '@anthropic-ai/sdk'
import { client, FALLBACK, MODELS, noCredit } from './claude'

const W = 200
const H = 420

const SYSTEM = `You draw avatar characters for StudioAI, a web assistant shown as a small animated character next to a chat bubble.
Output ONE standalone SVG and nothing else (no prose, no code fence).

Format, always:
- <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">, transparent background (no background rectangle).
- The whole character, standing, full body, facing the viewer, centred: head top around y=40, feet resting at y≈400, nothing outside the viewBox.
- Copy the <style> block of the example exactly (blink, bob and reduced-motion rules). Wrap the whole character in <g class="bob">. Put both eyes (and their highlights) in one <g class="eyes">.
- Flat friendly illustration like the example: simple shapes, solid colours, rounded strokes, a warm smile, soft cheeks. Gradients only if they really help.
- Allowed elements: svg, g, path, rect, circle, ellipse, line, polyline, polygon, defs, linearGradient, radialGradient, stop, clipPath, style. No text, no images, no scripts, no links, no fonts, no filters.
- Keep it under 9,000 characters.

Content:
- Draw an original character from the user's description (clothes, colours, hair, accessories, profession, animal or robot…).
- If the description names a real person, draw a generic character with the described look; do not try to copy a real person's likeness.
- Nothing hateful, sexual or violent: if asked, draw a friendly neutral character instead.`

/** Allow-listed, cleaned SVG text, or null when it is not a usable SVG. */
export function cleanSvg(text: string): string | null {
  const m = text.match(/<svg[\s\S]*<\/svg>/i)
  if (!m) return null
  const doc = new DOMParser().parseFromString(m[0], 'image/svg+xml')
  const root = doc.documentElement
  if (root.nodeName !== 'svg' || doc.getElementsByTagName('parsererror').length) return null
  const TAGS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath', 'style', 'title'])
  const walk = (el: Element) => {
    for (const child of [...el.children]) {
      if (!TAGS.has(child.nodeName.toLowerCase())) child.remove()
      else walk(child)
    }
    for (const a of [...el.attributes]) {
      const n = a.name.toLowerCase()
      const v = a.value.toLowerCase()
      if (n.startsWith('on') || ((n === 'href' || n.endsWith(':href')) && !v.startsWith('#')) || (v.includes('url(') && !/url\(\s*#/.test(v)) || v.includes('javascript:'))
        el.removeAttribute(a.name)
    }
    if (el.nodeName.toLowerCase() === 'style') {
      const css = el.textContent || ''
      if (/@import|url\(\s*(?!#)|expression\(|javascript:/i.test(css)) el.remove()
    }
  }
  walk(root)
  root.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  root.setAttribute('viewBox', root.getAttribute('viewBox') || `0 0 ${W} ${H}`)
  root.setAttribute('width', String(W))
  root.setAttribute('height', String(H))
  return new XMLSerializer().serializeToString(root)
}

export type DrawResult = { ok: true; svg: string } | { ok: false; error: 'noKey' | 'badKey' | 'noCredit' | 'rateLimit' | 'refused' | 'failed'; detail?: string }

/** Draws a new character, or adjusts `previous` following `description`. */
export async function drawAvatar(opts: { key: string; description: string; previous?: string; signal?: AbortSignal }): Promise<DrawResult> {
  if (!opts.key) return { ok: false, error: 'noKey' }
  const example = await fetch('/avatars/salma.svg').then((r) => r.text())
  const ask = opts.previous
    ? `Here is the current avatar:\n${opts.previous}\n\nChange it as asked, keep everything else: ${opts.description.slice(0, 600)}`
    : `Draw this avatar: ${opts.description.slice(0, 600)}`
  try {
    const msg = await client(opts.key)
      .beta.messages.stream(
        {
          ...FALLBACK,
          model: MODELS.sonnet,
          max_tokens: 20000,
          output_config: { effort: 'medium' },
          system: [{ type: 'text', text: `${SYSTEM}\n\nStyle example (another character):\n${example}`, cache_control: { type: 'ephemeral' } }],
          messages: [{ role: 'user', content: ask }],
        },
        { signal: opts.signal },
      )
      .finalMessage()
    if (msg.stop_reason === 'refusal') return { ok: false, error: 'refused' }
    const text = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('')
    const svg = cleanSvg(text)
    if (!svg) return { ok: false, error: 'failed', detail: msg.stop_reason === 'max_tokens' ? 'drawing too long' : 'no SVG in the answer' }
    return { ok: true, svg }
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return { ok: false, error: 'badKey' }
    if (noCredit(e)) return { ok: false, error: 'noCredit' }
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: 'rateLimit' }
    return { ok: false, error: 'failed', detail: e instanceof Error ? e.message : String(e) }
  }
}

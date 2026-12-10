// Calls to Claude straight from the browser with the user's own API key (it never reaches our servers).
import Anthropic from '@anthropic-ai/sdk'
import type { Lang } from './i18n'

export const MODELS = { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-5' } as const

export function client(key: string) {
  const mock = process.env.NEXT_PUBLIC_ALEE_MOCK === '1' && process.env.NODE_ENV === 'development'
  return new Anthropic({
    apiKey: key,
    // The key belongs to the person using this page and stays in their browser: this is the intended setup.
    dangerouslyAllowBrowser: true,
    ...(mock ? { baseURL: `${location.origin}/api/mock` } : {}),
    maxRetries: 2,
  })
}

const LANG_RULE: Record<Lang, string> = {
  darija:
    'Reply in Moroccan Darija written with Latin letters (Arabizi, 3/7/9 for ع/ح/ق), never Arabic script. If the user writes in another language, reply in that language.',
  fr: 'Reply in French unless the user writes in another language.',
  en: 'Reply in English unless the user writes in another language.',
  ar: 'Reply in Moroccan Darija written in Arabic script, unless the user writes in another language.',
}

export function systemPrompt(name: string, lang: Lang) {
  return [
    `You are ${name}, a friendly assistant shown as an animated character on a web page.`,
    'Keep answers short: 1 to 4 sentences, or a short list when it really helps. No headings.',
    LANG_RULE[lang],
    'Use web search only for recent facts, prices, news, weather or anything you are not sure about; otherwise answer directly.',
    'Never invent facts, links or numbers. If you do not know, say so.',
  ].join('\n')
}

export type ChatEvent = { type: 'status'; status: 'thinking' | 'searching' | 'reading' } | { type: 'text'; text: string }

export type ChatResult =
  | { ok: true; text: string; sources: string[]; content: Anthropic.ContentBlock[] }
  | { ok: false; error: 'noKey' | 'badKey' | 'rateLimit' | 'error'; detail?: string }

/** One user turn. `history` holds earlier turns (full assistant content, so the cache stays valid). */
export async function chat(opts: {
  key: string
  model: 'haiku' | 'sonnet'
  name: string
  lang: Lang
  history: Anthropic.MessageParam[]
  question: string
  onEvent: (e: ChatEvent) => void
  signal?: AbortSignal
}): Promise<ChatResult> {
  if (!opts.key) return { ok: false, error: 'noKey' }
  const c = client(opts.key)
  const now = new Date().toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' })
  const messages: Anthropic.MessageParam[] = [...opts.history, { role: 'user', content: `${opts.question}\n\n(local time: ${now})` }]
  const content: Anthropic.ContentBlock[] = []
  let text = ''
  try {
    // server tools may pause a long turn: resume a few times by sending the paused content back
    for (let round = 0; round < 3; round++) {
      const stream = c.messages.stream(
        {
          model: MODELS[opts.model],
          max_tokens: 4000,
          system: [{ type: 'text', text: systemPrompt(opts.name, opts.lang), cache_control: { type: 'ephemeral' } }],
          output_config: { effort: opts.model === 'sonnet' ? 'medium' : 'low' },
          tools: [
            { type: 'web_search_20260318', name: 'web_search', max_uses: 3 },
            { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 2 },
          ],
          messages: round === 0 ? messages : [...messages, { role: 'assistant', content }],
        },
        { signal: opts.signal },
      )
      stream.on('streamEvent', (ev) => {
        if (ev.type === 'content_block_start') {
          const b = ev.content_block
          if (b.type === 'server_tool_use') opts.onEvent({ type: 'status', status: b.name === 'web_fetch' ? 'reading' : 'searching' })
        }
      })
      stream.on('text', (delta) => {
        text += delta
        opts.onEvent({ type: 'text', text })
      })
      const msg = await stream.finalMessage()
      content.push(...msg.content)
      if (msg.stop_reason !== 'pause_turn') break
    }
    return { ok: true, text: text.trim(), sources: sourcesOf(content), content }
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return { ok: false, error: 'badKey' }
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: 'rateLimit' }
    if (e instanceof Anthropic.APIUserAbortError) return { ok: false, error: 'error', detail: 'aborted' }
    return { ok: false, error: 'error', detail: e instanceof Error ? e.message : String(e) }
  }
}

/** Links Claude cited, else the first search results it read. */
export function sourcesOf(content: Anthropic.ContentBlock[]): string[] {
  const cited = new Set<string>()
  for (const b of content) {
    if (b.type === 'text' && b.citations) for (const c of b.citations) if ('url' in c && c.url) cited.add(c.url)
  }
  if (cited.size) return [...cited].slice(0, 4)
  const found: string[] = []
  for (const b of content) {
    if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const r of b.content) if (r.type === 'web_search_result') found.push(r.url)
  }
  return found.slice(0, 3)
}

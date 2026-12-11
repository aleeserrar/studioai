// Calls to Claude with the user's own API key. With an account the key stays on the server (Supabase Vault) and calls
// go through the "claude" Edge Function, which adds it; in local mode (no account) the browser calls Anthropic directly.
import Anthropic from '@anthropic-ai/sdk'
import type { Lang } from './i18n'
import type { Store } from './store/types'

/** Every current Claude model a user can pick (each user pays with their own key). */
export const MODELS = {
  haiku: 'claude-haiku-5-5',
  sonnet: 'claude-sonnet-5-5',
  opus: 'claude-opus-5-5',
  fable: 'claude-fable-5-2',
} as const
export type ModelId = keyof typeof MODELS
export const MODEL_IDS = Object.keys(MODELS) as ModelId[]

/** Shown in the model pickers. Anthropic list prices per million tokens (input / output). */
export const MODEL_INFO: Record<ModelId, { label: string; note: string; price: string }> = {
  haiku: { label: 'Haiku 5.5', note: 'rapide et le moins cher', price: '0,10 $ / 0,50 $' },
  sonnet: { label: 'Sonnet 5.5', note: 'équilibré, très bon en images', price: '2 $ / 10 $' },
  opus: { label: 'Opus 5.5', note: 'très capable, raisonnement poussé', price: '4 $ / 20 $' },
  fable: { label: 'Fable 5.2', note: 'le plus capable, le plus cher', price: '8 $ / 40 $' },
}
export const isModel = (m: unknown): m is ModelId => typeof m === 'string' && m in MODELS
/** The next model up, used by the 🧠 "think harder" button (null when already at the top). */
export const strongerModel = (m: ModelId): ModelId | null => MODEL_IDS[MODEL_IDS.indexOf(m) + 1] ?? null
/** Effort per model for short chat answers. */
const CHAT_EFFORT: Record<ModelId, 'low' | 'medium'> = { haiku: 'low', sonnet: 'medium', opus: 'medium', fable: 'medium' }

/** Server-side fallback: if a model declines for policy reasons, Anthropic retries on a suitable model (beta). */
export const FALLBACK = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }

type Msg = Anthropic.Beta.Messages.BetaMessageParam
type Block = Anthropic.Beta.Messages.BetaContentBlock
export type { Msg as ChatMessage, Block as ChatBlock }

let server: Store['serverKey'] | null = null
/** Set once by AppProvider: with accounts, every call goes through the server, which holds the key. */
export const setServerKey = (s: Store['serverKey'] | undefined) => {
  server = s ?? null
}

/** Stands in for a key when calls go to Claude Code on this Mac (the user's Claude subscription), local use only. */
export const CLAUDE_CODE = 'claude-code'

export function client(key: string) {
  if (key === CLAUDE_CODE)
    return new Anthropic({ apiKey: CLAUDE_CODE, baseURL: `${location.origin}/api/local`, dangerouslyAllowBrowser: true, maxRetries: 0 })
  const mock = process.env.NEXT_PUBLIC_ALEE_MOCK === '1' && process.env.NODE_ENV === 'development'
  if (server && !mock) {
    const s = server
    return new Anthropic({
      apiKey: 'kept-on-the-server', // replaced below: the Edge Function adds the real key
      baseURL: s.baseURL,
      dangerouslyAllowBrowser: true,
      maxRetries: 2,
      fetch: async (url: RequestInfo | URL, init?: RequestInit) => {
        const h = new Headers(init?.headers)
        h.delete('x-api-key')
        h.set('authorization', `Bearer ${await s.token()}`)
        return fetch(url, { ...init, headers: h })
      },
    })
  }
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

/** Anthropic answers 400 "credit balance is too low" when the key's account has no credit left. */
export const noCredit = (e: unknown) => e instanceof Anthropic.APIError && /credit balance/i.test(e.message)

export type ChatResult =
  | { ok: true; text: string; sources: string[]; content: Block[] }
  | { ok: false; error: 'noKey' | 'badKey' | 'noCredit' | 'rateLimit' | 'refused' | 'error'; detail?: string }

/** One user turn. `history` holds earlier turns (full assistant content, so the cache stays valid). */
export async function chat(opts: {
  key: string
  model: ModelId
  name: string
  lang: Lang
  history: Msg[]
  question: string
  onEvent: (e: ChatEvent) => void
  signal?: AbortSignal
}): Promise<ChatResult> {
  if (!opts.key) return { ok: false, error: 'noKey' }
  const c = client(opts.key)
  const now = new Date().toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' })
  const messages: Msg[] = [...opts.history, { role: 'user', content: `${opts.question}\n\n(local time: ${now})` }]
  const content: Block[] = []
  let text = ''
  try {
    // server tools may pause a long turn: resume a few times by sending the paused content back
    for (let round = 0; round < 3; round++) {
      const stream = c.beta.messages.stream(
        {
          ...FALLBACK,
          model: MODELS[opts.model],
          max_tokens: opts.model === 'haiku' || opts.model === 'sonnet' ? 4000 : 8000,
          system: [{ type: 'text', text: systemPrompt(opts.name, opts.lang), cache_control: { type: 'ephemeral' } }],
          output_config: { effort: CHAT_EFFORT[opts.model] },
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
      if (msg.stop_reason === 'refusal' && !text.trim()) return { ok: false, error: 'refused' }
      if (msg.stop_reason !== 'pause_turn') break
    }
    return { ok: true, text: text.trim(), sources: sourcesOf(content), content }
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return { ok: false, error: 'badKey' }
    if (noCredit(e)) return { ok: false, error: 'noCredit' }
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: 'rateLimit' }
    if (e instanceof Anthropic.APIUserAbortError) return { ok: false, error: 'error', detail: 'aborted' }
    return { ok: false, error: 'error', detail: e instanceof Error ? e.message : String(e) }
  }
}

/** Links Claude cited, else the first search results it read. */
export function sourcesOf(content: Block[]): string[] {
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

// Server only, on the user's own Mac: answers Messages API requests by running Claude Code (`claude -p`), signed in
// with the user's Claude account (Pro/Max subscription). Same idea as the Alee Mac app. Never enabled on a hosted
// server: needs STUDIOAI_CLAUDE_CODE=1, a localhost Host and a same-origin request (see allowed()).
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const HOME = os.homedir()
const TIMEOUT_MS = 5 * 60_000

/** Requests from this app's own page, on this Mac, with the mode switched on. */
export function allowed(req: Request) {
  if (process.env.STUDIOAI_CLAUDE_CODE !== '1') return false
  const host = req.headers.get('host') || ''
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) return false // also stops DNS rebinding
  if (req.method === 'GET') return true
  // another site open in the browser must not be able to use the subscription
  return req.headers.get('origin') === `http://${host}` && (req.headers.get('content-type') || '').includes('application/json')
}

const cmpVersion = (a: string, b: string) => {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0)
  return 0
}

/** A standalone `claude` install wins; otherwise the newest copy bundled with the Claude desktop app. */
export function findClaude(): string | null {
  const candidates = [
    process.env.STUDIOAI_CLAUDE_PATH,
    path.join(HOME, '.local/bin/claude'),
    path.join(HOME, '.claude/local/claude'),
    '/opt/homebrew/bin/claude',
    '/usr/local/bin/claude',
  ].filter(Boolean) as string[]
  for (const c of candidates) {
    try {
      fs.accessSync(c, fs.constants.X_OK)
      return c
    } catch {}
  }
  const root = path.join(HOME, 'Library/Application Support/Claude/claude-code')
  try {
    for (const v of fs.readdirSync(root).filter((x) => /^\d+(\.\d+)*$/.test(x)).sort(cmpVersion).reverse())
      for (const h of fs.readdirSync(path.join(root, v))) {
        const bin = path.join(root, v, h, 'claude.app/Contents/MacOS/claude')
        if (fs.existsSync(bin)) return bin
      }
  } catch {}
  return null
}

/** Never inherit another Claude session's proxy or API settings: use the user's own sign-in. */
function cleanEnv() {
  const env = { ...process.env }
  for (const k of Object.keys(env)) if (/^(CLAUDECODE|CLAUDE_CODE_|CLAUDE_AGENT_SDK|ANTHROPIC_|AI_AGENT|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_PREVIEW)/.test(k)) delete env[k]
  env.PATH = [path.join(HOME, '.local/bin'), '/usr/bin', '/bin', '/usr/sbin', '/sbin', env.PATH || ''].join(':')
  return env
}

function workDir() {
  const d = path.join(HOME, 'Library/Application Support/StudioAI/claude-code')
  fs.mkdirSync(d, { recursive: true })
  return d
}

type In = { type: string; text?: string; source?: unknown; [k: string]: unknown }
export type Body = {
  model: string
  system?: string | { type: string; text?: string }[]
  messages: { role: string; content: string | In[] }[]
  tools?: { type: string }[]
  output_config?: { effort?: string; format?: { type: string; schema: unknown } }
}

const textOf = (c: string | In[]) => (typeof c === 'string' ? c : c.map((b) => (b.type === 'text' ? b.text || '' : '')).join('\n')).trim()

/** Claude Code reads one user message: earlier turns become a short transcript, images and documents are kept. */
function userMessage(b: Body) {
  const last = b.messages[b.messages.length - 1]
  const earlier = b.messages.slice(0, -1)
  const blocks: In[] = []
  if (earlier.length)
    blocks.push({
      type: 'text',
      text: `Conversation so far:\n${earlier.map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${textOf(m.content)}`).join('\n\n')}\n\nNew message:`,
    })
  for (const c of typeof last.content === 'string' ? [{ type: 'text', text: last.content }] : last.content)
    if (c.type === 'text' || c.type === 'image' || c.type === 'document') {
      const { cache_control: _cache, ...rest } = c
      void _cache
      blocks.push(rest as In)
    }
  return { type: 'user', message: { role: 'user', content: blocks } }
}

export type Event =
  | { type: 'status'; tool: 'web_search' | 'web_fetch' }
  | { type: 'text'; text: string }
  | { type: 'done'; text: string; json: unknown; sources: string[] }
  | { type: 'error'; status: number; kind: string; message: string }

const URL_RE = /https?:\/\/[^\s"'<>\])},\\]+/g

/** Runs one request through Claude Code; `emit` receives the answer as it comes. Resolves when finished. */
export function run(b: Body, emit: (e: Event) => void, signal: AbortSignal) {
  const bin = findClaude()
  if (!bin) {
    emit({ type: 'error', status: 503, kind: 'api_error', message: 'Claude Code introuvable sur ce Mac.' })
    return Promise.resolve()
  }
  const web = (b.tools || []).some((t) => t.type.startsWith('web_'))
  const schema = b.output_config?.format?.schema
  const system = typeof b.system === 'string' ? b.system : (b.system || []).map((s) => s.text || '').join('\n\n')
  // the page lists the pages read as chips: no links or "Sources" list in the text
  const rules = web ? '\n\nNever write URLs, markdown links or a "Sources" list in your answer: the app shows the sources itself.' : ''
  const args = [
    '-p',
    '--model', b.model,
    '--effort', b.output_config?.effort || 'medium',
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    '--include-partial-messages',
    '--verbose',
    '--no-session-persistence',
    '--setting-sources', '',
    '--strict-mcp-config',
    '--disable-slash-commands',
    '--tools', web ? 'WebSearch,WebFetch' : '',
    ...(web ? ['--allowedTools', 'WebSearch,WebFetch'] : []),
    ...(schema ? ['--json-schema', JSON.stringify(schema)] : []),
    ...(system || rules ? ['--system-prompt', system + rules] : []),
  ]

  return new Promise<void>((resolve) => {
    const child = spawn(bin, args, { cwd: workDir(), env: cleanEnv(), stdio: ['pipe', 'pipe', 'pipe'] })
    const kill = () => child.kill('SIGTERM')
    signal.addEventListener('abort', kill)
    const timer = setTimeout(kill, TIMEOUT_MS)
    const sources: string[] = []
    let shown = '' // text already sent, all messages
    let raw = '' // text of the current message as Claude Code writes it
    let sent = '' // the part of it already sent, cleaned
    let toolInMessage = false
    let result: { is_error?: boolean; result?: string; structured_output?: unknown; subtype?: string } | null = null
    let stderr = ''
    let buf = ''

    // sends what is new in the current message; holds back the end until it can be cleaned (see visible())
    const flush = (final: boolean) => {
      if (schema) return
      const v = visible(raw, final)
      if (v.length <= sent.length || !v.startsWith(sent)) return
      emit({ type: 'text', text: v.slice(sent.length) })
      shown += v.slice(sent.length)
      sent = v
    }
    const line = (raw: string) => {
      let o: Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
      try {
        o = JSON.parse(raw)
      } catch {
        return
      }
      if (o.type === 'stream_event') {
        const ev = o.event
        if (ev.type === 'message_start') {
          raw = sent = ''
          toolInMessage = false
        } else if (ev.type === 'content_block_start' && ev.content_block?.type === 'tool_use') {
          toolInMessage = true
          if (!sent) raw = '' // a short preamble before a search is dropped
          if (ev.content_block.name === 'WebSearch' || ev.content_block.name === 'WebFetch')
            emit({ type: 'status', tool: ev.content_block.name === 'WebSearch' ? 'web_search' : 'web_fetch' })
        } else if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') {
          raw += ev.delta.text
          if (!toolInMessage && raw.length > 160) flush(false)
        } else if (ev.type === 'message_delta' && ev.delta?.stop_reason === 'end_turn') flush(true)
      } else if (o.type === 'assistant') {
        for (const c of o.message?.content || []) if (c.type === 'tool_use' && c.name === 'WebFetch' && c.input?.url) sources.push(c.input.url)
      } else if (o.type === 'user') {
        for (const c of o.message?.content || [])
          if (c.type === 'tool_result') {
            const t = typeof c.content === 'string' ? c.content : JSON.stringify(c.content)
            for (const u of t.match(URL_RE) || []) sources.push(u.replace(/[.,;]+$/, ''))
          }
      } else if (o.type === 'result') result = o
    }

    child.stdout.on('data', (d) => {
      buf += d
      let i
      while ((i = buf.indexOf('\n')) >= 0) {
        line(buf.slice(0, i).trim())
        buf = buf.slice(i + 1)
      }
    })
    child.stderr.on('data', (d) => (stderr += d))
    child.on('error', (e) => {
      emit({ type: 'error', status: 500, kind: 'api_error', message: `Claude Code n’a pas pu démarrer : ${e.message}` })
      resolve()
    })
    child.on('close', () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', kill)
      if (buf.trim()) line(buf.trim())
      const r = result
      const said = `${r?.result || ''} ${stderr}`
      if (!r || r.is_error) {
        if (/not logged in|please run \/login|no_credential|oauth token has expired|authentication_error/i.test(said))
          emit({ type: 'error', status: 401, kind: 'authentication_error', message: 'Claude Code n’est pas connecté : lance « claude » dans le Terminal, puis /login.' })
        else if (/usage limit|limit reached|rate.?limit|429/i.test(said))
          emit({ type: 'error', status: 429, kind: 'rate_limit_error', message: 'Limite d’utilisation de ton abonnement Claude atteinte.' })
        else emit({ type: 'error', status: 500, kind: 'api_error', message: (said.trim() || 'Claude Code n’a pas répondu.').slice(0, 400) })
        return resolve()
      }
      flush(true)
      // keep only result pages, not search engine or tool links, and at most 3
      const uniq = [...new Set(sources)].filter((u) => !/anthropic\.com|claude\.ai/.test(u)).slice(0, 3)
      const final = schema ? JSON.stringify(r.structured_output ?? safeJson(r.result)) : shown ? '' : (r.result || '').trim()
      emit({ type: 'done', text: final, json: r.structured_output, sources: uniq })
      resolve()
    })
    child.stdin.end(JSON.stringify(userMessage(b)) + '\n')
  })
}

/**
 * The answer without what Claude Code's web tools add: a "Sources:" list at the end and markdown links (the page shows
 * sources as chips). While streaming (final = false), an unfinished link or a line that may become "Sources:" waits.
 */
function visible(raw: string, final: boolean) {
  let t = raw.replace(/\n[ \t]*(\*\*)?(sources?|liens?|links?)(\*\*)?[ \t]*:?(\*\*)?[ \t]*\n[\s\S]*$/i, '')
  t = t.replace(/\[([^\]\n]+)\]\((https?:[^)\s]*)\)/g, '$1')
  if (final) return t.trimEnd()
  t = t.replace(/\[[^\]\n]*(\]\([^)\n]*)?$/, '')
  const nl = t.lastIndexOf('\n')
  const tail = t.slice(nl + 1).replace(/[*\s:]/g, '').toLowerCase()
  if (nl >= 0 && tail && ['sources', 'liens', 'links'].some((w) => w.startsWith(tail))) t = t.slice(0, nl)
  return t
}

function safeJson(s?: string) {
  try {
    return JSON.parse(s || '')
  } catch {
    return null
  }
}

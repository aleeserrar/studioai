// StudioAI "claude" Edge Function: the only place that ever reads a user's Anthropic API key.
// The browser sends the user's Supabase session token; this function checks it, reads that user's key from Vault
// (service role) and forwards the request to Anthropic, streaming the answer back. The key never reaches the browser.
//   POST /claude/key            { key }   checks the key with Anthropic, then stores it (empty key = remove it)
//   POST /claude/v1/messages              Claude Messages API (streaming passes through)
//   GET  /claude/v1/models/<id>           model lookup (used as a free key check)
// Deploy with "Verify JWT" turned off: the token is verified here, with Supabase Auth.
import { createClient } from 'npm:@supabase/supabase-js@2'

const ANTHROPIC = 'https://api.anthropic.com'
const MODELS = new Set(['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-fable-5-2'])
const ORIGINS = ['https://studioai-indol.vercel.app', 'http://localhost:3456', 'http://localhost:3457']
const MAX_BODY = 12 * 1024 * 1024 // two images of up to 5 MB, plus text

const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? (JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>).default
const admin = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey!, { auth: { persistSession: false, autoRefreshToken: false } })

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? ''
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': req.headers.get('access-control-request-headers') ?? 'authorization, apikey, content-type',
    'Access-Control-Expose-Headers': 'request-id, retry-after',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

Deno.serve(async (req) => {
  const h = cors(req)
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h })
  const error = (status: number, type: string, message: string) =>
    new Response(JSON.stringify({ type: 'error', error: { type, message } }), { status, headers: { ...h, 'content-type': 'application/json' } })

  // who is calling
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: auth } = token ? await admin.auth.getUser(token) : { data: { user: null } }
  const user = auth?.user
  if (!user) return error(401, 'authentication_error', 'not signed in')

  const path = new URL(req.url).pathname.replace(/^.*?\/claude(?=\/|$)/, '')

  // save or remove the key, after checking it with Anthropic
  if (path === '/key' && req.method === 'POST') {
    const { key } = (await req.json().catch(() => ({}))) as { key?: string }
    const k = (key ?? '').trim()
    if (k && !/^sk-ant-[A-Za-z0-9_-]{20,280}$/.test(k)) return error(400, 'invalid_request_error', 'invalid key format')
    if (k) {
      const check = await fetch(`${ANTHROPIC}/v1/models?limit=1`, { headers: { 'x-api-key': k, 'anthropic-version': '2023-06-01' } })
      if (check.status === 401 || check.status === 403) return error(400, 'invalid_key', 'key refused by Anthropic')
      if (!check.ok) return error(502, 'api_error', `could not check the key (${check.status})`)
    }
    const { error: e } = await admin.rpc('set_api_key_for', { uid: user.id, api_key: k })
    if (e) return error(500, 'api_error', 'could not store the key')
    return new Response(JSON.stringify({ ok: true, hint: k ? `sk-ant-…${k.slice(-4)}` : null }), { headers: { ...h, 'content-type': 'application/json' } })
  }

  // only the calls the app makes
  let body: string | undefined
  if (req.method === 'POST' && path === '/v1/messages') {
    body = await req.text()
    if (body.length > MAX_BODY) return error(413, 'request_too_large', 'request too large')
    let parsed: { model?: string; max_tokens?: number }
    try {
      parsed = JSON.parse(body)
    } catch {
      return error(400, 'invalid_request_error', 'invalid JSON')
    }
    if (!MODELS.has(parsed.model ?? '')) return error(400, 'invalid_request_error', 'model not allowed')
    if (!parsed.max_tokens || parsed.max_tokens > 64000) return error(400, 'invalid_request_error', 'max_tokens out of range')
  } else if (!(req.method === 'GET' && /^\/v1\/models\/[\w.-]+$/.test(path))) {
    return error(404, 'not_found_error', 'not found')
  }

  const { data: key } = await admin.rpc('api_key_of', { uid: user.id })
  if (!key) return error(401, 'authentication_error', 'no API key saved: add yours in Settings')

  const headers: Record<string, string> = {
    'x-api-key': key as string,
    'anthropic-version': req.headers.get('anthropic-version') ?? '2023-06-01',
    'content-type': 'application/json',
  }
  const beta = req.headers.get('anthropic-beta')
  if (beta) headers['anthropic-beta'] = beta
  const upstream = await fetch(`${ANTHROPIC}${path}`, { method: req.method, headers, body, signal: req.signal })

  const out = new Headers(h)
  for (const name of ['content-type', 'request-id', 'retry-after']) {
    const v = upstream.headers.get(name)
    if (v) out.set(name, v)
  }
  return new Response(upstream.body, { status: upstream.status, headers: out })
})

// POST /v1/messages answered by Claude Code on this Mac (see src/lib/claudeCode.ts), in the Messages API streaming
// format, so the page's Anthropic SDK calls work unchanged.
import { allowed, run, type Body, type Event } from '@/lib/claudeCode'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
const fail = (status: number, type: string, message: string) => Response.json({ type: 'error', error: { type, message } }, { status })

export async function POST(req: Request) {
  if (!allowed(req)) return new Response(null, { status: 404 })
  const b = (await req.json()) as Body
  if (!b?.model || !Array.isArray(b.messages) || !b.messages.length) return fail(400, 'invalid_request_error', 'bad request')

  const enc = new TextEncoder()
  let ctrl!: ReadableStreamDefaultController<Uint8Array>
  let index = 0
  let textOpen = false
  let started = false
  let closed = false
  // the HTTP status is chosen at the first event: an error before any output becomes a normal API error response
  let first!: (r: Response) => void
  const response = new Promise<Response>((r) => (first = r))
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (ctrl = c) })
  const send = (s: string) => !closed && ctrl.enqueue(enc.encode(s))
  const start = () => {
    if (started) return
    started = true
    first(new Response(body, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' } }))
    send(sse('message_start', { type: 'message_start', message: { id: `msg_local_${Date.now()}`, type: 'message', role: 'assistant', model: b.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } } }))
  }
  const closeText = () => {
    if (!textOpen) return
    send(sse('content_block_stop', { type: 'content_block_stop', index: index++ }))
    textOpen = false
  }
  const text = (t: string) => {
    if (!t) return
    start()
    if (!textOpen) {
      send(sse('content_block_start', { type: 'content_block_start', index, content_block: { type: 'text', text: '' } }))
      textOpen = true
    }
    send(sse('content_block_delta', { type: 'content_block_delta', index, delta: { type: 'text_delta', text: t } }))
  }

  const emit = (e: Event) => {
    if (e.type === 'error') {
      if (!started) return first(fail(e.status, e.kind, e.message))
      return send(sse('error', { type: 'error', error: { type: e.kind, message: e.message } }))
    }
    if (e.type === 'status') {
      // lets the page show "searching…" / "reading…"
      start()
      closeText()
      const id = `srvtoolu_local_${index}`
      send(sse('content_block_start', { type: 'content_block_start', index, content_block: { type: 'server_tool_use', id, name: e.tool, input: {} } }))
      send(sse('content_block_stop', { type: 'content_block_stop', index: index++ }))
      return
    }
    if (e.type === 'text') return text(e.text)
    // done
    text(e.text)
    start()
    closeText()
    if (e.sources.length) {
      const content = e.sources.map((url) => ({ type: 'web_search_result', url, title: url, encrypted_content: '', page_age: null }))
      send(sse('content_block_start', { type: 'content_block_start', index, content_block: { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_local', content } }))
      send(sse('content_block_stop', { type: 'content_block_stop', index: index++ }))
    }
    send(sse('message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 0 } }))
    send(sse('message_stop', { type: 'message_stop' }))
  }

  void run(b, emit, req.signal).finally(() => {
    if (!started) first(fail(500, 'api_error', 'Claude Code n’a pas répondu.'))
    closed = true
    try {
      ctrl.close()
    } catch {}
  })
  return response
}

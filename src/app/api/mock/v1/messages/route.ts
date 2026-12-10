// Development only (NEXT_PUBLIC_ALEE_MOCK=1): a stand-in for POST /v1/messages that checks the request the app
// sends and answers in the Messages API streaming format. Lets the whole UI run without a real API key.
import { NextResponse } from 'next/server'

/** The SDK sends the key as x-api-key or as Authorization: Bearer depending on its version. */
const keyOf = (req: Request) => req.headers.get('x-api-key') || (req.headers.get('authorization') || '').replace(/^Bearer /, '')

const KNOWN_MODELS = ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-fable-5-2']

type Body = {
  model: string
  stream?: boolean
  max_tokens: number
  system?: unknown
  messages: { role: string; content: unknown }[]
  tools?: { type: string; name: string }[]
  output_config?: { effort?: string; format?: { type: string; schema: unknown } }
}

function check(req: Request, b: Body): string[] {
  const problems: string[] = []
  if (!keyOf(req)) problems.push('missing API key')
  if (req.headers.get('anthropic-dangerous-direct-browser-access') !== 'true') problems.push('missing direct-browser-access header')
  if (!KNOWN_MODELS.includes(b.model)) problems.push(`unknown model ${b.model}`)
  if (!b.max_tokens) problems.push('missing max_tokens')
  if (!Array.isArray(b.messages) || b.messages[0]?.role !== 'user') problems.push('messages must start with user')
  for (const t of b.tools || []) if (!['web_search_20260318', 'web_fetch_20260318'].includes(t.type)) problems.push(`tool ${t.type}`)
  if (b.output_config?.format && b.output_config.format.type !== 'json_schema') problems.push('format type')
  return problems
}

const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`

function lastUserText(b: Body) {
  const m = [...b.messages].reverse().find((x) => x.role === 'user')
  if (!m) return ''
  if (typeof m.content === 'string') return m.content
  return (m.content as { type: string; text?: string }[]).map((c) => c.text || '').join(' ')
}

function fakeReport() {
  return {
    kind: 'social media post',
    seen: 'Mock : une image avec un titre et un fond coloré.',
    purposeAssumed: 'Mock : présenter un projet.',
    criteria: [
      { name: 'Message & purpose', score: 4, evidence: 'Titre lisible en haut', comment: 'Le message est clair.' },
      { name: 'Visual hierarchy', score: 3, evidence: 'Deux niveaux de texte de taille proche', comment: 'Hiérarchie à renforcer.' },
      { name: 'Composition & balance', score: 4, evidence: 'weightCenter 0.5 ; 0.5', comment: 'Bien centré.' },
      { name: 'Color & contrast', score: 2, evidence: 'contraste mesuré 2.1:1', comment: 'Contraste insuffisant pour le texte.' },
      { name: 'Craft & consistency', score: 4, evidence: 'Marges régulières', comment: 'Propre.' },
      { name: 'Distinctiveness', score: 5, evidence: 'not applicable to this kind', comment: 'should be dropped by the app' },
    ],
    strengths: [{ point: 'Composition équilibrée', evidence: 'leftRightSymmetry 0.8' }],
    issues: [
      { priority: 'low', problem: 'Marge basse un peu juste', where: 'bas', why: 'contentBox bottom 3 %', fix: 'Porter la marge basse à 48 px.' },
      { priority: 'high', problem: 'Texte gris peu lisible', where: 'sous-titre', why: '2.1:1 < 4.5:1', fix: 'Passer le sous-titre en #3A3A3A.' },
    ],
    verdict: 'Mock : bonne base, contraste à corriger.',
    summary: 'Mock : la composition est équilibrée. Priorité : foncer le sous-titre pour atteindre 4,5:1.',
    uncertain: ['Mock : taille réelle d’affichage inconnue.'],
  }
}

export async function POST(req: Request) {
  if (process.env.NODE_ENV !== 'development') return new NextResponse(null, { status: 404 })
  const b = (await req.json()) as Body
  const problems = check(req, b)
  const q = lastUserText(b)
  console.log(
    `[mock] ${b.model} stream=${!!b.stream} tools=${(b.tools || []).map((t) => t.type).join(',') || '-'} effort=${b.output_config?.effort || '-'} format=${
      b.output_config?.format ? 'json_schema' : '-'
    } images=${JSON.stringify(b.messages).split('"type":"image"').length - 1} turns=${b.messages.length} ${problems.length ? 'PROBLEMS: ' + problems.join('; ') : 'ok'}`,
  )
  if (keyOf(req) === 'sk-ant-bad')
    return NextResponse.json({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, { status: 401 })
  if (problems.length) return NextResponse.json({ type: 'error', error: { type: 'invalid_request_error', message: problems.join('; ') } }, { status: 400 })

  const isReview = !!b.output_config?.format
  const search = !isReview && /météo|meteo|weather|news|prix|search|cherche/i.test(q)
  const answer = isReview
    ? JSON.stringify(fakeReport())
    : search
      ? 'Mock : d’après ma recherche, il fait 21° et beau à Casablanca aujourd’hui.'
      : `Mock : bien reçu « ${q.split('\n')[0].slice(0, 60)} ». Réponse courte de test.`

  const blocks: string[] = []
  let i = 0
  if (search) {
    blocks.push(sse('content_block_start', { type: 'content_block_start', index: i, content_block: { type: 'server_tool_use', id: 'srvtoolu_mock', name: 'web_search', input: {} } }))
    blocks.push(sse('content_block_delta', { type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: '{"query":"météo Casablanca"}' } }))
    blocks.push(sse('content_block_stop', { type: 'content_block_stop', index: i++ }))
    blocks.push(
      sse('content_block_start', {
        type: 'content_block_start',
        index: i,
        content_block: {
          type: 'web_search_tool_result',
          tool_use_id: 'srvtoolu_mock',
          content: [{ type: 'web_search_result', url: 'https://www.example.com/meteo/casablanca', title: 'Météo Casablanca', encrypted_content: 'x', page_age: null }],
        },
      }),
    )
    blocks.push(sse('content_block_stop', { type: 'content_block_stop', index: i++ }))
  }
  blocks.push(sse('content_block_start', { type: 'content_block_start', index: i, content_block: { type: 'text', text: '' } }))
  const step = isReview ? 400 : 6
  for (let k = 0; k < answer.length; k += step)
    blocks.push(sse('content_block_delta', { type: 'content_block_delta', index: i, delta: { type: 'text_delta', text: answer.slice(k, k + step) } }))
  blocks.push(sse('content_block_stop', { type: 'content_block_stop', index: i }))

  const enc = new TextEncoder()
  const stream = new ReadableStream({
    async start(ctrl) {
      ctrl.enqueue(
        enc.encode(
          sse('message_start', {
            type: 'message_start',
            message: { id: 'msg_mock', type: 'message', role: 'assistant', model: b.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 50, output_tokens: 0 } },
          }),
        ),
      )
      for (const chunk of blocks) {
        ctrl.enqueue(enc.encode(chunk))
        await new Promise((r) => setTimeout(r, isReview ? 200 : 25))
      }
      ctrl.enqueue(enc.encode(sse('message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 40 } })))
      ctrl.enqueue(enc.encode(sse('message_stop', { type: 'message_stop' })))
      ctrl.close()
    },
  })
  return new Response(stream, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' } })
}

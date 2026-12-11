// Development only (NEXT_PUBLIC_ALEE_MOCK=1): a stand-in for POST /v1/messages that checks the request the app
// sends and answers in the Messages API streaming format. Lets the whole UI run without a real API key.
import { NextResponse } from 'next/server'

/** The SDK sends the key as x-api-key or as Authorization: Bearer depending on its version. */
const keyOf = (req: Request) => req.headers.get('x-api-key') || (req.headers.get('authorization') || '').replace(/^Bearer /, '')

// a drawn avatar, with things the app must strip out (script, event handler, external image)
const FAKE_SVG = `Voici ton avatar :
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 420" onload="alert(1)"><script>alert(2)</script>
<style>.eyes{transform-box:fill-box;transform-origin:center;animation:blink 5.2s infinite}@keyframes blink{0%,94%,100%{transform:scaleY(1)}96%{transform:scaleY(.08)}}</style>
<image href="https://example.com/x.png" width="10" height="10"/>
<g class="bob"><rect x="60" y="170" width="80" height="150" rx="30" fill="#2f6f73"/><rect x="72" y="300" width="22" height="95" rx="9" fill="#33334a"/><rect x="106" y="300" width="22" height="95" rx="9" fill="#33334a"/>
<ellipse cx="83" cy="402" rx="18" ry="8" fill="#222"/><ellipse cx="117" cy="402" rx="18" ry="8" fill="#222"/>
<circle cx="100" cy="110" r="44" fill="#d9a47c"/><path d="M56 100 Q60 58 100 56 Q140 58 144 100 Q130 76 100 78 Q70 76 56 100Z" fill="#2a1d14"/>
<g class="eyes"><circle cx="85" cy="112" r="5" fill="#2a1d14"/><circle cx="115" cy="112" r="5" fill="#2a1d14"/></g>
<path d="M88 132 Q100 142 112 132" stroke="#7a2e22" stroke-width="3" fill="none" onclick="alert(3)"/></g></svg>`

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
  // like the real API: 5 MB per image (base64)
  for (const m of b.messages || [])
    if (Array.isArray(m.content))
      for (const c of m.content as { type: string; source?: { data?: string; media_type?: string } }[])
        if (c.type === 'image' && (c.source?.data?.length || 0) > 5 * 1024 * 1024) problems.push(`image exceeds 5 MB maximum (${c.source?.media_type})`)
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
    stage: 'refinement',
    firstImpression: { eyeFirst: 'le bloc bleu', shouldBe: 'le titre « Your dream home »', correct: false, purposeClear: true, feeling: 'calme, un peu vide' },
    readingOrder: ['bloc bleu', 'titre', 'sous-titre', 'bouton'],
    targets: [],
    criteria: [
      { name: 'Message & purpose', score: 4, evidence: 'Titre lisible en haut', comment: 'Le message est clair.' },
      { name: 'Visual hierarchy', score: 3, evidence: 'Deux niveaux de texte de taille proche', comment: 'Hiérarchie à renforcer.' },
      { name: 'Composition & balance', score: 4, evidence: 'weightCenter 0.5 ; 0.5', comment: 'Bien centré.' },
      { name: 'Color & contrast', score: 2, evidence: 'contraste mesuré 2.1:1', comment: 'Contraste insuffisant pour le texte.' },
      { name: 'Craft & consistency', score: 4, evidence: 'Marges régulières', comment: 'Propre.' },
      { name: 'Distinctiveness', score: 5, evidence: 'not applicable to this kind', comment: 'should be dropped by the app' },
    ],
    strengths: [{ point: 'Composition équilibrée', evidence: 'leftRightSymmetry 0.8' }],
    textBlocks: [
      { text: 'Your dream home', role: 'headline', x: 0.08, y: 0.1, w: 0.7, h: 0.08, lines: 1 },
      { text: 'right on direct', role: 'subtitle', x: 0.08, y: 0.2, w: 0.5, h: 0.03, lines: 1 },
      { text: 'Réservez une visite', role: 'button / call to action', x: 0.095, y: 0.85, w: 0.3, h: 0.05, lines: 1 },
      { text: 'www.example.com', role: 'caption', x: 0.6, y: 0.93, w: 0.3, h: 0.015, lines: 1 },
    ],
    issues: [
      { priority: 'low', problem: 'Marge basse un peu juste', where: 'bas', why: 'contentBox bottom 3 %', fix: 'Porter la marge basse à 48 px.', fixValues: [{ property: 'marge basse', from: '3 %', to: '6 %' }], wcag: '' },
      { priority: 'high', problem: 'Texte gris peu lisible', where: 'sous-titre', why: '2.1:1 < 4.5:1', fix: 'Passer le sous-titre en #3A3A3A.', fixValues: [{ property: 'couleur du sous-titre', from: '#A0A0A0', to: '#3A3A3A' }, { property: 'taille du sous-titre', from: '12 px', to: '16 px' }], wcag: '1.4.3' },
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
    } images=${JSON.stringify(b.messages).split('"type":"image"').length - 1} ${(JSON.stringify(b.messages).match(/image\/(png|jpeg)/g) || []).join(',')} turns=${b.messages.length} ${problems.length ? 'PROBLEMS: ' + problems.join('; ') : 'ok'}`,
  )
  if (keyOf(req) === 'sk-ant-bad')
    return NextResponse.json({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, { status: 401 })
  if (problems.length) return NextResponse.json({ type: 'error', error: { type: 'invalid_request_error', message: problems.join('; ') } }, { status: 400 })

  const isReview = !!b.output_config?.format
  const isDrawing = JSON.stringify(b.system || '').includes('You draw avatar characters')
  const search = !isReview && !isDrawing && /météo|meteo|weather|news|prix|search|cherche/i.test(q)
  const answer = isReview
    ? JSON.stringify(fakeReport())
    : isDrawing
      ? FAKE_SVG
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

// Development only: fake Models API so the key check works without a real key.
import { NextResponse } from 'next/server'

/** The SDK sends the key as x-api-key or as Authorization: Bearer depending on its version. */
const keyOf = (req: Request) => req.headers.get('x-api-key') || (req.headers.get('authorization') || '').replace(/^Bearer /, '')

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (process.env.NODE_ENV !== 'development') return new NextResponse(null, { status: 404 })
  const { id } = await ctx.params
  if (keyOf(req) === 'sk-ant-bad') {
    return NextResponse.json({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, { status: 401 })
  }
  return NextResponse.json({ type: 'model', id, display_name: id, created_at: '2026-01-01T00:00:00Z' })
}

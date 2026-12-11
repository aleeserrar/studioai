// Tells the page whether Claude Code (the user's Claude subscription) can answer on this Mac.
import { allowed, findClaude } from '@/lib/claudeCode'

export const dynamic = 'force-dynamic'

export function GET(req: Request) {
  return Response.json({ available: allowed(req) && !!findClaude() })
}

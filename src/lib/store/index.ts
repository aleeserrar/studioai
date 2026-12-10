import { localStore } from './local'
import { supabaseStore } from './supabase'
import type { Store } from './types'

export * from './types'

let store: Store | null = null

/** Supabase when NEXT_PUBLIC_SUPABASE_URL/ANON_KEY are set, otherwise local mode (browser only). */
export function getStore(): Store {
  if (store) return store
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  store = url && key ? supabaseStore(url, key) : localStore()
  return store
}

// ---------- local mode only: the user's own Anthropic API key, kept in this browser (accounts keep it on the server) ----------

const KEY = 'alee.anthropicKey'
const FROM_ACCOUNT = 'alee.keyFromAccount' // left by an earlier version
export const apiKey = {
  get: () => (typeof window === 'undefined' ? '' : localStorage.getItem(KEY) || ''),
  set: (k: string) => localStorage.setItem(KEY, k.trim()),
  clear: () => {
    localStorage.removeItem(KEY)
    localStorage.removeItem(FROM_ACCOUNT)
  },
}

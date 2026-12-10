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

// ---------- the user's own Anthropic API key: kept in this browser, and in the account only if the user asks ----------

const KEY = 'alee.anthropicKey'
const FROM_ACCOUNT = 'alee.keyFromAccount' // this browser's copy came from the account: removed at sign-out
export const apiKey = {
  get: () => (typeof window === 'undefined' ? '' : localStorage.getItem(KEY) || ''),
  set: (k: string) => localStorage.setItem(KEY, k.trim()),
  clear: () => {
    localStorage.removeItem(KEY)
    localStorage.removeItem(FROM_ACCOUNT)
  },
  fromAccount: () => localStorage.getItem(FROM_ACCOUNT) === '1',
  markFromAccount: (on: boolean) => (on ? localStorage.setItem(FROM_ACCOUNT, '1') : localStorage.removeItem(FROM_ACCOUNT)),
}

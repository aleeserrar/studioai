'use client'
// Who is signed in, their profile and avatar, the API key. Pages that need an account redirect to /login.
import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { apiKey, DEFAULT_PROFILE, getStore, type Profile, type Store, type User } from '@/lib/store'
import { isVideoPath } from '@/lib/videoAvatar'
import { CLAUDE_CODE, setServerKey } from '@/lib/claude'

export type Engine = 'api' | 'claude-code'
const ENGINE = 'studioai.engine'

export type AvatarMedia = { url: string; kind: 'image' | 'video'; talkUrl: string | null }
const DEFAULT_AVATAR: AvatarMedia = { url: '/alee.png', kind: 'image', talkUrl: null }

type Ctx = {
  store: Store
  ready: boolean
  user: User | null
  profile: Profile
  avatarUrl: string
  /** the avatar to show: picture or video clip, plus the optional talking clip */
  avatar: AvatarMedia
  /** local mode: the key itself; with an account: only a hint ("sk-ant-…abcd"), the key stays on the server. '' = none */
  key: string
  /** with an account the key is checked by Anthropic, then stored on the server; throws (code "invalid_key") if refused */
  setKey: (k: string) => Promise<void>
  /** the key is kept on the server (accounts), never in this browser */
  keyOnServer: boolean
  /** Claude Code is installed and signed in on this Mac, and the app runs locally (see src/lib/claudeCode.ts) */
  claudeCode: boolean
  /** what answers: the user's API key, or Claude Code with their Claude subscription */
  engine: Engine
  setEngine: (e: Engine) => void
  /** what to pass to the Claude calls: the key, or CLAUDE_CODE */
  callKey: string
  saveProfile: (p: Partial<Profile>) => Promise<void>
  refreshAvatar: (path: string | null, talkPath?: string | null) => Promise<void>
}

const AppCtx = createContext<Ctx | null>(null)
export const useApp = () => {
  const c = useContext(AppCtx)
  if (!c) throw new Error('useApp outside AppProvider')
  return c
}

const PUBLIC = ['/login']

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [store] = useState(getStore)
  const [ready, setReady] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE)
  /** the profile really came from the store (false after a failed read: then we never send anyone to /welcome) */
  const [profileLoaded, setProfileLoaded] = useState(false)
  const [avatar, setAvatar] = useState<AvatarMedia>(DEFAULT_AVATAR)
  const [key, setKeyState] = useState('')
  const [claudeCode, setClaudeCode] = useState(false)
  const [engine, setEngineState] = useState<Engine>('api')
  const router = useRouter()
  const path = usePathname()

  const media = useCallback(
    async (path: string | null, talkPath?: string | null): Promise<AvatarMedia> => ({
      url: await store.avatarUrl(path),
      kind: isVideoPath(path) ? 'video' : 'image',
      talkUrl: isVideoPath(path) && talkPath ? await store.avatarUrl(talkPath) : null,
    }),
    [store],
  )

  const load = useCallback(
    async (u: User | null) => {
      setUser(u)
      if (u) {
        try {
          const p = await store.getProfile()
          setProfile(p)
          setProfileLoaded(true)
          setAvatar(await media(p.avatarPath, p.avatar.talkPath))
        } catch {
          // keep what we had (a token refresh reloads too); the next load will try again
        }
        if (store.serverKey) {
          try {
            let hint = await store.serverKey.hint()
            // a key left in this browser by an earlier version moves to the server, then leaves the browser
            const local = apiKey.get()
            if (!hint && local) hint = await store.serverKey.save(local).catch(() => null)
            if (local) apiKey.clear()
            setKeyState(hint || '')
          } catch {
            setKeyState('')
          }
        }
      } else {
        if (store.serverKey) {
          apiKey.clear()
          setKeyState('')
        }
        setProfile(DEFAULT_PROFILE)
        setProfileLoaded(false)
        setAvatar(DEFAULT_AVATAR)
      }
      setReady(true)
    },
    [store, media],
  )

  useEffect(() => {
    // only answers on this Mac, with the mode switched on (STUDIOAI_CLAUDE_CODE=1); Claude Code is then the default
    fetch('/api/local/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { available?: boolean } | null) => {
        if (!j?.available) return
        setClaudeCode(true)
        setEngineState(localStorage.getItem(ENGINE) === 'api' ? 'api' : 'claude-code')
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    setServerKey(store.serverKey)
    if (!store.serverKey) setKeyState(apiKey.get())
    store.getUser().then(load)
    return store.onAuthChange((u) => {
      void load(u)
    })
  }, [store, load])

  useEffect(() => {
    if (!ready) return
    if (!user && !PUBLIC.includes(path)) router.replace('/login')
    // first use only: API key, avatar and personalisation before anything else; never again once finished
    else if (user && profileLoaded && !profile.onboarded && path !== '/welcome' && !PUBLIC.includes(path)) router.replace('/welcome')
    else if (user && profileLoaded && profile.onboarded && path === '/welcome') router.replace('/')
  }, [ready, user, profileLoaded, profile.onboarded, path, router])

  const value: Ctx = {
    store,
    ready,
    user,
    profile,
    avatarUrl: avatar.url,
    avatar,
    key,
    setKey: async (k) => {
      k = k.trim()
      if (store.serverKey) {
        if (k) setKeyState(await store.serverKey.save(k))
        else {
          await store.serverKey.remove()
          setKeyState('')
        }
        return
      }
      if (k) apiKey.set(k)
      else apiKey.clear()
      setKeyState(k)
    },
    keyOnServer: !!store.serverKey,
    claudeCode,
    engine: claudeCode ? engine : 'api',
    setEngine: (e) => {
      localStorage.setItem(ENGINE, e)
      setEngineState(e)
    },
    callKey: claudeCode && engine === 'claude-code' ? CLAUDE_CODE : key,
    saveProfile: async (p) => setProfile(await store.saveProfile(p)),
    refreshAvatar: async (p, t) => setAvatar(await media(p, t)),
  }
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>
}

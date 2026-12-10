'use client'
// Who is signed in, their profile and avatar, the API key. Pages that need an account redirect to /login.
import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { apiKey, DEFAULT_PROFILE, getStore, type Profile, type Store, type User } from '@/lib/store'
import { isVideoPath } from '@/lib/videoAvatar'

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
  key: string
  setKey: (k: string) => void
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
  const [avatar, setAvatar] = useState<AvatarMedia>(DEFAULT_AVATAR)
  const [key, setKeyState] = useState('')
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
          setAvatar(await media(p.avatarPath, p.avatar.talkPath))
        } catch {
          setProfile(DEFAULT_PROFILE)
        }
      } else {
        setProfile(DEFAULT_PROFILE)
        setAvatar(DEFAULT_AVATAR)
      }
      setReady(true)
    },
    [store, media],
  )

  useEffect(() => {
    setKeyState(apiKey.get())
    store.getUser().then(load)
    return store.onAuthChange((u) => {
      void load(u)
    })
  }, [store, load])

  useEffect(() => {
    if (!ready) return
    if (!user && !PUBLIC.includes(path)) router.replace('/login')
    // first visit: avatar, API key and personalisation before anything else
    else if (user && !profile.onboarded && path !== '/welcome' && !PUBLIC.includes(path)) router.replace('/welcome')
  }, [ready, user, profile.onboarded, path, router])

  const value: Ctx = {
    store,
    ready,
    user,
    profile,
    avatarUrl: avatar.url,
    avatar,
    key,
    setKey: (k) => {
      if (k) apiKey.set(k)
      else apiKey.clear()
      setKeyState(k.trim())
    },
    saveProfile: async (p) => setProfile(await store.saveProfile(p)),
    refreshAvatar: async (p, t) => setAvatar(await media(p, t)),
  }
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>
}

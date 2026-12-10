// Accounts: Supabase Auth (email link or code), Postgres (profiles, reports) and Storage (avatar, design images).
// Every row and file is protected by row level security (supabase/schema.sql): a user only reaches their own.
import { isModel } from '../claude'
import { presetOf, presetUrl } from '../presets'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { CritiqueReport } from '../critique'
import { DEFAULT_PROFILE, type Profile, type ReportMeta, type Store, type StoredReport, type User, extOf } from './types'

type ProfileRow = {
  id: string
  assistant_name: string | null
  greeting: string | null
  language: string | null
  model: string | null
  avatar_path: string | null
  avatar: Partial<Profile['avatar']> | null
  onboarded: boolean | null
}

const toUser = (u: { id: string; email?: string | null } | null | undefined): User | null => (u ? { id: u.id, email: u.email ?? null } : null)

const urlCache = new Map<string, string>()

export function supabaseStore(url: string, anonKey: string): Store {
  const sb: SupabaseClient = createClient(url, anonKey, { auth: { persistSession: true, detectSessionInUrl: true, flowType: 'pkce' } })

  async function uid() {
    const { data } = await sb.auth.getSession()
    const id = data.session?.user.id
    if (!id) throw new Error('not signed in')
    return id
  }

  async function token() {
    const { data } = await sb.auth.getSession()
    return data.session?.access_token ?? null
  }

  /** stores (or, with '', removes) the key through the Edge Function: the browser never reads it back */
  async function sendKey(key: string): Promise<string | null> {
    const res = await fetch(`${url}/functions/v1/claude/key`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' },
      body: JSON.stringify({ key }),
    })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) throw Object.assign(new Error(j?.error?.message || `HTTP ${res.status}`), { code: j?.error?.type || 'error' })
    return j.hint ?? null
  }

  async function blobUrl(bucket: string, path: string) {
    const key = `${bucket}/${path}`
    const hit = urlCache.get(key)
    if (hit) return hit
    const { data, error } = await sb.storage.from(bucket).download(path)
    if (error || !data) return null
    const u = URL.createObjectURL(data)
    urlCache.set(key, u)
    return u
  }

  return {
    kind: 'supabase',
    async getUser() {
      const { data } = await sb.auth.getSession()
      return toUser(data.session?.user)
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((_e, session) => cb(toUser(session?.user)))
      return () => data.subscription.unsubscribe()
    },
    async signUp(email, password, redirectTo) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } })
      if (error) throw error
      // Supabase answers a sign-up for an existing address with a user that has no identities
      if (data.user && data.user.identities && data.user.identities.length === 0) throw new Error('User already registered')
      return data.session ? 'signedIn' : 'confirm'
    },
    async resendConfirmation(email, redirectTo) {
      const { error } = await sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: redirectTo } })
      if (error) throw error
    },
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password })
      if (error) throw error
    },
    async sendPasswordReset(email, redirectTo) {
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo })
      if (error) throw error
    },
    async setPassword(password) {
      const { error } = await sb.auth.updateUser({ password })
      if (error) throw error
    },
    async sendLoginEmail(email, redirectTo) {
      const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo, shouldCreateUser: true } })
      if (error) throw error
    },
    async verifyCode(email, code) {
      // one code field for every e-mail we send: sign-in link, sign-up confirmation
      const first = await sb.auth.verifyOtp({ email, token: code, type: 'email' })
      if (!first.error) return
      const second = await sb.auth.verifyOtp({ email, token: code, type: 'signup' })
      if (second.error) throw first.error
    },
    async signOut() {
      await sb.auth.signOut()
      urlCache.clear()
    },

    serverKey: {
      baseURL: `${url}/functions/v1/claude`,
      token,
      async hint() {
        const { data, error } = await sb.rpc('my_api_key_hint')
        if (error) throw error
        return (data as string | null) || null
      },
      async save(key) {
        return (await sendKey(key)) as string
      },
      async remove() {
        await sendKey('')
      },
    },

    async getProfile() {
      const id = await uid()
      const { data, error } = await sb.from('profiles').select('*').eq('id', id).maybeSingle<ProfileRow>()
      // a failed read must not look like a new account (that would show the first-run steps again)
      if (error) throw error
      if (!data) return { ...DEFAULT_PROFILE }
      return {
        assistantName: data.assistant_name || DEFAULT_PROFILE.assistantName,
        greeting: data.greeting || '',
        language: (data.language as Profile['language']) || DEFAULT_PROFILE.language,
        model: isModel(data.model) ? data.model : 'haiku',
        avatarPath: data.avatar_path,
        avatar: { ...DEFAULT_PROFILE.avatar, ...(data.avatar || {}) },
        onboarded: !!data.onboarded,
      }
    },
    async saveProfile(patch) {
      const id = await uid()
      const next = { ...(await this.getProfile()), ...patch }
      next.avatar = { ...next.avatar, ...(patch.avatar || {}) }
      const { error } = await sb.from('profiles').upsert({
        id,
        assistant_name: next.assistantName,
        greeting: next.greeting,
        language: next.language,
        model: next.model,
        avatar_path: next.avatarPath,
        avatar: next.avatar,
        onboarded: next.onboarded,
        updated_at: new Date().toISOString(),
      })
      if (error) throw error
      return next
    },
    async uploadAvatar(main, talk) {
      const id = await uid()
      const now = Date.now()
      const put = async (b: Blob, name: string) => {
        const path = `${id}/${name}-${now}.${extOf(b)}`
        const { error } = await sb.storage.from('avatars').upload(path, b, { contentType: b.type.split(';')[0] || 'image/png', upsert: true })
        if (error) throw error
        return path
      }
      const paths = { main: await put(main, 'avatar'), talk: talk ? await put(talk, 'avatar-talk') : null }
      // keep only the newest avatar files
      const { data: files } = await sb.storage.from('avatars').list(id)
      const old = (files || []).map((f) => `${id}/${f.name}`).filter((p) => p !== paths.main && p !== paths.talk)
      if (old.length) await sb.storage.from('avatars').remove(old)
      return paths
    },
    async avatarUrl(path) {
      if (!path) return '/alee.png'
      const preset = presetOf(path)
      if (preset) return presetUrl(preset)
      return (await blobUrl('avatars', path)) || '/alee.png'
    },

    async listReports() {
      const { data, error } = await sb.from('reports').select('id, file, score, created_at').order('created_at', { ascending: false }).limit(100)
      if (error) throw error
      return (data || []).map((r) => ({ id: r.id, file: r.file, score: r.score, createdAt: r.created_at }) as ReportMeta)
    },
    async saveReport(report: CritiqueReport, image: Blob) {
      const id = await uid()
      const reportId = crypto.randomUUID()
      const jpeg = image.type === 'image/jpeg'
      const imagePath = `${id}/${reportId}.${jpeg ? 'jpg' : 'png'}`
      const up = await sb.storage.from('designs').upload(imagePath, image, { contentType: jpeg ? 'image/jpeg' : 'image/png' })
      const { error } = await sb.from('reports').insert({
        id: reportId,
        user_id: id,
        file: report.file,
        score: report.score,
        report,
        image_path: up.error ? null : imagePath,
      })
      if (error) throw error
      return reportId
    },
    async getReport(reportId): Promise<StoredReport | null> {
      const { data } = await sb.from('reports').select('*').eq('id', reportId).maybeSingle()
      if (!data) return null
      return {
        id: data.id,
        file: data.file,
        score: data.score,
        createdAt: data.created_at,
        report: data.report,
        imageUrl: data.image_path ? await blobUrl('designs', data.image_path) : null,
      }
    },
    async deleteReport(reportId) {
      const { data } = await sb.from('reports').select('image_path').eq('id', reportId).maybeSingle()
      if (data?.image_path) await sb.storage.from('designs').remove([data.image_path])
      await sb.from('reports').delete().eq('id', reportId)
    },
    async deleteEverything() {
      const id = await uid()
      for (const bucket of ['avatars', 'designs']) {
        const { data: files } = await sb.storage.from(bucket).list(id, { limit: 1000 })
        if (files?.length) await sb.storage.from(bucket).remove(files.map((f) => `${id}/${f.name}`))
      }
      // rows go with the account (on delete cascade)
      const { error } = await sb.rpc('delete_my_account')
      if (error) throw error
      await sb.auth.signOut()
      urlCache.clear()
    },
  }
}

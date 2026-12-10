// Local mode: no account, everything in this browser (IndexedDB). Used when Supabase is not configured.
import { presetOf, presetUrl } from '../presets'
import { extOf } from './types'
import type { CritiqueReport } from '../critique'
import { DEFAULT_PROFILE, type Profile, type ReportMeta, type Store, type StoredReport, type User } from './types'

const DB = 'alee'
const LOCAL_USER: User = { id: 'local', email: null }

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('kv')
      req.result.createObjectStore('reports', { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode)
    const r = fn(t.objectStore(store))
    t.oncomplete = () => resolve(r.result)
    t.onerror = () => reject(t.error)
  })
}

type Row = ReportMeta & { report: CritiqueReport; image: Blob }

const urls = new Map<string, string>()
function objectUrl(key: string, blob: Blob) {
  const old = urls.get(key)
  if (old) URL.revokeObjectURL(old)
  const u = URL.createObjectURL(blob)
  urls.set(key, u)
  return u
}

export function localStore(): Store {
  return {
    kind: 'local',
    async getUser() {
      return LOCAL_USER
    },
    onAuthChange() {
      return () => {}
    },
    async signUp(): Promise<'confirm' | 'signedIn'> {
      throw new Error('Accounts are not configured on this site.')
    },
    async resendConfirmation() {},
    async signIn() {
      throw new Error('Accounts are not configured on this site.')
    },
    async sendPasswordReset() {},
    async setPassword() {},
    async sendLoginEmail() {
      throw new Error('Accounts are not configured on this site.')
    },
    async verifyCode() {
      throw new Error('Accounts are not configured on this site.')
    },
    async signOut() {},

    async getProfile() {
      const p = (await tx<Profile | undefined>('kv', 'readonly', (s) => s.get('profile'))) || {}
      return { ...DEFAULT_PROFILE, ...p, avatar: { ...DEFAULT_PROFILE.avatar, ...(p as Profile).avatar } }
    },
    async saveProfile(patch) {
      const cur = await this.getProfile()
      const next = { ...cur, ...patch, avatar: { ...cur.avatar, ...(patch.avatar || {}) } }
      await tx('kv', 'readwrite', (s) => s.put(next, 'profile'))
      return next
    },
    async uploadAvatar(main, talk) {
      const now = Date.now()
      const main_ = `avatar-${now}.${extOf(main)}`
      const talk_ = talk ? `avatar-talk-${now}.${extOf(talk)}` : null
      await tx('kv', 'readwrite', (s) => s.put(main, 'avatar'))
      if (talk) await tx('kv', 'readwrite', (s) => s.put(talk, 'avatar-talk'))
      else await tx('kv', 'readwrite', (s) => s.delete('avatar-talk'))
      return { main: main_, talk: talk_ }
    },
    async avatarUrl(path) {
      if (!path) return '/alee.png'
      const preset = presetOf(path)
      if (preset) return presetUrl(preset)
      const key = path.startsWith('avatar-talk') ? 'avatar-talk' : 'avatar'
      const blob = await tx<Blob | undefined>('kv', 'readonly', (s) => s.get(key))
      return blob ? objectUrl(`${key}:${path}`, blob) : '/alee.png'
    },

    async listReports() {
      const rows = await tx<Row[]>('reports', 'readonly', (s) => s.getAll())
      return rows
        .map(({ id, file, score, createdAt }) => ({ id, file, score, createdAt }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    },
    async saveReport(report, image) {
      const id = crypto.randomUUID()
      const row: Row = { id, file: report.file, score: report.score, createdAt: new Date().toISOString(), report, image }
      await tx('reports', 'readwrite', (s) => s.put(row))
      return id
    },
    async getReport(id): Promise<StoredReport | null> {
      const row = await tx<Row | undefined>('reports', 'readonly', (s) => s.get(id))
      if (!row) return null
      const { image, ...rest } = row
      return { ...rest, imageUrl: image ? objectUrl(`r-${id}`, image) : null }
    },
    async deleteReport(id) {
      await tx('reports', 'readwrite', (s) => s.delete(id))
    },
    async deleteEverything() {
      await tx('reports', 'readwrite', (s) => s.clear())
      await tx('kv', 'readwrite', (s) => s.clear())
    },
  }
}

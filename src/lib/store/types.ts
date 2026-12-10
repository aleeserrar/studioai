import type { Lang } from '../i18n'
import type { CritiqueReport } from '../critique'

/** How the avatar is shown: everything the user can tweak in the avatar editor. */
export type AvatarStyle = {
  scale: number // 0.6 – 1.4
  flip: boolean // mirror horizontally
  motion: 'calm' | 'lively' | 'still'
}

export type Profile = {
  assistantName: string
  greeting: string // empty = the default greeting of the language
  language: Lang
  model: 'haiku' | 'sonnet'
  avatarPath: string | null // null = default Alee
  avatar: AvatarStyle
  onboarded: boolean // finished the first-run steps (avatar, key, personalisation)
}

export const DEFAULT_PROFILE: Profile = {
  assistantName: 'Alee',
  greeting: '',
  language: 'darija',
  model: 'haiku',
  avatarPath: null,
  avatar: { scale: 1, flip: false, motion: 'calm' },
  onboarded: false,
}

export type ReportMeta = { id: string; file: string; score: number | null; createdAt: string }
export type StoredReport = ReportMeta & { report: CritiqueReport; imageUrl: string | null }

export type User = { id: string; email: string | null }

/** Storage backend: Supabase (accounts) or the browser (local mode). Same calls for both. */
export interface Store {
  readonly kind: 'supabase' | 'local'
  getUser(): Promise<User | null>
  onAuthChange(cb: (u: User | null) => void): () => void
  sendLoginEmail(email: string, redirectTo: string): Promise<void>
  verifyCode(email: string, code: string): Promise<void>
  signOut(): Promise<void>

  getProfile(): Promise<Profile>
  saveProfile(p: Partial<Profile>): Promise<Profile>
  uploadAvatar(png: Blob): Promise<string> // returns the new avatarPath
  avatarUrl(path: string | null): Promise<string> // displayable URL (object URL or default)

  listReports(): Promise<ReportMeta[]>
  saveReport(r: CritiqueReport, image: Blob): Promise<string>
  getReport(id: string): Promise<StoredReport | null>
  deleteReport(id: string): Promise<void>

  /** Deletes every report, the avatar, the profile and (Supabase) the account itself. */
  deleteEverything(): Promise<void>
}

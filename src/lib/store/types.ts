import type { ModelId } from '../claude'
import type { Lang } from '../i18n'
import type { CritiqueReport } from '../critique'

/** How the avatar is shown: everything the user can tweak in the avatar editor. */
export type AvatarStyle = {
  scale: number // 0.6 – 1.4
  flip: boolean // mirror horizontally
  motion: 'calm' | 'lively' | 'still'
  /** video avatars: optional second clip played while the assistant thinks or talks */
  talkPath?: string | null
}

export type Profile = {
  assistantName: string
  greeting: string // empty = the default greeting of the language
  language: Lang
  model: ModelId
  avatarPath: string | null // null = default Alee, 'preset:<id>' = ready-made avatar, else an uploaded picture or video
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
  /** New account with a password. 'confirm' = an e-mail (link + code) was sent to confirm the address first. */
  signUp(email: string, password: string, redirectTo: string): Promise<'confirm' | 'signedIn'>
  resendConfirmation(email: string, redirectTo: string): Promise<void>
  signIn(email: string, password: string): Promise<void>
  /** Sends a link that opens redirectTo signed in, to choose a new password with setPassword. */
  sendPasswordReset(email: string, redirectTo: string): Promise<void>
  setPassword(password: string): Promise<void>
  sendLoginEmail(email: string, redirectTo: string): Promise<void>
  verifyCode(email: string, code: string): Promise<void>
  signOut(): Promise<void>

  getProfile(): Promise<Profile>
  saveProfile(p: Partial<Profile>): Promise<Profile>
  /** Uploads a picture or video (and the optional talking clip), removes older files, returns their paths. */
  uploadAvatar(main: Blob, talk?: Blob | null): Promise<{ main: string; talk: string | null }>
  avatarUrl(path: string | null): Promise<string> // displayable URL (object URL or default)

  listReports(): Promise<ReportMeta[]>
  saveReport(r: CritiqueReport, image: Blob): Promise<string>
  getReport(id: string): Promise<StoredReport | null>
  deleteReport(id: string): Promise<void>

  /**
   * Accounts only: the user's API key is kept on the server, encrypted in Supabase Vault, and never comes back to the
   * browser. Claude calls go to `baseURL` (the "claude" Edge Function) with the session token; the function adds the key.
   */
  serverKey?: {
    baseURL: string
    /** the signed-in user's current session token */
    token(): Promise<string | null>
    /** "sk-ant-…abcd" when a key is saved, else null */
    hint(): Promise<string | null>
    /** checks the key with Anthropic, stores it and returns its hint; throws an Error with code "invalid_key" if refused */
    save(key: string): Promise<string>
    remove(): Promise<void>
  }

  /** Deletes every report, the avatar, the profile and (Supabase) the account itself. */
  deleteEverything(): Promise<void>
}

/** File extension for an avatar blob (picture or recorded clip). */
export const extOf = (b: Blob) => (b.type.includes('mp4') ? 'mp4' : b.type.includes('webm') ? 'webm' : b.type.includes('svg') ? 'svg' : 'png')

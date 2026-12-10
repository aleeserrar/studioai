'use client'
// Building blocks of the Settings page, also used by the first-run steps (/welcome).
import { useEffect, useState } from 'react'
import Anthropic from '@anthropic-ai/sdk'
import { Avatar, type AvatarState } from '@/components/Avatar'
import { useApp } from '@/components/AppProvider'
import { loadImage } from '@/lib/analyze'
import { client, MODELS } from '@/lib/claude'
import { LANGS, t as strings, type Lang } from '@/lib/i18n'
import { makeAvatar } from '@/lib/segment'
import type { AvatarStyle } from '@/lib/store'

export const card = 'rounded-2xl border border-edge bg-white p-5'
export const label = 'text-[11px] font-semibold uppercase tracking-widest text-muted'
export const field = 'w-full rounded-xl border border-edge bg-white px-3 py-2 outline-none focus:border-mint focus:ring-2 focus:ring-mint/20'
export const btn = 'rounded-xl border border-edge bg-white px-3 py-2 text-sm hover:bg-paper disabled:opacity-50'
export const primary = 'rounded-xl bg-mint px-3 py-2 text-sm font-semibold text-white hover:bg-mint-dark disabled:opacity-50'

// ---------- avatar ----------

/** With onDone (first-run steps), the main button saves and moves on, or just moves on when nothing changed. */
export function AvatarEditor({ onDone }: { onDone?: () => void } = {}) {
  const { profile, avatarUrl, store, saveProfile, refreshAvatar } = useApp()
  const [preview, setPreview] = useState<{ url: string; png: Blob } | null>(null)
  const [source, setSource] = useState<HTMLImageElement | null>(null)
  const [removeBg, setRemoveBg] = useState(true)
  const [style, setStyle] = useState<AvatarStyle>(profile.avatar)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [demo, setDemo] = useState<AvatarState>('idle')

  async function process(img: HTMLImageElement, bg: boolean) {
    setError('')
    setBusy(bg ? 'Je détoure la photo…' : 'Préparation…')
    try {
      const out = await makeAvatar(img, bg)
      setPreview((old) => {
        if (old) URL.revokeObjectURL(old.url)
        return out
      })
    } catch (e) {
      setError(`Détourage impossible (${e instanceof Error ? e.message : e}). Essaie sans détourage ou avec un PNG transparent.`)
    } finally {
      setBusy('')
    }
  }

  async function pick(file?: File) {
    if (!file) return
    if (file.size > 15 * 1024 * 1024) return setError('Image trop lourde (15 Mo max).')
    try {
      const img = await loadImage(file)
      setSource(img)
      // a PNG that already has transparency is kept as is
      const keep = file.type === 'image/png' || file.type === 'image/webp' ? await hasTransparency(img) : false
      setRemoveBg(!keep)
      await process(img, !keep)
    } catch {
      setError('Je n’arrive pas à lire cette image.')
    }
  }

  async function save() {
    setBusy('Enregistrement…')
    setError('')
    try {
      let avatarPath = profile.avatarPath
      if (preview) avatarPath = await store.uploadAvatar(preview.png)
      await saveProfile({ avatarPath, avatar: style })
      await refreshAvatar(avatarPath)
      setPreview(null)
      setSource(null)
      onDone?.()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy('')
    }
  }

  async function resetToDefault() {
    setBusy('…')
    await saveProfile({ avatarPath: null, avatar: { scale: 1, flip: false, motion: 'calm' } })
    await refreshAvatar(null)
    setStyle({ scale: 1, flip: false, motion: 'calm' })
    setPreview(null)
    setSource(null)
    setBusy('')
  }

  const changed = !!preview || JSON.stringify(style) !== JSON.stringify(profile.avatar)

  return (
    <section className={`${card} grid gap-6 md:grid-cols-[300px_1fr]`}>
      <div
        className="relative flex h-[380px] items-end justify-center overflow-hidden rounded-xl bg-paper"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          void pick(e.dataTransfer.files?.[0])
        }}
      >
        <Avatar src={preview?.url || avatarUrl} style={style} state={demo} height={330} alt="Avatar" />
        {busy && <div className="absolute inset-0 grid place-items-center bg-paper/80 text-sm font-semibold text-mint">{busy}</div>}
      </div>
      <div className="space-y-4">
        <div>
          <h2 className={label}>Avatar</h2>
          <p className="mt-1 text-sm text-muted">
            Choisis une photo (de toi, d’un personnage, d’une mascotte…). Le fond est retiré directement dans ton navigateur : la photo n’est envoyée
            nulle part avant que tu enregistres.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className={`${primary} cursor-pointer`}>
            📷 Choisir une photo
            <input type="file" accept="image/png,image/jpeg,image/webp,image/avif,image/gif" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          {source && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={removeBg}
                onChange={(e) => {
                  setRemoveBg(e.target.checked)
                  void process(source, e.target.checked)
                }}
              />
              Retirer le fond
            </label>
          )}
          {profile.avatarPath && (
            <button className={btn} onClick={resetToDefault} disabled={!!busy}>
              Revenir à Alee
            </button>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <div className={label}>Taille · {Math.round(style.scale * 100)} %</div>
            <input
              type="range"
              min={0.6}
              max={1.4}
              step={0.05}
              value={style.scale}
              onChange={(e) => setStyle({ ...style, scale: Number(e.target.value) })}
              className="mt-2 w-full accent-mint"
            />
          </div>
          <div>
            <div className={label}>Animation</div>
            <select value={style.motion} onChange={(e) => setStyle({ ...style, motion: e.target.value as AvatarStyle['motion'] })} className={`${field} mt-1`}>
              <option value="calm">Calme</option>
              <option value="lively">Vivante</option>
              <option value="still">Immobile</option>
            </select>
          </div>
          <label className="flex items-center gap-2 pt-5 text-sm">
            <input type="checkbox" checked={style.flip} onChange={(e) => setStyle({ ...style, flip: e.target.checked })} />
            Miroir (regarde vers la bulle)
          </label>
        </div>

        <div>
          <div className={label}>Tester les réactions</div>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            {(
              [
                ['idle', 'Repos'],
                ['hover', 'Survol'],
                ['thinking', 'Réfléchit'],
                ['talking', 'Parle'],
                ['happy', 'Content'],
                ['oops', 'Oups'],
              ] as [AvatarState, string][]
            ).map(([s, l]) => (
              <button
                key={s}
                onClick={() => {
                  setDemo(s)
                  if (s === 'happy' || s === 'oops') setTimeout(() => setDemo('idle'), 800)
                }}
                className={`rounded-full border px-2.5 py-1 ${demo === s ? 'border-mint bg-mint text-white' : 'border-edge hover:bg-paper'}`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        {error && <p className="text-sm text-high">{error}</p>}
        <div className="flex gap-2">
          {onDone ? (
            <button className={primary} disabled={!!busy} onClick={changed ? save : onDone}>
              {changed ? 'Enregistrer et continuer →' : profile.avatarPath ? 'Continuer avec cet avatar →' : 'Garder l’avatar par défaut →'}
            </button>
          ) : (
            <button className={primary} disabled={!changed || !!busy} onClick={save}>
              Enregistrer l’avatar
            </button>
          )}
          {changed && (
            <button
              className={btn}
              onClick={() => {
                setPreview(null)
                setSource(null)
                setStyle(profile.avatar)
              }}
            >
              Annuler
            </button>
          )}
        </div>
      </div>
    </section>
  )
}

async function hasTransparency(img: HTMLImageElement) {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = Math.max(1, Math.round((64 * img.height) / img.width))
  const x = c.getContext('2d', { willReadFrequently: true })!
  x.drawImage(img, 0, 0, c.width, c.height)
  const d = x.getImageData(0, 0, c.width, c.height).data
  let clear = 0
  for (let i = 3; i < d.length; i += 4) if (d[i] < 128) clear++
  return clear > d.length / 4 / 20
}

// ---------- assistant ----------

export function AssistantCard() {
  const { profile, saveProfile } = useApp()
  const [name, setName] = useState(profile.assistantName)
  const [greeting, setGreeting] = useState(profile.greeting)
  const [saved, setSaved] = useState(false)
  const t = strings(profile.language)

  async function save(patch: Parameters<typeof saveProfile>[0]) {
    await saveProfile(patch)
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
  }

  return (
    <section className={`${card} space-y-4`}>
      <div className="flex items-center justify-between">
        <h2 className={label}>Assistant</h2>
        {saved && <span className="text-xs text-mint">Enregistré ✓</span>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <div className="text-sm font-semibold">Nom</div>
          <input className={`${field} mt-1`} maxLength={30} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => save({ assistantName: name.trim() || 'Alee' })} />
        </div>
        <div>
          <div className="text-sm font-semibold">Phrase d’accueil</div>
          <input
            className={`${field} mt-1`}
            maxLength={120}
            value={greeting}
            placeholder={t.greet.replace('{name}', name || 'Alee')}
            onChange={(e) => setGreeting(e.target.value)}
            onBlur={() => save({ greeting: greeting.trim() })}
          />
        </div>
        <div>
          <div className="text-sm font-semibold">Langue des réponses</div>
          <select className={`${field} mt-1`} value={profile.language} onChange={(e) => save({ language: e.target.value as Lang })}>
            {LANGS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <div className="text-sm font-semibold">Modèle par défaut</div>
          <select className={`${field} mt-1`} value={profile.model} onChange={(e) => save({ model: e.target.value as 'haiku' | 'sonnet' })}>
            <option value="haiku">Haiku 5.5 — rapide et économique</option>
            <option value="sonnet">Sonnet 5.5 — plus fin, plus cher</option>
          </select>
        </div>
      </div>
      <p className="text-xs text-muted">Les avis design utilisent toujours Sonnet 5.5 (meilleure lecture des images).</p>
    </section>
  )
}

// ---------- API key ----------

/** With onDone (first-run steps), a verified key moves on automatically. */
export function KeyCard({ onDone }: { onDone?: () => void } = {}) {
  const { key, setKey } = useApp()
  const [value, setValue] = useState('')
  const [state, setState] = useState<'' | 'testing' | 'ok' | 'bad' | 'error'>('')

  useEffect(() => setValue(key), [key])

  async function test(k: string) {
    setState('testing')
    try {
      await client(k).models.retrieve(MODELS.haiku) // free call, checks the key
      setState('ok')
      return true
    } catch (e) {
      setState(e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError ? 'bad' : 'error')
      return false
    }
  }

  return (
    <section id="key" className={`${card} space-y-3`}>
      <h2 className={label}>Clé API Anthropic</h2>
      <p className="text-sm text-muted">
        Les réponses passent par ta propre clé, directement de ton navigateur vers Anthropic. Elle est gardée <b>uniquement sur cet appareil</b>{' '}
        (jamais sur nos serveurs ni dans ton compte) : à saisir à nouveau sur un autre appareil. Crée-la sur{' '}
        <a className="text-mint underline" href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer noopener">
          platform.claude.com
        </a>{' '}
        et fixe-lui une limite de dépenses.
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          className={`${field} min-w-0 flex-1 font-mono text-sm`}
          placeholder="sk-ant-…"
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
            setState('')
          }}
        />
        <button
          className={primary}
          disabled={!value.trim() || state === 'testing'}
          onClick={async () => {
            if (await test(value.trim())) {
              setKey(value.trim())
              if (onDone) setTimeout(onDone, 700)
            }
          }}
        >
          Vérifier et enregistrer
        </button>
        {key && (
          <button
            className={btn}
            onClick={() => {
              setKey('')
              setValue('')
              setState('')
            }}
          >
            Oublier la clé
          </button>
        )}
      </div>
      <p className="text-sm">
        {state === 'testing' && <span className="text-muted">Vérification…</span>}
        {state === 'ok' && <span className="text-mint">Clé valide, enregistrée sur cet appareil ✓</span>}
        {state === 'bad' && <span className="text-high">Clé refusée par Anthropic.</span>}
        {state === 'error' && <span className="text-high">Impossible de vérifier la clé (réseau ?).</span>}
        {!state && key && <span className="text-muted">Une clé est enregistrée sur cet appareil.</span>}
      </p>
      {onDone && key && state !== 'testing' && (
        <button className={primary} onClick={onDone}>
          Continuer avec la clé enregistrée →
        </button>
      )}
      <p className="text-xs text-muted">Coût indicatif : ~0,002 $ par message (Haiku), ~0,05 $ par avis design (Sonnet).</p>
    </section>
  )
}

// ---------- account ----------

export function AccountCard({ kind, email }: { kind: 'supabase' | 'local'; email: string | null }) {
  const { store } = useApp()
  const [busy, setBusy] = useState(false)
  return (
    <section className={`${card} space-y-3`}>
      <h2 className={label}>Compte</h2>
      {kind === 'local' ? (
        <p className="text-sm text-muted">Mode local : pas de compte, ton avatar et tes avis sont enregistrés dans ce navigateur uniquement.</p>
      ) : (
        <p className="text-sm">
          Connecté avec <b>{email}</b>. Ton avatar, tes réglages et tes avis te suivent sur tous tes appareils.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {kind === 'supabase' && (
          <button className={btn} onClick={() => store.signOut()}>
            Se déconnecter
          </button>
        )}
        <button
          className="rounded-xl border border-high/40 px-3 py-2 text-sm text-high hover:bg-high/5 disabled:opacity-50"
          disabled={busy}
          onClick={async () => {
            const what = kind === 'supabase' ? 'ton compte, ton avatar et tous tes avis' : 'ton avatar, tes réglages et tous tes avis enregistrés ici'
            if (!confirm(`Supprimer définitivement ${what} ? C’est irréversible.`)) return
            setBusy(true)
            try {
              await store.deleteEverything()
              location.href = '/'
            } finally {
              setBusy(false)
            }
          }}
        >
          {kind === 'supabase' ? 'Supprimer mon compte' : 'Tout effacer'}
        </button>
      </div>
    </section>
  )
}

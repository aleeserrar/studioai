'use client'
// First run: three steps before the assistant opens. 1 avatar image, 2 Anthropic API key, 3 personalisation.
// New accounts are sent here by AppProvider until `profile.onboarded` is true.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Avatar } from '@/components/Avatar'
import { useApp } from '@/components/AppProvider'
import { Logo } from '@/components/Logo'
import { AvatarEditor, field, KeyCard, primary, btn } from '@/components/SettingsParts'
import { LANGS, t as strings, type Lang } from '@/lib/i18n'

const STEPS = [
  { title: 'Ton avatar', hint: 'Importe une photo : le fond est retiré automatiquement.' },
  { title: 'Ta clé API', hint: 'Elle permet à l’assistant de répondre. Elle reste sur cet appareil.' },
  { title: 'Personnalisation', hint: 'Le nom, la phrase d’accueil et la langue de ton assistant.' },
]

export default function Welcome() {
  const { ready, user, key } = useApp()
  const [step, setStep] = useState(0)
  if (!ready || !user) return <div className="p-10 text-center text-muted">…</div>

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold sm:text-3xl">
          Bienvenue sur <Logo big />
        </h1>
        <p className="mt-2 text-muted">Trois étapes rapides pour créer ton assistant, puis tu peux commencer.</p>
      </div>

      <ol className="mb-6 grid gap-2 sm:grid-cols-3" aria-label="Étapes">
        {STEPS.map((s, i) => {
          const done = i < step
          const on = i === step
          return (
            <li key={s.title}>
              <button
                onClick={() => i < step && setStep(i)}
                disabled={i > step}
                aria-current={on ? 'step' : undefined}
                className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition ${
                  on ? 'border-mint bg-white shadow-sm' : done ? 'border-edge bg-white/60 hover:bg-white' : 'border-edge bg-transparent opacity-60'
                }`}
              >
                <span
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${
                    done ? 'bg-mint text-white' : on ? 'bg-ink text-paper' : 'bg-edge text-muted'
                  }`}
                >
                  {done ? '✓' : i + 1}
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold">{s.title}</span>
                  <span className="block truncate text-xs text-muted sm:whitespace-normal">{s.hint}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>

      {step === 0 && <AvatarEditor onDone={() => setStep(1)} />}

      {step === 1 && (
        <div className="space-y-3">
          <KeyCard onDone={() => setStep(2)} />
          <div className="flex items-center justify-between text-sm">
            <button className="text-muted hover:text-ink" onClick={() => setStep(0)}>
              ← Retour
            </button>
            {!key && (
              <button className="text-muted underline hover:text-ink" onClick={() => setStep(2)}>
                Je l’ajouterai plus tard (l’assistant ne pourra pas répondre d’ici là)
              </button>
            )}
          </div>
        </div>
      )}

      {step === 2 && <Personalise onBack={() => setStep(1)} />}
    </main>
  )
}

function Personalise({ onBack }: { onBack: () => void }) {
  const { profile, avatarUrl, saveProfile } = useApp()
  const router = useRouter()
  const [name, setName] = useState(profile.assistantName)
  const [greeting, setGreeting] = useState(profile.greeting)
  const [language, setLanguage] = useState<Lang>(profile.language)
  const [model, setModel] = useState(profile.model)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const shownName = name.trim() || 'Alee'
  const shownGreeting = greeting.trim() || strings(language).greet.replace('{name}', shownName)

  async function finish(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await saveProfile({ assistantName: shownName, greeting: greeting.trim(), language, model, onboarded: true })
      router.replace('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={finish} className="grid gap-6 rounded-2xl border border-edge bg-white p-5 md:grid-cols-[1fr_300px]">
      <div className="space-y-4">
        <label className="block">
          <span className="text-sm font-semibold">Nom de ton assistant</span>
          <input className={`${field} mt-1`} maxLength={30} value={name} onChange={(e) => setName(e.target.value)} placeholder="Alee" autoFocus />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">Phrase d’accueil</span>
          <input
            className={`${field} mt-1`}
            maxLength={120}
            value={greeting}
            onChange={(e) => setGreeting(e.target.value)}
            placeholder={strings(language).greet.replace('{name}', shownName)}
          />
          <span className="mt-1 block text-xs text-muted">Laisse vide pour la phrase par défaut de la langue choisie.</span>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm font-semibold">Langue des réponses</span>
            <select className={`${field} mt-1`} value={language} onChange={(e) => setLanguage(e.target.value as Lang)}>
              {LANGS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-semibold">Modèle</span>
            <select className={`${field} mt-1`} value={model} onChange={(e) => setModel(e.target.value as 'haiku' | 'sonnet')}>
              <option value="haiku">Haiku 5.5 — rapide et économique</option>
              <option value="sonnet">Sonnet 5.5 — plus fin, plus cher</option>
            </select>
          </label>
        </div>
        <p className="text-xs text-muted">Tout se modifie plus tard dans Réglages.</p>
        {error && <p className="text-sm text-high">{error}</p>}
        <div className="flex items-center gap-3 pt-2">
          <button type="button" className={btn} onClick={onBack}>
            ← Retour
          </button>
          <button className={`${primary} px-5 py-2.5 text-base`} disabled={busy}>
            Commencer avec {shownName} →
          </button>
        </div>
      </div>

      {/* live preview */}
      <div className="flex flex-col items-center justify-end rounded-xl bg-paper p-4">
        <div className="relative mb-3 max-w-full rounded-2xl border border-edge bg-white px-4 py-2.5 text-sm font-semibold shadow-sm" dir="auto">
          🍵 {shownGreeting}
          <span aria-hidden className="absolute -bottom-[7px] left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-b border-r border-edge bg-white" />
        </div>
        <Avatar src={avatarUrl} style={profile.avatar} state="idle" height={230} alt={shownName} />
      </div>
    </form>
  )
}

'use client'
// Accounts: create one (e-mail + password, confirmed by e-mail), sign in, sign in with an e-mail link,
// and reset a forgotten password. New accounts then go through the first-run steps (/welcome).
import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useApp } from '@/components/AppProvider'
import { Logo } from '@/components/Logo'

type Mode = 'signup' | 'signin' | 'link' | 'forgot' | 'code' | 'newPassword'

const field =
  'w-full rounded-lg border border-edge bg-surface px-3.5 py-2.5 outline-none transition-[border-color,box-shadow] placeholder:text-muted focus:border-mint focus:ring-4 focus:ring-mint/15'
const primary = 'h-10 w-full rounded-lg bg-mint px-4 font-semibold text-white transition-colors hover:bg-mint-dark disabled:opacity-50'

/** Supabase errors in plain French. */
function explain(err: unknown) {
  const m = err instanceof Error ? err.message : String(err)
  if (/already registered|already been registered/i.test(m)) return 'Un compte existe déjà avec cet e-mail. Connecte-toi, ou utilise « Mot de passe oublié ».'
  if (/invalid login credentials/i.test(m)) return 'E-mail ou mot de passe incorrect.'
  if (/email not confirmed/i.test(m)) return 'Confirme d’abord ton adresse : clique sur le lien reçu par e-mail ou saisis le code.'
  if (/rate limit|too many/i.test(m)) return 'Trop de tentatives ou d’e-mails envoyés. Réessaie dans quelques minutes.'
  if (/expired|invalid.*(otp|token)|token.*(expired|invalid)/i.test(m)) return 'Code incorrect ou expiré. Demande un nouvel e-mail.'
  if (/password.*(at least|short|weak)|weak password/i.test(m)) return 'Mot de passe trop faible : au moins 8 caractères, avec des lettres et des chiffres.'
  if (/same.*password|different from the old/i.test(m)) return 'Choisis un mot de passe différent de l’ancien.'
  if (/not configured/i.test(m)) return 'Les comptes ne sont pas encore activés sur ce site.'
  if (/fetch|network/i.test(m)) return 'Connexion impossible. Vérifie ta connexion internet.'
  return m
}

function PasswordInput({ value, onChange, autoComplete, id }: { value: string; onChange: (v: string) => void; autoComplete: string; id: string }) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <input
        id={id}
        type={show ? 'text' : 'password'}
        required
        minLength={8}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${field} pr-20`}
        placeholder="8 caractères minimum"
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-xs text-muted hover:text-ink"
      >
        {show ? 'Masquer' : 'Afficher'}
      </button>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-muted">…</div>}>
      <Login />
    </Suspense>
  )
}

function Login() {
  const { store, user, ready } = useApp()
  const router = useRouter()
  const params = useSearchParams()
  const resetting = params.get('reset') === '1'
  const [mode, setMode] = useState<Mode>(resetting ? 'newPassword' : params.get('mode') === 'signin' ? 'signin' : 'signup')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  // signed in (and not here to choose a new password): go to the app, which sends new accounts to /welcome
  useEffect(() => {
    if (ready && user && mode !== 'newPassword') router.replace('/')
  }, [ready, user, mode, router])

  const back = (url: string) => `${location.origin}${url}`

  async function run(fn: () => Promise<void>) {
    setError('')
    setNotice('')
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      setError(explain(e))
    } finally {
      setBusy(false)
    }
  }

  const go = (m: Mode) => {
    setMode(m)
    setError('')
    setNotice('')
    setCode('')
  }

  const submit: Record<Mode, () => Promise<void>> = {
    signup: async () => {
      if (!/[a-z]/i.test(password) || !/\d/.test(password)) throw new Error('weak password')
      const r = await store.signUp(email.trim(), password, back('/login'))
      if (r === 'confirm') {
        setMode('code')
        setNotice(`Compte créé. Confirme ton adresse : clique sur le lien envoyé à ${email.trim()} ou saisis le code reçu.`)
      }
    },
    signin: () => store.signIn(email.trim(), password),
    link: async () => {
      await store.sendLoginEmail(email.trim(), back('/login'))
      setMode('code')
      setNotice(`E-mail envoyé à ${email.trim()}. Clique sur le lien, ou saisis le code reçu.`)
    },
    forgot: async () => {
      await store.sendPasswordReset(email.trim(), back('/login?reset=1'))
      setNotice(`Si un compte existe pour ${email.trim()}, tu vas recevoir un lien pour choisir un nouveau mot de passe.`)
    },
    code: () => store.verifyCode(email.trim(), code.trim()),
    newPassword: async () => {
      if (!/[a-z]/i.test(password) || !/\d/.test(password)) throw new Error('weak password')
      await store.setPassword(password)
      router.replace('/')
    },
  }

  const titles: Record<Mode, string> = {
    signup: 'Crée ton compte',
    signin: 'Connexion',
    link: 'Connexion par e-mail',
    forgot: 'Mot de passe oublié',
    code: 'Vérifie ta boîte mail',
    newPassword: 'Nouveau mot de passe',
  }

  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col px-6 py-8 sm:px-10">
        <Logo />
        <div className="mx-auto my-auto w-full max-w-sm py-10">
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">{mode === 'signup' || mode === 'signin' ? 'Bienvenue sur StudioAI' : titles[mode]}</h1>
        <p className="mt-2 text-muted">
          Un assistant IA animé avec ton propre avatar : il répond, cherche sur le web, t’écoute et te parle, et donne un avis argumenté sur tes
          logos, affiches et écrans.
        </p>

        {(mode === 'signup' || mode === 'signin') && (
          <div className="mt-7 grid grid-cols-2 gap-0.5 rounded-lg bg-sunken p-1 text-sm" role="tablist">
            {(['signup', 'signin'] as const).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                onClick={() => go(m)}
                className={`h-8 rounded-md px-4 font-medium transition-colors ${
                  mode === m ? 'bg-surface text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08)] ring-1 ring-edge' : 'text-muted hover:text-ink'
                }`}
              >
                {m === 'signup' ? 'Créer un compte' : 'Se connecter'}
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault()
            void run(submit[mode])
          }}
          className="mt-6 space-y-4"
        >
          {(mode === 'signup' || mode === 'signin') && <h2 className="sr-only">{titles[mode]}</h2>}

          {mode === 'signup' && (
            <ol className="space-y-1 text-sm text-muted">
              {['Crée ton compte avec ton e-mail', 'Ajoute ta clé API Claude', 'Choisis ton avatar, personnalise, et c’est parti'].map((x, i) => (
                <li key={x} className="flex items-center gap-2">
                  <span className="tabular grid h-5 w-5 shrink-0 place-items-center rounded-full bg-sunken text-[11px] font-semibold text-ink ring-1 ring-edge">
                    {i + 1}
                  </span>
                  {x}
                </li>
              ))}
            </ol>
          )}

          {mode !== 'newPassword' && mode !== 'code' && (
            <div>
              <label className="mb-1 block text-sm font-semibold" htmlFor="email">
                E-mail
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={field}
                placeholder="toi@exemple.com"
              />
            </div>
          )}

          {(mode === 'signup' || mode === 'signin' || mode === 'newPassword') && (
            <div>
              <div className="mb-1 flex items-baseline justify-between">
                <label className="text-sm font-semibold" htmlFor="password">
                  {mode === 'newPassword' ? 'Nouveau mot de passe' : 'Mot de passe'}
                </label>
                {mode === 'signin' && (
                  <button type="button" onClick={() => go('forgot')} className="text-xs text-muted underline hover:text-ink">
                    Mot de passe oublié ?
                  </button>
                )}
              </div>
              <PasswordInput
                id="password"
                value={password}
                onChange={setPassword}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              />
              {mode !== 'signin' && <p className="mt-1 text-xs text-muted">Au moins 8 caractères, avec des lettres et des chiffres.</p>}
            </div>
          )}

          {mode === 'code' && (
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label="Code reçu par e-mail"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
              className={`${field} text-center text-lg tracking-[0.4em]`}
              placeholder="123456"
              autoFocus
            />
          )}

          {notice && <p className="rounded-lg bg-accent-soft px-3 py-2 text-sm text-link">{notice}</p>}
          {error && (
            <p role="alert" className="rounded-lg bg-high/10 px-3 py-2 text-sm text-high">
              {error}
            </p>
          )}

          {!(mode === 'forgot' && notice) && (
            <button disabled={busy || (mode === 'code' && code.length < 6)} className={primary}>
              {busy
                ? '…'
                : {
                    signup: 'Créer mon compte',
                    signin: 'Se connecter',
                    link: 'Recevoir un lien de connexion',
                    forgot: 'Recevoir un lien de réinitialisation',
                    code: 'Valider',
                    newPassword: 'Enregistrer et continuer',
                  }[mode]}
            </button>
          )}

          <div className="space-y-1.5 pt-1 text-sm">
            {mode === 'signup' && <p className="text-xs text-muted">Ton avatar, tes réglages et tes avis design te suivront sur tous tes appareils.</p>}
            {mode === 'signin' && (
              <button type="button" onClick={() => go('link')} className="block text-muted underline hover:text-ink">
                Recevoir plutôt un lien de connexion par e-mail
              </button>
            )}
            {mode === 'code' && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    if (password) await store.resendConfirmation(email.trim(), back('/login'))
                    else await store.sendLoginEmail(email.trim(), back('/login'))
                    setNotice('Nouvel e-mail envoyé.')
                  })
                }
                className="block text-muted underline hover:text-ink"
              >
                Renvoyer l’e-mail
              </button>
            )}
            {(mode === 'link' || mode === 'forgot' || mode === 'code') && (
              <button type="button" onClick={() => go('signin')} className="block text-muted underline hover:text-ink">
                Retour à la connexion
              </button>
            )}
          </div>
        </form>
        </div>
      </div>

      {/* the product: the ready-made characters, as the assistant shows them */}
      <div className="relative hidden flex-col justify-end overflow-hidden border-l border-edge bg-sunken lg:flex">
        <div className="px-12 pt-16">
          <p className="max-w-md text-xl font-semibold leading-snug tracking-[-0.015em]">
            Ton assistant a ta tête : dessiné par Claude, choisi parmi nos personnages, ta photo ou tes vidéos.
          </p>
          <p className="mt-2 max-w-md text-muted">Il cligne des yeux, écoute, réfléchit et parle avec toi.</p>
        </div>
        <div className="mt-auto flex items-end justify-center gap-[1%] px-8">
          {['youssef', 'salma', 'karim', 'nora', 'bip', 'mimi'].map((id, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={id} src={`/avatars/${id}.svg`} alt="" className={`h-auto min-w-0 ${i % 2 ? 'w-[14.5%]' : 'w-[16.5%]'}`} />
          ))}
        </div>
      </div>
    </main>
  )
}

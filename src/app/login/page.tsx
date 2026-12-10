'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useApp } from '@/components/AppProvider'
import { Logo } from '@/components/Logo'

export default function Login() {
  const { store, user, ready } = useApp()
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (ready && user) router.replace('/')
  }, [ready, user, router])

  async function send(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await store.sendLoginEmail(email.trim(), `${location.origin}/login`)
      setSent(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await store.verifyCode(email.trim(), code.trim())
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto grid min-h-dvh max-w-4xl items-center gap-10 px-6 py-10 sm:grid-cols-[1fr_auto]">
      <div>
        <h1 className="text-3xl">
          <Logo big />
        </h1>
        <p className="mt-2 max-w-md text-muted">
          Un assistant animé avec <b>ton propre avatar</b> : il répond, cherche sur le web et donne un avis argumenté sur tes logos, affiches et
          écrans.
        </p>
        <ol className="mt-5 max-w-md space-y-1.5 text-sm">
          {['Importe la photo de ton avatar', 'Ajoute ta clé API Anthropic', 'Personnalise ton assistant, puis commence'].map((x, i) => (
            <li key={x} className="flex items-center gap-2.5">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink text-xs font-bold text-paper">{i + 1}</span>
              {x}
            </li>
          ))}
        </ol>
        {!sent ? (
          <form onSubmit={send} className="mt-8 max-w-sm space-y-3">
            <label className="block text-sm font-semibold" htmlFor="email">
              Ton e-mail
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-edge bg-white px-4 py-2.5 outline-none focus:border-mint focus:ring-2 focus:ring-mint/20"
              placeholder="toi@exemple.com"
            />
            <button disabled={busy} className="w-full rounded-xl bg-mint px-4 py-2.5 font-semibold text-white hover:bg-mint-dark disabled:opacity-50">
              Recevoir un lien de connexion
            </button>
            <p className="text-xs text-muted">Pas de mot de passe : tu reçois un lien (et un code) par e-mail. Le compte est créé à la première connexion.</p>
          </form>
        ) : (
          <form onSubmit={verify} className="mt-8 max-w-sm space-y-3">
            <p className="rounded-xl bg-mint/10 px-3 py-2 text-sm text-mint">
              E-mail envoyé à <b>{email}</b>. Clique sur le lien, ou saisis le code reçu :
            </p>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="w-full rounded-xl border border-edge bg-white px-4 py-2.5 text-center text-lg tracking-[0.4em] outline-none focus:border-mint"
              placeholder="123456"
            />
            <button disabled={busy || code.trim().length < 6} className="w-full rounded-xl bg-mint px-4 py-2.5 font-semibold text-white disabled:opacity-50">
              Se connecter
            </button>
            <button type="button" onClick={() => setSent(false)} className="w-full text-sm text-muted underline">
              Changer d’e-mail
            </button>
          </form>
        )}
        {error && <p className="mt-3 max-w-sm text-sm text-high">{error}</p>}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/alee.png" alt="" className="mx-auto hidden h-[480px] w-auto sm:block" />
    </main>
  )
}

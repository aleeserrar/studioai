'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useApp } from './AppProvider'
import { Logo } from './Logo'

const LINKS = [
  { href: '/', label: 'Assistant' },
  { href: '/reports', label: 'Rapports' },
  { href: '/settings', label: 'Réglages' },
]

export function Header() {
  const { user, store, ready } = useApp()
  const path = usePathname()
  if (path === '/login') return null
  return (
    <header className="no-print sticky top-0 z-20 border-b border-edge bg-paper/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 sm:gap-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <Logo />
        </Link>
        <nav className={`flex gap-1 text-sm ${path === '/welcome' ? 'hidden' : ''}`}>
          {LINKS.map((l) => {
            const on = l.href === '/' ? path === '/' : path.startsWith(l.href)
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`rounded-full px-3 py-1 ${on ? 'bg-ink text-paper' : 'text-muted hover:bg-edge/60 hover:text-ink'}`}
              >
                {l.label}
              </Link>
            )
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2 text-xs text-muted">
          {ready && store.kind === 'local' && <span className="hidden rounded-full border border-edge px-2 py-0.5 sm:inline">Mode local · sans compte</span>}
          {ready && store.kind === 'supabase' && user && (
            <>
              <span className="hidden sm:inline">{user.email}</span>
              <button className="rounded-full border border-edge px-2 py-0.5 hover:bg-edge/60" onClick={() => store.signOut()}>
                Déconnexion
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  )
}

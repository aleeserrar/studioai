'use client'
// App shell: a sidebar on wide screens (logo, sections, then account and theme at the bottom), a top bar on phones.
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useApp } from './AppProvider'
import { Icon, type IconName } from './Icon'
import { Logo } from './Logo'

const LINKS: { href: string; label: string; icon: IconName }[] = [
  { href: '/', label: 'Assistant', icon: 'chat' },
  { href: '/reports', label: 'Rapports', icon: 'reports' },
  { href: '/settings', label: 'Réglages', icon: 'settings' },
]

type Theme = 'light' | 'dark' | 'system'
const THEMES: { id: Theme; label: string; icon: IconName }[] = [
  { id: 'light', label: 'Clair', icon: 'sun' },
  { id: 'dark', label: 'Sombre', icon: 'moon' },
  { id: 'system', label: 'Système', icon: 'monitor' },
]

function useTheme() {
  const [theme, setTheme] = useState<Theme>('system')
  useEffect(() => setTheme((localStorage.getItem('studioai.theme') as Theme) || 'system'), [])
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && mq.matches))
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [theme])
  return [
    theme,
    (t: Theme) => {
      localStorage.setItem('studioai.theme', t)
      setTheme(t)
    },
  ] as const
}

function ThemeSwitch() {
  const [theme, setTheme] = useTheme()
  return (
    <div role="radiogroup" aria-label="Thème" className="flex rounded-lg border border-edge bg-surface p-0.5">
      {THEMES.map((t) => (
        <button
          key={t.id}
          role="radio"
          aria-checked={theme === t.id}
          title={t.label}
          onClick={() => setTheme(t.id)}
          className={`grid h-7 flex-1 place-items-center rounded-md transition-colors ${
            theme === t.id ? 'bg-sunken text-ink' : 'text-muted hover:text-ink'
          }`}
        >
          <Icon name={t.icon} size={15} label={t.label} />
        </button>
      ))}
    </div>
  )
}

export function Sidebar() {
  const { user, store, ready } = useApp()
  const path = usePathname()
  if (path === '/login') return null
  const onboarding = path === '/welcome'
  const isOn = (href: string) => (href === '/' ? path === '/' : path.startsWith(href))

  return (
    <>
      {/* phones and small tablets: top bar */}
      <header className="no-print sticky top-0 z-30 flex h-12 items-center gap-1 border-b border-edge bg-paper/95 px-3 backdrop-blur md:hidden">
        <Link href="/" aria-label="StudioAI, assistant">
          <Logo />
        </Link>
        {!onboarding && (
          <nav className="ml-auto flex gap-0.5" aria-label="Sections">
            {LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                aria-current={isOn(l.href) ? 'page' : undefined}
                className={`grid h-9 w-9 place-items-center rounded-lg ${isOn(l.href) ? 'bg-sunken text-ink' : 'text-muted hover:text-ink'}`}
              >
                <Icon name={l.icon} label={l.label} />
              </Link>
            ))}
          </nav>
        )}
      </header>

      {/* wide screens: sidebar */}
      <aside className="no-print sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-edge bg-sunken px-3 pb-3 pt-4 md:flex">
        <Link href="/" className="mb-6 px-2" aria-label="StudioAI, assistant">
          <Logo />
        </Link>
        {!onboarding && (
          <nav className="flex flex-col gap-0.5" aria-label="Sections">
            {LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                aria-current={isOn(l.href) ? 'page' : undefined}
                className={`flex h-9 items-center gap-2.5 rounded-lg px-2.5 font-medium transition-colors ${
                  isOn(l.href) ? 'bg-surface text-ink shadow-[0_1px_2px_rgb(0_0_0/0.06)] ring-1 ring-edge' : 'text-muted hover:bg-surface/60 hover:text-ink'
                }`}
              >
                <Icon name={l.icon} />
                {l.label}
              </Link>
            ))}
          </nav>
        )}

        <div className="mt-auto space-y-3">
          {ready && store.kind === 'local' && <p className="px-2 text-xs text-muted">Mode local · sans compte</p>}
          {ready && store.kind === 'supabase' && user && (
            <div className="flex items-center gap-2 px-2">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-semibold uppercase text-link">
                {(user.email || '?')[0]}
              </span>
              <span className="min-w-0 flex-1 truncate text-xs text-muted" title={user.email || ''}>
                {user.email}
              </span>
              <button
                onClick={() => store.signOut()}
                title="Déconnexion"
                className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-surface hover:text-ink"
              >
                <Icon name="logout" size={16} label="Déconnexion" />
              </button>
            </div>
          )}
          <ThemeSwitch />
        </div>
      </aside>
    </>
  )
}

/** Theme switch for the settings page on phones (the sidebar holds it on wide screens). */
export { ThemeSwitch }

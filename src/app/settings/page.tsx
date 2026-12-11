'use client'
// Per-user settings: the avatar (photo, background removal, size, mirror, motion), the assistant's name, greeting,
// language and model, the API key (this browser only) and the account.
import { useApp } from '@/components/AppProvider'
import { ThemeSwitch } from '@/components/Header'
import { AccountCard, AssistantCard, AvatarEditor, EngineCard, KeyCard } from '@/components/SettingsParts'

export default function Settings() {
  const app = useApp()
  const { profile, store, user, ready } = app
  if (!ready || !user) return <div className="p-10 text-center text-muted">…</div>
  return (
    <main className="mx-auto max-w-5xl space-y-5 px-4 py-8 sm:px-8 sm:py-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">Réglages</h1>
        <p className="mt-1 text-muted">Ton avatar, ton assistant, ta clé et ton compte.</p>
      </div>
      <AvatarEditor key={profile.avatarPath || 'default'} />
      <AssistantCard />
      <EngineCard />
      <KeyCard />
      <section className="flex items-center justify-between gap-4 rounded-xl border border-edge bg-surface p-5 md:hidden">
        <h2 className="text-[15px] font-semibold">Thème</h2>
        <div className="w-44">
          <ThemeSwitch />
        </div>
      </section>
      <AccountCard kind={store.kind} email={user.email} />
    </main>
  )
}


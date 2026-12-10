'use client'
// Per-user settings: the avatar (photo, background removal, size, mirror, motion), the assistant's name, greeting,
// language and model, the API key (this browser only) and the account.
import { useApp } from '@/components/AppProvider'
import { AccountCard, AssistantCard, AvatarEditor, KeyCard } from '@/components/SettingsParts'

export default function Settings() {
  const app = useApp()
  const { profile, store, user, ready } = app
  if (!ready || !user) return <div className="p-10 text-center text-muted">…</div>
  return (
    <main className="mx-auto max-w-5xl space-y-5 px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold">Réglages</h1>
      <AvatarEditor key={profile.avatarPath || 'default'} />
      <AssistantCard />
      <KeyCard />
      <AccountCard kind={store.kind} email={user.email} />
    </main>
  )
}


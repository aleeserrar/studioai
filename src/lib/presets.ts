// Ready-made avatars drawn for StudioAI (SVG in public/avatars, blinking eyes built in).
export const PRESETS = [
  { id: 'youssef', name: 'Youssef' },
  { id: 'salma', name: 'Salma' },
  { id: 'nora', name: 'Nora' },
  { id: 'karim', name: 'Karim' },
  { id: 'bip', name: 'Bip' },
  { id: 'mimi', name: 'Mimi' },
] as const

export const presetPath = (id: string) => `preset:${id}`
export const presetOf = (path: string | null | undefined) => (path?.startsWith('preset:') ? path.slice(7) : null)
export const presetUrl = (id: string) => `/avatars/${id}.svg`

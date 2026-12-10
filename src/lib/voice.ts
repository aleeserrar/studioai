// Voice in the browser, no extra service: speech recognition (Chrome, Edge, Safari) for questions and
// speech synthesis for answers. Nothing here sends audio to our server.
import type { Lang } from './i18n'

type Rec = {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  start(): void
  stop(): void
  abort(): void
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
}

function Recognition(): (new () => Rec) | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }
  return w.SpeechRecognition || w.webkitSpeechRecognition || null
}

export const canListen = () => !!Recognition()
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window

/** Spoken Darija is closest to Moroccan Arabic; browsers have no Darija-in-Latin-letters model. */
const LISTEN_LANG: Record<Lang, string> = { darija: 'ar-MA', fr: 'fr-FR', en: 'en-US', ar: 'ar-MA' }
/** Darija is written in Latin letters, so a French voice reads it best; Arabic script needs an Arabic voice. */
const SPEAK_LANG: Record<Lang, string[]> = { darija: ['fr'], fr: ['fr'], en: ['en'], ar: ['ar-MA', 'ar'] }

export type ListenError = 'denied' | 'unsupported' | 'nothing' | 'failed'

/** Listens for one question. Calls onText with the words so far, then onDone with the final text ('' if nothing). */
export function listen(lang: Lang, onText: (text: string) => void, onDone: (text: string, error?: ListenError) => void) {
  const R = Recognition()
  if (!R) {
    onDone('', 'unsupported')
    return () => {}
  }
  const rec = new R()
  rec.lang = LISTEN_LANG[lang]
  rec.interimResults = true
  rec.continuous = false
  rec.maxAlternatives = 1
  let finalText = ''
  let error: ListenError | undefined
  rec.onresult = (e) => {
    let interim = ''
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i]
      if (r.isFinal) finalText += r[0].transcript
      else interim += r[0].transcript
    }
    onText((finalText + interim).trim())
  }
  rec.onerror = (e) => {
    error = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'denied' : e.error === 'no-speech' || e.error === 'aborted' ? 'nothing' : 'failed'
  }
  rec.onend = () => onDone(finalText.trim(), finalText.trim() ? undefined : error)
  try {
    rec.start()
  } catch {
    onDone('', 'failed')
  }
  return () => rec.stop()
}

let voices: SpeechSynthesisVoice[] = []
if (canSpeak()) {
  const load = () => (voices = speechSynthesis.getVoices())
  load()
  speechSynthesis.addEventListener?.('voiceschanged', load)
}

function pickVoice(lang: Lang) {
  for (const want of SPEAK_LANG[lang]) {
    const matches = voices.filter((v) => v.lang.toLowerCase().startsWith(want.toLowerCase()))
    // natural / premium voices first, then the local default
    const best = matches.find((v) => /natural|premium|enhanced|google/i.test(v.name)) || matches.find((v) => v.localService) || matches[0]
    if (best) return best
  }
  return null
}

/** Text as it should be heard: no links, no markdown signs, no emoji. */
export function speakable(text: string) {
  return text
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_#`>|~]/g, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Reads text aloud, sentence by sentence (long utterances get cut off in Chrome). */
export function speak(text: string, lang: Lang, onStart: () => void, onEnd: () => void) {
  if (!canSpeak()) return onEnd()
  speechSynthesis.cancel()
  const parts = speakable(text).match(/[^.!?؟…\n]+[.!?؟…]*/g)?.map((s) => s.trim()).filter(Boolean) || []
  if (!parts.length) return onEnd()
  const voice = pickVoice(lang)
  parts.forEach((p, i) => {
    const u = new SpeechSynthesisUtterance(p)
    if (voice) u.voice = voice
    u.lang = voice?.lang || SPEAK_LANG[lang][0]
    u.rate = 1.03
    if (i === 0) u.onstart = onStart
    if (i === parts.length - 1) {
      u.onend = onEnd
      u.onerror = onEnd
    }
    speechSynthesis.speak(u)
  })
}

export function stopSpeaking() {
  if (canSpeak()) speechSynthesis.cancel()
}

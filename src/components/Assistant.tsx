'use client'
// Home: the avatar and its chat bubble. Questions go to Claude (with web search); a dropped or pasted image
// can be reviewed with 🎨 Design.
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { chat, MODEL_INFO, strongerModel, type ChatMessage } from '@/lib/claude'
import { critique } from '@/lib/critique'
import { t as strings } from '@/lib/i18n'
import { canListen, canSpeak, listen, speak, stopSpeaking } from '@/lib/voice'
import { Avatar, type AvatarState } from './Avatar'
import { useApp } from './AppProvider'

type Line =
  | { kind: 'q'; text: string }
  | { kind: 'a'; text: string; sources?: string[]; error?: boolean; reportId?: string }

const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '')
  } catch {
    return u
  }
}

/** Plain text with clickable http(s) links; never HTML. */
function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s)]+)/g)
  return (
    <>
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noreferrer noopener" className="text-mint underline underline-offset-2">
            {host(p)}
          </a>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  )
}

const IMAGE_TYPES = /^image\/(png|jpe?g|webp|gif|svg\+xml|avif|bmp)$/

export function Assistant() {
  const { ready, user, profile, avatar, key, store } = useApp()
  const t = strings(profile.language)
  const [lines, setLines] = useState<Line[]>([])
  const [live, setLive] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [think, setThink] = useState(false)
  const [hover, setHover] = useState(false)
  const [reaction, setReaction] = useState<AvatarState | null>(null)
  const [image, setImage] = useState<{ file: File; url: string } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [copied, setCopied] = useState<number | null>(null)
  const history = useRef<ChatMessage[]>([])
  const input = useRef<HTMLInputElement>(null)
  const abort = useRef<AbortController | null>(null)
  const historyBox = useRef<HTMLElement>(null)
  const [height, setHeight] = useState(240)
  const bubble = useRef<HTMLElement>(null)
  const [mobile, setMobile] = useState(false)
  // voice: dictate a question, hear the answer
  const [listening, setListening] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [voiceOn, setVoiceOn] = useState(false)
  const [voiceOk, setVoiceOk] = useState({ listen: false, speak: false })
  const stopListen = useRef<(() => void) | null>(null)

  useEffect(() => {
    setVoiceOk({ listen: canListen(), speak: canSpeak() })
    setVoiceOn(localStorage.getItem('alee.voice') === '1')
    return () => {
      stopListen.current?.()
      stopSpeaking()
    }
  }, [])

  function toggleVoice() {
    const on = !voiceOn
    setVoiceOn(on)
    localStorage.setItem('alee.voice', on ? '1' : '0')
    if (!on) {
      stopSpeaking()
      setSpeaking(false)
    }
  }

  function say(text: string) {
    speak(text, profile.language, () => setSpeaking(true), () => setSpeaking(false))
  }

  function hush() {
    stopSpeaking()
    setSpeaking(false)
  }

  function talk() {
    if (listening) return stopListen.current?.()
    if (busy) return
    hush()
    if (input.current) input.current.value = ''
    setListening(true)
    stopListen.current = listen(
      profile.language,
      (text) => {
        if (input.current) input.current.value = text
      },
      (text, error) => {
        setListening(false)
        stopListen.current = null
        if (text) {
          if (input.current) input.current.value = text
          void ask(undefined, true)
        } else if (error === 'denied' || error === 'unsupported') {
          setLines((l) => [...l, { kind: 'a', text: error === 'denied' ? t.micDenied : t.micNone, error: true }])
          react('oops')
        }
      },
    )
  }

  useEffect(() => {
    const fit = () => {
      setMobile(window.innerWidth < 640)
      const el = historyBox.current
      if (el) el.scrollTop = el.scrollHeight
    }
    fit()
    window.addEventListener('resize', fit)
    // the avatar stands about as tall as the dialog box: 200–260 px (20–40 % smaller than before)
    const box = bubble.current
    const ro = box
      ? new ResizeObserver(() => setHeight(Math.round(Math.max(200, Math.min(260, box.offsetHeight * 1.05)))))
      : null
    if (box) ro!.observe(box)
    return () => {
      window.removeEventListener('resize', fit)
      ro?.disconnect()
    }
  }, [ready, user])

  useEffect(() => {
    const el = historyBox.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [lines])

  const react = (r: AvatarState) => {
    setReaction(r)
    setTimeout(() => setReaction(null), 750)
  }

  const attach = useCallback((file: File | null | undefined) => {
    if (!file || !IMAGE_TYPES.test(file.type)) return
    setImage((old) => {
      if (old) URL.revokeObjectURL(old.url)
      return { file, url: URL.createObjectURL(file) }
    })
    input.current?.focus()
  }, [])

  // paste an image anywhere (⌘V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files || [])].find((x) => IMAGE_TYPES.test(x.type))
      if (f) {
        e.preventDefault()
        attach(f)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [attach])

  const errorText = (e: string) => (e === 'noKey' ? t.noKey : e === 'badKey' ? t.badKey : e === 'rateLimit' ? t.rateLimit : e === 'refused' ? t.refused : t.error)

  async function ask(e?: React.FormEvent, spoken = false) {
    e?.preventDefault()
    const q = input.current?.value.trim() || ''
    if (!q || busy) return
    hush()
    input.current!.value = ''
    setBusy(true)
    setLines((l) => [...l, { kind: 'q', text: q }])
    setStatus(t.thinking)
    setLive('')
    abort.current = new AbortController()
    const res = await chat({
      key,
      model: think ? (strongerModel(profile.model) ?? profile.model) : profile.model,
      name: profile.assistantName,
      lang: profile.language,
      history: history.current,
      question: q,
      signal: abort.current.signal,
      onEvent: (ev) => {
        if (ev.type === 'text') {
          setLive(ev.text)
          setStatus(null)
        } else setStatus(ev.status === 'searching' ? t.searching : ev.status === 'reading' ? t.reading : t.thinking)
      },
    })
    setLive('')
    setStatus(null)
    setBusy(false)
    setThink(false)
    if (res.ok) {
      const turn: ChatMessage[] = [
        { role: 'user', content: q },
        { role: 'assistant', content: res.content },
      ]
      history.current = [...history.current, ...turn].slice(-16)
      setLines((l) => [...l, { kind: 'a', text: res.text, sources: res.sources }])
      react('happy')
      if (spoken || voiceOn) say(res.text)
    } else {
      setLines((l) => [...l, { kind: 'a', text: errorText(res.error), error: true }])
      react('oops')
      if (spoken) say(errorText(res.error))
    }
    input.current?.focus()
  }

  async function review() {
    if (busy) return
    if (!image) {
      setLines((l) => [...l, { kind: 'a', text: t.critNoImage }])
      return
    }
    const context = input.current?.value.trim() || ''
    if (input.current) input.current.value = ''
    const { file, url } = image
    setImage(null)
    setBusy(true)
    setLines((l) => [...l, { kind: 'q', text: `🎨 ${file.name || 'image'}${context ? ` · ${context}` : ''}` }])
    const res = await critique({
      key,
      file,
      fileName: file.name || 'image.png',
      context,
      lang: profile.language,
      onStatus: (s) => setStatus(s === 'measuring' ? t.critMeasuring : t.critLooking),
    })
    URL.revokeObjectURL(url)
    setStatus(null)
    setBusy(false)
    if (!res.ok) {
      const why =
        res.error !== 'failed' || !res.detail
          ? ''
          : res.detail === 'refusal'
            ? ' (refused by the model)'
            : res.detail === 'max_tokens'
              ? ' (answer too long)'
              : ` (${res.detail.replace(/^\d{3}\s*/, '').slice(0, 140)})`
      setLines((l) => [...l, { kind: 'a', text: res.error === 'failed' || res.error === 'noImage' ? t.critFailed + why : errorText(res.error), error: true }])
      react('oops')
      return
    }
    let reportId: string | undefined
    try {
      reportId = await store.saveReport(res.report, res.image)
    } catch {
      /* shown without a saved report */
    }
    setLines((l) => [...l, { kind: 'a', text: `🎨 ${res.report.score}/10 — ${res.report.summary}`, reportId }])
    react('happy')
    if (voiceOn) say(res.report.summary)
  }

  function reset() {
    abort.current?.abort()
    hush()
    history.current = []
    setLines([])
    setLive('')
    setStatus(null)
  }

  if (!ready || !user) return <div className="p-10 text-center text-muted">…</div>

  const state: AvatarState =
    reaction || (busy ? (live ? 'talking' : 'thinking') : speaking ? 'talking' : listening || hover ? 'hover' : 'idle')
  const greeting = profile.greeting || t.greet.replace('{name}', profile.assistantName)
  const rtl = profile.language === 'ar'

  const cut = Math.max(0, lines.map((l) => l.kind).lastIndexOf('q'))
  const past = lines.slice(0, cut)
  const current = lines.slice(cut)

  const renderLine = (l: Line, i: number, inHistory = false) =>
    l.kind === 'q' ? (
      inHistory ? (
        <div key={i} className="flex justify-end">
          <p className="max-w-[80%] rounded-2xl rounded-br-md bg-ink px-3.5 py-2 text-sm text-paper" dir="auto">
            {l.text}
          </p>
        </div>
      ) : (
        <p key={i} className="text-sm text-muted">
          {l.text}
        </p>
      )
    ) : inHistory ? (
      <div key={i} className="max-w-[88%] rounded-2xl rounded-bl-md border border-edge bg-white/80 px-3.5 py-2.5">
        {answerBody(l, i)}
      </div>
    ) : (
      <div key={i}>{answerBody(l, i)}</div>
    )

  const answerBody = (l: Extract<Line, { kind: 'a' }>, i: number) => (
    <>
      <p className={`whitespace-pre-wrap ${l.error ? 'text-high' : ''}`} dir="auto">
        <Linkified text={l.text} />
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-1.5">
        {l.sources?.map((u) => (
          <a
            key={u}
            href={u}
            target="_blank"
            rel="noreferrer noopener"
            title={u}
            className="rounded-full border border-edge bg-white px-2 py-0.5 text-xs text-muted hover:text-ink"
          >
            🔗 {host(u)}
          </a>
        ))}
        {l.reportId && (
          <Link
            href={`/reports/view?id=${l.reportId}`}
            className="rounded-full bg-mint px-3 py-0.5 text-xs font-semibold text-white hover:bg-mint-dark"
          >
            {t.critReport}
          </Link>
        )}
        {!l.error && voiceOk.speak && (
          <button
            className="rounded-full border border-edge px-2 py-0.5 text-xs text-muted hover:text-ink"
            onClick={() => say(l.text)}
            title={t.voiceTip}
            aria-label={t.voiceTip}
          >
            🔊
          </button>
        )}
        {!l.error && (
          <button
            className="rounded-full border border-edge px-2 py-0.5 text-xs text-muted hover:text-ink"
            onClick={() => {
              navigator.clipboard.writeText(l.text)
              setCopied(i)
              setTimeout(() => setCopied(null), 1500)
            }}
          >
            {copied === i ? t.copied : `⧉ ${t.copy}`}
          </button>
        )}
      </div>

    </>
  )

  return (
    <main
      className="relative mx-auto flex min-h-[calc(100dvh-57px)] max-w-6xl flex-col px-4 pb-6 pt-4 sm:h-[calc(100dvh-57px)] sm:px-6"
      onDragEnter={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        attach(e.dataTransfer.files?.[0])
      }}
    >
      {/* conversation so far, at the top */}
      <section
        ref={historyBox}
        aria-label={t.history}
        dir={rtl ? 'rtl' : 'auto'}
        className={`mx-auto w-full max-w-3xl overflow-y-auto transition-opacity sm:min-h-0 sm:flex-1 ${past.length ? 'max-h-[32vh] sm:max-h-none' : 'hidden sm:block'}`}
      >
        {past.length > 0 && (
          <div className="flex min-h-full flex-col justify-end gap-2.5 pb-4 text-[15px] leading-relaxed">
            <div className="sticky top-0 z-10 -mb-1 flex items-center gap-3 bg-paper/90 py-1 text-[11px] font-semibold uppercase tracking-widest text-muted backdrop-blur">
              {t.history}
              <span className="h-px flex-1 bg-edge" />
            </div>
            {past.map((l, i) => renderLine(l, i, true))}
          </div>
        )}
      </section>

      <div className="flex shrink-0 flex-col-reverse items-center justify-end gap-4 sm:flex-row sm:items-end sm:justify-center sm:gap-2">
      {/* bubble */}
      <section
        ref={bubble}
        dir={rtl ? 'rtl' : 'auto'}
        className="relative w-full max-w-xl self-center rounded-3xl border border-edge bg-white/80 p-5 shadow-[0_10px_40px_-12px_rgba(42,29,20,0.25)] sm:mb-3 sm:self-auto"
      >
        <span
          aria-hidden
          className="absolute -right-[9px] top-10 hidden h-4 w-4 rotate-45 border-r border-t border-edge bg-white/80 sm:block"
        />
        <p className="font-semibold">🍵 {greeting}</p>

        {!key && (
          <p className="mt-3 rounded-xl bg-med/10 px-3 py-2 text-sm text-med">
            {t.noKey}{' '}
            <Link href="/settings#key" className="font-semibold underline">
              →
            </Link>
          </p>
        )}

        <div className="mt-3 max-h-[46vh] space-y-2 overflow-y-auto pr-1 text-[15px] leading-relaxed" aria-live="polite">
          {current.map((l, k) => renderLine(l, cut + k))}
          {live && (
            <p className="whitespace-pre-wrap" dir="auto">
              {live}
            </p>
          )}
          {status && <p className="dots text-sm italic text-muted">{status}</p>}
          {listening && <p className="dots text-sm italic text-high">🎙️ {t.listening}</p>}
        </div>

        {image && (
          <div className="mt-3 flex items-center gap-3 rounded-xl border border-edge bg-paper p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image.url} alt="" className="h-12 w-12 rounded-lg object-cover" />
            <span className="min-w-0 flex-1 truncate text-sm">{image.file.name || 'image'}</span>
            <button onClick={review} className="rounded-full bg-mint px-3 py-1 text-sm font-semibold text-white hover:bg-mint-dark" disabled={busy}>
              {t.design}
            </button>
            <button onClick={() => setImage(null)} className="px-2 text-muted hover:text-ink" aria-label="✕">
              ✕
            </button>
          </div>
        )}

        <form onSubmit={ask} className="mt-3 flex gap-2">
          <input
            ref={input}
            dir="auto"
            maxLength={2000}
            placeholder={t.placeholder}
            className="min-w-0 flex-1 rounded-full border border-edge bg-white px-4 py-2.5 outline-none focus:border-mint focus:ring-2 focus:ring-mint/20"
            onFocus={() => setHover(true)}
            onBlur={() => setHover(false)}
          />
          {voiceOk.listen && (
            <button
              type="button"
              onClick={talk}
              disabled={busy}
              title={t.talk}
              aria-label={t.talk}
              aria-pressed={listening}
              className={`h-11 w-11 shrink-0 rounded-full border text-lg disabled:opacity-50 ${
                listening ? 'animate-pulse border-high bg-high text-white' : 'border-edge bg-white hover:bg-paper'
              }`}
            >
              🎙️
            </button>
          )}
          <button type="submit" disabled={busy} className="h-11 w-11 rounded-full bg-mint text-white hover:bg-mint-dark disabled:opacity-50" aria-label="Envoyer">
            ➤
          </button>
        </form>
        <div className="mt-2 flex flex-wrap justify-end gap-1.5 text-xs">
          {speaking && (
            <button onClick={hush} className="rounded-full border border-high bg-high px-2.5 py-1 text-white">
              ■ {t.stop}
            </button>
          )}
          {voiceOk.speak && (
            <button
              onClick={toggleVoice}
              title={t.voiceTip}
              aria-pressed={voiceOn}
              className={`rounded-full border px-2.5 py-1 ${voiceOn ? 'border-mint bg-mint text-white' : 'border-edge bg-white text-muted hover:text-ink'}`}
            >
              {voiceOn ? '🔊' : '🔈'} {t.voice}
            </button>
          )}
          <label className="cursor-pointer rounded-full border border-edge bg-white px-2.5 py-1 text-muted hover:text-ink">
            🖼️ Image
            <input type="file" accept="image/*" className="hidden" onChange={(e) => attach(e.target.files?.[0])} />
          </label>
          {strongerModel(profile.model) && (
            <button
              onClick={() => setThink((v) => !v)}
              title={`${t.think} (${MODEL_INFO[strongerModel(profile.model)!].label})`}
              className={`rounded-full border px-2.5 py-1 ${think ? 'border-mint bg-mint text-white' : 'border-edge bg-white text-muted hover:text-ink'}`}
            >
              🧠 {MODEL_INFO[strongerModel(profile.model)!].label.split(' ')[0]}
            </button>
          )}
          <button onClick={review} title={t.designTip} className="rounded-full border border-edge bg-white px-2.5 py-1 text-muted hover:text-ink">
            {t.design}
          </button>
          {lines.length > 0 && (
            <button onClick={reset} className="rounded-full border border-edge bg-white px-2.5 py-1 text-muted hover:text-ink">
              ↺ {t.newChat}
            </button>
          )}
        </div>

        {dragging && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-3xl border-2 border-dashed border-mint bg-mint/10 font-semibold text-mint">
            {t.dropHere}
          </div>
        )}
      </section>

      {/* avatar */}
      <div className="shrink-0">
        <Avatar
          src={avatar.url}
          kind={avatar.kind}
          talkSrc={avatar.talkUrl}
          style={profile.avatar}
          state={state}
          height={mobile ? (lines.length ? 130 : 180) : height}
          alt={profile.assistantName}
          onPointerEnter={() => setHover(true)}
          onPointerLeave={() => setHover(false)}
          onClick={() => input.current?.focus()}
        />
      </div>
      </div>
    </main>
  )
}

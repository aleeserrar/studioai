'use client'
// Home: the conversation, the avatar beside it, and the message bar. Questions go to Claude (with web search); a
// dropped or pasted image can be reviewed with Design.
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { chat, MODEL_INFO, strongerModel, type ChatMessage } from '@/lib/claude'
import { critique } from '@/lib/critique'
import { t as strings } from '@/lib/i18n'
import { canListen, canSpeak, listen, speak, stopSpeaking } from '@/lib/voice'
import { Avatar, type AvatarState } from './Avatar'
import { useApp } from './AppProvider'
import { Icon } from './Icon'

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
          <a key={i} href={p} target="_blank" rel="noreferrer noopener" className="text-link underline underline-offset-2">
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
  const { ready, user, profile, avatar, callKey: key, engine, store } = useApp()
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
  const input = useRef<HTMLTextAreaElement>(null)
  const abort = useRef<AbortController | null>(null)
  const historyBox = useRef<HTMLElement>(null)
  const [wide, setWide] = useState(false)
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
    // the avatar stands in its own column from 1024 px; below, a smaller one sits above the message bar
    const mq = matchMedia('(min-width: 1024px)')
    const fit = () => setWide(mq.matches)
    fit()
    mq.addEventListener('change', fit)
    return () => mq.removeEventListener('change', fit)
  }, [])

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

  const errorText = (e: string) => (e === 'noKey' ? t.noKey : e === 'badKey' ? (engine === 'claude-code' ? t.claudeCodeLogin : t.badKey) : e === 'noCredit' ? t.noCredit : e === 'rateLimit' ? t.rateLimit : e === 'refused' ? t.refused : t.error)

  async function ask(e?: React.FormEvent, spoken = false) {
    e?.preventDefault()
    const q = input.current?.value.trim() || ''
    if (!q || busy) return
    hush()
    input.current!.value = ''
    input.current!.style.height = ''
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
    setLines((l) => [...l, { kind: 'q', text: `${t.design} · ${file.name || 'image'}${context ? ` · ${context}` : ''}` }])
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
    setLines((l) => [...l, { kind: 'a', text: `${res.report.score}/10 — ${res.report.summary}`, reportId }])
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

  const chip = 'inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors disabled:opacity-50'
  const chipOff = `${chip} text-muted hover:bg-sunken hover:text-ink`
  const chipOn = `${chip} bg-accent-soft text-link`

  const renderLine = (l: Line, i: number) =>
    l.kind === 'q' ? (
      <div key={i} className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-surface px-4 py-2.5 ring-1 ring-edge" dir="auto">
          {l.text}
        </p>
      </div>
    ) : (
      <div key={i} className="group max-w-[92%]">
        <p className={`whitespace-pre-wrap ${l.error ? 'rounded-xl bg-high/10 px-3.5 py-2.5 text-high' : ''}`} dir="auto">
          <Linkified text={l.text} />
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {l.reportId && (
            <Link
              href={`/reports/view?id=${l.reportId}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-mint px-3 text-[13px] font-semibold text-white hover:bg-mint-dark"
            >
              <Icon name="reports" size={16} />
              {t.critReport}
            </Link>
          )}
          {l.sources?.map((u) => (
            <a
              key={u}
              href={u}
              target="_blank"
              rel="noreferrer noopener"
              title={u}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-edge bg-surface px-2 text-xs text-muted hover:text-ink"
            >
              <Icon name="link" size={13} />
              {host(u)}
            </a>
          ))}
          {!l.error && voiceOk.speak && (
            <button className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-sunken hover:text-ink" onClick={() => say(l.text)} title={t.voiceTip}>
              <Icon name="speaker" size={15} label={t.voiceTip} />
            </button>
          )}
          {!l.error && (
            <button
              className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-sunken hover:text-ink"
              title={copied === i ? t.copied : t.copy}
              onClick={() => {
                navigator.clipboard.writeText(l.text)
                setCopied(i)
                setTimeout(() => setCopied(null), 1500)
              }}
            >
              <Icon name={copied === i ? 'check' : 'copy'} size={15} label={copied === i ? t.copied : t.copy} />
            </button>
          )}
        </div>
      </div>
    )

  const stronger = strongerModel(profile.model)

  return (
    <main
      className="relative grid h-[calc(100dvh-3rem)] grid-cols-1 grid-rows-[minmax(0,1fr)_auto_auto] [grid-template-areas:'msgs''av''comp'] md:h-dvh lg:grid-cols-[minmax(0,1fr)_320px] lg:grid-rows-[minmax(0,1fr)_auto] lg:[grid-template-areas:'msgs_av''comp_av']"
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
      {/* conversation */}
      <section ref={historyBox} aria-label={t.history} dir={rtl ? 'rtl' : 'auto'} className="min-h-0 overflow-y-auto [grid-area:msgs]">
        <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-end gap-6 px-4 pb-6 pt-8 text-[15px] leading-[1.6] sm:px-6">
          {lines.length === 0 && (
            <div className="pb-2">
              <h1 className="text-2xl font-semibold tracking-[-0.02em]">{greeting}</h1>
              <p className="mt-2 max-w-prose text-muted">{t.designTip}</p>
            </div>
          )}
          {lines.map((l, i) => renderLine(l, i))}
          {live && (
            <p className="whitespace-pre-wrap" dir="auto">
              {live}
            </p>
          )}
          {status && <p className="dots text-sm text-muted">{status}</p>}
          {listening && <p className="dots text-sm text-high">{t.listening}</p>}
        </div>
      </section>

      {/* avatar: its own column on wide screens, above the message bar on smaller ones */}
      <div className="flex justify-end px-4 [grid-area:av] lg:flex-col lg:items-center lg:justify-end lg:border-l lg:border-edge lg:bg-sunken/50 lg:px-6 lg:pb-8">
        <Avatar
          src={avatar.url}
          kind={avatar.kind}
          talkSrc={avatar.talkUrl}
          style={profile.avatar}
          state={state}
          height={wide ? 300 : lines.length ? 96 : 150}
          alt={profile.assistantName}
          onPointerEnter={() => setHover(true)}
          onPointerLeave={() => setHover(false)}
          onClick={() => input.current?.focus()}
        />
        <p className="mt-3 hidden text-sm font-medium lg:block">{profile.assistantName}</p>
        <p className="hidden text-xs text-muted lg:block">{MODEL_INFO[profile.model].label}</p>
      </div>

      {/* message bar */}
      <div className="mx-auto w-full max-w-3xl px-4 pb-4 [grid-area:comp] sm:px-6 sm:pb-6">
        {!key && (
          <p className="mb-2 flex items-center gap-2 rounded-xl bg-med/10 px-3.5 py-2 text-sm text-med">
            {t.noKey}
            <Link href="/settings#key" className="ml-auto font-semibold underline underline-offset-2">
              Réglages
            </Link>
          </p>
        )}
        <form
          onSubmit={ask}
          dir={rtl ? 'rtl' : 'auto'}
          className="rounded-2xl border border-edge bg-surface shadow-float transition-[border-color,box-shadow] focus-within:border-mint/60 focus-within:ring-4 focus-within:ring-mint/10"
        >
          {image && (
            <div className="flex items-center gap-3 border-b border-edge p-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image.url} alt="" className="h-12 w-12 rounded-lg object-cover ring-1 ring-edge" />
              <span className="min-w-0 flex-1 truncate text-sm">{image.file.name || 'image'}</span>
              <button
                type="button"
                onClick={review}
                disabled={busy}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-mint px-3 text-[13px] font-semibold text-white hover:bg-mint-dark disabled:opacity-50"
              >
                <Icon name="review" size={16} />
                {t.design}
              </button>
              <button
                type="button"
                onClick={() => setImage(null)}
                className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink"
              >
                <Icon name="close" size={16} label="Retirer l’image" />
              </button>
            </div>
          )}
          <textarea
            ref={input}
            dir="auto"
            rows={2}
            maxLength={2000}
            placeholder={t.placeholder}
            className="block max-h-48 min-h-[3.25rem] w-full resize-none bg-transparent px-4 pt-3 text-[15px] outline-none placeholder:text-muted focus-visible:outline-none"
            onFocus={() => setHover(true)}
            onBlur={() => setHover(false)}
            onInput={(e) => {
              const el = e.currentTarget
              el.style.height = 'auto'
              el.style.height = `${el.scrollHeight}px`
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void ask()
              }
            }}
          />
          <div className="flex items-center gap-0.5 px-2 pb-2">
            <label className={`${chipOff} cursor-pointer`} title={t.designTip}>
              <Icon name="image" size={17} />
              <span className="hidden sm:inline">Image</span>
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => attach(e.target.files?.[0])} />
            </label>
            <button type="button" onClick={review} title={t.designTip} disabled={busy} className={image ? chipOn : chipOff}>
              <Icon name="review" size={17} />
              <span className="hidden sm:inline">{t.design}</span>
            </button>
            {stronger && (
              <button
                type="button"
                onClick={() => setThink((v) => !v)}
                aria-pressed={think}
                title={`${t.think} (${MODEL_INFO[stronger].label})`}
                className={think ? chipOn : chipOff}
              >
                <Icon name="brain" size={17} />
                <span className="hidden sm:inline">{MODEL_INFO[stronger].label.split(' ')[0]}</span>
              </button>
            )}
            {voiceOk.speak && (
              <button type="button" onClick={toggleVoice} aria-pressed={voiceOn} title={t.voiceTip} className={voiceOn ? chipOn : chipOff}>
                <Icon name={voiceOn ? 'speaker' : 'speakerOff'} size={17} />
                <span className="hidden sm:inline">{t.voice}</span>
              </button>
            )}
            {lines.length > 0 && (
              <button type="button" onClick={reset} className={chipOff} title={t.newChat}>
                <Icon name="plus" size={17} />
                <span className="hidden sm:inline">{t.newChat}</span>
              </button>
            )}
            <span className="ml-auto" />
            {speaking && (
              <button type="button" onClick={hush} className={`${chip} text-high hover:bg-high/10`}>
                <Icon name="stop" size={16} />
                {t.stop}
              </button>
            )}
            {voiceOk.listen && (
              <button
                type="button"
                onClick={talk}
                disabled={busy}
                title={t.talk}
                aria-pressed={listening}
                className={`grid h-9 w-9 place-items-center rounded-full transition-colors disabled:opacity-50 ${
                  listening ? 'animate-pulse bg-high text-white' : 'text-muted hover:bg-sunken hover:text-ink'
                }`}
              >
                <Icon name="mic" label={t.talk} />
              </button>
            )}
            <button
              type="submit"
              disabled={busy}
              className="grid h-9 w-9 place-items-center rounded-full bg-mint text-white transition-colors hover:bg-mint-dark disabled:opacity-40"
            >
              <Icon name="send" label="Envoyer" />
            </button>
          </div>
        </form>
      </div>

      {dragging && (
        <div className="pointer-events-none absolute inset-3 z-20 grid place-items-center rounded-2xl border-2 border-dashed border-mint bg-paper/85 text-base font-semibold text-link backdrop-blur-sm">
          {t.dropHere}
        </div>
      )}
    </main>
  )
}

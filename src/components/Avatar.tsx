'use client'
// The user's avatar, animated: breathing at rest, lifts on hover, bobs while thinking, bounces while talking,
// hops on success, shakes on error, and leans slightly toward the cursor. Works with any picture.
import { useEffect, useRef, useState } from 'react'
import type { AvatarStyle } from '@/lib/store'
import { AvatarVideo } from './AvatarVideo'

export type AvatarState = 'idle' | 'hover' | 'thinking' | 'talking' | 'happy' | 'oops'

export function Avatar({
  src,
  kind = 'image',
  talkSrc,
  style,
  state,
  height,
  alt,
  onPointerEnter,
  onPointerLeave,
  onClick,
}: {
  src: string
  /** 'video': src (and talkSrc) are stacked colour/mask clips made by makeVideoAvatar */
  kind?: 'image' | 'video'
  talkSrc?: string | null
  style: AvatarStyle
  state: AvatarState
  height: number
  alt: string
  onPointerEnter?: () => void
  onPointerLeave?: () => void
  onClick?: () => void
}) {
  const lean = useRef<HTMLDivElement>(null)
  // a photo cut at the waist or chest ends in a hard edge: fade its bottom instead
  const [cut, setCut] = useState(false)
  function checkBottom(img: HTMLImageElement) {
    try {
      const c = document.createElement('canvas')
      c.width = 64
      c.height = Math.max(1, Math.round((64 * img.naturalHeight) / img.naturalWidth))
      const x = c.getContext('2d', { willReadFrequently: true })!
      x.drawImage(img, 0, 0, c.width, c.height)
      const row = x.getImageData(0, c.height - 1, c.width, 1).data
      let solid = 0
      for (let i = 3; i < row.length; i += 4) if (row[i] > 200) solid++
      setCut(solid / c.width > 0.35)
    } catch {
      setCut(false)
    }
  }

  // lean toward the cursor (±3°), smoothed, paused when the tab is hidden
  useEffect(() => {
    if (style.motion === 'still' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let target = 0
    let cur = 0
    let raf = 0
    const onMove = (e: PointerEvent) => {
      const el = lean.current
      if (!el) return
      const r = el.getBoundingClientRect()
      const dx = (e.clientX - (r.left + r.width / 2)) / Math.max(400, window.innerWidth / 2)
      target = Math.max(-1, Math.min(1, dx)) * 3
      if (!raf) raf = requestAnimationFrame(tick)
    }
    const tick = () => {
      cur += (target - cur) * 0.08
      if (lean.current) lean.current.style.transform = `perspective(900px) rotateY(${cur.toFixed(2)}deg) rotate(${(cur / 4).toFixed(2)}deg)`
      raf = Math.abs(target - cur) > 0.01 ? requestAnimationFrame(tick) : 0
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onMove)
      cancelAnimationFrame(raf)
    }
  }, [style.motion])

  const h = Math.round(height * style.scale)
  return (
    <div className="avatar relative select-none" data-state={state} data-motion={style.motion} style={{ height: h }}>
      <div
        hidden={cut}
        className="avatar-shadow absolute bottom-0 left-1/2 h-4 w-3/5 -translate-x-1/2 rounded-[50%] bg-ink/15 blur-md"
        aria-hidden
      />
      <div ref={lean} className="h-full origin-bottom">
        <div className="avatar-body h-full">
          {kind === 'video' ? (
            <AvatarVideo
              src={src}
              talkSrc={talkSrc}
              talking={state === 'talking' || state === 'thinking'}
              onPointerEnter={onPointerEnter}
              onPointerLeave={onPointerLeave}
              onClick={onClick}
              className="relative h-full w-auto cursor-pointer drop-shadow-[0_6px_10px_rgba(42,29,20,0.12)]"
              style={{ transform: style.flip ? 'scaleX(-1)' : undefined }}
            />
          ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt={alt}
            draggable={false}
            onPointerEnter={onPointerEnter}
            onPointerLeave={onPointerLeave}
            onClick={onClick}
            onLoad={(e) => checkBottom(e.currentTarget)}
            className="relative h-full w-auto cursor-pointer object-contain drop-shadow-[0_6px_10px_rgba(42,29,20,0.12)]"
            style={{
              transform: style.flip ? 'scaleX(-1)' : undefined,
              maskImage: cut ? 'linear-gradient(to bottom, #000 78%, transparent)' : undefined,
            }}
          />
          )}
        </div>
      </div>
    </div>
  )
}

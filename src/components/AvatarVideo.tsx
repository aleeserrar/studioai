'use client'
// Plays a "stacked" avatar clip (colour on top, mask below) as a transparent animation with WebGL, like the Alee app.
// Two clips: one at rest, an optional one while the assistant thinks or talks, cross-faded. Draws only when a new
// video frame arrives and pauses when the tab is hidden.
import { useEffect, useRef, useState } from 'react'

const VS = `attribute vec2 p; varying vec2 uv; void main(){ uv = vec2((p.x+1.)/2., (1.-p.y)/2.); gl_Position = vec4(p,0.,1.); }`
const FS = `precision mediump float; varying vec2 uv; uniform sampler2D t;
void main(){ vec3 c = texture2D(t, vec2(uv.x, uv.y*.5)).rgb; float a = texture2D(t, vec2(uv.x, .5+uv.y*.5)).r;
a = smoothstep(.06, .94, a); gl_FragColor = vec4(c*a, a); }`

function Clip({ src, visible, className, style, ...pointer }: {
  src: string
  visible: boolean
  className?: string
  style?: React.CSSProperties
} & Pick<React.HTMLAttributes<HTMLCanvasElement>, 'onPointerEnter' | 'onPointerLeave' | 'onClick'>) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const video = useRef<HTMLVideoElement | null>(null)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)

  useEffect(() => {
    const c = canvas.current!
    const gl = c.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false })
    const v = document.createElement('video')
    v.muted = true
    v.loop = true
    v.playsInline = true
    v.src = src
    video.current = v
    if (!gl) return
    const sh = (type: number, code: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, code)
      gl.compileShader(s)
      return s
    }
    const prog = gl.createProgram()!
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS))
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS))
    gl.linkProgram(prog)
    gl.useProgram(prog)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, 'p')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

    let alive = true
    const draw = () => {
      if (!alive || v.readyState < 2) return
      gl.viewport(0, 0, c.width, c.height)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, v)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    const onFrame = () => {
      draw()
      if (alive) schedule()
    }
    const schedule = () => {
      if ('requestVideoFrameCallback' in v) v.requestVideoFrameCallback(onFrame)
      else requestAnimationFrame(onFrame)
    }
    v.onloadeddata = () => {
      c.width = v.videoWidth
      c.height = Math.round(v.videoHeight / 2)
      setSize({ w: c.width, h: c.height })
      draw()
    }
    schedule()
    return () => {
      alive = false
      v.pause()
      v.removeAttribute('src')
      v.load()
      video.current = null
    }
  }, [src])

  // play only what is on screen, and nothing while the tab is hidden
  useEffect(() => {
    const v = video.current
    if (!v) return
    let timer = 0
    const sync = () => {
      clearTimeout(timer)
      if (visible && !document.hidden) void v.play().catch(() => {})
      else timer = window.setTimeout(() => v.pause(), 500) // after the cross-fade
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [visible, src])

  return (
    <canvas
      ref={canvas}
      className={className}
      style={{ ...style, aspectRatio: size ? `${size.w} / ${size.h}` : undefined, opacity: visible ? 1 : 0, transition: 'opacity .45s ease' }}
      {...pointer}
    />
  )
}

export function AvatarVideo({ src, talkSrc, talking, className, style, ...pointer }: {
  src: string
  talkSrc?: string | null
  talking: boolean
  className?: string
  style?: React.CSSProperties
} & Pick<React.HTMLAttributes<HTMLCanvasElement>, 'onPointerEnter' | 'onPointerLeave' | 'onClick'>) {
  const alt = !!talkSrc && talking
  return (
    // both clips share one grid cell, bottom-centred, so clips of different sizes stay aligned
    <div className="grid h-full grid-rows-[100%] justify-items-center">
      <Clip src={src} visible={!alt} className={`${className} [grid-area:1/1] self-end`} style={style} {...pointer} />
      {talkSrc && <Clip src={talkSrc} visible={alt} className={`${className} [grid-area:1/1] self-end`} style={style} {...pointer} />}
    </div>
  )
}

// Video avatars, made the way the Alee desktop app does it: each frame is cut out in the browser (MediaPipe person
// segmentation) and recorded as a "stacked" video, colour in the top half and the transparency mask in the bottom
// half. Any browser can then play it with a small WebGL shader (see AvatarVideo). The video never leaves the device
// before the user saves it.
import { getSegmenter } from './segment'

export const MAX_SECONDS = 15
const MAX_HEIGHT = 480 // height of the colour half

export type VideoAvatar = { blob: Blob; url: string; width: number; height: number }

function loadVideo(file: File) {
  return new Promise<HTMLVideoElement>((resolve, reject) => {
    const v = document.createElement('video')
    v.muted = true
    v.playsInline = true
    v.preload = 'auto'
    v.src = URL.createObjectURL(file)
    v.onloadeddata = () => resolve(v)
    v.onerror = () => reject(new Error('unreadable video'))
  })
}

function seek(v: HTMLVideoElement, t: number) {
  return new Promise<void>((resolve) => {
    v.onseeked = () => resolve()
    v.currentTime = t
  })
}

/** Person probability (0–1) per pixel of the canvas, softened at the edge. */
async function personMask(c: HTMLCanvasElement): Promise<Float32Array> {
  const seg = await getSegmenter()
  const bg = seg.segment(c).confidenceMasks?.[0]?.getAsFloat32Array()
  const out = new Float32Array(c.width * c.height)
  if (!bg) return out.fill(1)
  for (let i = 0; i < out.length; i++) out[i] = Math.min(1, Math.max(0, (1 - bg[i] - 0.15) / 0.7))
  return out
}

/** Box around the person over a few sampled frames, so the avatar is cropped to them (not the whole landscape). */
async function personBox(v: HTMLVideoElement, duration: number) {
  const w = 256
  const h = Math.round((w * v.videoHeight) / v.videoWidth)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const x = c.getContext('2d', { willReadFrequently: true })!
  let minX = w, minY = h, maxX = -1, maxY = -1
  for (let k = 0; k < 6; k++) {
    await seek(v, (duration * (k + 0.5)) / 6)
    x.drawImage(v, 0, 0, w, h)
    const m = await personMask(c)
    for (let y = 0; y < h; y++)
      for (let i = 0; i < w; i++)
        if (m[y * w + i] > 0.5) {
          if (i < minX) minX = i
          if (i > maxX) maxX = i
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
  }
  if (maxX < 0) return { x: 0, y: 0, w: v.videoWidth, h: v.videoHeight }
  const pad = 0.06
  const sx = v.videoWidth / w
  const bx = Math.max(0, minX - w * pad), by = Math.max(0, minY - h * pad)
  const ex = Math.min(w, maxX + w * pad), ey = Math.min(h, maxY + h * pad)
  return { x: bx * sx, y: by * sx, w: (ex - bx) * sx, h: (ey - by) * sx }
}

function recorderType() {
  for (const t of ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4;codecs=avc1', 'video/mp4'])
    if (MediaRecorder.isTypeSupported(t)) return t
  return ''
}

/**
 * Turns a short video into a looping avatar clip.
 * removeBackground off = keep the whole frame (for a clip that is already cut out or a mascot on a plain background).
 */
export async function makeVideoAvatar(
  file: File,
  removeBackground: boolean,
  onProgress: (p: number, step: 'analyse' | 'cut') => void,
): Promise<VideoAvatar> {
  if (typeof MediaRecorder === 'undefined' || !('captureStream' in HTMLCanvasElement.prototype)) throw new Error('browser')
  const v = await loadVideo(file)
  try {
    const duration = Math.min(MAX_SECONDS, v.duration || 0)
    if (!duration || !isFinite(duration)) throw new Error('unreadable video')
    onProgress(0, 'analyse')
    const box = removeBackground ? await personBox(v, duration) : { x: 0, y: 0, w: v.videoWidth, h: v.videoHeight }
    const H = Math.min(MAX_HEIGHT, Math.round(box.h)) & ~1
    const W = Math.max(2, Math.round((box.w * H) / box.h) & ~1)

    const frame = document.createElement('canvas') // one cropped frame, for segmentation
    frame.width = W
    frame.height = H
    const fx = frame.getContext('2d', { willReadFrequently: true })!
    const out = document.createElement('canvas') // colour on top, mask below
    out.width = W
    out.height = H * 2
    const ox = out.getContext('2d')!
    const maskImg = ox.createImageData(W, H)
    ox.fillStyle = '#000'
    ox.fillRect(0, 0, W, H * 2)

    const type = recorderType()
    const rec = new MediaRecorder(out.captureStream(30), { mimeType: type || undefined, videoBitsPerSecond: 3_000_000 })
    const chunks: Blob[] = []
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    const stopped = new Promise<void>((r) => (rec.onstop = () => r()))

    await seek(v, 0)
    let busy = false
    const draw = async () => {
      if (busy) return
      busy = true
      fx.drawImage(v, box.x, box.y, box.w, box.h, 0, 0, W, H)
      const m = removeBackground ? await personMask(frame) : null
      for (let i = 0; i < W * H; i++) {
        const a = m ? Math.round(m[i] * 255) : 255
        maskImg.data[i * 4] = maskImg.data[i * 4 + 1] = maskImg.data[i * 4 + 2] = a
        maskImg.data[i * 4 + 3] = 255
      }
      ox.drawImage(frame, 0, 0)
      ox.putImageData(maskImg, 0, H)
      busy = false
    }
    await draw()
    rec.start(250)
    v.currentTime = 0
    await v.play()
    await new Promise<void>((resolve) => {
      const step = () => {
        if (v.currentTime >= duration || v.ended) return resolve()
        onProgress(v.currentTime / duration, 'cut')
        void draw()
        if ('requestVideoFrameCallback' in v) v.requestVideoFrameCallback(step)
        else requestAnimationFrame(step)
      }
      step()
    })
    v.pause()
    rec.stop()
    await stopped
    onProgress(1, 'cut')
    const blob = new Blob(chunks, { type: (type || 'video/webm').split(';')[0] })
    return { blob, url: URL.createObjectURL(blob), width: W, height: H }
  } finally {
    URL.revokeObjectURL(v.src)
  }
}

export const isVideoPath = (p: string | null | undefined) => !!p && /\.(webm|mp4)$/i.test(p)

// Avatar photos: remove the background in the browser (MediaPipe selfie segmentation, Apache 2.0),
// then crop to the person. The photo never leaves the device for this step.
import { scaled, toBlob } from './analyze'

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm'
const MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite'

type Segmenter = import('@mediapipe/tasks-vision').ImageSegmenter
let segmenter: Promise<Segmenter> | null = null

export function getSegmenter() {
  if (!segmenter) {
    segmenter = (async () => {
      const { FilesetResolver, ImageSegmenter } = await import('@mediapipe/tasks-vision')
      const vision = await FilesetResolver.forVisionTasks(WASM)
      return ImageSegmenter.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' },
        runningMode: 'IMAGE',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      })
    })()
    segmenter.catch(() => (segmenter = null))
  }
  return segmenter
}

/** Crops a canvas to its non-transparent pixels plus a small margin. */
function cropToContent(c: HTMLCanvasElement, threshold = 24) {
  const x = c.getContext('2d', { willReadFrequently: true })!
  const { data, width: w, height: h } = x.getImageData(0, 0, c.width, c.height)
  let minX = w
  let minY = h
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < h; y++)
    for (let i = 0; i < w; i++)
      if (data[(y * w + i) * 4 + 3] > threshold) {
        if (i < minX) minX = i
        if (i > maxX) maxX = i
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
  if (maxX < 0) return c
  const pad = Math.round(Math.max(w, h) * 0.02)
  minX = Math.max(0, minX - pad)
  minY = Math.max(0, minY - pad)
  maxX = Math.min(w - 1, maxX + pad)
  maxY = Math.min(h - 1, maxY + pad)
  const out = document.createElement('canvas')
  out.width = maxX - minX + 1
  out.height = maxY - minY + 1
  out.getContext('2d')!.drawImage(c, minX, minY, out.width, out.height, 0, 0, out.width, out.height)
  return out
}

/**
 * Turns a picture into an avatar PNG (max 1000 px tall).
 * removeBackground: person segmentation; off = keep the picture as it is (already transparent PNG, mascot, logo…).
 */
export async function makeAvatar(img: HTMLImageElement, removeBackground: boolean): Promise<{ png: Blob; url: string }> {
  const src = scaled(img, 1000)
  let out = src
  if (removeBackground) {
    const seg = await getSegmenter()
    const res = seg.segment(src)
    const masks = res.confidenceMasks || []
    const bg = masks[0]?.getAsFloat32Array()
    if (bg) {
      const x = src.getContext('2d', { willReadFrequently: true })!
      const im = x.getImageData(0, 0, src.width, src.height)
      // the mask matches the input size; soften the edge a little
      for (let i = 0; i < bg.length; i++) {
        const person = Math.min(1, Math.max(0, (1 - bg[i] - 0.15) / 0.7))
        im.data[i * 4 + 3] = Math.round(im.data[i * 4 + 3] * person)
      }
      const m = document.createElement('canvas')
      m.width = src.width
      m.height = src.height
      m.getContext('2d')!.putImageData(im, 0, 0)
      out = m
    }
    for (const mk of masks) mk.close()
  }
  out = cropToContent(out)
  const png = await toBlob(out)
  return { png, url: URL.createObjectURL(png) }
}

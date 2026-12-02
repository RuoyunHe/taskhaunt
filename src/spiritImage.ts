import {validImage} from './model'

export const acceptedImageTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const
/** Largest file accepted before decoding. The saved image is far smaller. */
export const maxUploadBytes = 15 * 1024 * 1024
export type SpiritImageProblem = 'type' | 'size' | 'decode' | 'encode'
export class SpiritImageError extends Error {
  constructor(readonly problem: SpiritImageProblem) { super(problem) }
}

// Opaque pictures (most photos) get rounded corners so they sit in the room like a small portrait.
// Pictures with their own transparency, such as a drawn character, keep their outline.
function hasTransparency(source: ImageBitmap): boolean {
  const probe = document.createElement('canvas')
  probe.width = probe.height = 48
  const ctx = probe.getContext('2d', {willReadFrequently: true})
  if (!ctx) return false
  ctx.drawImage(source, 0, 0, 48, 48)
  const {data} = ctx.getImageData(0, 0, 48, 48)
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true
  return false
}

function encode(source: ImageBitmap, size: number, transparent: boolean): string {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new SpiritImageError('encode')
  const scale = Math.min(size / source.width, size / source.height)
  const w = Math.max(1, Math.round(source.width * scale)), h = Math.max(1, Math.round(source.height * scale))
  const x = (size - w) / 2, y = (size - h) / 2
  // Tiny pixel art stays crisp instead of blurring when it is enlarged.
  ctx.imageSmoothingEnabled = scale < 4
  ctx.imageSmoothingQuality = 'high'
  if (!transparent) {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, Math.min(w, h) * .16)
    ctx.clip()
  }
  ctx.drawImage(source, x, y, w, h)
  const webp = canvas.toDataURL('image/webp', .86)
  // Browsers that cannot write WebP return PNG instead.
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png')
}

/** Turns a chosen file into a square spirit image of at most 256 × 256 pixels, as a data URL. */
export async function prepareSpiritImage(file: Blob): Promise<string> {
  if (!(acceptedImageTypes as readonly string[]).includes(file.type)) throw new SpiritImageError('type')
  if (file.size > maxUploadBytes) throw new SpiritImageError('size')
  let source: ImageBitmap
  try { source = await createImageBitmap(file) } catch { throw new SpiritImageError('decode') }
  try {
    if (!source.width || !source.height) throw new SpiritImageError('decode')
    const transparent = hasTransparency(source)
    for (const size of [256, 192, 128]) {
      const url = encode(source, size, transparent)
      if (validImage(url)) return url
    }
    throw new SpiritImageError('encode')
  } finally {
    source.close()
  }
}

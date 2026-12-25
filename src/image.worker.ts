import { imageDimensionsFromStream } from 'image-dimensions'
import { baseName, getLayout, tileAt, tileName, type Settings } from './tiles'
import { TilePDF } from './pdf'

export type Job = {
  file: File
  settings?: Settings
  single?: number
  output?: WritableStream<Uint8Array>
}
export type Report =
  | { progress: number }
  | { error: string }
  | { done: true; blob?: Blob; width: number; height: number }

function report(message: Report) {
  self.postMessage(message)
}

async function decode(file: File) {
  if (!file.size) throw Error('The file is empty. Choose another image.')
  const meta = await imageDimensionsFromStream(file.slice(0, 4 * 1024 * 1024).stream())
  if (meta && meta.width * meta.height > 180e6)
    throw Error('This image exceeds 180 megapixels. Choose a smaller source.')
  try {
    return await createImageBitmap(file)
  } catch {
    throw Error(
      'Unable to decode this image. Try a PNG, JPG, WebP or another browser-supported image.',
    )
  }
}

function context(canvas: OffscreenCanvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx)
    throw Error('Not enough memory. Try closing other tabs and splitting into smaller tiles.')
  ctx.imageSmoothingQuality = 'high'
  return ctx
}

async function preview(image: ImageBitmap) {
  const scale = Math.min(1, 2048 / Math.max(image.width, image.height))
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(image.width * scale)),
    Math.max(1, Math.round(image.height * scale)),
  )
  context(canvas).drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.convertToBlob({ type: 'image/png' })
}

async function encode(image: ImageBitmap, job: Job, settings: Settings) {
  const layout = getLayout(image, settings)
  const { count, border } = layout
  const { format, quality, color } = settings
  const base = baseName(job.file, settings)
  const canvas = new OffscreenCanvas(1, 1)
  const ctx = context(canvas)
  const mime = format === 'PDF' || format === 'JPG' ? 'image/jpeg' : 'image/' + format.toLowerCase()
  const pipe = !job.output && job.single === undefined ? new TransformStream<Uint8Array>() : null
  const result = pipe && new Response(pipe.readable).blob()
  const output = job.output || pipe?.writable
  const pdf = output && format === 'PDF' ? new TilePDF(output, settings.dpi) : null
  const zip =
    output && !pdf
      ? new (await import('@zip.js/zip.js')).ZipWriter(output, {
          level: 0,
          useWebWorkers: false,
          bufferedWrite: false,
        })
      : null

  let lastUpdate = 0
  for (let i = job.single ?? 0; i < count; i++) {
    const { x, y, w, h, width, height } = tileAt(layout, i)
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    ctx.clearRect(0, 0, width, height)
    if (border) {
      ctx.fillStyle = color
      ctx.fillRect(0, 0, width, height)
      ctx.clearRect(border, border, w, h)
    }
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#fff'
      ctx.fillRect(border, border, w, h)
    }
    ctx.drawImage(image, x, y, w, h, border, border, w, h)
    if (ctx.isContextLost?.()) throw Error('Image memory exhausted. Use smaller tiles.')
    const blob = await canvas.convertToBlob({ type: mime, quality: quality / 100 })
    if (blob.type !== mime)
      throw Error('This browser cannot export ' + format + '. Choose a different format.')
    if (job.single !== undefined) return blob
    if (zip) await zip.add(tileName(base, i, count, format), blob.stream())
    if (pdf) await pdf.add(blob, width, height)
    if (i + 1 === count || performance.now() - lastUpdate >= 80) {
      report({ progress: i + 1 })
      lastUpdate = performance.now()
    }
  }
  await zip?.close()
  await pdf?.close()
  return result ?? undefined
}

self.onmessage = async ({ data }: MessageEvent<Job>) => {
  let image: ImageBitmap | undefined
  try {
    image = await decode(data.file)
    const { width, height } = image
    if (width * height > 180e6) throw Error('This image exceeds the 180 MP safety limit.')
    const blob = data.settings ? await encode(image, data, data.settings) : await preview(image)
    report({ done: true, blob, width, height })
  } catch (e) {
    report({ error: e instanceof Error ? e.message : 'Processing failed. Try smaller tiles.' })
  } finally {
    image?.close()
  }
}

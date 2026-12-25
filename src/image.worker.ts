import { imageDimensionsFromStream } from 'image-dimensions'
import { baseName, getLayout, tileAt, tileName, type Settings } from './tiles'
import { openScanlines, type Scanlines } from './scanlines'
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

type Raster = ImageBitmap | Scanlines

async function decode(file: File): Promise<Raster> {
  if (!file.size) throw Error('The file is empty. Choose another image.')
  const meta = await imageDimensionsFromStream(file.slice(0, 4 * 1024 * 1024).stream())
  if (meta) {
    const pixels = meta.width * meta.height
    const dimensions = meta.width + ' × ' + meta.height + ' px'
    if (pixels > 1_200_000_000 || Math.max(meta.width, meta.height) > 200000)
      throw Error(dimensions + ' exceeds the 1,200 MP or 200,000 px per side limit.')
    if (pixels > 64e6 && (meta.type === 'png' || meta.type === 'jpeg')) {
      const streamed = await openScanlines(file, meta, meta.type === 'png')
      if (streamed) return streamed
    }
    if (pixels > 400e6)
      throw Error(
        dimensions +
          ' needs streaming. Save as a non-interlaced PNG or baseline RGB JPEG and retry.',
      )
  }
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

async function preview(image: Raster) {
  const scale = Math.min(1, 2048 / Math.max(image.width, image.height))
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(image.width * scale)),
    Math.max(1, Math.round(image.height * scale)),
  )
  const ctx = context(canvas)
  if ('preview' in image) image.preview(canvas, ctx, (progress) => report({ progress }))
  else ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.convertToBlob({ type: 'image/png' })
}

async function encode(image: Raster, job: Job, settings: Settings) {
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
  const pdf =
    output && format === 'PDF'
      ? new TilePDF(output, settings.dpi, layout.maxWidth, layout.maxHeight, settings.pdfAlignment)
      : null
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
    if ('draw' in image) image.draw(ctx, x, y, w, h, border)
    else ctx.drawImage(image, x, y, w, h, border, border, w, h)
    if (mime === 'image/jpeg') {
      ctx.globalCompositeOperation = 'destination-over'
      ctx.fillStyle = '#fff'
      ctx.fillRect(border, border, w, h)
      ctx.globalCompositeOperation = 'source-over'
    }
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
  let image: Raster | undefined
  try {
    image = await decode(data.file)
    const { width, height } = image
    if (width * height > 1_200_000_000) throw Error('The image exceeds 1,200 megapixels.')
    const blob = data.settings ? await encode(image, data, data.settings) : await preview(image)
    report({ done: true, blob, width, height })
  } catch (e) {
    report({ error: e instanceof Error ? e.message : 'Processing failed. Try smaller tiles.' })
  } finally {
    if (image && 'close' in image) image.close()
  }
}

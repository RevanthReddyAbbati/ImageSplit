import { PDFDocument } from 'pdf-lib'

export type RepairResult = { blob: Blob; pages: number; changed: number } | { error: string }

// Earlier exports used the final row's shorter height for its page. Move the
// original content stream up without decoding or recompressing the images.
async function repair(file: File): Promise<RepairResult> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false })
  const pages = doc.getPages()
  if (!pages.length || pages.some((page) => page.getRotation().angle !== 0))
    return { error: 'Choose an unrotated PDF exported by ImageSplit.' }
  const width = Math.max(...pages.map((page) => page.getWidth()))
  const height = Math.max(...pages.map((page) => page.getHeight()))
  let changed = 0
  for (const page of pages) {
    const dx = width - page.getWidth()
    const dy = height - page.getHeight()
    if (!dx && !dy) continue
    page.setSize(width, height)
    page.translateContent(dx / 2, dy)
    changed++
  }
  if (!changed) return { error: 'All pages are already the same size. No correction is needed.' }
  const bytes = await doc.save({ useObjectStreams: false, updateFieldAppearances: false })
  return {
    blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
    pages: pages.length,
    changed,
  }
}

self.onmessage = async ({ data }: MessageEvent<File>) => {
  try {
    self.postMessage(await repair(data))
  } catch {
    self.postMessage({ error: 'Could not read this PDF. Choose an unencrypted ImageSplit PDF.' })
  }
}

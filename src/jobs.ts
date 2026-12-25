import type { Job, Report } from './image.worker'

export function processImage(job: Job, signal: AbortSignal, progress?: (count: number) => void) {
  const worker = new Worker(new URL('./image.worker.ts', import.meta.url), { type: 'module' })
  return new Promise<Extract<Report, { done: true }>>((resolve, reject) => {
    signal.onabort = () => reject(new DOMException('Cancelled', 'AbortError'))
    worker.onmessage = ({ data }: MessageEvent<Report>) => {
      if ('progress' in data) progress?.(data.progress)
      else if ('error' in data) reject(new Error(data.error))
      else resolve(data)
    }
    worker.onerror = () =>
      reject(new Error('Image processing stopped. Try a smaller image or a recent browser.'))
    worker.postMessage(job, job.output ? [job.output] : [])
  }).finally(() => {
    worker.terminate()
    signal.onabort = null
  })
}

export function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

export function fileSize(bytes: number) {
  return bytes < 1024
    ? bytes + ' B'
    : bytes < 1024 ** 2
      ? Math.ceil(bytes / 1024) + ' KB'
      : (bytes / 1024 ** 2).toFixed(1) + ' MB'
}

declare global {
  interface Window {
    showSaveFilePicker?: (options: { suggestedName: string }) => Promise<FileSystemFileHandle>
  }
}

export function getSaved<T>(key: string, backup: T): T {
  try {
    return JSON.parse(localStorage.getItem('split-' + key) ?? 'null') ?? backup
  } catch {
    return backup
  }
}
export function save(key: string, value: unknown) {
  try {
    localStorage.setItem('split-' + key, JSON.stringify(value))
  } catch {
    /* session only */
  }
}

import wasmURL from './scanlines.wasm?url'
import type { Size } from './tiles'

type Decoder = {
  memory: WebAssembly.Memory
  _initialize(): void
  begin(png: number, width: number, height: number): number
  rows(count: number): number
}

type Reader = { readAsArrayBuffer(chunk: Blob): ArrayBuffer }
declare const FileReaderSync: new () => Reader

// Only runs in a dedicated worker. The codec requests bytes synchronously,
// while the browser reads at most one MiB from the original File at a time.
export async function openScanlines(file: File, { width, height }: Size, png: boolean) {
  if (typeof FileReaderSync === 'undefined' || typeof WebAssembly === 'undefined') return
  const reader = new FileReaderSync()
  let offset = 0
  let buffer = new Uint8Array(0)
  let start = 0
  let decoder: Decoder
  const invalid = () => {
    throw Error(
      'Image data is incomplete or invalid. Try exporting a new copy of the original file.',
    )
  }

  function readFile(dest: number, bytes: number) {
    const heap = new Uint8Array(decoder.memory.buffer)
    let copied = 0
    while (copied < bytes && offset < file.size) {
      if (offset < start || offset >= start + buffer.length) {
        start = offset
        buffer = new Uint8Array(reader.readAsArrayBuffer(file.slice(start, start + 1024 * 1024)))
        if (!buffer.length) invalid()
      }
      const index = offset - start
      const n = Math.min(bytes - copied, buffer.length - index)
      heap.set(buffer.subarray(index, index + n), dest + copied)
      copied += n
      offset += n
    }
    return copied
  }

  // The decoder needs neither environment variables nor filesystem handles.
  const noHandle = () => 8 // WASI EBADF
  const response = await fetch(wasmURL)
  if (!response.ok) throw Error('Cannot load the large image decoder. Refresh the page and retry.')
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {
    env: { read_file: readFile, invalid_image: invalid },
    wasi_snapshot_preview1: {
      environ_sizes_get(count: number, bytes: number) {
        const view = new DataView(decoder.memory.buffer)
        view.setUint32(count, 0, true)
        view.setUint32(bytes, 0, true)
        return 0
      },
      environ_get: () => 0,
      fd_write: noHandle,
      fd_close: noHandle,
      fd_seek: noHandle,
      proc_exit: invalid,
    },
  })
  decoder = instance.exports as unknown as Decoder
  decoder._initialize()

  let next = 0
  function rewind() {
    next = offset = 0
    return decoder.begin(Number(png), width, height)
  }
  const stripHeight = rewind()
  if (!stripHeight) return
  function read() {
    const n = Math.min(stripHeight, height - next)
    const ptr = decoder.rows(n)
    next += n
    return new Uint8ClampedArray(decoder.memory.buffer, ptr, n * width * 4)
  }

  function preview(
    canvas: OffscreenCanvas,
    ctx: OffscreenCanvasRenderingContext2D,
    progress: (pct: number) => void,
  ) {
    const out = ctx.createImageData(canvas.width, canvas.height)
    const target = new Uint32Array(out.data.buffer)
    const xMap = Array.from({ length: canvas.width }, (_, x) =>
      Math.floor(((x + 0.5) * width) / canvas.width),
    )
    let y = 0
    let last = 0
    while (next < height) {
      const top = next
      const data = read()
      const pixels = new Uint32Array(data.buffer, data.byteOffset, data.length / 4)
      while (y < canvas.height) {
        const srcY = Math.floor(((y + 0.5) * height) / canvas.height)
        if (srcY >= next) break
        const row = (srcY - top) * width
        for (let x = 0; x < canvas.width; x++) target[y * canvas.width + x] = pixels[row + xMap[x]]
        y++
      }
      const pct = Math.floor((next * 100) / height)
      if (pct > last) progress((last = pct))
    }
    ctx.putImageData(out, 0, 0)
  }

  // Raster order keeps all columns of a normal tile row in this bounded cache.
  // Reuse buffers even for long posters. Larger user-defined rows can be read
  // again without ever allocating a full source bitmap.
  const strips = new Map<number, ImageData>()
  const capacity = Math.max(1, Math.floor(32e6 / (stripHeight * width)))
  function strip(top: number) {
    const found = strips.get(top)
    if (found) return found
    if (top < next) rewind()
    while (next < top) read()
    const bytes = read()
    let image: ImageData | undefined
    if (strips.size >= capacity) {
      const oldest = strips.keys().next().value!
      image = strips.get(oldest)
      strips.delete(oldest)
    }
    if (!image || image.data.length !== bytes.length) image = new ImageData(width, next - top)
    image.data.set(bytes)
    strips.set(top, image)
    return image
  }

  function draw(
    ctx: OffscreenCanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    border: number,
  ) {
    for (let top = y - (y % stripHeight); top < y + h; top += stripHeight) {
      const image = strip(top)
      const from = Math.max(0, y - top)
      const to = Math.min(image.height, y + h - top)
      ctx.putImageData(image, border - x, border + top - y, x, from, w, to - from)
    }
  }
  return { width, height, draw, preview }
}

export type Scanlines = NonNullable<Awaited<ReturnType<typeof openScanlines>>>

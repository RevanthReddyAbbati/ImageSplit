export type Mode = 'Grid' | 'Size' | 'Custom'
export type Format = 'PNG' | 'JPG' | 'WebP' | 'PDF'
export type Unit = 'px' | 'cm' | 'in' | 'm'
export type Size = { width: number; height: number }
export type Source = Size & { file: File; url: string; sample: boolean }
export type Settings = {
  mode: Mode
  cols: number
  rows: number
  tileWidth: number
  tileHeight: number
  unit: Unit
  dpi: number
  xCuts: number[]
  yCuts: number[]
  format: Format
  pdfAlignment: 'Left' | 'Center' | 'Right'
  quality: number
  border: boolean
  thickness: number
  color: string
  prefix: string
  overlap: number
}

export const defaults: Settings = {
  mode: 'Grid',
  cols: 3,
  rows: 2,
  tileWidth: 512,
  tileHeight: 512,
  unit: 'px',
  dpi: 96,
  xCuts: [1 / 3, 2 / 3],
  yCuts: [0.5],
  format: 'PNG',
  pdfAlignment: 'Center',
  quality: 95,
  border: false,
  thickness: 8,
  color: '#ffffff',
  prefix: '',
  overlap: 0,
}

export const evenCuts = (count: number) =>
  Array.from({ length: count - 1 }, (_, i) => (i + 1) / count)

export function pixelsPerUnit(unit: Unit, dpi: number) {
  return { px: 1, cm: dpi / 2.54, in: dpi, m: dpi / 0.0254 }[unit]
}

// Round shared boundaries once, rather than truncating every tile width.
function boundaries(length: number, count: number, size: number, cuts: number[], s: Settings) {
  if (s.mode === 'Custom') {
    const edges = [0, ...cuts.map((x) => Math.round(x * length)), length]
    if (edges.length > 102 || edges.some((p, i) => i && !(p > edges[i - 1])))
      throw Error('Move the cuts apart or reduce the number of cuts for this image.')
    return edges
  }
  if (s.mode === 'Grid' && !(count >= 0.1 && count <= 1000))
    throw Error('Choose a grid value between 0.1 and 1,000.')
  const step = s.mode === 'Grid' ? length / count : size * pixelsPerUnit(s.unit, s.dpi)
  if (!(step >= 1) || !Number.isFinite(step))
    throw Error('Each tile must be at least one pixel wide and tall.')
  const n = Math.ceil(length / step - 1e-9)
  if (n > 1000) throw Error('Use larger tiles to stay within 1,000 cuts per side.')
  return [
    ...new Set([
      0,
      ...Array.from({ length: Math.max(0, n - 1) }, (_, i) => Math.round(step * (i + 1))),
      length,
    ]),
  ]
}

export type Layout = { xs: number[]; ys: number[]; count: number; border: number; overlap: number }
export function tileAt(layout: Layout, index: number) {
  const { xs, ys, border, overlap } = layout
  const col = index % (xs.length - 1),
    row = Math.floor(index / (xs.length - 1))
  const x = xs[col],
    y = ys[row]
  const w = Math.min(xs[col + 1] + overlap, xs[xs.length - 1]) - x
  const h = Math.min(ys[row + 1] + overlap, ys[ys.length - 1]) - y
  return { x, y, w, h, width: w + border * 2, height: h + border * 2, col, row }
}

export function getLayout({ width, height }: Size, s: Settings) {
  const xs = boundaries(width, s.cols, s.tileWidth, s.xCuts, s)
  const ys = boundaries(height, s.rows, s.tileHeight, s.yCuts, s)
  const count = (xs.length - 1) * (ys.length - 1)
  if (count > 10000) throw Error('Use larger tiles to stay within 10,000 tiles per export.')
  const border = s.border ? s.thickness : 0
  if (s.border && !(Number.isInteger(border) && border >= 1 && border <= 500))
    throw Error('Border width must be 1 to 500 whole pixels.')
  if (!(Number.isInteger(s.overlap) && s.overlap >= 0 && s.overlap <= 1000))
    throw Error('Overlap must be 0 to 1,000 whole pixels.')
  if (!(s.dpi >= 1 && s.dpi <= 2400)) throw Error('Use a print resolution from 1 to 2,400 DPI.')
  const layout = { xs, ys, count, border, overlap: s.overlap }
  let maxWidth = 0,
    maxHeight = 0,
    pixels = 0
  for (let i = 0; i < count; i++) {
    const tile = tileAt(layout, i)
    maxWidth = Math.max(maxWidth, tile.width)
    maxHeight = Math.max(maxHeight, tile.height)
    pixels += tile.width * tile.height
  }
  const limit = s.format === 'WebP' ? 16383 : 16384
  if (maxWidth * maxHeight > 64e6 || Math.max(maxWidth, maxHeight) > limit)
    throw Error(
      'Split into more rows or columns. Each tile can be up to 64 MP and ' +
        limit +
        ' px per side.',
    )
  if (pixels > 1_500_000_000)
    throw Error('Reduce border width or overlap to keep output within 1,500 MP.')
  if (s.format === 'PDF' && (Math.max(maxWidth, maxHeight) * 72) / s.dpi > 14400)
    throw Error(
      'Raise the DPI or reduce the tile size. PDF pages can be up to 200 inches per side.',
    )
  return { ...layout, maxWidth, maxHeight, pixels, varied: pixels !== count * maxWidth * maxHeight }
}

export type Grid = ReturnType<typeof getLayout>
export function baseName(file: File, s: Settings) {
  return (
    (s.prefix.trim() || file.name.replace(/\.[^.]+$/, ''))
      .replace(/[^\p{L}\p{N}._ -]/gu, '_')
      .slice(0, 100) || 'image'
  )
}
export function tileName(base: string, i: number, count: number, format: Format) {
  return (
    base +
    '_' +
    String(i + 1).padStart(Math.max(2, String(count).length), '0') +
    '.' +
    format.toLowerCase()
  )
}

// Keep the working set of one horizontal band below the decoder cache limit.
// Provide a starting grid only. Users can still select their own layout.
export function posterGrid({ width, height }: Size) {
  if (width * height <= 64e6 && Math.max(width, height) <= 16384)
    return { cols: Math.min(width, 3), rows: Math.min(height, 2) }
  const rows = Math.min(
    height,
    Math.max(2, Math.ceil(height / 6000), Math.ceil((width * height) / 26e6)),
  )
  const cols = Math.min(width, Math.max(3, Math.ceil(width / 6000)))
  return { cols, rows }
}

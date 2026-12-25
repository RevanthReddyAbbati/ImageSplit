import type { Settings } from './tiles'

// A forward-only PDF 1.4 writer for JPEG pages. Only object offsets and page
// references survive between tiles. No base64 images or whole-document buffers.
export class TilePDF {
  private writer: WritableStreamDefaultWriter<Uint8Array>
  private offset = 0
  private offsets: number[] = []
  private pages: number[] = []
  private encoder = new TextEncoder()

  constructor(
    stream: WritableStream<Uint8Array>,
    private dpi: number,
    private pageWidth: number,
    private pageHeight: number,
    private alignment: Settings['pdfAlignment'],
  ) {
    this.writer = stream.getWriter()
  }

  private async write(data: string | Uint8Array) {
    const bytes = typeof data === 'string' ? this.encoder.encode(data) : data
    this.offset += bytes.length
    await this.writer.write(bytes)
  }

  private async object(id: number, content: string, data?: Uint8Array) {
    this.offsets[id] = this.offset
    await this.write(id + ' 0 obj\n<< ' + content)
    if (data) {
      await this.write(' /Length ' + data.length + ' >>\nstream\n')
      await this.write(data)
      await this.write('\nendstream\nendobj\n')
    } else await this.write(' >>\nendobj\n')
  }

  async add(blob: Blob, width: number, height: number) {
    if (!this.pages.length) await this.write('%PDF-1.4\n%âãÏÓ\n')
    const id = 3 + this.pages.length * 3
    this.pages.push(id)
    // Every sheet shares a size. Keep the tile at its original print scale.
    const points = (pixels: number) => ((pixels * 72) / this.dpi).toFixed(4)
    const w = points(width)
    const h = points(height)
    // PDF uses a bottom-left origin. Leave any unused space below the tile.
    const y = points(this.pageHeight - height)
    const gap = this.pageWidth - width
    const x = points(this.alignment === 'Left' ? 0 : this.alignment === 'Right' ? gap : gap / 2)
    await this.object(
      id,
      `/Type /Page /Parent 2 0 R /MediaBox [0 0 ${points(this.pageWidth)} ${points(this.pageHeight)}] /Resources << /XObject << /I ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R`,
    )
    await this.object(
      id + 1,
      `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`,
      new Uint8Array(await blob.arrayBuffer()),
    )
    await this.object(id + 2, '', this.encoder.encode(`q ${w} 0 0 ${h} ${x} ${y} cm /I Do Q`))
  }

  async close() {
    await this.object(1, '/Type /Catalog /Pages 2 0 R')
    await this.object(
      2,
      `/Type /Pages /Count ${this.pages.length} /Kids [${this.pages.map((id) => id + ' 0 R').join(' ')}]`,
    )
    const xref = this.offset,
      count = this.offsets.length
    const entries = this.offsets
      .slice(1)
      .map((o) => String(o).padStart(10, '0') + ' 00000 n \n')
      .join('')
    await this.write(
      `xref\n0 ${count}\n0000000000 65535 f \n${entries}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
    )
    await this.writer.close()
  }
}

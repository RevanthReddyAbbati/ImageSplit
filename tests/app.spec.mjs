import { crc32, deflateSync } from 'node:zlib'
import { test, expect } from '@playwright/test'
import { ZipReader, Uint8ArrayReader, Uint8ArrayWriter } from '@zip.js/zip.js'
import { PNG } from 'pngjs'
import { readFile } from 'node:fs/promises'

const button = (page, name) => page.getByRole('button', { name, exact: true })
async function download(page, name) {
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, name).click()])
  return readFile(await file.path())
}

async function tiles(bytes) {
  const zip = new ZipReader(new Uint8ArrayReader(bytes))
  const files = await zip.getEntries()
  const images = []
  for (const file of files)
    images.push(PNG.sync.read(Buffer.from(await file.getData(new Uint8ArrayWriter()))))
  await zip.close()
  return images
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.tile')).toHaveCount(6)
})

test('no border and colored border preserve all source pixels and alpha', async ({ page }) => {
  const img = new PNG({ width: 13, height: 7 })
  for (let i = 0; i < img.data.length; i += 4) img.data.set([i % 229, 85, 105, 255], i)
  img.data.fill(0, 0, 4)
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'check.png', mimeType: 'image/png', buffer: PNG.sync.write(img) })
  await expect(page.locator('.file-name')).toContainText('check.png')
  for (const border of [0, 3]) {
    if (border) {
      await button(page, 'With border').click()
      await page.getByLabel('Width (px)', { exact: true }).fill('3')
      await page.locator('input[type=color]').fill('#3344ff')
    }
    const images = await tiles(await download(page, 'Download ZIP'))
    expect(images).toHaveLength(6)
    for (let i = 0; i < 6; i++) {
      const tile = images[i]
      const startX = [0, 4, 9][i % 3],
        startY = i < 3 ? 0 : 4
      expect(tile.width).toEqual([4, 5, 4][i % 3] + 2 * border)
      expect(tile.height).toEqual((i < 3 ? 4 : 3) + 2 * border)
      for (let y = 0; y < tile.height; y++)
        for (let x = 0; x < tile.width; x++) {
          const p = (y * tile.width + x) * 4
          const q = ((y + startY - border) * 13 + x + startX - border) * 4
          const frame =
            y < border || x < border || y >= tile.height - border || x >= tile.width - border
          expect(Array.from(tile.data.subarray(p, p + 4))).toEqual(
            frame ? [51, 68, 255, 255] : Array.from(img.data.subarray(q, q + 4)),
          )
        }
    }
  }
})

test('PDF page size includes border and respects DPI', async ({ page }) => {
  await button(page, 'PDF').click()
  await page.getByLabel('Print DPI').fill('144')
  for (const border of [false, true]) {
    if (border) await button(page, 'With border').click()
    const pdf = (await download(page, 'Download PDF')).toString('latin1')
    const side = border ? '264.0000' : '256.0000'
    expect(pdf.split('/MediaBox [0 0 ' + side + ' ' + side + ']')).toHaveLength(7)
    expect(pdf).toContain('/Count 6')
  }
})

test('custom drag, solo WebP, save and restore settings', async ({ page }) => {
  await button(page, 'Custom').click()
  const handle = page.locator('.handle.x').first()
  const box = await handle.boundingBox()
  const x = box.x + 10,
    y = box.y + 40
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 50, y, { steps: 6 })
  await page.mouse.up()
  await expect(handle).not.toHaveAttribute('aria-label', 'Vertical cut at 33%')
  await button(page, 'WebP').click()
  const image = await download(page, 'Download tile 01')
  expect(image.toString('ascii', 8, 12)).toBe('WEBP')
  await button(page, 'Reset').click()
  await page.reload()
  await button(page, 'History').click()
  await button(page, 'Use settings').click()
  await expect(button(page, 'WebP')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Custom')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'History').click()
  await button(page, 'Clear history').click()
  await page.getByRole('dialog').getByText('Clear history', { exact: true }).click()
  await expect(page.getByText('No exports yet')).toBeVisible()
})

test('stream directly to a writable file handle', async ({ page }) => {
  // Use browser-managed storage for a real file stream without a native picker.
  await page.evaluate(() => {
    window.showSaveFilePicker = async () =>
      (await navigator.storage.getDirectory()).getFileHandle('out.zip', { create: true })
  })
  await button(page, 'Advanced options').click()
  await page.getByLabel('Stream directly to disk').check()
  await button(page, 'Save ZIP').click()
  await expect(page.getByText('File saved')).toBeVisible({ timeout: 15000 })
  expect(
    await page.evaluate(async () => {
      const file = await (
        await (await navigator.storage.getDirectory()).getFileHandle('out.zip')
      ).getFile()
      return [await file.slice(0, 2).text(), await file.slice(-22, -20).text()]
    }),
  ).toEqual(['PK', 'PK'])
})

test('invalid uploads recover, cancellation and mobile layout work', async ({ page }) => {
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'bad.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('bad') })
  await expect(page.getByRole('alert')).toContainText('decode')
  await expect(page.locator('.tile')).toHaveCount(6)
  await page.getByLabel('Rows', { exact: true }).fill('80')
  await button(page, 'Download ZIP').click()
  await button(page, 'Cancel').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, 'Reset').click()
  await button(page, 'Size').click()
  await button(page, 'With border').click()
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 850 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
})

// A generated 1-bit 200 MP poster stays small on disk. The white bottom half
// makes it possible to detect missing rows or accidental preview-size exports.
function poster() {
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length)
    out.writeUInt32BE(data.length)
    out.write(type, 4)
    data.copy(out, 8)
    out.writeUInt32BE(crc32(out.subarray(4, -4)), out.length - 4)
    return out
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(10000)
  header.writeUInt32BE(20000, 4)
  header[8] = 1
  const pixels = Buffer.alloc(1251 * 20000)
  for (let row = 10000; row < 20000; row++) pixels.fill(255, 1251 * row + 1, 1251 * (row + 1))
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

test('a 200 MP poster opens, retains full resolution, and exports the bottom right tile', async ({
  page,
}) => {
  test.setTimeout(60000)
  const requests = []
  page.on('response', (r) => {
    if (r.url().endsWith('.wasm')) requests.push(r.status())
  })
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'poster.png', mimeType: 'image/png', buffer: poster() })
  await expect(page.locator('.metadata')).toContainText('10000 × 20000 px', { timeout: 25000 })
  await expect(page.locator('.tile')).toHaveCount(24)
  expect(requests).toContain(200)
  await button(page, 'With border').click()
  await page.locator('input[type=color]').fill('#ff1100')
  const image = PNG.sync.read(await download(page, 'Download tile 24'))
  expect([image.width, image.height]).toEqual([3349, 2516])
  expect([...image.data.subarray(0, 4)]).toEqual([255, 17, 0, 255])
  const last = ((image.height - 9) * image.width + image.width - 9) * 4
  expect([...image.data.subarray(last, last + 4)]).toEqual([255, 255, 255, 255])
})

test('PDF alignment moves narrower tiles without changing their size, borders or DPI', async ({
  page,
}) => {
  const control = page.getByRole('group', { name: 'PDF alignment' })
  await expect(control).toHaveCount(0)
  await button(page, 'Size').click()
  await page.getByLabel('Width', { exact: true }).fill('600')
  await page.getByLabel('Print DPI').fill('144')
  await button(page, 'PDF').click()
  await expect(button(page, 'Center')).toHaveAttribute('aria-pressed', 'true')
  // 1536 px across yields 600, 600, 336 px. At 144 DPI the difference is 132 points.
  for (const [alignment, offset] of [
    ['Center', 66],
    ['Left', 0],
    ['Right', 132],
  ]) {
    await button(page, alignment).click()
    const bordered = alignment === 'Right'
    if (bordered) await button(page, 'With border').click()
    const pdf = (await download(page, 'Download PDF')).toString('latin1')
    const w = bordered ? 308 : 300,
      h = bordered ? 264 : 256,
      small = bordered ? 176 : 168
    expect(pdf.split('/MediaBox [0 0 ' + w + '.0000 ' + h + '.0000]')).toHaveLength(7)
    expect(pdf.split('q ' + w + '.0000 0 0 ' + h + '.0000 0.0000 0.0000 cm /I Do Q')).toHaveLength(
      5,
    )
    expect(
      pdf.split('q ' + small + '.0000 0 0 ' + h + '.0000 ' + offset + '.0000 0.0000 cm /I Do Q'),
    ).toHaveLength(3)
  }
  await button(page, 'Reset').click()
  await button(page, 'PDF').click()
  await expect(button(page, 'Center')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'History').click()
  await button(page, 'Use settings').first().click()
  await expect(button(page, 'Right')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'PNG').click()
  await expect(control).toHaveCount(0)
})

test('last three short tiles keep their print size on identical portrait pages', async ({
  page,
}) => {
  const img = new PNG({ width: 260, height: 460 })
  img.data.fill(255)
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'sheet.png', mimeType: 'image/png', buffer: PNG.sync.write(img) })
  await expect(page.locator('.file-name')).toContainText('sheet.png')
  await button(page, 'Size').click()
  await page.getByLabel('Width', { exact: true }).fill('100')
  await page.getByLabel('Height', { exact: true }).fill('140')
  await page.getByLabel('Print DPI').fill('72')
  await button(page, 'PDF').click()
  await button(page, 'Right').click()
  const pdf = (await download(page, 'Download PDF')).toString('latin1')
  expect(pdf.split('/MediaBox [0 0 100.0000 140.0000]')).toHaveLength(13)
  const matrices = Array.from(
    pdf.matchAll(/q ([\d.]+) 0 0 ([\d.]+) ([\d.]+) ([\d.]+) cm \/I Do Q/g),
    (m) => m.slice(1).map(Number),
  )
  expect(matrices).toHaveLength(12)
  expect(matrices.slice(-3)).toEqual([
    [100, 40, 0, 100],
    [100, 40, 0, 100],
    [60, 40, 40, 100],
  ])
})

test('correct an earlier export locally without scaling the artwork', async ({ page }) => {
  const { PDFDocument } = await import('pdf-lib')
  const src = await PDFDocument.create()
  for (let i = 0; i < 12; i++)
    src.addPage([300, i < 9 ? 400 : 185]).drawRectangle({ x: 10, y: 0, width: 100, height: 185 })
  await button(page, 'PDF').click()
  await button(page, 'Fix an existing PDF').click()
  await page
    .locator('input[accept="application/pdf,.pdf"]')
    .setInputFiles({
      name: 'old.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(await src.save()),
    })
  await expect(page.getByRole('status')).toContainText('3 of 12 pages corrected')
  const fixed = await PDFDocument.load(await download(page, 'Download corrected PDF'))
  expect(fixed.getPageCount()).toBe(12)
  for (const p of fixed.getPages()) expect(p.getSize()).toEqual({ width: 300, height: 400 })
})

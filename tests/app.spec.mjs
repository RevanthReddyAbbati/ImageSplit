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

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaults, getLayout, posterGrid, tileAt } from '../src/tiles.ts'

const image = { width: 101, height: 55 }
const layout = (options) => getLayout(image, { ...defaults, ...options })

test('every source pixel is exported once, including decimal splits', () => {
  for (const cols of [0.1, 1, 1.1, 2.5, 3, 7, 10.999, 40.5, 101]) {
    const grid = layout({ cols, rows: 3.5 })
    const coverage = new Uint8Array(image.width * image.height)
    for (let i = 0; i < grid.count; i++) {
      const { x, y, w, h } = tileAt(grid, i)
      assert(w > 0 && h > 0)
      for (let r = y; r < y + h; r++)
        for (let c = x; c < x + w; c++) coverage[r * image.width + c]++
    }
    assert(coverage.every((n) => n === 1))
  }
  assert.deepEqual(layout({ cols: 2.5 }).xs, [0, 40, 81, 101])
})

test('physical units use the specified print resolution', () => {
  for (const [unit, size] of [
    ['in', 1],
    ['cm', 2.54],
    ['m', 0.0254],
    ['px', 50],
  ]) {
    const grid = layout({ mode: 'Size', unit, dpi: 50, tileWidth: size, tileHeight: size })
    assert.deepEqual(grid.xs, [0, 50, 100, 101])
    assert.deepEqual(grid.ys, [0, 50, 55])
  }
})

test('custom cuts, overlap and border do not shift the source', () => {
  const grid = layout({
    mode: 'Custom',
    xCuts: [0.3],
    yCuts: [],
    overlap: 4,
    border: true,
    thickness: 5,
  })
  assert.equal(grid.count, 2)
  assert.deepEqual(tileAt(grid, 0), {
    x: 0,
    y: 0,
    w: 34,
    h: 55,
    width: 44,
    height: 65,
    row: 0,
    col: 0,
  })
  const last = tileAt(grid, 1)
  assert.equal(last.x + last.w, 101)
  assert.equal(last.width, 81)
})

test('reject unsafe layouts before allocating an output canvas', () => {
  for (const options of [
    { cols: 0 },
    { rows: -1 },
    { cols: 102 },
    { dpi: 0 },
    { mode: 'Custom', xCuts: [0.5, 0.5] },
    { border: true, thickness: 501 },
    { overlap: -1 },
  ])
    assert.throws(() => layout(options))
  assert.throws(
    () => getLayout({ width: 15000, height: 10000 }, { ...defaults, rows: 1, cols: 1 }),
    /64 MP/,
  )
  assert.throws(
    () => getLayout({ width: 15000, height: 10000 }, { ...defaults, rows: 101, cols: 100 }),
    /10,000/,
  )
})

test('poster presets bound memory and preserve all pixels, including wide and tall images', () => {
  for (const [width, height] of [
    [10000, 20000],
    [20000, 40000],
    [60000, 20000],
    [200000, 6000],
    [6000, 200000],
  ]) {
    const size = { width, height }
    const grid = getLayout(size, { ...defaults, ...posterGrid(size) })
    assert.equal(grid.pixels, width * height)
    assert(grid.maxHeight * width < 32e6)
    assert(grid.maxHeight * grid.maxWidth < 16e6)
  }
})

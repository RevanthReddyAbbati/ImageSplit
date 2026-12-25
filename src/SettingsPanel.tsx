import { useState, type ReactNode } from 'react'
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  ChevronDown,
  Download,
  Grid2X2,
  SlidersHorizontal,
  RotateCcw,
  Plus,
  Minus,
  Ruler,
  ScanLine,
  Square,
  SquareDashed,
  Package,
  LoaderCircle,
  Grid3X3,
  UnfoldHorizontal,
} from 'lucide-react'
import {
  defaults,
  posterGrid,
  type Size,
  evenCuts,
  pixelsPerUnit,
  type Settings,
  type Grid,
  type Unit,
} from './tiles'

type Change = (patch: Partial<Settings>) => void

function Stepper({
  label,
  value,
  change,
  min = 1,
  max = 1000,
  step = 1,
}: {
  label: string
  value: number
  change: (n: number) => void
  min?: number
  max?: number
  step?: number
}) {
  const [draft, setDraft] = useState<string>()
  const floor = min === 0.1 ? 1 : min
  const move = (by: number) => change(Math.max(floor, Math.min(max, +(value + by).toFixed(4))))
  return (
    <div className="field">
      <label htmlFor={label}>{label}</label>
      <div className="stepper">
        <button
          aria-label={'Decrease ' + label}
          disabled={value <= floor}
          onClick={() => move(-step)}
        >
          <Minus />
        </button>
        <input
          id={label}
          type="number"
          value={draft ?? value}
          min={min}
          max={max}
          step="any"
          onChange={(e) => {
            setDraft(e.target.value)
            const n = e.target.valueAsNumber
            if (n >= min && n <= max) change(n)
          }}
          onBlur={() => {
            if (draft) change(Math.max(min, Math.min(max, +draft)))
            setDraft(undefined)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
        <button aria-label={'Increase ' + label} disabled={value >= max} onClick={() => move(step)}>
          <Plus />
        </button>
      </div>
    </div>
  )
}

function Options<T extends string>({
  label,
  options,
  value,
  change,
  icons,
}: {
  label: string
  options: readonly T[]
  value: T
  change: (v: T) => void
  icons?: ReactNode[]
}) {
  return (
    <div className="field">
      <span>{label}</span>
      <div
        role="group"
        aria-label={label}
        className={'options ' + (label === 'Split mode' ? 'modes' : '')}
      >
        {options.map((v, i) => (
          <button key={v} aria-pressed={v === value} onClick={() => change(v)}>
            {icons?.[i]}
            {v}
          </button>
        ))}
      </div>
    </div>
  )
}

function Counts({ s, change }: { s: Settings; change: Change }) {
  const custom = s.mode === 'Custom'
  if (s.mode === 'Size') {
    const setUnit = (unit: Unit) => {
      const scale = pixelsPerUnit(s.unit, s.dpi) / pixelsPerUnit(unit, s.dpi)
      const convert = (n: number) => +(n * scale).toFixed(unit === 'px' ? 0 : 5)
      change({ unit, tileWidth: convert(s.tileWidth), tileHeight: convert(s.tileHeight) })
    }
    const step = s.unit === 'px' ? 1 : 0.1
    return (
      <>
        <div className="pair">
          <Stepper
            label="Width"
            value={s.tileWidth}
            change={(tileWidth) => change({ tileWidth })}
            min={0.00001}
            max={100000}
            step={step}
          />
          <Stepper
            label="Height"
            value={s.tileHeight}
            change={(tileHeight) => change({ tileHeight })}
            min={0.00001}
            max={100000}
            step={step}
          />
        </div>
        <div className="pair">
          <label className="field">
            Unit
            <select value={s.unit} onChange={(e) => setUnit(e.target.value as Unit)}>
              <option value="px">Pixels</option>
              <option value="cm">Centimeters</option>
              <option value="in">Inches</option>
              <option value="m">Meters</option>
            </select>
          </label>
          <Resolution s={s} change={change} />
        </div>
      </>
    )
  }
  return (
    <>
      <div className="pair">
        {(['Columns', 'Rows'] as const).map((label, i) => {
          const axis = i === 0 ? 'xCuts' : 'yCuts'
          const key = i === 0 ? 'cols' : 'rows'
          return (
            <Stepper
              key={label}
              label={label}
              min={custom ? 1 : 0.1}
              max={custom ? 100 : 1000}
              value={custom ? s[axis].length + 1 : s[key]}
              change={(n) =>
                change(
                  custom
                    ? { [axis]: evenCuts(Math.min(100, Math.max(1, Math.round(n)))) }
                    : { [key]: n },
                )
              }
            />
          )
        })}
      </div>
      {custom && (
        <p className="note">
          Drag the handles on the preview to position cuts. Changing a count spaces those cuts
          evenly.
        </p>
      )}
    </>
  )
}

function BorderColor({ color, change }: { color: string; change: Change }) {
  const [draft, setDraft] = useState<string>()
  return (
    <div className="field">
      <label htmlFor="border-color">Color</label>
      <div className="color">
        <input
          id="border-color"
          type="color"
          value={color}
          onChange={(e) => change({ color: e.target.value })}
        />
        <input
          aria-label="Border hex code"
          type="text"
          maxLength={7}
          value={draft ?? color.toUpperCase()}
          onChange={(e) => {
            const hex = e.target.value.replace(/^#/, '')
            setDraft(e.target.value)
            if (/^[0-9a-f]{6}$/i.test(hex)) change({ color: '#' + hex })
          }}
          onBlur={() => setDraft(undefined)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
      </div>
    </div>
  )
}

function Resolution({ s, change }: { s: Settings; change: Change }) {
  return (
    <label className="field">
      Print DPI
      <input
        type="number"
        min="1"
        max="2400"
        value={s.dpi || ''}
        onChange={(e) => change({ dpi: +e.target.value })}
      />
    </label>
  )
}

export function SettingsPanel({
  onRepair,
  source,
  s,
  change,
  grid,
  error,
  onDownload,
  busy,
  stream,
  setStream,
}: {
  s: Settings
  change: Change
  source?: Size
  grid?: Grid
  error?: string
  onRepair: () => void
  onDownload: () => void
  busy: boolean
  stream: boolean
  setStream: (b: boolean) => void
}) {
  const [advanced, setAdvanced] = useState(false)
  const suggested = source && source.width * source.height > 64e6 ? posterGrid(source) : undefined
  const pdf = s.format === 'PDF'
  return (
    <aside className="card settings">
      <section>
        <div className="row">
          <h2>
            <SlidersHorizontal /> Split settings
          </h2>
          <button
            className="reset"
            onClick={() => {
              change({ ...defaults, ...suggested })
              setStream(false)
              setAdvanced(false)
            }}
          >
            <RotateCcw />
            Reset
          </button>
        </div>
        <Options
          label="Split mode"
          options={['Grid', 'Size', 'Custom'] as const}
          value={s.mode}
          icons={[<Grid2X2 />, <Ruler />, <ScanLine />]}
          change={(mode) => change({ mode })}
        />
        <Counts s={s} change={change} />
        {suggested && (s.mode === 'Grid' || error) && (
          <p className="note">
            {s.mode === 'Grid' && s.rows === suggested.rows && s.cols === suggested.cols ? (
              'This grid reduces memory use and keeps the original resolution.'
            ) : (
              <button className="reset" onClick={() => change({ mode: 'Grid', ...suggested })}>
                Use suggested grid ({suggested.cols} × {suggested.rows})
              </button>
            )}
          </p>
        )}
      </section>
      <section>
        <h2>
          <Package /> Export settings
        </h2>
        <Options
          label="File format"
          options={['PNG', 'JPG', 'WebP', 'PDF'] as const}
          value={s.format}
          change={(format) => change({ format })}
        />
        {pdf && (
          <>
            <Options
              label="PDF alignment"
              options={['Left', 'Center', 'Right'] as const}
              value={s.pdfAlignment}
              icons={[<AlignLeft />, <AlignCenter />, <AlignRight />]}
              change={(pdfAlignment) => change({ pdfAlignment })}
            />
            <p className="note">
              All pages are the same size. Shorter tiles stay at the top without resizing.{' '}
              <button className="repair-link" onClick={onRepair}>
                Fix an existing PDF
              </button>
            </p>
          </>
        )}
        {s.format !== 'PNG' && (
          <label className="field">
            <span className="row">
              Quality <span>{s.quality}%</span>
            </span>
            <input
              type="range"
              min="10"
              value={s.quality}
              onChange={(e) => change({ quality: +e.target.value })}
            />
          </label>
        )}
        {pdf && s.mode !== 'Size' && <Resolution s={s} change={change} />}
        <Options
          label="Tile border"
          options={['No border', 'With border'] as const}
          value={s.border ? 'With border' : 'No border'}
          icons={[<SquareDashed />, <Square />]}
          change={(v) => change({ border: v === 'With border' })}
        />
        {s.border && (
          <>
            <div className="pair">
              <Stepper
                label="Width (px)"
                value={s.thickness}
                max={500}
                change={(thickness) => change({ thickness })}
              />
              <BorderColor color={s.color} change={change} />
            </div>
            <p className="note">The border adds {s.thickness} px to each side of every tile.</p>
          </>
        )}
        <button
          className="advanced row"
          aria-expanded={advanced}
          onClick={() => setAdvanced(!advanced)}
        >
          Advanced options
          <ChevronDown />
        </button>
        {advanced && (
          <div className="advanced-fields">
            <label className="field">
              File name prefix
              <input
                placeholder="Original file name"
                maxLength={100}
                value={s.prefix}
                onChange={(e) => change({ prefix: e.target.value })}
              />
            </label>
            <label className="field">
              Overlap (px)
              <input
                type="number"
                min={0}
                max={1000}
                value={s.overlap}
                onChange={(e) => change({ overlap: +e.target.value })}
              />
            </label>
            <p className="note">Extends each tile to the right and down, up to the image edge.</p>
            {window.showSaveFilePicker && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={stream}
                  onChange={(e) => setStream(e.target.checked)}
                />{' '}
                Stream directly to disk
              </label>
            )}
          </div>
        )}
      </section>
      <div className="actions">
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : (
          <div className="summary">
            <div>
              <span>
                <Grid3X3 />
                Total tiles
              </span>
              <b>{grid?.count ?? '—'}</b>
            </div>
            <div>
              <span>
                <UnfoldHorizontal />
                {grid?.varied ? 'Max tile size' : 'Tile size'}
              </span>
              <b>{grid ? grid.maxWidth + ' × ' + grid.maxHeight + ' px' : '—'}</b>
            </div>
          </div>
        )}
        <button className="primary export" disabled={!grid || busy} onClick={onDownload}>
          {busy ? <LoaderCircle className="spin" /> : <Download />}
          {stream ? 'Save' : 'Download'} {pdf ? 'PDF' : 'ZIP'}
        </button>
      </div>
    </aside>
  )
}

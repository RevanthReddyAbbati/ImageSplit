import { useState, useRef, useEffect, useLayoutEffect, type PointerEvent } from 'react'
import {
  Maximize,
  Minimize,
  Minus,
  Plus,
  Image as ImageIcon,
  Scan,
  File,
  Download,
  UploadCloud,
} from 'lucide-react'
import { tileAt, type Grid, type Source, type Settings } from './tiles'
import { fileSize } from './jobs'

function Cut({
  axis,
  value,
  minimum,
  maximum,
  change,
}: {
  axis: 'x' | 'y'
  value: number
  minimum: number
  maximum: number
  change: (n: number) => void
}) {
  const horizontal = axis === 'y'
  const move = (n: number) => change(Math.min(maximum, Math.max(minimum, n)))
  function drag(e: PointerEvent<HTMLButtonElement>) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const box = e.currentTarget.parentElement!.getBoundingClientRect()
    move(horizontal ? (e.clientY - box.y) / box.height : (e.clientX - box.x) / box.width)
  }
  return (
    <button
      className={'handle ' + axis}
      style={{ [horizontal ? 'top' : 'left']: value * 100 + '%' }}
      aria-label={
        (horizontal ? 'Horizontal' : 'Vertical') + ' cut at ' + Math.round(value * 100) + '%'
      }
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={drag}
      onKeyDown={(e) => {
        if (!e.key.startsWith('Arrow')) return
        e.preventDefault()
        move(value + (['ArrowUp', 'ArrowLeft'].includes(e.key) ? -0.01 : 0.01))
      }}
    />
  )
}

function Overlay({
  source,
  grid,
  s,
  change,
  numbers,
  one,
  scale,
}: {
  source: Source
  grid: Grid
  s: Settings
  change: (s: Partial<Settings>) => void
  numbers: boolean
  one: (i: number) => void
  scale: number
}) {
  const { width, height } = source
  const { xs, ys, border, count } = grid
  const showTiles = count <= 500
  return (
    <>
      {showTiles &&
        Array.from({ length: count }, (_, i) => {
          const { x, y, col, row } = tileAt(grid, i)
          const w = xs[col + 1] - x,
            h = ys[row + 1] - y
          const showNumber = numbers && w * scale >= 46 && h * scale >= 42
          const selectable = s.format !== 'PDF'
          const label = String(i + 1).padStart(2, '0')
          return (
            <button
              key={i}
              className="tile"
              disabled={!selectable}
              title={selectable ? 'Download tile ' + label : undefined}
              aria-label={'Download tile ' + label}
              onClick={() => one(i)}
              style={{
                width: (w / width) * 100 + '%',
                height: (h / height) * 100 + '%',
                left: (x / width) * 100 + '%',
                top: (y / height) * 100 + '%',
              }}
            >
              {border > 0 && (
                <span
                  className="frame"
                  style={{
                    border:
                      Math.max(
                        1,
                        Math.min(w / (w + 2 * border), h / (h + 2 * border)) * border * scale,
                      ) +
                      'px solid ' +
                      s.color,
                    backgroundImage: 'url("' + source.url + '")',
                    backgroundSize: (width / w) * 100 + '% ' + (height / h) * 100 + '%',
                    backgroundPosition:
                      (width === w ? 0 : (x / (width - w)) * 100) +
                      '% ' +
                      (height === h ? 0 : (y / (height - h)) * 100) +
                      '%',
                  }}
                />
              )}
              {showNumber && <span className="number">{label}</span>}
              {selectable && w * scale > 80 && h * scale > 80 && (
                <span className="quick">
                  <Download />
                </span>
              )}
            </button>
          )
        })}
      {(['x', 'y'] as const).map((axis) => {
        const length = axis === 'x' ? width : height
        const key = axis === 'x' ? 'xCuts' : 'yCuts'
        const cuts = s[key]
        const edges = axis === 'x' ? xs : ys
        return (
          <div
            className={'lines' + (edges.length > (length * scale) / 5 ? ' dense' : '')}
            key={axis}
          >
            {edges.slice(1, -1).map((px) => (
              <i
                className={axis}
                key={px}
                style={{ [axis === 'x' ? 'left' : 'top']: (px / length) * 100 + '%' }}
              />
            ))}
            {s.mode === 'Custom' &&
              cuts.map((v, i) => (
                <Cut
                  key={i}
                  axis={axis}
                  value={v}
                  minimum={(cuts[i - 1] ?? 0) + 1 / length}
                  maximum={(cuts[i + 1] ?? 1) - 1 / length}
                  change={(n) => change({ [key]: cuts.map((c, j) => (i === j ? n : c)) })}
                />
              ))}
          </div>
        )
      })}
    </>
  )
}

export function Preview({
  source,
  grid,
  s,
  change,
  one,
  upload,
}: {
  source?: Source
  grid?: Grid
  s: Settings
  change: (s: Partial<Settings>) => void
  one: (i: number) => void
  upload: () => void
}) {
  const [numbers, setNumbers] = useState(true)
  const [zoom, setZoom] = useState(100)
  const [expanded, setExpanded] = useState(false)
  const [fit, setFit] = useState(0)
  const stage = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const el = stage.current
    if (!el || !source) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setFit(Math.min(width / source.width, height / source.height))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [source])
  useLayoutEffect(() => {
    const el = stage.current
    if (el) {
      el.scrollTop = (el.scrollHeight - el.clientHeight) / 2
      el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
    }
  }, [fit, zoom])
  useEffect(() => {
    if (!expanded) return
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false)
    }
    window.addEventListener('keydown', close)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', close)
      document.body.style.overflow = ''
    }
  }, [expanded])
  const scale = (fit * zoom) / 100
  return (
    <article className={'preview card' + (expanded ? ' expanded' : '')} aria-label="Image preview">
      <div className="row toolbar">
        <div className="file-name">
          <ImageIcon />
          <strong>{source?.file.name ?? 'Image preview'}</strong>
          {source?.sample && <span className="sample">Sample</span>}
        </div>
        <div className="zoom">
          <button aria-label="Zoom out" disabled={zoom <= 25} onClick={() => setZoom(zoom - 25)}>
            <Minus />
          </button>
          <button className="level" title="Reset zoom" onClick={() => setZoom(100)}>
            {zoom}%
          </button>
          <button aria-label="Zoom in" disabled={zoom >= 400} onClick={() => setZoom(zoom + 25)}>
            <Plus />
          </button>
          <span className="divider" />
          <button
            aria-label={expanded ? 'Exit full screen' : 'Full screen'}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
      <div className="stage" ref={stage}>
        {source ? (
          <div
            className="image"
            style={{ width: source.width * scale, height: source.height * scale }}
          >
            <img draggable={false} src={source.url} alt={source.file.name} />
            {grid && <Overlay {...{ s, grid, source, change, numbers, one, scale }} />}
          </div>
        ) : (
          <button className="empty" onClick={upload}>
            <UploadCloud />
            Choose an image
          </button>
        )}
      </div>
      <div className="row preview-bottom">
        {source && (
          <div className="metadata">
            <Scan />
            {source.width} × {source.height} px
            <span className="divider" />
            <File />
            {fileSize(source.file.size)}
          </div>
        )}
        <button
          className="toggle"
          role="switch"
          aria-checked={numbers}
          onClick={() => setNumbers(!numbers)}
        >
          Tile numbers
          <span />
        </button>
      </div>
    </article>
  )
}

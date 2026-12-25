import { useState, useEffect, useRef, useMemo, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  CircleHelp,
  Moon,
  Sun,
  ShieldCheck,
  Upload,
  Download,
  History,
  PanelsTopLeft,
  X,
  Trash2,
  ArrowRight,
  LoaderCircle,
  CheckCircle2,
  CircleAlert,
  UploadCloud,
  Files,
} from 'lucide-react'
import { SettingsPanel } from './SettingsPanel'
import { Preview } from './Preview'
import {
  baseName,
  defaults,
  getLayout,
  posterGrid,
  tileName,
  type Source,
  type Settings,
} from './tiles'
import { processImage, download, getSaved, save } from './jobs'
import type { RepairResult } from './repair.worker'
import './style.css'

type Entry = { name: string; time: number; settings: Settings; count: number; size: string }
type Task = { label: string; total: number; progress: number; preview?: boolean }

function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal">
        <div className="row">
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

function RepairPDF({ close }: { close: () => void }) {
  const [file, setFile] = useState<File>()
  const [result, setResult] = useState<RepairResult>()
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!file) return
    const worker = new Worker(new URL('./repair.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<RepairResult>) => {
      setResult(data)
      worker.terminate()
    }
    worker.onerror = () => {
      setResult({ error: 'PDF repair stopped. Try this file on a desktop browser.' })
      worker.terminate()
    }
    worker.postMessage(file)
    return () => worker.terminate()
  }, [file])
  const busy = !!file && !result
  return (
    <Modal title="Fix PDF page sizes" close={close}>
      <p>
        Choose an earlier ImageSplit PDF. Short pages will match the full sheets, with extra space
        below the artwork. Your tiles keep their original width and height.
      </p>
      <input
        type="file"
        ref={picker}
        hidden
        accept="application/pdf,.pdf"
        onChange={(e) => {
          const next = e.target.files?.[0]
          if (next) {
            setResult(undefined)
            setFile(next)
          }
          e.target.value = ''
        }}
      />
      {file && <strong style={{ overflowWrap: 'anywhere' }}>{file.name}</strong>}
      {busy && (
        <div className="loading">
          <LoaderCircle className="spin" />
          Checking page sizes…
        </div>
      )}
      {result &&
        ('error' in result ? (
          <p role="alert">{result.error}</p>
        ) : (
          <>
            <p role="status">
              {result.changed} of {result.pages} pages corrected. The original PDF is unchanged.
            </p>
            <button
              className="primary"
              onClick={() =>
                download(
                  result.blob,
                  (file?.name.replace(/\.pdf$/i, '') || 'ImageSplit') + '-corrected.pdf',
                )
              }
            >
              <Download />
              Download corrected PDF
            </button>
          </>
        ))}
      {!busy && (
        <button className={file ? 'secondary' : 'primary'} onClick={() => picker.current?.click()}>
          <Upload />
          {file ? 'Choose another PDF' : 'Choose PDF'}
        </button>
      )}
      <p>
        <ShieldCheck size={15} /> Your PDF stays on this device.
      </p>
    </Modal>
  )
}

function Guide({ close }: { close: () => void }) {
  return (
    <Modal title="Help & tips" close={close}>
      <h3>Choose an image</h3>
      <p>
        Upload, drop, or paste an image. Try JPG, PNG, WebP or AVIF. Animated files use the first
        frame. Files stay on this device.
      </p>
      <h3>Set up your tiles</h3>
      <p>
        Grid divides by columns and rows. Use 2.5 columns for two full tiles and a half tile. Size
        uses pixels or print dimensions. In Custom, drag the blue handles or use the arrow keys.
      </p>
      <h3>Download one tile or all of them</h3>
      <p>
        Click a tile for a single image, or download a ZIP. PDF creates one JPEG-based page per
        tile. Use PDF alignment to place narrower tiles on the left, in the center, or on the right.
        Transparent areas become white in JPG and PDF. Borders add pixels outside the image. Preview
        lines and numbers never print.
      </p>
      <h3>Working with large images</h3>
      <p>
        Large baseline JPEGs and non-interlaced PNGs are read in strips at full resolution. The
        suggested grid keeps memory use low. Tiles can be up to 64 MP each. Other formats depend on
        browser memory. Where available, enable direct disk saving in Advanced options for large
        exports.
      </p>
      <p>
        For dense grids, the preview shows cut lines only. History stores file names and settings
        locally, without storing your images.
      </p>
    </Modal>
  )
}

function Records({
  entries,
  clear,
  apply,
  back,
}: {
  entries: Entry[]
  clear: () => void
  apply: (s: Settings) => void
  back: () => void
}) {
  const [confirm, setConfirm] = useState(false)
  return (
    <>
      <div className="heading row">
        <h1>Export history</h1>
        {!!entries.length && (
          <button className="secondary" onClick={() => setConfirm(true)}>
            <Trash2 />
            Clear history
          </button>
        )}
      </div>
      {confirm && (
        <Modal title="Clear export history?" close={() => setConfirm(false)}>
          <p>
            This removes the saved file names and settings from this browser. Downloaded files are
            unaffected.
          </p>
          <div className="row">
            <button onClick={() => setConfirm(false)}>Cancel</button>
            <button
              className="primary"
              onClick={() => {
                clear()
                setConfirm(false)
              }}
            >
              Clear history
            </button>
          </div>
        </Modal>
      )}
      <div className="card history">
        {!entries.length && (
          <div className="empty">
            <History />
            <h2>No exports yet</h2>
            <p>Export an image to save its settings here.</p>
            <button className="primary" onClick={back}>
              Go to workspace
              <ArrowRight />
            </button>
          </div>
        )}
        {entries.map((e) => (
          <div key={e.time} className="record">
            <Files />
            <div>
              <strong>{e.name}</strong>
              <p>
                {new Date(e.time).toLocaleString()} · {e.size} · {e.count} {e.settings.format}{' '}
                {e.count === 1 ? 'tile' : 'tiles'} ·{' '}
                {e.settings.border ? e.settings.thickness + ' px border' : 'No border'}
                {e.settings.format === 'PDF' &&
                  ' · ' + (e.settings.pdfAlignment ?? defaults.pdfAlignment) + ' aligned'}
              </p>
            </div>
            <button className="secondary" onClick={() => apply(e.settings)}>
              Use settings
              <ArrowRight />
            </button>
          </div>
        ))}
      </div>
      <p className="history-note">
        Only the last 20 exports are listed. Settings apply to the current image. Source images are
        never saved.
      </p>
    </>
  )
}

function App() {
  const [dark, setDark] = useState(() => getSaved('dark', false))
  const [history, setHistory] = useState(false)
  const [entries, setEntries] = useState<Entry[]>(() => getSaved('history', []))
  const [repair, setRepair] = useState(
    () => new URLSearchParams(location.search).get('repair') === '1',
  )
  const [help, setHelp] = useState(false)
  const [source, setSource] = useState<Source>()
  const [s, setSettings] = useState<Settings>(defaults)
  const initialGrid = useRef({ cols: defaults.cols, rows: defaults.rows })
  const [stream, setStream] = useState(false)
  const [task, setTask] = useState<Task>()
  const [notice, setNotice] = useState<{ text: string; error: boolean }>()
  const [dragging, setDragging] = useState(false)
  const active = useRef<AbortController | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const notify = (text: string, error = false) => setNotice({ text, error })
  const change = (patch: Partial<Settings>) => setSettings((prev) => ({ ...prev, ...patch }))
  const upload = () => input.current?.click()
  const { grid, error } = useMemo(() => {
    if (!source) return {}
    try {
      return { grid: getLayout(source, s) }
    } catch (e) {
      return { error: (e as Error).message }
    }
  }, [s, source])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    save('dark', dark)
  }, [dark])
  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNotice(undefined), notice.error ? 8000 : 3200)
    return () => clearTimeout(id)
  }, [notice])
  useEffect(
    () => () => {
      if (source) URL.revokeObjectURL(source.url)
    },
    [source],
  )

  function cancel() {
    active.current?.abort()
    active.current = null
    setTask(undefined)
  }

  async function loadImage(file?: File) {
    cancel()
    const controller = (active.current = new AbortController())
    const sample = !file
    setTask({ label: 'Preparing image', total: 0, progress: 0 })
    setHistory(false)
    setNotice(undefined)
    try {
      if (!file) {
        const response = await fetch('./Positano.jpg', { signal: controller.signal })
        if (!response.ok) throw Error('The sample is unavailable. Upload an image to get started.')
        file = new File([await response.blob()], 'Positano.jpg', { type: 'image/jpeg' })
      }
      const { blob, width, height } = await processImage({ file }, controller.signal, (progress) =>
        setTask((prev) => prev && { ...prev, progress, total: 100, preview: true }),
      )
      if (!controller.signal.aborted && blob) {
        const old = initialGrid.current
        const nextGrid = posterGrid({ width, height })
        initialGrid.current = nextGrid
        setSettings((current) => {
          if (current.mode !== 'Grid' || current.cols !== old.cols || current.rows !== old.rows)
            return current
          return { ...current, ...nextGrid }
        })
        setSource({ url: URL.createObjectURL(blob), file, width, height, sample })
      }
    } catch (e) {
      if (!controller.signal.aborted) notify((e as Error).message, true)
    } finally {
      if (active.current === controller) {
        setTask(undefined)
        active.current = null
      }
    }
  }

  useEffect(() => {
    void loadImage()
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      if (!active.current) setDragging(true)
    }
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false)
    }
    const drop = (e: DragEvent) => {
      e.preventDefault()
      setDragging(false)
      const file = e.dataTransfer?.files[0]
      if (file && !active.current) void loadImage(file)
    }
    const paste = (e: ClipboardEvent) => {
      const file = e.clipboardData?.files[0]
      if (file && !active.current) void loadImage(file)
    }
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    window.addEventListener('paste', paste)
    return () => {
      cancel()
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
      window.removeEventListener('paste', paste)
    }
  }, [])

  function updateHistory(next: Entry[]) {
    setEntries(next)
    save('history', next)
  }
  async function run(single?: number) {
    if (!source || !grid || active.current) return
    const { file, width, height } = source
    const controller = (active.current = new AbortController())
    const { signal } = controller
    const base = baseName(file, s)
    const name =
      single === undefined
        ? base + (s.format === 'PDF' ? '.pdf' : '.zip')
        : tileName(base, single, grid.count, s.format)
    const total = single === undefined ? grid.count : 1
    setNotice(undefined)
    setTask({ label: 'Exporting ' + (total === 1 ? 'tile' : 'tiles'), total, progress: 0 })
    try {
      let output: WritableStream<Uint8Array> | undefined
      let saved: Promise<void> | undefined
      if (single === undefined && stream && window.showSaveFilePicker) {
        const handle = await window.showSaveFilePicker({ suggestedName: name })
        const fileStream = await handle.createWritable()
        const pipe = new TransformStream<Uint8Array>()
        output = pipe.writable
        saved = pipe.readable.pipeTo(fileStream, { signal })
        saved.catch(() => {})
      }
      signal.throwIfAborted()
      const { blob } = await processImage(
        { file, settings: s, single, output },
        signal,
        (progress) => setTask((prev) => prev && { ...prev, progress }),
      )
      await saved
      signal.throwIfAborted()
      if (blob) download(blob, name)
      const entry = {
        settings: s,
        name,
        time: Date.now(),
        count: total,
        size: width + ' × ' + height + ' px',
      }
      updateHistory([entry, ...entries].slice(0, 20))
      notify(saved ? 'File saved' : 'Download started')
    } catch (e) {
      if (!signal.aborted && (e as Error).name !== 'AbortError') notify((e as Error).message, true)
      controller.abort()
    } finally {
      if (active.current === controller) {
        setTask(undefined)
        active.current = null
      }
    }
  }

  return (
    <>
      <header>
        <div className="container row">
          <button className="brand" onClick={() => setHistory(false)}>
            <img src="./mark.svg" width="36" height="36" alt="" />
            ImageSplit
          </button>
          <nav>
            <button aria-current={!history ? 'page' : undefined} onClick={() => setHistory(false)}>
              <PanelsTopLeft />
              Workspace
            </button>
            <button aria-current={history ? 'page' : undefined} onClick={() => setHistory(true)}>
              <History />
              History
            </button>
          </nav>
          <div className="tools">
            <button aria-label="Help & tips" onClick={() => setHelp(true)}>
              <CircleHelp />
              <span>Help & tips</span>
            </button>
            <span className="divider" />
            <button aria-label={dark ? 'Light theme' : 'Dark theme'} onClick={() => setDark(!dark)}>
              {dark ? <Sun /> : <Moon />}
            </button>
          </div>
        </div>
      </header>
      <main className="container">
        {history ? (
          <Records
            entries={entries}
            clear={() => updateHistory([])}
            back={() => setHistory(false)}
            apply={(settings) => {
              setSettings({ ...defaults, ...settings })
              setHistory(false)
              notify('Settings applied to the current image')
            }}
          />
        ) : (
          <>
            <div className="heading row">
              <h1>Image splitter</h1>
              <div className="upload">
                <span>
                  <ShieldCheck />
                  Files stay on your device
                </span>
                <button className="primary" onClick={upload}>
                  <Upload />
                  Upload image
                </button>
              </div>
            </div>
            <div className="workspace">
              <Preview
                key={source?.url}
                {...{ source, grid, s, change, upload }}
                one={(i) => run(i)}
              />
              <SettingsPanel
                onRepair={() => setRepair(true)}
                {...{ s, change, grid, error, stream, setStream, source }}
                busy={!!task}
                onDownload={() => run()}
              />
            </div>
          </>
        )}
        <footer>Developed by Revanth Reddy Abbati</footer>
      </main>
      <input
        type="file"
        ref={input}
        hidden
        accept="image/*"
        aria-label="Select image"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void loadImage(file)
          e.target.value = ''
        }}
      />
      {repair && !task && (
        <RepairPDF
          close={() => {
            setRepair(false)
            const url = new URL(location.href)
            url.searchParams.delete('repair')
            if (location.search !== url.search) window.history.replaceState(null, '', url)
          }}
        />
      )}
      {help && <Guide close={() => setHelp(false)} />}
      {dragging && (
        <div className="drop">
          <UploadCloud />
          Drop an image to open
        </div>
      )}
      {task && (
        <Modal title={task.label} close={cancel}>
          <div className="loading">
            <LoaderCircle className="spin" />
            {task.preview
              ? task.progress + '% of preview ready'
              : task.total
                ? task.progress + ' of ' + task.total + ' complete'
                : 'Creating preview…'}
          </div>
          {!!task.total && <progress value={task.progress} max={task.total} />}
          <button className="secondary" onClick={cancel}>
            Cancel
          </button>
        </Modal>
      )}
      {notice && (
        <div role={notice.error ? 'alert' : 'status'} className="toast">
          {notice.error ? <CircleAlert /> : <CheckCircle2 />}
          {notice.text}
          <button aria-label="Dismiss" onClick={() => setNotice(undefined)}>
            <X />
          </button>
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)

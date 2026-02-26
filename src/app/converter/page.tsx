'use client'

import { useAuth } from '@/lib/auth-context'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useRef } from 'react'

type ConvertedRow = {
  takt: number
  zona: string
  actividad: string
  color: string
}

type MappingConfig = {
  taktCol: string
  zonaCol: string
  actividadCol: string
  colorCol: string
}

const ACTIVITY_COLORS = [
  '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEAA7',
  '#DDA0DD', '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E9',
  '#F0B27A', '#82E0AA', '#F1948A', '#85929E', '#73C6B6',
  '#E59866', '#AED6F1', '#D2B4DE', '#A3E4D7', '#FAD7A0',
]

export default function ConverterPage() {
  const { user, loading, signOut } = useAuth()
  const router = useRouter()
  const [rawData, setRawData] = useState<Record<string, any>[]>([])
  const [columns, setColumns] = useState<string[]>([])
  const [mapping, setMapping] = useState<MappingConfig>({ taktCol: '', zonaCol: '', actividadCol: '', colorCol: '' })
  const [converted, setConverted] = useState<ConvertedRow[]>([])
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')
  const [step, setStep] = useState<'upload' | 'map' | 'preview' | 'done'>('upload')
  const [dragOver, setDragOver] = useState(false)
  const [matrixMode, setMatrixMode] = useState(false)
  const [matrixZoneCol, setMatrixZoneCol] = useState('')
  const [matrixTaktCols, setMatrixTaktCols] = useState<string[]>([])
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!loading && !user) router.replace('/auth')
  }, [user, loading, router])

  // Load SheetJS
  useEffect(() => {
    if (!(window as any).XLSX) {
      const s = document.createElement('script')
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
      document.head.appendChild(s)
    }
  }, [])

  const handleUpload = async (file: File) => {
    if (!file) return
    setError('')
    setFileName(file.name)

    try {
      const XLSX = (window as any).XLSX
      if (!XLSX) {
        setError('Cargando librería, intenta de nuevo...')
        return
      }
      const ab = await file.arrayBuffer()
      const wb = XLSX.read(ab)
      const sheet = wb.Sheets[wb.SheetNames[0]]
      const json: Record<string, any>[] = XLSX.utils.sheet_to_json(sheet)

      if (json.length === 0) {
        setError('El archivo está vacío')
        return
      }

      setRawData(json)
      setColumns(Object.keys(json[0]))
      setStep('map')

      // Auto-detect columns
      const keys = Object.keys(json[0])
      const findCol = (candidates: string[]) => keys.find(k =>
        candidates.some(c => k.toLowerCase().includes(c))
      ) || ''

      setMapping({
        taktCol: findCol(['takt', 'semana', 'week', 'periodo', 'phase']),
        zonaCol: findCol(['zona', 'zone', 'area', 'sector']),
        actividadCol: findCol(['activ', 'task', 'tarea', 'trabajo', 'activity']),
        colorCol: findCol(['color', 'colour', 'hex']),
      })

      // Detect matrix format: columns like "Takt 1", "Takt 2", "Semana 1", etc.
      const taktLikeCols = keys.filter(k =>
        /^(takt|semana|week|periodo|phase)\s*\d+$/i.test(k.trim())
      )
      if (taktLikeCols.length >= 2) {
        setMatrixMode(true)
        setMatrixTaktCols(taktLikeCols)
        const nonTaktCols = keys.filter(k => !taktLikeCols.includes(k))
        const zoneGuess = nonTaktCols.find(k =>
          ['zona', 'zone', 'area', 'sector', 'nombre', 'name'].some(c => k.toLowerCase().includes(c))
        )
        setMatrixZoneCol(zoneGuess || nonTaktCols[0] || '')
      } else {
        setMatrixMode(false)
      }
    } catch (err: any) {
      setError('Error al leer: ' + err.message)
    }
  }

  const doConvert = () => {
    setError('')

    if (matrixMode) {
      // Matrix conversion: zones as rows, takt periods as columns
      const result: ConvertedRow[] = []
      const activityColors = new Map<string, string>()
      let colorIdx = 0

      rawData.forEach(row => {
        const zona = String(row[matrixZoneCol] || '').trim()
        if (!zona) return

        matrixTaktCols.forEach(col => {
          const actName = String(row[col] || '').trim()
          if (!actName) return

          const taktNum = parseInt(col.replace(/\D/g, ''))
          if (isNaN(taktNum)) return

          if (!activityColors.has(actName)) {
            activityColors.set(actName, ACTIVITY_COLORS[colorIdx % ACTIVITY_COLORS.length])
            colorIdx++
          }

          result.push({
            takt: taktNum,
            zona,
            actividad: actName,
            color: activityColors.get(actName)!,
          })
        })
      })

      if (result.length === 0) {
        setError('No se generaron registros. Verifica el mapeo.')
        return
      }

      setConverted(result)
      setStep('done')
      return
    }

    // Tabular conversion
    if (!mapping.taktCol || !mapping.zonaCol || !mapping.actividadCol) {
      setError('Mapea al menos las columnas Takt, Zona y Actividad')
      return
    }

    const activityColors = new Map<string, string>()
    let colorIdx = 0

    const result: ConvertedRow[] = rawData
      .map(row => {
        const actName = String(row[mapping.actividadCol] || '').trim()
        if (!activityColors.has(actName) && actName) {
          activityColors.set(actName, ACTIVITY_COLORS[colorIdx % ACTIVITY_COLORS.length])
          colorIdx++
        }

        return {
          takt: Number(row[mapping.taktCol]),
          zona: String(row[mapping.zonaCol] || '').trim(),
          actividad: actName,
          color: mapping.colorCol && row[mapping.colorCol]
            ? String(row[mapping.colorCol]).trim()
            : activityColors.get(actName) || '#888888',
        }
      })
      .filter(r => !isNaN(r.takt) && r.zona && r.actividad)

    if (result.length === 0) {
      setError('No se generaron registros válidos. Verifica el mapeo.')
      return
    }

    setConverted(result)
    setStep('done')
  }

  const downloadConverted = () => {
    const XLSX = (window as any).XLSX
    if (!XLSX) return

    const ws = XLSX.utils.json_to_sheet(converted.map(r => ({
      Takt: r.takt,
      Zona: r.zona,
      Actividad: r.actividad,
      Color: r.color,
    })))
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'TaktData')
    XLSX.writeFile(wb, `takt-data-${Date.now()}.xlsx`)
  }

  const downloadCsv = () => {
    const header = 'Takt,Zona,Actividad,Color'
    const rows = converted.map(r => `${r.takt},"${r.zona}","${r.actividad}","${r.color}"`)
    const csv = [header, ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `takt-data-${Date.now()}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const copyJson = () => {
    navigator.clipboard.writeText(JSON.stringify(converted, null, 2))
  }

  if (loading) return null

  return (
    <div className="min-h-screen">
      {/* Navbar */}
      <nav className="border-b border-gray-800 bg-[var(--surface)]">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-8">
            <h1 className="text-xl font-black tracking-tight">
              <span className="text-[var(--accent)]">▸</span> TAKT SIM
            </h1>
            <div className="flex gap-1">
              <button
                onClick={() => router.push('/dashboard')}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-gray-400 hover:text-white transition"
              >
                Proyectos
              </button>
              <button className="rounded-lg px-3 py-1.5 text-sm font-medium text-white bg-[var(--surface-2)]">
                Conversor Excel
              </button>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm text-gray-500">{user?.email}</span>
            <button
              onClick={signOut}
              className="rounded-lg border border-gray-700 px-3 py-1.5 text-xs font-medium text-gray-400 hover:text-white transition"
            >
              Salir
            </button>
          </div>
        </div>
      </nav>

      <div className="mx-auto max-w-4xl px-6 py-8">
        <div className="mb-8">
          <h2 className="text-2xl font-bold">Conversor de Takt Plan</h2>
          <p className="mt-1 text-sm text-gray-500">
            Convierte tu Excel de Takt Plan existente al formato tabular que necesita la simulación
          </p>
        </div>

        {/* Progress */}
        <div className="mb-8 flex gap-2">
          {['upload', 'map', 'done'].map((s, i) => (
            <div key={s} className="flex items-center gap-2">
              <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                s === step || (step === 'preview' && s === 'map')
                  ? 'bg-[var(--accent)] text-black'
                  : ['upload', 'map', 'done'].indexOf(step === 'preview' ? 'map' : step) > i
                  ? 'bg-green-800 text-green-300'
                  : 'bg-gray-800 text-gray-500'
              }`}>{i + 1}</div>
              <span className="text-sm text-gray-400">
                {['Subir Excel', 'Mapear Columnas', 'Resultado'][i]}
              </span>
              {i < 2 && <div className="w-8 h-px bg-gray-700" />}
            </div>
          ))}
        </div>

        {/* STEP: Upload */}
        {step === 'upload' && (
          <div
            className={`rounded-2xl border-2 border-dashed p-12 text-center cursor-pointer transition ${
              dragOver ? 'border-[var(--accent)] bg-[var(--accent)]/5' : 'border-gray-700'
            }`}
            onClick={() => fileRef.current?.click()}
            onDragOver={e => { e.preventDefault(); setDragOver(true) }}
            onDragLeave={() => setDragOver(false)}
            onDrop={e => { e.preventDefault(); setDragOver(false); handleUpload(e.dataTransfer.files[0]) }}
          >
            <div className="text-5xl mb-4">📊</div>
            <h3 className="text-lg font-semibold mb-2">Arrastra tu Excel de Takt Plan aquí</h3>
            <p className="text-sm text-gray-500 mb-4">
              Soporta formato tabular (una fila por actividad) y formato matricial (zonas × periodos)
            </p>
            <p className="text-xs text-gray-600">XLSX, XLS, CSV</p>
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={e => handleUpload(e.target.files![0])} />
          </div>
        )}

        {/* STEP: Map */}
        {step === 'map' && (
          <div className="rounded-xl border border-gray-800 bg-[var(--surface)] p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold">Mapeo de Columnas — {fileName}</h3>
              <span className="text-xs text-gray-500">{rawData.length} filas × {columns.length} columnas</span>
            </div>

            {/* Auto-detect matrix mode */}
            {matrixMode && (
              <div className="mb-4 rounded-lg bg-blue-500/10 border border-blue-500/30 p-3">
                <div className="text-sm font-medium text-blue-400 mb-1">📋 Formato matricial detectado</div>
                <p className="text-xs text-gray-400">
                  Se detectaron columnas tipo periodo ({matrixTaktCols.slice(0, 3).join(', ')}...).
                  El conversor transformará la matriz a formato tabular.
                </p>
              </div>
            )}

            {matrixMode ? (
              <div className="grid gap-4 mb-6">
                <div>
                  <label className="block mb-1.5 text-xs font-medium uppercase tracking-wider text-gray-500">
                    Columna de Zona / Nombre
                  </label>
                  <select
                    value={matrixZoneCol}
                    onChange={e => setMatrixZoneCol(e.target.value)}
                    className="w-full rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-sm text-white"
                  >
                    <option value="">— Seleccionar —</option>
                    {columns.filter(c => !matrixTaktCols.includes(c)).map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block mb-1.5 text-xs font-medium uppercase tracking-wider text-gray-500">
                    Columnas de Takt/Periodo ({matrixTaktCols.length} detectadas)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {matrixTaktCols.map(c => (
                      <span key={c} className="rounded bg-[var(--accent)]/20 px-2 py-1 text-xs text-[var(--accent)]">{c}</span>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 mb-6">
                {[
                  { key: 'taktCol' as const, label: 'Takt / Periodo *', desc: 'Número de takt o semana' },
                  { key: 'zonaCol' as const, label: 'Zona *', desc: 'Nombre de la zona' },
                  { key: 'actividadCol' as const, label: 'Actividad *', desc: 'Nombre de la actividad' },
                  { key: 'colorCol' as const, label: 'Color (opcional)', desc: 'Hex color, ej: #FF6B6B' },
                ].map(({ key, label, desc }) => (
                  <div key={key}>
                    <label className="block mb-1.5 text-xs font-medium uppercase tracking-wider text-gray-500">
                      {label}
                    </label>
                    <select
                      value={mapping[key]}
                      onChange={e => setMapping(prev => ({ ...prev, [key]: e.target.value }))}
                      className="w-full rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-sm text-white"
                    >
                      <option value="">— Seleccionar —</option>
                      {columns.map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <p className="mt-1 text-xs text-gray-600">{desc}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Preview first rows */}
            <div className="mb-4">
              <span className="block mb-2 text-xs font-bold uppercase tracking-wider text-gray-500">Vista previa (primeras 5 filas)</span>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-gray-400 border-b border-gray-800">
                      {columns.map(c => <th key={c} className="p-2 text-left">{c}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {rawData.slice(0, 5).map((row, i) => (
                      <tr key={i} className="border-b border-gray-800/50">
                        {columns.map(c => (
                          <td key={c} className="p-2 text-gray-300">{String(row[c] ?? '')}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {error && (
              <div className="mb-4 rounded-lg bg-red-500/10 p-3 text-sm text-red-400">⚠ {error}</div>
            )}

            <div className="flex gap-3">
              <button
                onClick={() => { setStep('upload'); setRawData([]); setColumns([]) }}
                className="rounded-lg border border-gray-700 px-4 py-2 text-sm text-gray-400"
              >
                ← Volver
              </button>
              <button
                onClick={doConvert}
                className="rounded-lg bg-[var(--accent)] px-6 py-2 text-sm font-bold text-black"
              >
                Convertir →
              </button>
            </div>
          </div>
        )}

        {/* STEP: Result */}
        {step === 'done' && (
          <div className="rounded-xl border border-gray-800 bg-[var(--surface)] p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-green-400">✓ Conversión exitosa</h3>
              <span className="text-xs text-gray-500">{converted.length} registros generados</span>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-3 gap-3 mb-6">
              <div className="rounded-lg bg-gray-900 p-3">
                <div className="text-2xl font-bold text-[var(--accent)]">
                  {Math.max(...converted.map(r => r.takt))}
                </div>
                <div className="text-xs text-gray-500">Takts</div>
              </div>
              <div className="rounded-lg bg-gray-900 p-3">
                <div className="text-2xl font-bold text-[var(--accent)]">
                  {new Set(converted.map(r => r.zona)).size}
                </div>
                <div className="text-xs text-gray-500">Zonas</div>
              </div>
              <div className="rounded-lg bg-gray-900 p-3">
                <div className="text-2xl font-bold text-[var(--accent)]">
                  {new Set(converted.map(r => r.actividad)).size}
                </div>
                <div className="text-xs text-gray-500">Actividades</div>
              </div>
            </div>

            {/* Preview table */}
            <div className="mb-6 max-h-80 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-[var(--surface)]">
                  <tr className="text-[var(--accent)] border-b border-gray-800">
                    <th className="p-2 text-left">Takt</th>
                    <th className="p-2 text-left">Zona</th>
                    <th className="p-2 text-left">Actividad</th>
                    <th className="p-2 text-left">Color</th>
                  </tr>
                </thead>
                <tbody>
                  {converted.map((r, i) => (
                    <tr key={i} className="border-b border-gray-800/30">
                      <td className="p-2">{r.takt}</td>
                      <td className="p-2">{r.zona}</td>
                      <td className="p-2">{r.actividad}</td>
                      <td className="p-2">
                        <div className="flex items-center gap-2">
                          <span className="w-3 h-3 rounded" style={{ background: r.color }} />
                          <span className="text-gray-500">{r.color}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Download actions */}
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => { setStep('upload'); setConverted([]); setRawData([]) }}
                className="rounded-lg border border-gray-700 px-4 py-2 text-sm text-gray-400"
              >
                ← Nueva Conversión
              </button>
              <button onClick={downloadConverted} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-bold text-black">
                📥 Descargar XLSX
              </button>
              <button onClick={downloadCsv} className="rounded-lg border border-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent)]">
                📥 Descargar CSV
              </button>
              <button onClick={copyJson} className="rounded-lg border border-gray-700 px-4 py-2 text-sm text-gray-400">
                📋 Copiar JSON
              </button>
            </div>
          </div>
        )}

        {/* Help section */}
        <div className="mt-8 rounded-xl border border-gray-800 bg-[var(--surface)] p-6">
          <h3 className="font-semibold mb-3">Formatos soportados</h3>
          <div className="grid sm:grid-cols-2 gap-6">
            <div>
              <h4 className="text-sm font-medium text-[var(--accent)] mb-2">Formato Tabular (directo)</h4>
              <p className="text-xs text-gray-500 mb-2">Una fila por actividad-zona-takt:</p>
              <div className="rounded-lg bg-gray-900 p-3 text-xs font-mono text-gray-400">
                Takt | Zona | Actividad | Color<br />
                1 &nbsp;&nbsp;&nbsp;| Z1 &nbsp; | Cimentación | #FF6B6B<br />
                1 &nbsp;&nbsp;&nbsp;| Z2 &nbsp; | Excavación &nbsp;| #4ECDC4<br />
                2 &nbsp;&nbsp;&nbsp;| Z1 &nbsp; | Estructura &nbsp;| #45B7D1
              </div>
            </div>
            <div>
              <h4 className="text-sm font-medium text-[var(--accent)] mb-2">Formato Matricial (convertible)</h4>
              <p className="text-xs text-gray-500 mb-2">Zonas como filas, periodos como columnas:</p>
              <div className="rounded-lg bg-gray-900 p-3 text-xs font-mono text-gray-400">
                Zona | Takt 1 &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;| Takt 2 &nbsp;&nbsp;&nbsp;&nbsp;| Takt 3<br />
                Z1 &nbsp; | Cimentación | Estructura | Acabados<br />
                Z2 &nbsp; | Excavación &nbsp;| Cimentación| Estructura
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import type { Project, Zone, TaktEntry, Activity } from '@/lib/supabase'

// ─── CONSTANTS & HELPERS ─────────────────────────────────────
const STEPS = ['upload', 'zones', 'data', 'simulate'] as const
const STEP_LABELS = ['Plano', 'Zonas', 'Takt Data', 'Simulación']

function hexToRgba(hex: string, alpha = 0.45) {
  const r = parseInt(hex.slice(1, 3), 16) || 0
  const g = parseInt(hex.slice(3, 5), 16) || 0
  const b = parseInt(hex.slice(5, 7), 16) || 0
  return `rgba(${r},${g},${b},${alpha})`
}

function pointInPolygon(point: { x: number; y: number }, polygon: { x: number; y: number }[]) {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x, yi = polygon[i].y
    const xj = polygon[j].x, yj = polygon[j].y
    const intersect = yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

type Props = {
  project: Project
  onSave: (updates: Partial<Project>) => Promise<void>
  saving: boolean
  lastSaved: Date | null
  onBack: () => void
}

export default function TaktSimulator({ project, onSave, saving, lastSaved, onBack }: Props) {
  const [step, setStep] = useState(0)
  const [planImage, setPlanImage] = useState<string | null>(project.plan_image)
  const [zones, setZones] = useState<Zone[]>(project.zones || [])
  const [taktData, setTaktData] = useState<TaktEntry[]>(project.takt_data || [])
  const [activities, setActivities] = useState<Activity[]>(project.activities || [])
  const [currentTakt, setCurrentTakt] = useState(1)
  const [maxTakt, setMaxTakt] = useState(project.max_takt || 1)
  const [playing, setPlaying] = useState(false)
  const [playSpeed, setPlaySpeed] = useState(1500)
  const [drawingPoints, setDrawingPoints] = useState<{ x: number; y: number }[]>([])
  const [editingZoneName, setEditingZoneName] = useState('')
  const [selectedZone, setSelectedZone] = useState<number | null>(null)
  const [canvasSize, setCanvasSize] = useState({ w: 900, h: 600 })
  const [hoverZone, setHoverZone] = useState<number | null>(null)
  const [showGrid, setShowGrid] = useState(false)
  const [zoomLevel, setZoomLevel] = useState(1)
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 })
  const [isPanning, setIsPanning] = useState(false)
  const [panStart, setPanStart] = useState({ x: 0, y: 0 })
  const [excelError, setExcelError] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const [hasUnsaved, setHasUnsaved] = useState(false)
  const [projectName, setProjectName] = useState(project.name)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const excelInputRef = useRef<HTMLInputElement>(null)
  const playRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // Determine initial step based on existing data
  useEffect(() => {
    if (taktData.length > 0 && zones.length > 0 && planImage) {
      setStep(3)
    } else if (zones.length > 0 && planImage) {
      setStep(2)
    } else if (planImage) {
      setStep(1)
    }
  }, [])

  // Mark unsaved on changes
  useEffect(() => {
    setHasUnsaved(true)
  }, [zones, taktData, activities, maxTakt, planImage, projectName])

  // Auto-save debounce
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const triggerAutoSave = useCallback(() => {
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current)
    saveTimeoutRef.current = setTimeout(() => {
      onSave({
        zones,
        takt_data: taktData,
        activities,
        max_takt: maxTakt,
        plan_image: planImage,
        name: projectName,
      } as Partial<Project>).then(() => setHasUnsaved(false))
    }, 3000)
  }, [zones, taktData, activities, maxTakt, planImage, projectName, onSave])

  useEffect(() => {
    if (hasUnsaved) triggerAutoSave()
    return () => { if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current) }
  }, [hasUnsaved, triggerAutoSave])

  // ─── PDF/IMAGE UPLOAD ────────────────────────────────────────
  const handlePlanUpload = async (file: File) => {
    if (!file) return

    if (file.type === 'application/pdf') {
      const pdfjsLib = (window as any).pdfjsLib
      if (!pdfjsLib) {
        alert('Cargando PDF.js, intenta de nuevo en un momento...')
        return
      }
      const arrayBuffer = await file.arrayBuffer()
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
      const page = await pdf.getPage(1)
      const viewport = page.getViewport({ scale: 2 })
      const canvas = document.createElement('canvas')
      canvas.width = viewport.width
      canvas.height = viewport.height
      const ctx = canvas.getContext('2d')!
      await page.render({ canvasContext: ctx, viewport }).promise
      const dataUrl = canvas.toDataURL('image/png')
      setPlanImage(dataUrl)
      fitCanvas(viewport.width, viewport.height)
    } else {
      const reader = new FileReader()
      reader.onload = (e) => {
        const img = new Image()
        img.onload = () => {
          setPlanImage(e.target!.result as string)
          fitCanvas(img.naturalWidth, img.naturalHeight)
        }
        img.src = e.target!.result as string
      }
      reader.readAsDataURL(file)
    }
  }

  const fitCanvas = (natW: number, natH: number) => {
    const maxW = Math.min(window.innerWidth - 380, 1200)
    const maxH = window.innerHeight - 220
    const scale = Math.min(maxW / natW, maxH / natH, 1)
    setCanvasSize({ w: Math.round(natW * scale), h: Math.round(natH * scale) })
  }

  // ─── EXCEL PARSING ─────────────────────────────────────────
  const handleExcelUpload = async (file: File) => {
    if (!file) return
    setExcelError('')
    try {
      const XLSX = (window as any).XLSX
      if (!XLSX) {
        setExcelError('Cargando SheetJS...')
        return
      }
      const arrayBuffer = await file.arrayBuffer()
      const workbook = XLSX.read(arrayBuffer)
      const sheet = workbook.Sheets[workbook.SheetNames[0]]
      const json: Record<string, any>[] = XLSX.utils.sheet_to_json(sheet)

      if (json.length === 0) {
        setExcelError('El archivo está vacío')
        return
      }

      const keys = Object.keys(json[0])
      const findCol = (candidates: string[]) => keys.find(k =>
        candidates.some(c => k.toLowerCase().includes(c))
      )

      const taktCol = findCol(['takt', 'semana', 'week', 'periodo', 'phase'])
      const zonaCol = findCol(['zona', 'zone', 'area', 'sector'])
      const actCol = findCol(['activ', 'task', 'tarea', 'trabajo', 'activity'])
      const colorCol = findCol(['color', 'colour', 'hex'])

      if (!taktCol || !zonaCol || !actCol) {
        setExcelError(`Columnas requeridas: Takt/Semana, Zona, Actividad. Encontradas: ${keys.join(', ')}`)
        return
      }

      const parsed: TaktEntry[] = json.map(row => ({
        takt: Number(row[taktCol]),
        zona: String(row[zonaCol]).trim(),
        actividad: String(row[actCol]).trim(),
        color: colorCol ? String(row[colorCol]).trim() : '#888888',
      })).filter(r => !isNaN(r.takt))

      const maxT = Math.max(...parsed.map(r => r.takt))
      const uniqueActivities: Activity[] = [...new Map(parsed.map(r => [r.actividad, r.color])).entries()]
        .map(([name, color]) => ({ name, color }))

      setTaktData(parsed)
      setMaxTakt(maxT)
      setCurrentTakt(1)
      setActivities(uniqueActivities)

      const zoneNames = new Set(zones.map(z => z.name))
      const dataZones = new Set(parsed.map(r => r.zona))
      const unmatched = [...dataZones].filter(z => !zoneNames.has(z))
      if (unmatched.length > 0 && zones.length > 0) {
        setExcelError(`Zonas en Excel sin polígono: ${unmatched.join(', ')}`)
      }
    } catch (err: any) {
      setExcelError('Error al leer el archivo: ' + err.message)
    }
  }

  // ─── CANVAS DRAWING ────────────────────────────────────────
  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')!
    const w = canvas.width
    const h = canvas.height
    ctx.clearRect(0, 0, w, h)

    ctx.save()
    ctx.translate(panOffset.x, panOffset.y)
    ctx.scale(zoomLevel, zoomLevel)

    // Draw plan image
    if (planImage) {
      const img = new Image()
      img.src = planImage
      ctx.drawImage(img, 0, 0, canvasSize.w, canvasSize.h)
    } else {
      ctx.fillStyle = '#1a1a2e'
      ctx.fillRect(0, 0, canvasSize.w, canvasSize.h)
      ctx.fillStyle = '#444'
      ctx.font = '18px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('Sube un plano PDF o imagen', canvasSize.w / 2, canvasSize.h / 2)
    }

    // Grid
    if (showGrid) {
      ctx.strokeStyle = 'rgba(255,255,255,0.08)'
      ctx.lineWidth = 0.5
      for (let x = 0; x < canvasSize.w; x += 50) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvasSize.h); ctx.stroke()
      }
      for (let y = 0; y < canvasSize.h; y += 50) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvasSize.w, y); ctx.stroke()
      }
    }

    // Draw zones
    zones.forEach((zone, i) => {
      if (zone.points.length < 2) return

      let fillColor = 'rgba(100,100,255,0.15)'
      let strokeColor = 'rgba(100,100,255,0.6)'

      if (step === 3) {
        const entry = taktData.find(d => d.takt === currentTakt && d.zona === zone.name)
        if (entry) {
          fillColor = hexToRgba(entry.color, 0.5)
          strokeColor = entry.color
        } else {
          fillColor = 'rgba(60,60,60,0.2)'
          strokeColor = 'rgba(100,100,100,0.3)'
        }
      } else if (selectedZone === i) {
        fillColor = 'rgba(255,200,50,0.25)'
        strokeColor = 'rgba(255,200,50,0.8)'
      } else if (hoverZone === i) {
        fillColor = 'rgba(100,200,255,0.25)'
        strokeColor = 'rgba(100,200,255,0.8)'
      }

      ctx.beginPath()
      ctx.moveTo(zone.points[0].x, zone.points[0].y)
      zone.points.forEach((p, j) => { if (j > 0) ctx.lineTo(p.x, p.y) })
      ctx.closePath()
      ctx.fillStyle = fillColor
      ctx.fill()
      ctx.strokeStyle = strokeColor
      ctx.lineWidth = selectedZone === i ? 3 : 2
      ctx.stroke()

      // Zone label
      const cx = zone.points.reduce((s, p) => s + p.x, 0) / zone.points.length
      const cy = zone.points.reduce((s, p) => s + p.y, 0) / zone.points.length
      ctx.font = 'bold 13px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'

      const metrics = ctx.measureText(zone.name)
      const pad = 5
      ctx.fillStyle = 'rgba(0,0,0,0.65)'
      ctx.fillRect(cx - metrics.width / 2 - pad, cy - 9 - pad, metrics.width + pad * 2, 18 + pad * 2)
      ctx.fillStyle = '#fff'
      ctx.fillText(zone.name, cx, cy)

      // Show activity name in simulation
      if (step === 3) {
        const entry = taktData.find(d => d.takt === currentTakt && d.zona === zone.name)
        if (entry) {
          ctx.font = '11px sans-serif'
          ctx.fillStyle = 'rgba(0,0,0,0.55)'
          const am = ctx.measureText(entry.actividad)
          ctx.fillRect(cx - am.width / 2 - 3, cy + 10, am.width + 6, 16)
          ctx.fillStyle = '#fff'
          ctx.fillText(entry.actividad, cx, cy + 18)
        }
      }

      // Vertices in edit mode
      if (step === 1) {
        zone.points.forEach(p => {
          ctx.beginPath()
          ctx.arc(p.x, p.y, 4, 0, Math.PI * 2)
          ctx.fillStyle = selectedZone === i ? '#FFD700' : '#6ef'
          ctx.fill()
          ctx.strokeStyle = '#000'
          ctx.lineWidth = 1
          ctx.stroke()
        })
      }
    })

    // Drawing points
    if (drawingPoints.length > 0 && step === 1) {
      ctx.beginPath()
      ctx.moveTo(drawingPoints[0].x, drawingPoints[0].y)
      drawingPoints.forEach((p, i) => { if (i > 0) ctx.lineTo(p.x, p.y) })
      ctx.strokeStyle = '#00ff88'
      ctx.lineWidth = 2
      ctx.setLineDash([6, 4])
      ctx.stroke()
      ctx.setLineDash([])

      drawingPoints.forEach(p => {
        ctx.beginPath()
        ctx.arc(p.x, p.y, 5, 0, Math.PI * 2)
        ctx.fillStyle = '#00ff88'
        ctx.fill()
      })
    }

    ctx.restore()
  }, [planImage, zones, drawingPoints, step, currentTakt, taktData, selectedZone, hoverZone, showGrid, canvasSize, zoomLevel, panOffset])

  useEffect(() => {
    const frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [draw])

  // ─── CANVAS INTERACTIONS ───────────────────────────────────
  const getCanvasPos = (e: React.MouseEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect()
    return {
      x: (e.clientX - rect.left - panOffset.x) / zoomLevel,
      y: (e.clientY - rect.top - panOffset.y) / zoomLevel,
    }
  }

  const handleCanvasClick = (e: React.MouseEvent) => {
    if (step !== 1 || isPanning) return
    const pos = getCanvasPos(e)
    setDrawingPoints(prev => [...prev, pos])
  }

  const handleCanvasRightClick = (e: React.MouseEvent) => {
    e.preventDefault()
    if (step !== 1) return
    if (drawingPoints.length >= 3) {
      const name = editingZoneName.trim() || `Z${zones.length + 1}`
      setZones(prev => [...prev, { name, points: [...drawingPoints] }])
      setDrawingPoints([])
      setEditingZoneName('')
    }
  }

  const handleCanvasMouseMove = (e: React.MouseEvent) => {
    if (isPanning) {
      setPanOffset({
        x: e.clientX - panStart.x,
        y: e.clientY - panStart.y,
      })
      return
    }
    if (step === 1 || step === 3) {
      const pos = getCanvasPos(e)
      const idx = zones.findIndex(z => pointInPolygon(pos, z.points))
      setHoverZone(idx >= 0 ? idx : null)
    }
  }

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault()
    const delta = e.deltaY > 0 ? -0.1 : 0.1
    setZoomLevel(prev => Math.max(0.3, Math.min(5, prev + delta)))
  }

  const handleMiddleDown = (e: React.MouseEvent) => {
    if (e.button === 1) {
      e.preventDefault()
      setIsPanning(true)
      setPanStart({ x: e.clientX - panOffset.x, y: e.clientY - panOffset.y })
    }
  }

  const handleMiddleUp = () => setIsPanning(false)

  // ─── PLAYBACK ──────────────────────────────────────────────
  useEffect(() => {
    if (playing) {
      playRef.current = setInterval(() => {
        setCurrentTakt(prev => {
          if (prev >= maxTakt) { setPlaying(false); return maxTakt }
          return prev + 1
        })
      }, playSpeed)
    }
    return () => { if (playRef.current) clearInterval(playRef.current) }
  }, [playing, playSpeed, maxTakt])

  // ─── EXPORT JSON ───────────────────────────────────────────
  const exportProject = () => {
    const data = JSON.stringify({
      name: projectName,
      zones, taktData: taktData, activities, maxTakt: maxTakt, planImage: planImage,
    })
    const blob = new Blob([data], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${projectName.replace(/\s+/g, '-').toLowerCase()}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const deleteZone = (i: number) => {
    setZones(prev => prev.filter((_, idx) => idx !== i))
    setSelectedZone(null)
  }

  const handleManualSave = async () => {
    await onSave({
      zones,
      takt_data: taktData,
      activities,
      max_takt: maxTakt,
      plan_image: planImage,
      name: projectName,
    } as Partial<Project>)
    setHasUnsaved(false)
  }

  // ─── PDF.js & SheetJS loader ───────────────────────────────
  useEffect(() => {
    if (!(window as any).pdfjsLib) {
      const s = document.createElement('script')
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'
      s.onload = () => {
        ;(window as any).pdfjsLib.GlobalWorkerOptions.workerSrc =
          'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
      }
      document.head.appendChild(s)
    }
    if (!(window as any).XLSX) {
      const s = document.createElement('script')
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
      document.head.appendChild(s)
    }
  }, [])

  return (
    <div className="flex h-screen overflow-hidden" style={{ fontFamily: "'Segoe UI', Tahoma, sans-serif" }}>
      {/* SIDEBAR */}
      <div className="w-80 min-w-[320px] flex flex-col border-r border-gray-800 bg-[#13132b]">
        {/* Header */}
        <div className="px-4 py-4 border-b border-gray-800">
          <div className="flex items-center justify-between mb-2">
            <button onClick={onBack} className="text-gray-500 hover:text-white text-sm transition">
              ← Proyectos
            </button>
            <div className="flex items-center gap-2">
              {saving && <span className="text-xs text-yellow-500">Guardando...</span>}
              {!saving && lastSaved && (
                <span className="text-xs text-gray-600">
                  Guardado {lastSaved.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
              {hasUnsaved && !saving && (
                <button
                  onClick={handleManualSave}
                  className="rounded bg-[var(--accent)] px-2 py-0.5 text-xs font-bold text-black"
                >
                  Guardar
                </button>
              )}
            </div>
          </div>
          <input
            className="w-full bg-transparent text-lg font-extrabold tracking-tight text-[#00e89d] outline-none"
            value={projectName}
            onChange={e => setProjectName(e.target.value)}
          />
          <div className="text-xs text-gray-600 mt-0.5">Simulador 2D de Takt Plan</div>
        </div>

        {/* Steps */}
        <div className="flex border-b border-gray-800">
          {STEPS.map((s, i) => (
            <button
              key={s}
              className={`flex-1 py-2 text-xs font-semibold transition border-b-2 ${
                step === i
                  ? 'bg-[#1e1e45] text-[#00e89d] border-[#00e89d]'
                  : i < step
                  ? 'text-green-700 border-transparent'
                  : 'text-gray-600 border-transparent'
              }`}
              onClick={() => setStep(i)}
            >
              {STEP_LABELS[i]}
            </button>
          ))}
        </div>

        {/* Panel */}
        <div className="flex-1 overflow-y-auto p-4">
          {/* STEP 0: Upload Plan */}
          {step === 0 && (
            <div>
              <span className="block mb-2 text-xs font-bold uppercase tracking-wider text-gray-500">Cargar Plano</span>
              <div
                className={`border-2 border-dashed rounded-xl p-7 text-center cursor-pointer transition mb-3 ${
                  dragOver ? 'border-[#00e89d] bg-[#00e89d]/5' : 'border-gray-700 bg-white/[0.02]'
                }`}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => { e.preventDefault(); setDragOver(false); handlePlanUpload(e.dataTransfer.files[0]) }}
              >
                <div className="text-3xl mb-2">📐</div>
                <div className="text-sm text-gray-400">
                  {planImage ? '✓ Plano cargado — clic para cambiar' : 'Arrastra un PDF o imagen aquí'}
                </div>
                <div className="text-xs text-gray-600 mt-1">PDF, PNG, JPG</div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg"
                  className="hidden"
                  onChange={(e) => handlePlanUpload(e.target.files![0])}
                />
              </div>

              {planImage && (
                <button
                  className="w-full rounded-lg bg-[#00e89d] py-2 text-sm font-bold text-black"
                  onClick={() => setStep(1)}
                >
                  Siguiente: Definir Zonas →
                </button>
              )}
            </div>
          )}

          {/* STEP 1: Zones */}
          {step === 1 && (
            <div>
              <span className="block mb-2 text-xs font-bold uppercase tracking-wider text-gray-500">Nombre de Zona</span>
              <input
                className="w-full rounded-lg border border-gray-700 bg-[#1a1a35] px-3 py-2 text-sm text-white outline-none"
                value={editingZoneName}
                onChange={(e) => setEditingZoneName(e.target.value)}
                placeholder={`Z${zones.length + 1}`}
              />

              <div className="mt-3 text-xs text-gray-500 leading-relaxed">
                <span className="text-[#00e89d] font-bold">Clic izquierdo</span> = agregar punto<br />
                <span className="text-[#00e89d] font-bold">Clic derecho</span> = cerrar polígono<br />
                <span className="text-gray-400 font-bold">Scroll</span> = zoom &nbsp;|&nbsp;
                <span className="text-gray-400 font-bold">Botón medio</span> = pan
              </div>

              <div className="mt-4">
                <span className="block mb-2 text-xs font-bold uppercase tracking-wider text-gray-500">
                  Zonas Definidas ({zones.length})
                </span>
                {zones.length === 0 && (
                  <div className="text-xs text-gray-600">Dibuja polígonos sobre el plano</div>
                )}
                {zones.map((z, i) => (
                  <div
                    key={i}
                    className={`flex items-center justify-between rounded-lg px-3 py-2 mb-1 cursor-pointer transition ${
                      selectedZone === i
                        ? 'bg-[#00e89d]/10 border border-[#00e89d]'
                        : 'bg-white/[0.03] border border-transparent'
                    }`}
                    onClick={() => setSelectedZone(selectedZone === i ? null : i)}
                  >
                    <span className="text-sm">{z.name}</span>
                    <div className="flex gap-2 items-center">
                      <span className="text-[10px] text-gray-600">{z.points.length} pts</span>
                      <button
                        className="rounded bg-red-500/20 px-1.5 py-0.5 text-[10px] text-red-400 hover:bg-red-500/30"
                        onClick={(e) => { e.stopPropagation(); deleteZone(i) }}
                      >✕</button>
                    </div>
                  </div>
                ))}
              </div>

              {drawingPoints.length > 0 && (
                <div className="mt-3">
                  <button
                    className="rounded-lg border border-gray-700 px-3 py-1 text-xs text-gray-400 mr-2"
                    onClick={() => setDrawingPoints([])}
                  >Cancelar</button>
                  <span className="text-xs text-gray-600">{drawingPoints.length} puntos</span>
                </div>
              )}

              {zones.length > 0 && (
                <button
                  className="mt-4 w-full rounded-lg bg-[#00e89d] py-2 text-sm font-bold text-black"
                  onClick={() => setStep(2)}
                >
                  Siguiente: Cargar Takt Data →
                </button>
              )}
            </div>
          )}

          {/* STEP 2: Excel Data */}
          {step === 2 && (
            <div>
              <span className="block mb-2 text-xs font-bold uppercase tracking-wider text-gray-500">Cargar Excel del Takt Plan</span>
              <div
                className={`border-2 border-dashed rounded-xl p-7 text-center cursor-pointer transition mb-3 ${
                  dragOver ? 'border-[#00e89d] bg-[#00e89d]/5' : 'border-gray-700 bg-white/[0.02]'
                }`}
                onClick={() => excelInputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => { e.preventDefault(); setDragOver(false); handleExcelUpload(e.dataTransfer.files[0]) }}
              >
                <div className="text-3xl mb-2">📊</div>
                <div className="text-sm text-gray-400">
                  {taktData.length > 0 ? `✓ ${taktData.length} registros cargados` : 'Arrastra tu archivo Excel aquí'}
                </div>
                <div className="text-xs text-gray-600 mt-1">XLSX, XLS, CSV</div>
                <input
                  ref={excelInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => handleExcelUpload(e.target.files![0])}
                />
              </div>

              {excelError && (
                <div className="text-xs text-red-400 p-2 bg-red-500/10 rounded-lg mt-2">⚠ {excelError}</div>
              )}

              <div className="mt-3 p-3 bg-white/[0.02] rounded-lg border border-gray-800">
                <span className="block mb-2 text-xs font-bold uppercase tracking-wider text-gray-500">Formato esperado</span>
                <table className="w-full text-[10px]">
                  <thead>
                    <tr className="text-[#00e89d]">
                      <th className="p-1 text-left">Takt</th>
                      <th className="p-1 text-left">Zona</th>
                      <th className="p-1 text-left">Actividad</th>
                      <th className="p-1 text-left">Color</th>
                    </tr>
                  </thead>
                  <tbody className="text-gray-500">
                    <tr><td className="p-1">1</td><td>Z1</td><td>Cimentación</td><td>#FF6B6B</td></tr>
                    <tr><td className="p-1">1</td><td>Z2</td><td>Excavación</td><td>#4ECDC4</td></tr>
                    <tr><td className="p-1">2</td><td>Z1</td><td>Estructura</td><td>#45B7D1</td></tr>
                  </tbody>
                </table>
              </div>

              {taktData.length > 0 && (
                <div className="mt-4">
                  <span className="block mb-2 text-xs font-bold uppercase tracking-wider text-gray-500">Actividades detectadas</span>
                  {activities.map((a, i) => (
                    <div key={i} className="flex items-center gap-2 mb-1.5">
                      <span className="w-3 h-3 rounded" style={{ background: a.color, border: '1px solid rgba(255,255,255,0.2)' }} />
                      <span className="text-xs">{a.name}</span>
                    </div>
                  ))}
                </div>
              )}

              {taktData.length > 0 && (
                <button
                  className="mt-4 w-full rounded-lg bg-[#00e89d] py-2 text-sm font-bold text-black"
                  onClick={() => setStep(3)}
                >
                  Siguiente: Simular →
                </button>
              )}
            </div>
          )}

          {/* STEP 3: Simulation */}
          {step === 3 && (
            <div>
              <span className="block mb-2 text-xs font-bold uppercase tracking-wider text-gray-500">
                Takt Actual: {currentTakt} / {maxTakt}
              </span>

              <div className="flex gap-2 mb-4">
                <button
                  className={`rounded-lg px-4 py-2 text-xs font-bold ${playing ? 'bg-red-500 text-white' : 'bg-[#00e89d] text-black'}`}
                  onClick={() => setPlaying(!playing)}
                >
                  {playing ? '⏸ Pausa' : '▶ Play'}
                </button>
                <button
                  className="rounded-lg border border-gray-700 px-3 py-2 text-xs text-gray-400"
                  onClick={() => { setCurrentTakt(1); setPlaying(false) }}
                >⏮ Inicio</button>
              </div>

              <span className="block mb-2 text-xs font-bold uppercase tracking-wider text-gray-500">Velocidad</span>
              <div className="flex gap-1.5 mb-4">
                {[3000, 1500, 800, 400].map((s, i) => (
                  <button
                    key={s}
                    className={`flex-1 rounded-lg py-1.5 text-[10px] font-bold ${
                      playSpeed === s ? 'bg-[#00e89d] text-black' : 'border border-gray-700 text-gray-500'
                    }`}
                    onClick={() => setPlaySpeed(s)}
                  >
                    {['0.5x', '1x', '2x', '4x'][i]}
                  </button>
                ))}
              </div>

              <span className="block mb-2 text-xs font-bold uppercase tracking-wider text-gray-500">
                Actividades en Takt {currentTakt}
              </span>
              {taktData
                .filter(d => d.takt === currentTakt)
                .map((d, i) => (
                  <div key={i} className="flex items-center gap-2 mb-1.5">
                    <span className="w-3 h-3 rounded" style={{ background: d.color }} />
                    <span className="text-xs">{d.zona}</span>
                    <span className="text-xs text-gray-600">→</span>
                    <span className="text-xs px-1.5 py-0.5 rounded" style={{ background: hexToRgba(d.color, 0.2), color: d.color }}>
                      {d.actividad}
                    </span>
                  </div>
                ))
              }
              {taktData.filter(d => d.takt === currentTakt).length === 0 && (
                <div className="text-xs text-gray-600">Sin actividades en este takt</div>
              )}

              <div className="mt-6 pt-4 border-t border-gray-800">
                <span className="block mb-2 text-xs font-bold uppercase tracking-wider text-gray-500">Leyenda</span>
                {activities.map((a, i) => (
                  <div key={i} className="flex items-center gap-2 mb-1.5">
                    <span className="w-3 h-3 rounded" style={{ background: a.color, border: '1px solid rgba(255,255,255,0.2)' }} />
                    <span className="text-xs">{a.name}</span>
                  </div>
                ))}
              </div>

              <div className="mt-4">
                <button
                  className="w-full rounded-lg border border-gray-700 py-2 text-xs text-gray-400 hover:text-white transition"
                  onClick={exportProject}
                >
                  💾 Exportar Proyecto (.json)
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* CANVAS AREA */}
      <div className="flex-1 flex items-center justify-center bg-[#0a0a18] relative overflow-hidden">
        <canvas
          ref={canvasRef}
          width={canvasSize.w * zoomLevel + Math.abs(panOffset.x) + 100}
          height={canvasSize.h * zoomLevel + Math.abs(panOffset.y) + 100}
          style={{ cursor: step === 1 ? 'crosshair' : isPanning ? 'grabbing' : 'default' }}
          onClick={handleCanvasClick}
          onContextMenu={handleCanvasRightClick}
          onMouseMove={handleCanvasMouseMove}
          onWheel={handleWheel}
          onMouseDown={handleMiddleDown}
          onMouseUp={handleMiddleUp}
          onMouseLeave={handleMiddleUp}
        />

        {/* Toolbar */}
        <div className="absolute top-3 right-3 flex gap-1.5">
          <button
            className="px-2.5 py-1.5 bg-[#13132b]/85 border border-gray-700 rounded-lg text-xs text-gray-400 backdrop-blur-sm"
            onClick={() => setShowGrid(!showGrid)}
          >
            {showGrid ? '▦' : '▢'} Grid
          </button>
          <button
            className="px-2.5 py-1.5 bg-[#13132b]/85 border border-gray-700 rounded-lg text-xs text-gray-400 backdrop-blur-sm"
            onClick={() => { setZoomLevel(1); setPanOffset({ x: 0, y: 0 }) }}
          >
            ⟲ Reset
          </button>
          <button
            className="px-2.5 py-1.5 bg-[#13132b]/85 border border-gray-700 rounded-lg text-xs text-gray-400 backdrop-blur-sm"
            onClick={() => setZoomLevel(z => Math.min(5, z + 0.2))}
          >+</button>
          <button
            className="px-2.5 py-1.5 bg-[#13132b]/85 border border-gray-700 rounded-lg text-xs text-gray-400 backdrop-blur-sm"
            onClick={() => setZoomLevel(z => Math.max(0.3, z - 0.2))}
          >−</button>
        </div>

        {/* Takt timeline bar */}
        {step === 3 && (
          <div className="absolute bottom-0 left-0 right-0 bg-[#13132b]/95 backdrop-blur-lg border-t border-gray-800 p-4">
            <div className="flex flex-wrap gap-2 mb-2">
              {taktData
                .filter(d => d.takt === currentTakt)
                .map((d, i) => (
                  <div key={i} className="flex items-center gap-1.5 text-xs">
                    <span className="w-3 h-3 rounded" style={{ background: d.color }} />
                    <span>{d.zona}: {d.actividad}</span>
                  </div>
                ))}
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-[#00e89d] min-w-[50px]">Takt {currentTakt}</span>
              <input
                type="range"
                min={1}
                max={maxTakt}
                value={currentTakt}
                onChange={(e) => setCurrentTakt(Number(e.target.value))}
                className="flex-1"
              />
              <span className="text-xs text-gray-600 min-w-[30px]">/ {maxTakt}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

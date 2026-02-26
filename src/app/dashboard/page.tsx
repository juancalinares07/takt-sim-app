'use client'

import { useAuth } from '@/lib/auth-context'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { getProjects, createProject, deleteProject, duplicateProject } from '@/lib/projects'
import type { Project } from '@/lib/supabase'

export default function DashboardPage() {
  const { user, loading, signOut } = useAuth()
  const router = useRouter()
  const [projects, setProjects] = useState<Project[]>([])
  const [loadingProjects, setLoadingProjects] = useState(true)
  const [showNewModal, setShowNewModal] = useState(false)
  const [newName, setNewName] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    if (!loading && !user) router.replace('/auth')
  }, [user, loading, router])

  useEffect(() => {
    if (user) {
      loadProjects()
    }
  }, [user])

  const loadProjects = async () => {
    if (!user) return
    setLoadingProjects(true)
    try {
      const data = await getProjects(user.id)
      setProjects(data)
    } catch (err) {
      console.error(err)
    }
    setLoadingProjects(false)
  }

  const handleCreate = async () => {
    if (!user || !newName.trim()) return
    setCreating(true)
    try {
      const project = await createProject(user.id, newName.trim(), newDesc.trim())
      router.push(`/project/${project.id}`)
    } catch (err) {
      console.error(err)
    }
    setCreating(false)
  }

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`¿Eliminar el proyecto "${name}"? Esta acción no se puede deshacer.`)) return
    try {
      await deleteProject(id)
      setProjects(prev => prev.filter(p => p.id !== id))
    } catch (err) {
      console.error(err)
    }
  }

  const handleDuplicate = async (id: string) => {
    if (!user) return
    try {
      const dup = await duplicateProject(id, user.id)
      setProjects(prev => [dup, ...prev])
    } catch (err) {
      console.error(err)
    }
  }

  const handleImportJson = async () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json'
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (!file || !user) return
      try {
        const text = await file.text()
        const data = JSON.parse(text)
        const project = await createProject(user.id, data.name || file.name.replace('.json', ''), '')
        // Then update with full data
        const { updateProject } = await import('@/lib/projects')
        await updateProject(project.id, {
          zones: data.zones || [],
          takt_data: data.taktData || data.takt_data || [],
          activities: data.activities || [],
          max_takt: data.maxTakt || data.max_takt || 1,
          plan_image: data.planImage || data.plan_image || null,
        })
        router.push(`/project/${project.id}`)
      } catch (err) {
        alert('Error al importar: ' + (err as Error).message)
      }
    }
    input.click()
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
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-white bg-[var(--surface-2)]"
              >
                Proyectos
              </button>
              <button
                onClick={() => router.push('/converter')}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-gray-400 hover:text-white transition"
              >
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

      {/* Content */}
      <div className="mx-auto max-w-7xl px-6 py-8">
        {/* Header */}
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold">Mis Proyectos</h2>
            <p className="mt-1 text-sm text-gray-500">Gestiona tus simulaciones de Takt Plan</p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={handleImportJson}
              className="rounded-lg border border-gray-700 px-4 py-2 text-sm font-medium text-gray-300 hover:text-white transition"
            >
              Importar .json
            </button>
            <button
              onClick={() => setShowNewModal(true)}
              className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-bold text-black hover:bg-[var(--accent-hover)] transition"
            >
              + Nuevo Proyecto
            </button>
          </div>
        </div>

        {/* Project Grid */}
        {loadingProjects ? (
          <div className="flex items-center justify-center py-20">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
          </div>
        ) : projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-gray-800 py-20">
            <div className="text-4xl mb-4">📐</div>
            <h3 className="text-lg font-semibold mb-2">Sin proyectos aún</h3>
            <p className="text-sm text-gray-500 mb-6">Crea tu primer proyecto para empezar a simular</p>
            <button
              onClick={() => setShowNewModal(true)}
              className="rounded-lg bg-[var(--accent)] px-6 py-2.5 text-sm font-bold text-black"
            >
              Crear Proyecto
            </button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map(project => (
              <div
                key={project.id}
                className="group relative rounded-xl border border-gray-800 bg-[var(--surface)] p-5 transition hover:border-gray-700 cursor-pointer"
                onClick={() => router.push(`/project/${project.id}`)}
              >
                {/* Preview thumbnail */}
                <div className="mb-4 h-32 rounded-lg bg-gray-900 overflow-hidden flex items-center justify-center">
                  {project.plan_image ? (
                    <img src={project.plan_image} alt="" className="h-full w-full object-cover opacity-60" />
                  ) : (
                    <span className="text-3xl opacity-30">📐</span>
                  )}
                </div>

                <h3 className="font-semibold truncate">{project.name}</h3>
                {project.description && (
                  <p className="mt-1 text-sm text-gray-500 truncate">{project.description}</p>
                )}
                <div className="mt-3 flex items-center gap-3 text-xs text-gray-600">
                  <span>{project.zones?.length || 0} zonas</span>
                  <span>·</span>
                  <span>{project.takt_data?.length || 0} registros</span>
                  <span>·</span>
                  <span>Takt máx: {project.max_takt}</span>
                </div>
                <p className="mt-2 text-xs text-gray-700">
                  {new Date(project.updated_at).toLocaleDateString('es', {
                    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
                  })}
                </p>

                {/* Actions */}
                <div className="absolute top-3 right-3 flex gap-1 opacity-0 group-hover:opacity-100 transition">
                  <button
                    onClick={(e) => { e.stopPropagation(); handleDuplicate(project.id) }}
                    className="rounded-md bg-gray-800 px-2 py-1 text-xs text-gray-400 hover:text-white"
                    title="Duplicar"
                  >
                    ⧉
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); handleDelete(project.id, project.name) }}
                    className="rounded-md bg-gray-800 px-2 py-1 text-xs text-red-400 hover:text-red-300"
                    title="Eliminar"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* New Project Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border border-gray-800 bg-[var(--surface)] p-6">
            <h3 className="mb-4 text-lg font-bold">Nuevo Proyecto</h3>
            <div className="flex flex-col gap-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-gray-500">
                  Nombre del Proyecto *
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  className="w-full rounded-lg border border-gray-700 bg-gray-900 px-4 py-2.5 text-sm text-white outline-none focus:border-[var(--accent)]"
                  placeholder="Ej: Torre Residencial Norte"
                  autoFocus
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-gray-500">
                  Descripción
                </label>
                <textarea
                  value={newDesc}
                  onChange={e => setNewDesc(e.target.value)}
                  className="w-full rounded-lg border border-gray-700 bg-gray-900 px-4 py-2.5 text-sm text-white outline-none focus:border-[var(--accent)] resize-none"
                  placeholder="Descripción opcional..."
                  rows={3}
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => { setShowNewModal(false); setNewName(''); setNewDesc('') }}
                className="rounded-lg border border-gray-700 px-4 py-2 text-sm text-gray-400"
              >
                Cancelar
              </button>
              <button
                onClick={handleCreate}
                disabled={!newName.trim() || creating}
                className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-bold text-black disabled:opacity-50"
              >
                {creating ? 'Creando...' : 'Crear Proyecto'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

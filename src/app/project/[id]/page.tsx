'use client'

import { useAuth } from '@/lib/auth-context'
import { useRouter, useParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { getProject, updateProject } from '@/lib/projects'
import type { Project } from '@/lib/supabase'
import TaktSimulator from '@/components/TaktSimulator'

export default function ProjectPage() {
  const { user, loading } = useAuth()
  const router = useRouter()
  const params = useParams()
  const [project, setProject] = useState<Project | null>(null)
  const [loadingProject, setLoadingProject] = useState(true)
  const [saving, setSaving] = useState(false)
  const [lastSaved, setLastSaved] = useState<Date | null>(null)

  useEffect(() => {
    if (!loading && !user) router.replace('/auth')
  }, [user, loading, router])

  useEffect(() => {
    if (user && params.id) {
      loadProject()
    }
  }, [user, params.id])

  const loadProject = async () => {
    setLoadingProject(true)
    try {
      const data = await getProject(params.id as string)
      if (!data) {
        router.replace('/dashboard')
        return
      }
      setProject(data)
    } catch (err) {
      console.error(err)
      router.replace('/dashboard')
    }
    setLoadingProject(false)
  }

  const handleSave = async (updates: Partial<Project>) => {
    if (!project) return
    setSaving(true)
    try {
      const updated = await updateProject(project.id, {
        zones: updates.zones ?? project.zones,
        takt_data: updates.takt_data ?? project.takt_data,
        activities: updates.activities ?? project.activities,
        max_takt: updates.max_takt ?? project.max_takt,
        plan_image: updates.plan_image !== undefined ? updates.plan_image : project.plan_image,
        name: updates.name ?? project.name,
      })
      setProject(updated)
      setLastSaved(new Date())
    } catch (err) {
      console.error('Error saving:', err)
    }
    setSaving(false)
  }

  if (loading || loadingProject) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
      </div>
    )
  }

  if (!project) return null

  return (
    <TaktSimulator
      project={project}
      onSave={handleSave}
      saving={saving}
      lastSaved={lastSaved}
      onBack={() => router.push('/dashboard')}
    />
  )
}

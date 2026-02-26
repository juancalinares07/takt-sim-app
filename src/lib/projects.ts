import { supabase } from './supabase'
import type { Project, Zone, TaktEntry, Activity } from './supabase'

export async function getProjects(userId: string): Promise<Project[]> {
  const { data, error } = await supabase
    .from('projects')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })

  if (error) throw error
  return data ?? []
}

export async function getProject(id: string): Promise<Project | null> {
  const { data, error } = await supabase
    .from('projects')
    .select('*')
    .eq('id', id)
    .single()

  if (error) return null
  return data
}

export async function createProject(
  userId: string,
  name: string,
  description: string = ''
): Promise<Project> {
  const { data, error } = await supabase
    .from('projects')
    .insert({
      user_id: userId,
      name,
      description,
      zones: [],
      takt_data: [],
      activities: [],
      max_takt: 1,
      plan_image: null,
    })
    .select()
    .single()

  if (error) throw error
  return data
}

export async function updateProject(
  id: string,
  updates: Partial<{
    name: string
    description: string
    zones: Zone[]
    takt_data: TaktEntry[]
    activities: Activity[]
    max_takt: number
    plan_image: string | null
  }>
): Promise<Project> {
  const { data, error } = await supabase
    .from('projects')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single()

  if (error) throw error
  return data
}

export async function deleteProject(id: string): Promise<void> {
  const { error } = await supabase.from('projects').delete().eq('id', id)
  if (error) throw error
}

export async function duplicateProject(id: string, userId: string): Promise<Project> {
  const original = await getProject(id)
  if (!original) throw new Error('Project not found')

  return createProjectFull(userId, {
    name: `${original.name} (copia)`,
    description: original.description,
    zones: original.zones,
    takt_data: original.takt_data,
    activities: original.activities,
    max_takt: original.max_takt,
    plan_image: original.plan_image,
  })
}

export async function createProjectFull(
  userId: string,
  data: {
    name: string
    description: string
    zones: Zone[]
    takt_data: TaktEntry[]
    activities: Activity[]
    max_takt: number
    plan_image: string | null
  }
): Promise<Project> {
  const { data: result, error } = await supabase
    .from('projects')
    .insert({ user_id: userId, ...data })
    .select()
    .single()

  if (error) throw error
  return result
}

import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

export type Project = {
  id: string
  user_id: string
  name: string
  description: string
  zones: Zone[]
  takt_data: TaktEntry[]
  activities: Activity[]
  max_takt: number
  plan_image: string | null
  created_at: string
  updated_at: string
}

export type Zone = {
  name: string
  points: { x: number; y: number }[]
}

export type TaktEntry = {
  takt: number
  zona: string
  actividad: string
  color: string
}

export type Activity = {
  name: string
  color: string
}

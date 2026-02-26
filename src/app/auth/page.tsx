'use client'

import { useState } from 'react'
import { useAuth } from '@/lib/auth-context'
import { useRouter } from 'next/navigation'

export default function AuthPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState('')
  const { signIn, signUp } = useAuth()
  const router = useRouter()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    setLoading(true)

    if (mode === 'login') {
      const { error } = await signIn(email, password)
      if (error) setError(error)
      else router.push('/dashboard')
    } else {
      if (password.length < 6) {
        setError('La contraseña debe tener al menos 6 caracteres')
        setLoading(false)
        return
      }
      const { error } = await signUp(email, password, name)
      if (error) setError(error)
      else {
        setSuccess('Cuenta creada. Revisa tu email para confirmar, o inicia sesión.')
        setMode('login')
      }
    }
    setLoading(false)
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-black tracking-tight">
            <span className="text-[var(--accent)]">▸</span> TAKT SIM
          </h1>
          <p className="mt-2 text-sm text-gray-500">Simulador colaborativo de Takt Plan</p>
        </div>

        {/* Card */}
        <div className="rounded-xl border border-gray-800 bg-[var(--surface)] p-8">
          {/* Tabs */}
          <div className="mb-6 flex rounded-lg bg-gray-900 p-1">
            <button
              className={`flex-1 rounded-md py-2 text-sm font-semibold transition-all ${mode === 'login' ? 'bg-[var(--surface-2)] text-white' : 'text-gray-500'}`}
              onClick={() => { setMode('login'); setError(''); setSuccess('') }}
            >
              Iniciar Sesión
            </button>
            <button
              className={`flex-1 rounded-md py-2 text-sm font-semibold transition-all ${mode === 'register' ? 'bg-[var(--surface-2)] text-white' : 'text-gray-500'}`}
              onClick={() => { setMode('register'); setError(''); setSuccess('') }}
            >
              Registrarse
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {mode === 'register' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-gray-500">
                  Nombre
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="w-full rounded-lg border border-gray-700 bg-gray-900 px-4 py-2.5 text-sm text-white outline-none transition focus:border-[var(--accent)]"
                  placeholder="Tu nombre"
                  required
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-gray-500">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="w-full rounded-lg border border-gray-700 bg-gray-900 px-4 py-2.5 text-sm text-white outline-none transition focus:border-[var(--accent)]"
                placeholder="tu@email.com"
                required
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-gray-500">
                Contraseña
              </label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full rounded-lg border border-gray-700 bg-gray-900 px-4 py-2.5 text-sm text-white outline-none transition focus:border-[var(--accent)]"
                placeholder="••••••••"
                required
              />
            </div>

            {error && (
              <div className="rounded-lg bg-red-500/10 px-4 py-2.5 text-sm text-red-400">
                {error}
              </div>
            )}
            {success && (
              <div className="rounded-lg bg-green-500/10 px-4 py-2.5 text-sm text-green-400">
                {success}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-black transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {loading ? 'Cargando...' : mode === 'login' ? 'Iniciar Sesión' : 'Crear Cuenta'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}

import React, { useEffect, useMemo, useState } from 'react'
import {
  KeyRound,
  Lock,
  Eye,
  EyeOff,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Home,
  ArrowLeft,
  Loader2,
} from 'lucide-react'

const API_BASE = (import.meta as any).env?.VITE_API_BASE || ''

interface ResetPasswordPageProps {
  onNavigate: (path: string) => void
}

/** Human-readable explanation for each server-side rejection reason. */
const INVALID_REASONS: Record<string, string> = {
  malformed: 'This reset link is not valid.',
  not_found: 'This reset link is not valid.',
  expired: 'This reset link has expired. Reset links are valid for 30 minutes.',
  used: 'This reset link has already been used.',
  revoked: 'A newer reset link was issued for this account — please use the most recent one.',
}

/**
 * ResetPasswordPage — the destination of the password-reset link.
 *
 * The link carries a single-use token. The page validates it on load (without
 * consuming it) so the customer is told immediately whether it still works,
 * then redeems it on submit. On success the backend rotates the account's
 * session epoch, signs the customer back in and invalidates every session that
 * existed before the reset.
 */
export const ResetPasswordPage: React.FC<ResetPasswordPageProps> = ({ onNavigate }) => {
  const token = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get('token') || ''
    } catch {
      return ''
    }
  }, [])

  const [status, setStatus] = useState<'checking' | 'valid' | 'invalid' | 'done'>('checking')
  const [reason, setReason] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!token) {
      setStatus('invalid')
      setReason('malformed')
      return
    }
    let cancelled = false
    fetch(`${API_BASE}/api/auth/reset-password?token=${encodeURIComponent(token)}`, {
      credentials: 'include',
    })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return
        if (d?.success && d?.valid) setStatus('valid')
        else {
          setStatus('invalid')
          setReason(String(d?.reason || 'not_found'))
        }
      })
      .catch(() => {
        if (cancelled) return
        setStatus('invalid')
        setReason('not_found')
      })
    return () => {
      cancelled = true
    }
  }, [token])

  const strength = useMemo(() => {
    const p = password
    if (!p) return { score: 0, label: '', tone: 'text-slate-500' }
    let score = 0
    if (p.length >= 8) score++
    if (p.length >= 12) score++
    if (/[A-Z]/.test(p) && /[a-z]/.test(p)) score++
    if (/\d/.test(p)) score++
    if (/[^A-Za-z0-9]/.test(p)) score++
    const clamped = Math.min(score, 5)
    const labels = ['Very weak', 'Very weak', 'Weak', 'Fair', 'Good', 'Strong']
    const tones = [
      'text-rose-400',
      'text-rose-400',
      'text-orange-400',
      'text-amber-400',
      'text-lime-400',
      'text-emerald-400',
    ]
    return { score: clamped, label: labels[clamped], tone: tones[clamped] }
  }, [password])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.')
      return
    }
    if (password !== confirm) {
      setError('Passwords do not match — please re-enter them.')
      return
    }
    setLoading(true)
    try {
      const res = await fetch(`${API_BASE}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ token, password, confirmPassword: confirm }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        setError(data.error || 'Could not reset the password — please request a new link.')
        if (data?.code === 'session_revoked' || /expired|used|revoked|not valid/i.test(data?.error || '')) {
          setStatus('invalid')
          setReason(/expired/i.test(data?.error || '') ? 'expired' : 'used')
        }
        return
      }
      // The backend signs the customer in on the new session epoch — persist
      // the fresh session so the SPA keeps working.
      if (data.token) localStorage.setItem('playbeat_user_token', data.token)
      if (data.user) localStorage.setItem('playbeat_user', JSON.stringify(data.user))
      setStatus('done')
    } catch (err: any) {
      setError(err.message || 'Network error — please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[var(--pb-canvas)] text-slate-100 font-sans flex items-center justify-center px-4 py-16 relative overflow-hidden">
      <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-yellow-400/5 blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 -right-24 w-96 h-96 rounded-full bg-sky-500/5 blur-3xl pointer-events-none" />

      <div className="relative w-full max-w-md">
        <button
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-yellow-300 transition mb-8"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Storefront
        </button>

        <div className="rounded-[24px] bg-[var(--pb-surface)] border border-slate-400/20 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.9)] overflow-hidden">
          <div className="px-6 sm:px-8 pt-7 pb-5 text-center border-b border-slate-400/10">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[var(--pb-card)] border border-yellow-400/30 mb-3">
              {status === 'done' ? (
                <CheckCircle2 className="w-7 h-7 text-emerald-400" />
              ) : status === 'invalid' ? (
                <AlertCircle className="w-7 h-7 text-rose-400" />
              ) : (
                <KeyRound className="w-7 h-7 text-yellow-400" />
              )}
            </div>
            <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
              {status === 'checking'
                ? 'Checking your link…'
                : status === 'done'
                  ? 'Password updated'
                  : status === 'invalid'
                    ? 'This link cannot be used'
                    : 'Choose a new password'}
            </h1>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              {status === 'checking'
                ? 'One moment — we are confirming the reset link.'
                : status === 'done'
                  ? 'You are signed in and every previous session has been signed out.'
                  : status === 'invalid'
                    ? INVALID_REASONS[reason] || INVALID_REASONS.not_found
                    : 'Pick something you have not used before. You will be signed in straight afterwards.'}
            </p>
          </div>

          <div className="px-6 sm:px-8 py-6">
            {status === 'checking' && (
              <div className="flex items-center justify-center gap-2 py-6 text-slate-400 text-xs">
                <Loader2 className="w-4 h-4 animate-spin" /> Validating your reset link…
              </div>
            )}

            {status === 'invalid' && (
              <div className="space-y-4">
                <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="font-medium leading-relaxed">
                    Request a fresh link from the sign-in window — choose “Forgot your password?” — and we will
                    issue a new one. Support can also help if the address on the account is unknown.
                  </span>
                </div>
                <button
                  onClick={() => onNavigate('/')}
                  className="w-full py-3 rounded-xl btn-gold-gradient text-slate-950 font-bold text-xs sm:text-sm shadow-xl flex items-center justify-center gap-2 active:scale-95 transition-all"
                >
                  <Home className="w-4 h-4" /> Go to Storefront
                </button>
              </div>
            )}

            {status === 'done' && (
              <div className="space-y-4">
                <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="font-medium leading-relaxed">
                    Your password has been changed. Any session that was open before the reset has been signed out.
                  </span>
                </div>
                <button
                  onClick={() => onNavigate('/account')}
                  className="w-full py-3 rounded-xl btn-gold-gradient text-slate-950 font-bold text-xs sm:text-sm shadow-xl flex items-center justify-center gap-2 active:scale-95 transition-all"
                >
                  Continue to My Account
                </button>
              </div>
            )}

            {status === 'valid' && (
              <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
                {error && (
                  <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="font-medium">{error}</span>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-mono uppercase text-slate-300 mb-1.5 tracking-wider">
                    New Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                      className="w-full bg-[var(--pb-card)] border border-slate-400/20 rounded-xl pl-10 pr-10 py-3 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-yellow-400 transition font-sans"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {password && (
                    <div className="mt-2 flex items-center gap-2">
                      <div className="flex-1 h-1 rounded-full bg-slate-700/60 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            strength.score <= 1
                              ? 'bg-rose-500'
                              : strength.score === 2
                                ? 'bg-orange-500'
                                : strength.score === 3
                                  ? 'bg-amber-400'
                                  : strength.score === 4
                                    ? 'bg-lime-400'
                                    : 'bg-emerald-400'
                          }`}
                          style={{ width: `${(strength.score / 5) * 100}%` }}
                        />
                      </div>
                      <span className={`text-[10px] font-mono ${strength.tone}`}>{strength.label}</span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-slate-300 mb-1.5 tracking-wider">
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showConfirm ? 'text' : 'password'}
                      required
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      autoComplete="new-password"
                      placeholder="Re-enter your new password"
                      className="w-full bg-[var(--pb-card)] border border-slate-400/20 rounded-xl pl-10 pr-10 py-3 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-yellow-400 transition font-sans"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm(!showConfirm)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    >
                      {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl btn-gold-gradient text-slate-950 font-bold text-xs sm:text-sm shadow-xl flex items-center justify-center gap-2 active:scale-95 transition-all disabled:opacity-70"
                >
                  {loading ? (
                    <span className="inline-block w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" /> Update Password & Sign In
                    </>
                  )}
                </button>
              </form>
            )}
          </div>

          <div className="px-6 sm:px-8 py-4 border-t border-slate-400/10 flex items-center justify-center gap-2 text-[10px] font-mono text-slate-500">
            <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
            <span>Single-use link · 30-minute expiry · Sessions revoked on reset</span>
          </div>
        </div>
      </div>
    </div>
  )
}

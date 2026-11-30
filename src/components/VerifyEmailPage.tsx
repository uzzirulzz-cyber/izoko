import React, { useEffect, useMemo, useState } from 'react'
import { MailCheck, AlertCircle, CheckCircle2, Home, ArrowLeft, Loader2, ShieldCheck } from 'lucide-react'

const API_BASE = (import.meta as any).env?.VITE_API_BASE || ''

interface VerifyEmailPageProps {
  onNavigate: (path: string) => void
}

/** Human-readable explanation for each server-side rejection reason. */
const INVALID_REASONS: Record<string, string> = {
  malformed: 'This confirmation link is not valid.',
  not_found: 'This confirmation link is not valid.',
  expired: 'This confirmation link has expired. Request a new one from your account.',
  used: 'This confirmation link has already been used.',
  revoked: 'A newer confirmation link was issued — please use the latest one.',
}

/**
 * VerifyEmailPage — the destination of the email-confirmation link.
 *
 * The link carries a single-use token. The page validates it on load (without
 * consuming it) and then redeems it, which flips `emailVerified` on the
 * account. Verification is reported honestly but is NOT a gate: an unverified
 * account keeps working exactly as before.
 */
export const VerifyEmailPage: React.FC<VerifyEmailPageProps> = ({ onNavigate }) => {
  const token = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get('token') || ''
    } catch {
      return ''
    }
  }, [])

  const [status, setStatus] = useState<'checking' | 'valid' | 'invalid' | 'done'>('checking')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!token) {
      setStatus('invalid')
      setReason('malformed')
      return
    }
    let cancelled = false
    fetch(`${API_BASE}/api/auth/verify-email?token=${encodeURIComponent(token)}`, {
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

  // Redeem the link as soon as it is known to be valid.
  useEffect(() => {
    if (status !== 'valid') return
    let cancelled = false
    setLoading(true)
    fetch(`${API_BASE}/api/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ token }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return
        if (d?.success) setStatus('done')
        else {
          setStatus('invalid')
          setReason(/expired/i.test(d?.error || '') ? 'expired' : 'used')
          setError(d?.error || 'This confirmation link could not be used.')
        }
      })
      .catch(() => {
        if (cancelled) return
        setError('Could not reach the server — please try again.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [status, token])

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
                <MailCheck className="w-7 h-7 text-yellow-400" />
              )}
            </div>
            <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
              {status === 'checking'
                ? 'Checking your link…'
                : status === 'valid'
                  ? 'Confirming your email…'
                  : status === 'done'
                    ? 'Email confirmed'
                    : 'This link cannot be used'}
            </h1>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              {status === 'checking'
                ? 'One moment — we are confirming the link.'
                : status === 'valid'
                  ? 'Applying your confirmation…'
                  : status === 'done'
                    ? 'Your account will now send receipts and delivery links to this address.'
                    : INVALID_REASONS[reason] || INVALID_REASONS.not_found}
            </p>
          </div>

          <div className="px-6 sm:px-8 py-6">
            {(status === 'checking' || status === 'valid') && (
              <div className="flex items-center justify-center gap-2 py-6 text-slate-400 text-xs">
                <Loader2 className="w-4 h-4 animate-spin" />
                {status === 'checking' ? 'Validating your confirmation link…' : 'Confirming your address…'}
              </div>
            )}

            {status === 'done' && (
              <div className="space-y-4">
                <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="font-medium leading-relaxed">
                    Your email address is verified. You can close this tab — everything else about your account is
                    unchanged.
                  </span>
                </div>
                <button
                  onClick={() => onNavigate('/account')}
                  className="w-full py-3 rounded-xl btn-gold-gradient text-slate-950 font-bold text-xs sm:text-sm shadow-xl flex items-center justify-center gap-2 active:scale-95 transition-all"
                >
                  Go to My Account
                </button>
              </div>
            )}

            {status === 'invalid' && (
              <div className="space-y-4">
                {error && (
                  <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="font-medium">{error}</span>
                  </div>
                )}
                <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="font-medium leading-relaxed">
                    Open your account → Security and choose “Send confirmation link” to get a fresh one. Your account
                    keeps working while the address is unconfirmed.
                  </span>
                </div>
                <button
                  onClick={() => onNavigate('/account')}
                  className="w-full py-3 rounded-xl btn-gold-gradient text-slate-950 font-bold text-xs sm:text-sm shadow-xl flex items-center justify-center gap-2 active:scale-95 transition-all"
                >
                  <Home className="w-4 h-4" /> Go to My Account
                </button>
              </div>
            )}
          </div>

          <div className="px-6 sm:px-8 py-4 border-t border-slate-400/10 flex items-center justify-center gap-2 text-[10px] font-mono text-slate-500">
            <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
            <span>Single-use link · 24-hour expiry · Verification never blocks your account</span>
          </div>
        </div>
      </div>
    </div>
  )
}

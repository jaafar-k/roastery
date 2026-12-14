import { Lock, LogIn, User } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { Button } from '@/components/ui/button'
import { InputWithIcon } from '@/components/ui/input-with-icon'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/hooks/use-auth'
import { ApiError } from '@/lib/api'

export function LoginPage() {
  const { t } = useTranslation()
  const { user, loading, login } = useAuth()
  const location = useLocation()
  const [username, setUsername] = useState('admin')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!loading && user) {
    const redirectTo = (location.state as { from?: string } | null)?.from ?? '/'
    return <Navigate to={redirectTo} replace />
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      await login(username, password)
    } catch (err) {
      setError(err instanceof ApiError ? t('auth.invalid') : t('common.error'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-dvh bg-[var(--color-canvas)]">
      <div className="relative hidden w-[44%] overflow-hidden bg-[var(--color-sidebar)] px-10 py-12 text-[#fffaf4] lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgb(92_61_46_/_55%),transparent_45%)]" />
        <div className="relative">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs text-[var(--color-sidebar-muted)]">
            {t('auth.heroBadge')}
          </div>
          <div className="mt-6 text-4xl font-semibold tracking-tight">{t('appName')}</div>
          <p className="mt-4 max-w-sm text-[0.95rem] leading-relaxed text-[var(--color-sidebar-muted)]">
            {t('auth.heroBody')}
          </p>
        </div>
        <p className="relative text-xs text-[var(--color-sidebar-muted)]">{t('auth.heroFoot')}</p>
      </div>

      <div className="safe-top safe-bottom flex flex-1 items-center justify-center px-4 py-8 sm:px-6 sm:py-10">
        <form onSubmit={onSubmit} className="ui-card w-full max-w-md p-5 sm:p-7">
          <div className="mb-5 lg:hidden">
            <div className="text-2xl font-semibold tracking-tight">{t('appName')}</div>
            <p className="mt-1 text-sm text-[var(--color-ink-muted)]">{t('appTagline')}</p>
          </div>
          <h1 className="ui-page-title text-[1.45rem] sm:text-[1.65rem]">{t('auth.signIn')}</h1>
          <p className="ui-page-sub">{t('auth.continueHint')}</p>

          <div className="mt-7">
            <Label htmlFor="username">{t('auth.username')}</Label>
            <InputWithIcon
              id="username"
              icon={User}
              autoComplete="username"
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>

          <div className="mt-4">
            <Label htmlFor="password">{t('auth.password')}</Label>
            <InputWithIcon
              id="password"
              icon={Lock}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error ? <p className="mt-3 text-sm text-[var(--color-danger)]">{error}</p> : null}

          <Button type="submit" className="mt-6 w-full" size="lg" disabled={submitting}>
            {!submitting ? <LogIn className="size-4" aria-hidden /> : null}
            {submitting ? t('common.loading') : t('auth.signIn')}
          </Button>

          <div className="mt-6">
            <LanguageSwitcher />
          </div>
        </form>
      </div>
    </div>
  )
}

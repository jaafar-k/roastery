import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

type Props = {
  title: string
  subtitle?: string
  backTo?: string
  actions?: ReactNode
  className?: string
}

export function PageHeader({ title, subtitle, backTo, actions, className }: Props) {
  const { t } = useTranslation()

  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-3', className)}>
      <div className="min-w-0">
        {backTo ? (
          <Link
            to={backTo}
            className="mb-1 inline-block text-xs font-medium text-[var(--color-ink-muted)] underline-offset-2 hover:underline"
          >
            ← {t('common.backToList')}
          </Link>
        ) : null}
        <h1 className="ui-page-title">{title}</h1>
        {subtitle ? <p className="ui-page-sub">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}

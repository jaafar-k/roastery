import type { LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button, buttonVariants } from './button'
import { useActionLayout } from './action-layout'
import { cn } from '@/lib/utils'

type Props = {
  icon: LucideIcon
  label: string
  onClick?: () => void
  to?: string
  variant?: 'primary' | 'secondary'
  disabled?: boolean
  className?: string
}

/** Header action that becomes an icon-only FAB on mobile. */
export function PageAction({
  icon: Icon,
  label,
  onClick,
  to,
  variant = 'secondary',
  disabled,
  className,
}: Props) {
  const layout = useActionLayout()

  if (layout === 'fab') {
    const fabClass = cn(
      'ui-fab',
      variant === 'primary' ? 'ui-fab-primary' : 'ui-fab-secondary',
      className,
    )
    if (to) {
      return (
        <Link to={to} className={fabClass} aria-label={label} title={label}>
          <Icon className="size-5" aria-hidden />
        </Link>
      )
    }
    return (
      <button
        type="button"
        className={fabClass}
        aria-label={label}
        title={label}
        disabled={disabled}
        onClick={onClick}
      >
        <Icon className="size-5" aria-hidden />
      </button>
    )
  }

  if (to) {
    return (
      <Link
        to={to}
        className={cn(buttonVariants({ variant, size: 'sm' }), className)}
        aria-label={label}
      >
        <Icon className="size-4" aria-hidden />
        {label}
      </Link>
    )
  }

  return (
    <Button
      type="button"
      variant={variant}
      size="sm"
      disabled={disabled}
      className={className}
      onClick={onClick}
    >
      <Icon className="size-4" aria-hidden />
      {label}
    </Button>
  )
}

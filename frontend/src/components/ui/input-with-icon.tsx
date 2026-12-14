import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Input } from './input'

type Props = InputHTMLAttributes<HTMLInputElement> & {
  icon: LucideIcon
  /** Optional trailing control (e.g. clear). */
  trailing?: ReactNode
}

/** Text field with a leading icon inset in the control. */
export const InputWithIcon = forwardRef<HTMLInputElement, Props>(function InputWithIcon(
  { icon: Icon, trailing, className, ...props },
  ref,
) {
  return (
    <div className="relative">
      <Icon
        className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-[var(--color-ink-muted)]"
        aria-hidden
      />
      <Input ref={ref} className={cn('ps-10', trailing && 'pe-10', className)} {...props} />
      {trailing ? (
        <div className="absolute end-2 top-1/2 -translate-y-1/2">{trailing}</div>
      ) : null}
    </div>
  )
})

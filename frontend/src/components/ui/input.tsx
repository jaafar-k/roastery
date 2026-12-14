import { forwardRef, type InputHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return (
      <input
        ref={ref}
        className={cn(
          'h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-line-strong)] bg-[var(--color-surface-raised)] px-3.5 text-[var(--color-ink)] shadow-[inset_0_1px_2px_rgb(42_26_20_/_3%)] transition-colors placeholder:text-[var(--color-ink-muted)] hover:border-[var(--color-secondary-strong)] focus:border-[var(--color-accent)] disabled:opacity-50',
          className,
        )}
        {...props}
      />
    )
  },
)

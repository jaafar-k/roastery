import { ChevronDown, Plus, X, type LucideIcon } from 'lucide-react'
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { usePresence } from '@/hooks/use-presence'
import { isRtlLocale, normalizeLocale } from '@/i18n/locale'
import { useActionLayout } from './action-layout'
import { Button, buttonVariants } from './button'
import { Drawer } from './drawer'
import { cn, isInsideSelectMenu } from '@/lib/utils'

type Props = {
  label?: string
  icon?: LucideIcon
  /** When set, shows a primary Add button that opens the full create page. */
  fullFormTo?: string
  fullFormLabel?: string
  /**
   * Preferred horizontal growth from the trigger.
   * `start` = LTR opens right, RTL opens left (logical start).
   * `end` = opposite direction.
   */
  align?: 'start' | 'end'
  className?: string
  children: (api: { close: () => void }) => ReactNode
}

const PANEL_WIDTH_PX = 352 // ~22rem
const VIEWPORT_GAP_PX = 8

type PanelPlacement = {
  top: number
  left: number
  width: number
}

/** Quick-add panel under a button; on mobile, hides quick UI and shows icon FABs. */
export function QuickAddPopover({
  label,
  icon: Icon,
  fullFormTo,
  fullFormLabel,
  align = 'start',
  className,
  children,
}: Props) {
  const { t, i18n } = useTranslation()
  const rtl = isRtlLocale(normalizeLocale(i18n.language))
  const layout = useActionLayout()
  const [open, setOpen] = useState(false)
  const { mounted: panelMounted, shown: panelShown } = usePresence(open && layout !== 'fab')
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [placement, setPlacement] = useState<PanelPlacement | null>(null)
  const panelId = useId()
  const actionLabel = fullFormLabel ?? label ?? t('common.add')

  function updatePlacement() {
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const width = Math.min(PANEL_WIDTH_PX, window.innerWidth - VIEWPORT_GAP_PX * 2)

    // Logical start: LTR grow right from trigger start; RTL grow left from trigger start.
    const preferStart = align === 'start'
    let left: number
    if (preferStart) {
      // Anchor at inline-start of trigger
      left = rtl ? rect.right - width : rect.left
    } else {
      // Anchor at inline-end of trigger
      left = rtl ? rect.left : rect.right - width
    }

    // Keep fully on-screen
    left = Math.min(Math.max(VIEWPORT_GAP_PX, left), window.innerWidth - width - VIEWPORT_GAP_PX)

    setPlacement({
      top: rect.bottom + 8,
      left,
      width,
    })
  }

  useLayoutEffect(() => {
    if (!open || layout === 'fab') {
      setPlacement(null)
      return
    }
    updatePlacement()
    function onReposition() {
      updatePlacement()
    }
    window.addEventListener('resize', onReposition)
    window.addEventListener('scroll', onReposition, true)
    return () => {
      window.removeEventListener('resize', onReposition)
      window.removeEventListener('scroll', onReposition, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- place when open / dir / align change
  }, [open, layout, align, rtl])

  useEffect(() => {
    if (!open || layout === 'fab') return

    function onPointerDown(e: MouseEvent) {
      const target = e.target as Node
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return
      if (isInsideSelectMenu(target)) return
      setOpen(false)
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, layout])

  // Mobile FAB: no quick form — full-page link, or icon that opens a sheet for one-off actions
  if (layout === 'fab') {
    if (fullFormTo) {
      return (
        <Link
          to={fullFormTo}
          className={cn('ui-fab ui-fab-primary', className)}
          aria-label={actionLabel}
          title={actionLabel}
        >
          <Plus className="size-5" aria-hidden />
        </Link>
      )
    }

    const FabIcon = Icon ?? Plus
    return (
      <>
        <button
          type="button"
          className={cn('ui-fab ui-fab-secondary', className)}
          aria-label={label ?? t('common.add')}
          title={label ?? t('common.add')}
          onClick={() => setOpen(true)}
        >
          <FabIcon className="size-5" aria-hidden />
        </button>
        <Drawer open={open} title={label ?? t('common.add')} onClose={() => setOpen(false)}>
          {children({ close: () => setOpen(false) })}
        </Drawer>
      </>
    )
  }

  const panelStyle: CSSProperties | undefined = placement
    ? {
        position: 'fixed',
        top: placement.top,
        left: placement.left,
        width: placement.width,
        zIndex: 60,
      }
    : undefined

  const panel =
    panelMounted && placement
      ? createPortal(
          <div
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-label={label ?? t('common.quickAdd')}
            style={panelStyle}
            className={cn(
              'ui-pop rounded-[var(--radius-lg)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] p-3 shadow-[var(--shadow-lift)]',
              align === 'end' ? 'ui-pop-end' : 'ui-pop-start',
              panelShown && 'ui-pop-open',
            )}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-sm font-medium">{label ?? t('common.quickAdd')}</p>
              <button
                type="button"
                className="inline-grid size-8 place-items-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] hover:bg-[var(--color-accent-soft)]"
                aria-label={t('common.close')}
                onClick={() => setOpen(false)}
              >
                <X className="size-4" />
              </button>
            </div>
            {children({ close: () => setOpen(false) })}
          </div>,
          document.body,
        )
      : null

  return (
    <div className={cn('inline-flex items-center gap-2', className)}>
      <div ref={rootRef} className="relative">
        <Button
          ref={triggerRef}
          type="button"
          size="sm"
          variant="secondary"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
        >
          {Icon ? <Icon className="size-4" aria-hidden /> : null}
          {label ?? t('common.quickAdd')}
          <ChevronDown className={cn('size-3.5 opacity-70 transition-transform', open && 'rotate-180')} />
        </Button>
        {panel}
      </div>

      {fullFormTo ? (
        <Link to={fullFormTo} className={cn(buttonVariants({ variant: 'primary', size: 'sm' }))}>
          <Plus className="size-4" />
          {fullFormLabel ?? t('common.add')}
        </Link>
      ) : null}
    </div>
  )
}

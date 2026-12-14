import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Money } from '@/components/ui/money'
import { formatMoney, isRtlLocale, normalizeLocale } from '@/i18n/locale'
import { cn } from '@/lib/utils'

export type DailySalesPoint = {
  date: string
  saleCount: number
  total: number
  profit: number
}

type Props = {
  days: DailySalesPoint[]
  loading?: boolean
  className?: string
}

const W = 560
const H = 168
const PAD_Y = 14
const PAD_X_AXIS = 44
const PAD_X_EDGE = 12
const PAD_BOTTOM = 28

export function DailySalesChart({ days, loading, className }: Props) {
  const { t, i18n } = useTranslation()
  const locale = normalizeLocale(i18n.language)
  const rtl = isRtlLocale(locale)
  const [hover, setHover] = useState<number | null>(null)

  // Y labels sit on the start side (left in LTR, right in RTL)
  const padLeft = rtl ? PAD_X_EDGE : PAD_X_AXIS
  const padRight = rtl ? PAD_X_AXIS : PAD_X_EDGE
  const plotW = W - padLeft - padRight
  const plotH = H - PAD_Y - PAD_BOTTOM
  const gap = days.length > 1 ? plotW / (days.length - 1) : plotW

  const { minY, range, ticks } = useMemo(() => {
    const profits = days.map((d) => d.profit)
    const min = Math.min(0, ...profits)
    const max = Math.max(0, ...profits)
    const lo = min
    const hi = max === min ? max + 1 : max
    return {
      minY: lo,
      range: Math.max(1e-9, hi - lo || 1),
      ticks: buildYTicks(lo, hi),
    }
  }, [days])

  const yAt = (value: number) => PAD_Y + plotH - ((value - minY) / range) * plotH
  // Arabic: time runs right → left (oldest on the right)
  const xAt = (i: number) => {
    const slot = rtl ? days.length - 1 - i : i
    return days.length === 1 ? padLeft + plotW / 2 : padLeft + slot * gap
  }
  const zeroY = yAt(0)
  const axisX = rtl ? W - padRight : padLeft
  const plotLeft = padLeft
  const plotRight = W - padRight

  const points = useMemo(
    () => days.map((d, i) => ({ x: xAt(i), y: yAt(d.profit) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- xAt/yAt derived from days/scale/rtl
    [days, minY, range, gap, plotW, rtl, padLeft],
  )

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x} ${zeroY} L ${points[0].x} ${zeroY} Z`
      : ''

  const labelEvery = days.length > 14 ? 3 : days.length > 10 ? 2 : 1

  if (loading) {
    return (
      <div className={cn('flex h-44 items-center justify-center text-sm text-[var(--color-ink-muted)]', className)}>
        {t('common.loading')}
      </div>
    )
  }

  if (days.length === 0) {
    return (
      <div className={cn('flex h-44 items-center justify-center text-sm text-[var(--color-ink-muted)]', className)}>
        {t('dashboard.salesChartEmpty')}
      </div>
    )
  }

  const active = hover != null ? days[hover] : days[days.length - 1]
  const activeIdx = hover ?? days.length - 1
  const profitNegative = active.profit < 0

  return (
    <div className={cn('space-y-2', className)} dir={rtl ? 'rtl' : 'ltr'}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs text-[var(--color-ink-muted)]">
            {formatDayLabel(active.date, locale, { weekday: true })}
          </div>
          <Money
            usd={active.profit}
            className={cn(
              'text-lg font-semibold tracking-tight',
              profitNegative ? 'text-[var(--color-danger)]' : 'text-[var(--color-ink)]',
            )}
          />
        </div>
        <div className="text-end text-xs text-[var(--color-ink-muted)]">
          <div>{t('dashboard.saleCount', { count: active.saleCount })}</div>
          <div>
            {t('dashboard.salesChartRevenue')}: <Money usd={active.total} className="inline font-medium text-[var(--color-ink)]" />
          </div>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-44 w-full"
        role="img"
        aria-label={t('dashboard.salesChartTitle')}
      >
        {ticks.map((tick) => {
          const y = yAt(tick)
          const isZero = tick === 0
          return (
            <g key={tick}>
              <line
                x1={plotLeft}
                x2={plotRight}
                y1={y}
                y2={y}
                stroke="var(--color-line)"
                strokeWidth={isZero ? 1 : 0.75}
                strokeDasharray={isZero ? undefined : '3 3'}
                opacity={isZero ? 1 : 0.7}
              />
              <text
                x={rtl ? plotRight + 6 : plotLeft - 6}
                y={y + 3}
                textAnchor={rtl ? 'start' : 'end'}
                className="fill-[var(--color-ink-muted)]"
                style={{ fontSize: 9 }}
              >
                {formatAxisMoney(tick, locale)}
              </text>
            </g>
          )
        })}

        {/* Y-axis line */}
        <line
          x1={axisX}
          x2={axisX}
          y1={PAD_Y}
          y2={PAD_Y + plotH}
          stroke="var(--color-line)"
          strokeWidth={1}
        />

        {areaPath ? (
          <path
            d={areaPath}
            fill="color-mix(in srgb, var(--color-accent) 16%, transparent)"
            stroke="none"
          />
        ) : null}

        {linePath ? (
          <path
            d={linePath}
            fill="none"
            stroke="var(--color-accent)"
            strokeWidth={2.25}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null}

        {points.map((p, i) => {
          const isActive = i === activeIdx
          const slot = rtl ? days.length - 1 - i : i
          const hitX = days.length === 1 || slot === 0 ? padLeft : p.x - gap / 2
          const hitW =
            days.length === 1 ? plotW : slot === days.length - 1 ? gap / 2 + padRight : gap
          return (
            <g key={days[i].date}>
              <circle
                cx={p.x}
                cy={p.y}
                r={isActive ? 4.5 : 3}
                fill={isActive ? 'var(--color-accent)' : 'var(--color-surface)'}
                stroke="var(--color-accent)"
                strokeWidth={2}
              />
              <rect
                x={hitX}
                y={PAD_Y}
                width={hitW}
                height={plotH}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                tabIndex={0}
                role="button"
                aria-label={`${formatDayLabel(days[i].date, locale, { weekday: true })}: ${formatMoney(days[i].profit, locale)}`}
              />
              {i % labelEvery === 0 || i === days.length - 1 ? (
                <text
                  x={p.x}
                  y={H - 8}
                  textAnchor="middle"
                  className="fill-[var(--color-ink-muted)]"
                  style={{ fontSize: 10 }}
                >
                  {formatDayLabel(days[i].date, locale, { short: true })}
                </text>
              ) : null}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/** Compact USD tick labels for the Y-axis. */
function formatAxisMoney(value: number, locale: string) {
  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  const tag = locale === 'ar' ? 'ar' : 'en'
  if (abs >= 1000) {
    return `${sign}$${new Intl.NumberFormat(tag, { maximumFractionDigits: 1 }).format(abs / 1000)}k`
  }
  return `${sign}$${new Intl.NumberFormat(tag, {
    maximumFractionDigits: abs >= 100 ? 0 : abs >= 10 ? 1 : 2,
  }).format(abs)}`
}

/** min, 0 (if in range), max — deduped. */
function buildYTicks(minY: number, maxY: number): number[] {
  const ticks = [maxY]
  if (minY < 0 && maxY > 0) ticks.push(0)
  if (minY !== maxY) ticks.push(minY)
  return [...new Set(ticks.map((v) => Math.round(v * 100) / 100))]
}

function formatDayLabel(
  isoDate: string,
  locale: string,
  opts?: { short?: boolean; weekday?: boolean },
) {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number)
  const date = new Date(y, m - 1, d)
  if (opts?.weekday) {
    return new Intl.DateTimeFormat(locale === 'ar' ? 'ar' : 'en', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }).format(date)
  }
  if (opts?.short) {
    return new Intl.DateTimeFormat(locale === 'ar' ? 'ar' : 'en', {
      day: 'numeric',
    }).format(date)
  }
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar' : 'en', {
    month: 'short',
    day: 'numeric',
  }).format(date)
}

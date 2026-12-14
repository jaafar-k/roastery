import { useMemo, useState } from 'react'

export type SortDir = 'asc' | 'desc'

type Accessor<T> = (item: T) => string | number | null | undefined

type Options<T, Sorts extends Record<string, Accessor<T>>> = {
  searchKeys: Accessor<T>[]
  sorts: Sorts
  defaultSort: keyof Sorts & string
  defaultDir?: SortDir
  filter?: (item: T) => boolean
}

/** Client-side search + sort for list pages that share the unified toolbar. */
export function useListControls<T, Sorts extends Record<string, Accessor<T>>>(
  items: T[],
  options: Options<T, Sorts>,
) {
  type SortKey = keyof Sorts & string
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<SortKey>(options.defaultSort)
  const [dir, setDir] = useState<SortDir>(options.defaultDir ?? 'asc')
  const { searchKeys, sorts, filter } = options

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    let next = filter ? items.filter(filter) : items
    if (q) {
      next = next.filter((item) =>
        searchKeys.some((key) => String(key(item) ?? '').toLowerCase().includes(q)),
      )
    }
    const accessor = sorts[sort] as Accessor<T>
    const factor = dir === 'asc' ? 1 : -1
    return [...next].sort((a, b) => {
      const av = accessor(a)
      const bv = accessor(b)
      if (av == null && bv == null) return 0
      if (av == null) return 1
      if (bv == null) return -1
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * factor
      return (
        String(av).localeCompare(String(bv), undefined, { sensitivity: 'base', numeric: true }) *
        factor
      )
    })
  }, [items, search, sort, dir, searchKeys, sorts, filter])

  function toggleDir() {
    setDir((d) => (d === 'asc' ? 'desc' : 'asc'))
  }

  return {
    search,
    setSearch,
    sort,
    setSort,
    dir,
    setDir,
    toggleDir,
    items: filtered,
    count: filtered.length,
  }
}

import { useCallback, useMemo, useState } from 'react'

export function useRowSelection<T extends string = string>(ids: T[]) {
  const [selected, setSelected] = useState<Set<T>>(() => new Set())

  const idSet = useMemo(() => new Set(ids), [ids])

  // Drop selections that are no longer in the list
  const visibleSelected = useMemo(() => {
    const next = new Set<T>()
    for (const id of selected) {
      if (idSet.has(id)) next.add(id)
    }
    return next
  }, [selected, idSet])

  const selectedCount = visibleSelected.size
  const allSelected = ids.length > 0 && selectedCount === ids.length
  const someSelected = selectedCount > 0 && !allSelected

  const isSelected = useCallback((id: T) => visibleSelected.has(id), [visibleSelected])

  const toggle = useCallback((id: T) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const toggleAll = useCallback(() => {
    setSelected((prev) => {
      const allIn = ids.length > 0 && ids.every((id) => prev.has(id))
      return allIn ? new Set() : new Set(ids)
    })
  }, [ids])

  const clear = useCallback(() => setSelected(new Set()), [])

  const selectedIds = useMemo(() => [...visibleSelected], [visibleSelected])

  return {
    selectedIds,
    selectedCount,
    allSelected,
    someSelected,
    isSelected,
    toggle,
    toggleAll,
    clear,
  }
}

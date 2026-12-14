import { useCallback, useEffect, useState } from 'react'

export function usePagination(defaultPageSize = 12) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSizeState] = useState(defaultPageSize)

  const setPageSize = useCallback((size: number) => {
    setPageSizeState(size)
    setPage(1)
  }, [])

  const resetPage = useCallback(() => setPage(1), [])

  return { page, setPage, pageSize, setPageSize, resetPage }
}

/** Reset to page 1 when filters/search change. */
export function useResetPageOnChange(resetPage: () => void, deps: unknown[]) {
  useEffect(() => {
    resetPage()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional filter deps
  }, deps)
}

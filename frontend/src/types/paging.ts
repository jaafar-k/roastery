export type PagedResult<T> = {
  items: T[]
  page: number
  pageSize: number
  totalCount: number
}

export const PAGE_SIZE_OPTIONS = [12, 25, 50, 100] as const

import { createContext, useContext } from 'react'

export type ActionLayout = 'toolbar' | 'fab'

const ActionLayoutContext = createContext<ActionLayout>('toolbar')

export function ActionLayoutProvider({
  value,
  children,
}: {
  value: ActionLayout
  children: React.ReactNode
}) {
  return <ActionLayoutContext.Provider value={value}>{children}</ActionLayoutContext.Provider>
}

export function useActionLayout(): ActionLayout {
  return useContext(ActionLayoutContext)
}

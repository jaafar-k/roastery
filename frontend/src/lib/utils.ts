import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Portaled select menus live on document.body, outside parent overlays. */
export function isInsideSelectMenu(target: EventTarget | null) {
  return target instanceof Element && target.closest('.ui-select-menu') != null
}

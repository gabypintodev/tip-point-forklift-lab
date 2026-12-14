import { emptyDesign, type Design } from '../sim/parts.ts'

export interface Save {
  stars: Record<string, number>
  designs: Record<string, Design>
  last: Design | null
  muted: boolean
}

const KEY = 'tip-point-save-v2'

export function loadSave(): Save {
  const fresh: Save = { stars: {}, designs: {}, last: null, muted: false }
  try {
    return { ...fresh, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return fresh
  }
}

export function writeSave(save: Save): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save))
  } catch {
    // Private browsing: progress just lasts for this visit.
  }
}

export const copyDesign = (d: Design | null | undefined): Design => d ? { ...emptyDesign(), ...d, deck: [...d.deck] } : emptyDesign()

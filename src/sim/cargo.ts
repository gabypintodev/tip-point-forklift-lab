/** Cargo that is packed onto a pallet. Sizes are in grid cells. */
export const CELL = 0.3
export const PALLET_COLUMNS = 4
export const PALLET_WIDTH = CELL * PALLET_COLUMNS
export const POCKET = 0.26
export const DECK_HEIGHT = 0.1
export const PALLET_HEIGHT = POCKET + DECK_HEIGHT
export const PALLET_MASS = 40
export const MAX_PACK_ROWS = 5

export type ItemKind = 'parts' | 'iron' | 'box' | 'plank' | 'tower' | 'glass'

export interface ItemType { name: string; w: number; h: number; mass: number }

export const ITEMS: Record<ItemKind, ItemType> = {
  box: { name: 'Toy box', w: 1, h: 1, mass: 30 },
  parts: { name: 'Gear crate', w: 2, h: 1, mass: 220 },
  iron: { name: 'Iron block', w: 1, h: 1, mass: 260 },
  plank: { name: 'Long crate', w: 3, h: 1, mass: 150 },
  tower: { name: 'Tall tank', w: 1, h: 2, mass: 120 },
  glass: { name: 'Lens case', w: 2, h: 1, mass: 60 },
}

/** An item placed on a pallet: its left column and the height of its bottom, in cells. */
export interface Placed { kind: ItemKind; column: number; row: number }

/** Gravity packing: an item dropped at a column rests on the highest thing under it. */
export function restingRow(packed: Placed[], kind: ItemKind, column: number): number {
  const { w } = ITEMS[kind]
  return packed.reduce((top, p) => {
    const under = p.column < column + w && column < p.column + ITEMS[p.kind].w
    return under ? Math.max(top, p.row + ITEMS[p.kind].h) : top
  }, 0)
}

export const cargoMass = (items: ItemKind[]): number =>
  items.reduce((sum, k) => sum + ITEMS[k].mass, PALLET_MASS)

/** Centre of mass of a packed pallet, in metres from its left edge and bottom. */
export function packedCentre(packed: Placed[]): { x: number; y: number; m: number } {
  let m = PALLET_MASS
  let x = (PALLET_WIDTH / 2) * PALLET_MASS
  let y = (POCKET + DECK_HEIGHT / 2) * PALLET_MASS
  for (const p of packed) {
    const t = ITEMS[p.kind]
    m += t.mass
    x += (p.column + t.w / 2) * CELL * t.mass
    y += (PALLET_HEIGHT + (p.row + t.h / 2) * CELL) * t.mass
  }
  return { x: x / m, y: y / m, m }
}

/** Return the mission cargo items that have not yet been placed on the pallet. */
export function waitingCargo(all: ItemKind[], placed: Placed[]): ItemKind[] {
  const left = [...all]
  for (const p of placed) {
    const idx = left.indexOf(p.kind)
    if (idx >= 0) left.splice(idx, 1)
  }
  return left
}

/** True when no other placed item rests on top of `placed[index]`. */
export function isTopItem(placed: Placed[], index: number): boolean {
  const a = placed[index]
  return !placed.some((b) =>
    b !== a
    && b.row >= a.row + ITEMS[a.kind].h
    && b.column < a.column + ITEMS[a.kind].w
    && a.column < b.column + ITEMS[b.kind].w,
  )
}

/**
 * A stacked item is wobbly when its horizontal centre is not bracketed
 * by the outermost edges of the items supporting it from below.
 */
export function isWobbly(placed: Placed[], item: Placed): boolean {
  if (item.row === 0) return false
  const centre = item.column + ITEMS[item.kind].w / 2
  const under = placed.filter((q) =>
    q.row + ITEMS[q.kind].h === item.row
    && q.column < item.column + ITEMS[item.kind].w
    && item.column < q.column + ITEMS[q.kind].w,
  )
  if (!under.length) return true
  const leftEdge = Math.min(...under.map((q) => q.column))
  const rightEdge = Math.max(...under.map((q) => q.column + ITEMS[q.kind].w))
  return !(leftEdge < centre && centre < rightEdge)
}

/** Return the resting row if `kind` fits at `column`, or `null` if it exceeds `maxRows`. */
export function canPlaceItem(placed: Placed[], kind: ItemKind, column: number, maxRows = MAX_PACK_ROWS): number | null {
  const row = restingRow(placed, kind, column)
  return row + ITEMS[kind].h <= maxRows ? row : null
}

/** Pick the lowest, most-centred column available for keyboard/tap auto-packing. */
export function bestAutoColumn(placed: Placed[], kind: ItemKind): number {
  const columns = Array.from({ length: PALLET_COLUMNS - ITEMS[kind].w + 1 }, (_, c) => c)
  const distFromMid = (c: number) => Math.abs(c + ITEMS[kind].w / 2 - PALLET_COLUMNS / 2)
  columns.sort((a, b) => restingRow(placed, kind, a) - restingRow(placed, kind, b) || distFromMid(a) - distFromMid(b))
  return columns[0]
}

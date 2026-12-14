/** Cargo that is packed onto a pallet. Sizes are in grid cells. */
export const CELL = 0.3
export const PALLET_COLUMNS = 4
export const PALLET_WIDTH = CELL * PALLET_COLUMNS
export const POCKET = 0.26
export const DECK_HEIGHT = 0.1
export const PALLET_HEIGHT = POCKET + DECK_HEIGHT
export const PALLET_MASS = 40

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

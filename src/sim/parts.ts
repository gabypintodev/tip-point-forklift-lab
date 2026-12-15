/** Every buildable part. Units: kilograms, metres, newtons. */

export type ChassisId = 'compact' | 'standard' | 'long'
export type WheelId = 'smooth' | 'grippy'
export type MotorId = 'mini' | 'turbo'
export type MastId = 'short' | 'tall'
export type ForkId = 'stubby' | 'longfork'
export type DeckId = 'battery' | 'weight'
export type SliderId = 'slider-light' | 'slider-heavy'
export type PartId = ChassisId | WheelId | MotorId | MastId | ForkId | DeckId | SliderId
export type SlotKind = 'chassis' | 'wheels' | 'motor' | 'mast' | 'forks' | 'deck' | 'slider'

export interface Part {
  id: PartId
  slot: SlotKind
  name: string
  mass: number
  cost: number
  hint: string
}

export const CHASSIS = {
  compact: { id: 'compact', slot: 'chassis', name: 'Short chassis', mass: 350, cost: 2, hint: '2 deck spots · short lever', wheelbase: 1.2, deckSlots: 2 },
  standard: { id: 'standard', slot: 'chassis', name: 'Medium chassis', mass: 500, cost: 3, hint: '3 deck spots', wheelbase: 1.6, deckSlots: 3 },
  long: { id: 'long', slot: 'chassis', name: 'Long chassis', mass: 700, cost: 4, hint: '4 deck spots · long lever', wheelbase: 2.1, deckSlots: 4 },
} as const

export const WHEELS = {
  smooth: { id: 'smooth', slot: 'wheels', name: 'Smooth tyres', mass: 60, cost: 1, hint: 'Cheap · slippery when wet', dryGrip: 0.6, wetGrip: 0.12 },
  grippy: { id: 'grippy', slot: 'wheels', name: 'Grippy tyres', mass: 100, cost: 2, hint: 'Deep tread · holds on wet', dryGrip: 0.9, wetGrip: 0.55 },
} as const

export const MOTORS = {
  mini: { id: 'mini', slot: 'motor', name: 'Mini motor', mass: 100, cost: 1, hint: 'Pushes with 2,500 N', force: 2500, speed: 1.3 },
  turbo: { id: 'turbo', slot: 'motor', name: 'Power motor', mass: 180, cost: 3, hint: 'Pushes with 6,000 N', force: 6000, speed: 1.8 },
} as const

export const MASTS = {
  short: { id: 'short', slot: 'mast', name: 'Short mast', mass: 180, cost: 1, hint: 'Lifts to 1.3 m', reach: 1.3 },
  tall: { id: 'tall', slot: 'mast', name: 'Tall mast', mass: 320, cost: 3, hint: 'Lifts to 3.0 m · heavy', reach: 3.0 },
} as const

export const FORKS = {
  stubby: { id: 'stubby', slot: 'forks', name: 'Short forks', mass: 60, cost: 1, hint: '0.8 m long', length: 0.8 },
  longfork: { id: 'longfork', slot: 'forks', name: 'Long forks', mass: 110, cost: 2, hint: '1.4 m long', length: 1.4 },
} as const

export const DECK = {
  battery: { id: 'battery', slot: 'deck', name: 'Battery', mass: 250, cost: 1, hint: 'Powers the truck · you need one' },
  weight: { id: 'weight', slot: 'deck', name: 'Counterweight', mass: 250, cost: 1, hint: 'A solid iron block' },
} as const

/** A weight on a rail that the driver moves while driving. */
export const SLIDERS = {
  'slider-light': { id: 'slider-light', slot: 'slider', name: 'Light slider', mass: 150, cost: 1, hint: 'Move it while you drive' },
  'slider-heavy': { id: 'slider-heavy', slot: 'slider', name: 'Heavy slider', mass: 350, cost: 2, hint: 'Stronger, but heavier' },
} as const

export const PARTS: Record<PartId, Part> = { ...CHASSIS, ...WHEELS, ...MOTORS, ...MASTS, ...FORKS, ...DECK, ...SLIDERS }

export interface Design {
  chassis: ChassisId | null
  wheels: WheelId | null
  motor: MotorId | null
  mast: MastId | null
  forks: ForkId | null
  deck: (DeckId | null)[]
  slider: SliderId | null
}

export const emptyDesign = (): Design => ({ chassis: null, wheels: null, motor: null, mast: null, forks: null, deck: [], slider: null })

/** Truck geometry, measured from the front axle: +x is forward, +y is up. */
export const WHEEL_RADIUS = 0.3
export const MAST_FACE = 0.4
export const FORK_THICKNESS = 0.08
export const BODY_FRONT = 0.24
export const REAR_OVERHANG = 0.45
export const DRIVER_MASS = 80
export const DRIVER_X = -0.2

export const deckSlotX = (chassis: ChassisId, index: number): number =>
  -(CHASSIS[chassis].wheelbase + 0.15) + index * 0.52

/** Where the sliding weight sits: 0 is fully forward, 1 is fully back. */
export const sliderX = (chassis: ChassisId, position: number): number => {
  const base = CHASSIS[chassis].wheelbase
  const front = -base * 0.25
  return front + (-(base + 0.55) - front) * position
}

export interface Mass { m: number; x: number; y: number }

/** Masses carried by the chassis itself; mast, forks and wheels are separate moving bodies. */
export function chassisMasses(design: Design, slide: number): Mass[] {
  if (!design.chassis) return []
  const base = CHASSIS[design.chassis].wheelbase
  const masses: Mass[] = [
    { m: CHASSIS[design.chassis].mass, x: -base * 0.55, y: 0.5 },
    { m: DRIVER_MASS, x: DRIVER_X, y: 1.3 },
  ]
  if (design.motor) masses.push({ m: MOTORS[design.motor].mass, x: -base * 0.5, y: 0.45 })
  design.deck.forEach((id, i) => {
    if (id) masses.push({ m: DECK[id].mass, x: deckSlotX(design.chassis!, i), y: 0.95 })
  })
  if (design.slider) masses.push({ m: SLIDERS[design.slider].mass, x: sliderX(design.chassis, slide), y: 0.5 })
  return masses
}

export function truckMasses(design: Design, forkHeight: number, slide = 0.5): Mass[] {
  if (!design.chassis) return []
  const masses = chassisMasses(design, slide)
  if (design.wheels) masses.push({ m: WHEELS[design.wheels].mass, x: -CHASSIS[design.chassis].wheelbase / 2, y: WHEEL_RADIUS })
  if (design.mast) masses.push({ m: MASTS[design.mast].mass, x: 0.25, y: MASTS[design.mast].reach * 0.5 + 0.2 })
  if (design.forks) masses.push({ m: FORKS[design.forks].mass, x: MAST_FACE + FORKS[design.forks].length * 0.35, y: forkHeight })
  return masses
}

export function designCost(design: Design): number {
  return [design.chassis, design.wheels, design.motor, design.mast, design.forks, design.slider, ...design.deck]
    .reduce((sum, id) => sum + (id ? PARTS[id].cost : 0), 0)
}

export function totalMass(masses: Mass[]): number {
  return masses.reduce((sum, p) => sum + p.m, 0)
}

export function centreOfMass(masses: Mass[]): Mass {
  const m = totalMass(masses)
  if (m === 0) return { m: 0, x: 0, y: 0 }
  return {
    m,
    x: masses.reduce((s, p) => s + p.m * p.x, 0) / m,
    y: masses.reduce((s, p) => s + p.m * p.y, 0) / m,
  }
}

/**
 * Total mass, centre of mass, and specific rotational inertia about that centre
 * for a composite rigid body. Reuses `centreOfMass` to avoid duplicating the weighted sum.
 */
export function momentOfInertia(masses: Mass[]): { m: number; cx: number; cy: number; about: number } {
  const { m, x: cx, y: cy } = centreOfMass(masses)
  if (m === 0) return { m: 0, cx: 0, cy: 0, about: 0 }
  const about = masses.reduce((s, p) => s + p.m * ((p.x - cx) ** 2 + (p.y - cy) ** 2), 0) / m
  return { m, cx, cy, about }
}

export function missingParts(design: Design): string[] {
  const missing: string[] = []
  if (!design.chassis) return ['a chassis']
  if (!design.wheels) missing.push('tyres')
  if (!design.motor) missing.push('a motor')
  if (!design.deck.includes('battery')) missing.push('a battery')
  if (!design.mast) missing.push('a mast')
  if (!design.forks) missing.push('forks')
  return missing
}

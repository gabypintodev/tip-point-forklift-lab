import type { ItemKind, Placed } from './cargo.ts'

export interface Block { x0: number; x1: number; y0: number; y1: number; kind: 'shelf' | 'lorry' }

export interface Level {
  id: string
  title: string
  concept: string
  brief: string
  lesson: string
  width: number
  start: number
  /** Ground height as [x, y] points, joined by straight lines. */
  ground: [number, number][]
  wet?: [number, number]
  blocks: Block[]
  /** Small ridges in the floor. */
  bumps?: number[]
  /** A plank on a pivot that the truck has to drive across. */
  seesaw?: { x: number; length: number; height: number }
  pallet: number
  cargo: ItemKind[]
  /** How the cargo is stacked if the player does not pack it. */
  preset?: Placed[]
  goal: { x0: number; x1: number; y: number }
  budget: number | null
  par?: number
  /** Heaviest truck plus cargo the floor can hold. */
  limit?: number
}

const flat = (width: number): [number, number][] => [[0, 0], [width, 0]]

export const LEVELS: Level[] = [
  {
    id: 'first-shift', title: 'First shift', concept: 'Build a machine',
    brief: 'Slide the forks under the pallet, lift, and carry the toys to the green zone without spilling them.',
    lesson: 'A forklift is a system: a battery for energy, a motor and tyres for motion, a mast and forks for lifting.',
    width: 12, start: 3, ground: flat(12), blocks: [], pallet: 5.2,
    cargo: ['box', 'box', 'box', 'box'],
    preset: [0, 1, 2, 3].map((column) => ({ kind: 'box' as const, column, row: 0 })),
    goal: { x0: 8.4, x1: 11.6, y: 0 }, budget: 13, par: 9,
  },
  {
    id: 'bumpy-road', title: 'Bumpy road', concept: 'Stack it to stay',
    brief: 'Pack the pallet yourself, then carry it over the speed bumps. Anything that falls off is lost.',
    lesson: 'A low, wide, centred stack has a low centre of gravity, so shaking cannot tip it easily.',
    width: 14, start: 2.8, ground: flat(14), blocks: [], bumps: [8, 9.2], pallet: 5.2,
    cargo: ['parts', 'parts', 'tower', 'tower', 'box', 'box'],
    goal: { x0: 10.6, x1: 13.6, y: 0 }, budget: 13, par: 10,
  },
  {
    id: 'seesaw', title: 'See-saw bridge', concept: 'Pivots and balance',
    brief: 'Cross the rocking bridge. Watch what happens when you pass the middle. Tilt the mast back and go gently.',
    lesson: 'A see-saw turns toward the side with more weight × distance. When your truck passes the pivot, the other end goes down.',
    width: 16, start: 2.8, ground: flat(16), blocks: [], seesaw: { x: 9, length: 4.6, height: 0.24 }, pallet: 4.8,
    cargo: ['parts', 'tower', 'box', 'box'],
    goal: { x0: 12.6, x1: 15.6, y: 0 }, budget: 13, par: 10,
  },
  {
    id: 'heavy-metal', title: 'Heavy metal', concept: 'Counterweight',
    brief: 'Get the iron onto the lorry. The floor is weak, so you cannot just add every weight. Use your sliding weight!',
    lesson: 'Turning force = weight × distance from the pivot. Moving a weight further back does the job of a heavier one.',
    width: 13, start: 2.8, ground: flat(13),
    blocks: [{ x0: 9, x1: 12.4, y0: 0, y1: 0.7, kind: 'lorry' }], pallet: 5.2,
    cargo: ['iron', 'iron', 'iron', 'iron', 'parts'],
    goal: { x0: 9, x1: 12.4, y: 0.7 }, budget: 14, par: 11, limit: 3400,
  },
  {
    id: 'sky-shelf', title: 'Sky shelf', concept: 'Height and inertia',
    brief: 'Put the lenses on the top shelf. Carry them low, raise them only when close, and start and stop softly.',
    lesson: 'Loads try to keep doing what they were doing (inertia). The higher they are, the more easily the stack and the truck tip.',
    width: 13, start: 2.8, ground: flat(13),
    blocks: [{ x0: 9.4, x1: 11.8, y0: 1.95, y1: 2.07, kind: 'shelf' }], pallet: 5.2,
    cargo: ['glass', 'glass', 'iron', 'iron'],
    goal: { x0: 9.4, x1: 11.8, y: 2.07 }, budget: 14, par: 12,
  },
  {
    id: 'rainy-ramp', title: 'Rainy ramp', concept: 'Force and friction',
    brief: 'Climb the wet ramp. Only the front wheels push, so think about where your sliding weight should be.',
    lesson: 'Tyres push only as hard as friction allows: grip × weight on the driving wheels. Balance decides how much weight they get.',
    width: 15, start: 2.8, ground: [[0, 0], [7.4, 0], [10.8, 0.55], [15, 0.55]], wet: [7.4, 10.8], blocks: [], pallet: 5,
    cargo: ['parts', 'parts', 'iron', 'iron'],
    goal: { x0: 11.6, x1: 14.8, y: 0.55 }, budget: 14, par: 12,
  },
  {
    id: 'free-lab', title: 'Free lab', concept: 'Experiment',
    brief: 'No budget and no limits. Build anything, pack any cargo, and test your own ideas.',
    lesson: 'Good engineers change one thing at a time, then compare what happens.',
    width: 17, start: 2.8, ground: flat(17),
    blocks: [{ x0: 13.8, x1: 16.2, y0: 1.95, y1: 2.07, kind: 'shelf' }],
    bumps: [7.6], seesaw: { x: 10.8, length: 3.6, height: 0.2 }, pallet: 5,
    cargo: ['iron', 'iron', 'parts', 'parts', 'plank', 'tower', 'tower', 'box', 'box', 'glass'],
    goal: { x0: 13.8, x1: 16.2, y: 2.07 }, budget: null,
  },
]

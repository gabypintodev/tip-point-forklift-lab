/** A careful robot driver used to prove that missions can be completed. */
import { PALLET_WIDTH, restingRow, type ItemKind, type Placed } from '../src/sim/cargo.ts'
import { LEVELS, type Level } from '../src/sim/levels.ts'
import { FORKS, MAST_FACE, type Design } from '../src/sim/parts.ts'
import { MIN_FORK, createSim, forkHeight, groundAt, idle, speed, step, type Input, type Sim } from '../src/sim/sim.ts'

export const level = (id: string): Level => LEVELS.find((l) => l.id === id)!
export const build = (d: Partial<Design>): Design => ({
  chassis: 'standard', wheels: 'smooth', motor: 'mini', mast: 'short', forks: 'longfork',
  deck: ['battery', null, null], slider: null, ...d,
})
export function pack(list: [ItemKind, number][]): Placed[] {
  const out: Placed[] = []
  for (const [kind, column] of list) out.push({ kind, column, row: restingRow(out, kind, column) })
  return out
}

export function until(sim: Sim, input: () => Partial<Input>, done: () => boolean, seconds = 30): boolean {
  for (let i = 0; i < seconds * 120; i++) {
    if (done() || sim.tipped) return done()
    step(sim, { ...idle(), ...input() })
  }
  return done()
}

export const wait = (sim: Sim, seconds: number) => until(sim, () => ({}), () => false, seconds)
export const forks = (sim: Sim, height: number) => until(sim,
  () => ({ lift: height > forkHeight(sim) ? 1 : -1 }),
  () => Math.abs(forkHeight(sim) - height) < 0.012, 12)
export const slide = (sim: Sim, to: number) => until(sim, () => ({ slide: to > sim.slide ? 1 : -1 }), () => Math.abs(sim.slide - to) < 0.01, 4)
export const tilt = (sim: Sim, to: number) => until(sim, () => ({ tilt: to > sim.tiltTarget ? 1 : -1 }), () => Math.abs(sim.tiltTarget - to) < 0.002, 4)
export const driveTo = (sim: Sim, x: number, gentle = 0.6, seconds = 40) => until(sim,
  () => ({ drive: Math.max(-gentle, Math.min(gentle, (x - sim.chassis.getPosition().x) * 0.7)) }),
  () => Math.abs(x - sim.chassis.getPosition().x) < 0.05 && Math.abs(speed(sim)) < 0.05, seconds)

export interface Plan { slide?: number; tilt?: number; speed?: number }

export function deliver(design: Design, id: string, packed: Placed[], plan: Plan = {}): Sim {
  const l = level(id)
  const sim = createSim(design, l, packed)
  wait(sim, 0.5)
  forks(sim, 0.18)
  if (design.slider) slide(sim, plan.slide ?? 0.6)
  driveTo(sim, l.pallet - MAST_FACE - 0.05)
  const rest = l.goal.y - groundAt(l, l.goal.x0 + 0.5)
  forks(sim, 0.55)
  tilt(sim, plan.tilt ?? 0.08)
  wait(sim, 0.5)
  const offset = () => sim.pallet.getPosition().x - sim.chassis.getPosition().x
  const target = (l.goal.x0 + l.goal.x1) / 2 - PALLET_WIDTH / 2
  if (rest > 0.3) {
    driveTo(sim, l.goal.x0 - offset() - PALLET_WIDTH - 0.4, plan.speed)
    forks(sim, rest + 0.5)
    driveTo(sim, Math.min(target, l.goal.x0 + 0.35) - offset(), 0.3)
  } else {
    driveTo(sim, target - offset(), plan.speed)
  }
  wait(sim, 0.5)
  tilt(sim, 0)
  forks(sim, Math.max(MIN_FORK + 0.01, l.goal.y - groundAt(l, sim.chassis.getPosition().x) + 0.17))
  wait(sim, 0.4)
  driveTo(sim, sim.chassis.getPosition().x - FORKS[design.forks!].length - 0.3, 0.4)
  wait(sim, 2)
  return sim
}

export function report(sim: Sim): string {
  const c = sim.chassis.getPosition()
  const p = sim.pallet.getPosition()
  return `x=${c.x.toFixed(2)} a=${sim.chassis.getAngle().toFixed(3)} fh=${forkHeight(sim).toFixed(2)} pallet=(${p.x.toFixed(2)},${p.y.toFixed(2)},${sim.pallet.getAngle().toFixed(2)}) tipped=${sim.tipped} spilled=${sim.spilled} wheelies=${sim.wheelies} won=${sim.won} t=${sim.time.toFixed(0)}`
}

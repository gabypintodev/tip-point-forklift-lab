/**
 * Read-only physics and geometry queries over the simulation state.
 * Keeping these here separates physics math from both ECS mutation systems and Canvas rendering.
 */
import type { Body } from 'planck'
import { POCKET } from './cargo.ts'
import type { Level } from './levels.ts'
import { clamp } from './math.ts'
import type { Sim } from './sim.ts'

export const PLANK_THICKNESS = 0.1

/** Interpolate ground surface height `y` at world `x`. */
export function groundAt(level: Level, x: number): number {
  const pts = level.ground
  if (x <= pts[0][0]) return pts[0][1]
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i]
    const [x0, y0] = pts[i - 1]
    if (x <= x1) return y0 + (y1 - y0) * ((x - x0) / (x1 - x0))
  }
  return pts[pts.length - 1][1]
}

/** Pivot height and resting slant that put the low end of a see-saw level with the floor. */
export function plankGeometry(seesaw: { length: number; height: number }): { pivot: number; slant: number } {
  const half = seesaw.length / 2
  return { pivot: seesaw.height, slant: Math.asin((seesaw.height + PLANK_THICKNESS / 2 - 0.012) / half) }
}

/** Height of the fork's top surface above the floor under the front axle. */
export const forkHeight = (sim: Sim): number =>
  sim.carriage.getPosition().y - groundAt(sim.level, sim.chassis.getPosition().x)

/** Current horizontal speed of the truck chassis in m/s. */
export const speed = (sim: Sim): number => sim.chassis.getLinearVelocity().x

/** True when `body` is actively touching another fixture (optionally matching `userData`). */
export function touching(body: Body, data?: string): boolean {
  for (let edge = body.getContactList(); edge; edge = edge.next ?? null) {
    if (!edge.contact.isTouching()) continue
    if (!data) return true
    const a = edge.contact.getFixtureA()
    const b = edge.contact.getFixtureB()
    if ((a.getBody() === body ? b : a).getUserData() === data) return true
  }
  return false
}

/** Combined centre of gravity of the truck and whatever pallet/cargo it is currently lifting. */
export function centreOfGravity(sim: Sim): { x: number; y: number; carrying: boolean } {
  const bodies = [sim.chassis, sim.mast, sim.carriage, sim.front, sim.rear]
  const p = sim.pallet.getPosition()
  const fork = sim.carriage.getPosition()
  const carrying = p.y > groundAt(sim.level, p.x) + 0.04
    && Math.abs(p.y + POCKET - fork.y) < 0.25
    && p.x < fork.x + 1.4
    && !sim.level.blocks.some((b) => Math.abs(p.y - b.y1) < 0.03 && p.x >= b.x0 - 0.1)

  if (carrying) {
    bodies.push(sim.pallet, ...sim.cargo.filter((c) => !c.spilled).map((c) => c.body))
  }

  let m = 0, x = 0, y = 0
  for (const body of bodies) {
    const centre = body.getWorldCenter()
    const mass = body.getMass()
    m += mass
    x += mass * centre.x
    y += mass * centre.y
  }
  return { x: x / m, y: y / m, carrying }
}

/** Where the combined centre of gravity sits between rear (0) and front (1) axles. */
export function balanceShare(sim: Sim): { share: number; clamped: number; state: 'front-heavy!' | 'back-heavy' | 'steady' } {
  const centre = centreOfGravity(sim)
  const rear = sim.rear.getPosition().x
  const front = sim.front.getPosition().x
  const share = (centre.x - rear) / (front - rear)
  const clamped = clamp(share, 0, 1)
  const state = share > 0.86 ? 'front-heavy!' : share < 0.3 ? 'back-heavy' : 'steady'
  return { share, clamped, state }
}

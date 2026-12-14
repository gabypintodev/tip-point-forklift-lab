/**
 * The forklift world, built on Planck (Box2D). Chassis, wheels, mast, carriage, pallet and every
 * piece of cargo are rigid bodies, so tipping, sliding, wobbling and falling all emerge from forces.
 */
import { Box, Circle, Polygon, PrismaticJoint, RevoluteJoint, Vec2, WheelJoint, World, type Body } from 'planck'
import { CELL, DECK_HEIGHT, ITEMS, PALLET_HEIGHT, PALLET_MASS, PALLET_WIDTH, POCKET, type ItemKind, type Placed } from './cargo.ts'
import type { Level } from './levels.ts'
import {
  BODY_FRONT, CHASSIS, FORKS, MASTS, MAST_FACE, MOTORS, REAR_OVERHANG, WHEELS, WHEEL_RADIUS,
  chassisMasses, type Design,
} from './parts.ts'

export const G = 9.81
export const STEP = 1 / 120
export const FORK_THICKNESS = 0.08
export const MIN_FORK = 0.13
export const PLANK_THICKNESS = 0.1
export const BUMP_HEIGHT = 0.04
export const TILT_BACK = 0.14
export const TILT_FORWARD = -0.04

/** Collision categories: the pallet's feet stand on the floor but let the forks pass. */
const GROUND = 1, TRUCK = 2, FORK = 4, DECK = 8, FEET = 16, CARGO = 32

export interface Input { drive: number; lift: number; tilt: number; slide: number; slow?: boolean }
export const idle = (): Input => ({ drive: 0, lift: 0, tilt: 0, slide: 0 })

export type SimEvent = 'spill' | 'wheelie' | 'tip' | 'spin' | 'success'

export interface CargoBody { kind: ItemKind; body: Body; spilled: boolean }

export interface Sim {
  design: Design
  level: Level
  world: World
  chassis: Body
  front: Body
  rear: Body
  mast: Body
  carriage: Body
  pallet: Body
  cargo: CargoBody[]
  plank: Body | null
  lift: PrismaticJoint
  tiltJoint: RevoluteJoint
  motor: WheelJoint
  /** Sliding weight position: 0 forward, 1 back. */
  slide: number
  targetSpeed: number
  tiltTarget: number
  events: SimEvent[]
  wheelies: number
  airTime: number
  restTime: number
  spinTime: number
  time: number
  tipped: boolean
  spilled: boolean
  won: boolean
  spinning: boolean
}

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

const rect = (x0: number, y0: number, x1: number, y1: number) =>
  new Box((x1 - x0) / 2, (y1 - y0) / 2, new Vec2((x0 + x1) / 2, (y0 + y1) / 2))

function setMass(body: Body, mass: number, cx: number, cy: number, spread: number): void {
  // Planck measures rotational inertia about the body origin.
  body.setMassData({ mass, center: new Vec2(cx, cy), I: mass * (spread + cx * cx + cy * cy) })
}

function weighChassis(sim: Sim): void {
  const masses = chassisMasses(sim.design, sim.slide)
  const m = masses.reduce((s, p) => s + p.m, 0)
  const cx = masses.reduce((s, p) => s + p.m * p.x, 0) / m
  const cy = masses.reduce((s, p) => s + p.m * p.y, 0) / m
  const about = masses.reduce((s, p) => s + p.m * ((p.x - cx) ** 2 + (p.y - cy) ** 2), 0) / m
  setMass(sim.chassis, m, cx, cy, about + 0.1)
}

function buildGround(world: World, level: Level): Body {
  const ground = world.createBody({ type: 'static' })
  const solid = (shape: Box | Polygon) =>
    ground.createFixture({ shape, friction: 1, filterCategoryBits: GROUND, userData: 'ground' })
  const pts: [number, number][] = [[-3, level.ground[0][1]], ...level.ground, [level.width + 3, level.ground.at(-1)![1]]]
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]
    const [x1, y1] = pts[i]
    if (x1 > x0) solid(new Polygon([new Vec2(x0, y0 - 1), new Vec2(x1, y1 - 1), new Vec2(x1, y1), new Vec2(x0, y0)]))
  }
  solid(rect(-1, 0, 0, 5))
  solid(rect(level.width, 0, level.width + 1, 5))
  for (const b of level.blocks) solid(rect(b.x0, b.y0, b.x1, b.y1))
  for (const x of level.bumps ?? []) {
    solid(new Polygon([new Vec2(x - 0.3, 0), new Vec2(x + 0.3, 0), new Vec2(x + 0.07, BUMP_HEIGHT), new Vec2(x - 0.07, BUMP_HEIGHT)]))
  }
  return ground
}

export function createSim(design: Design, level: Level, packed: Placed[]): Sim {
  const world = new World({ gravity: new Vec2(0, -G) })
  const ground = buildGround(world, level)
  const base = CHASSIS[design.chassis!].wheelbase
  const x = level.start
  const y = groundAt(level, x)
  const reach = MASTS[design.mast!].reach
  const length = FORKS[design.forks!].length
  const tyres = WHEELS[design.wheels!]

  const chassis = world.createBody({ type: 'dynamic', position: new Vec2(x, y), allowSleep: false })
  chassis.createFixture({ shape: rect(-base - REAR_OVERHANG, 0.17, BODY_FRONT, 0.82), density: 1, friction: 0.4, filterCategoryBits: TRUCK, filterMaskBits: GROUND | CARGO | FEET | DECK })

  const wheelMass = tyres.mass / 2 + 40
  const wheel = (dx: number) => {
    const body = world.createBody({ type: 'dynamic', position: new Vec2(x + dx, y + WHEEL_RADIUS), allowSleep: false })
    body.createFixture({ shape: new Circle(WHEEL_RADIUS), density: wheelMass / (Math.PI * WHEEL_RADIUS ** 2), friction: tyres.dryGrip, filterCategoryBits: TRUCK, filterMaskBits: GROUND, userData: 'wheel' })
    return body
  }
  const front = wheel(0)
  const rear = wheel(-base)
  const suspension = (body: Body, driven: boolean) => world.createJoint(new WheelJoint(
    { frequencyHz: 12, dampingRatio: 0.9, enableMotor: driven, maxMotorTorque: 0, motorSpeed: 0 },
    chassis, body, body.getPosition(), new Vec2(0, 1),
  ))!
  const motor = suspension(front, true)
  suspension(rear, false)

  const mastBase = new Vec2(x + 0.25, y + 0.3)
  const mast = world.createBody({ type: 'dynamic', position: mastBase, allowSleep: false })
  setMass(mast, MASTS[design.mast!].mass, 0, reach / 2, (reach * reach) / 12)
  const tiltJoint = world.createJoint(new RevoluteJoint(
    { enableLimit: true, lowerAngle: TILT_FORWARD, upperAngle: TILT_BACK, enableMotor: true, maxMotorTorque: 2e5, motorSpeed: 0 },
    chassis, mast, mastBase,
  ))!

  const startFork = 0.5
  const carriage = world.createBody({ type: 'dynamic', position: new Vec2(x + MAST_FACE, y + startFork), allowSleep: false })
  const part = (x0: number, y0: number, x1: number, y1: number, mass: number) => carriage.createFixture({
    shape: rect(x0, y0, x1, y1), density: mass / ((x1 - x0) * (y1 - y0)), friction: 0.9,
    filterCategoryBits: FORK, filterMaskBits: GROUND | DECK | CARGO, userData: 'fork',
  })
  part(0, -FORK_THICKNESS, length, 0, 40)
  part(-0.1, -FORK_THICKNESS, 0, 0.85, 110)
  const lift = world.createJoint(new PrismaticJoint(
    { enableLimit: true, lowerTranslation: MIN_FORK - startFork, upperTranslation: reach - startFork, enableMotor: true, maxMotorForce: 6e4, motorSpeed: 0 },
    mast, carriage, carriage.getPosition(), new Vec2(0, 1),
  ))!

  // Pallet: a deck on two feet, leaving a pocket for the forks.
  const floor = groundAt(level, level.pallet)
  const pallet = world.createBody({ type: 'dynamic', position: new Vec2(level.pallet, floor) })
  const density = PALLET_MASS / (PALLET_WIDTH * DECK_HEIGHT + 0.28 * POCKET)
  const wood = (x0: number, y0: number, x1: number, y1: number, category: number) => pallet.createFixture({
    shape: rect(x0, y0, x1, y1), density, friction: 0.9, filterCategoryBits: category, userData: 'pallet',
  })
  wood(0, POCKET, PALLET_WIDTH, PALLET_HEIGHT, DECK)
  wood(0, 0, 0.14, POCKET, FEET)
  wood(PALLET_WIDTH - 0.14, 0, PALLET_WIDTH, POCKET, FEET)

  const cargo: CargoBody[] = packed.map(({ kind, column, row }) => {
    const t = ITEMS[kind]
    const w = t.w * CELL - 0.01
    const h = t.h * CELL
    const body = world.createBody({ type: 'dynamic', position: new Vec2(level.pallet + (column + t.w / 2) * CELL, floor + PALLET_HEIGHT + row * CELL + h / 2 + 0.002) })
    body.createFixture({ shape: new Box(w / 2, h / 2), density: t.mass / (w * h), friction: 0.7, filterCategoryBits: CARGO, userData: 'cargo' })
    return { kind, body, spilled: false }
  })

  let plank: Body | null = null
  if (level.seesaw) {
    const { x: px, length: len } = level.seesaw
    const { pivot, slant } = plankGeometry(level.seesaw)
    // The near end starts flush with the floor, ready to be driven onto.
    plank = world.createBody({ type: 'dynamic', position: new Vec2(px, pivot), allowSleep: false, angularDamping: 1.5 })
    plank.createFixture({ shape: new Box(len / 2, PLANK_THICKNESS / 2), density: 350 / (len * PLANK_THICKNESS), friction: 1, filterCategoryBits: GROUND, filterMaskBits: TRUCK | FORK | DECK | FEET | CARGO, userData: 'plank' })
    world.createJoint(new RevoluteJoint({ enableLimit: true, lowerAngle: -slant, upperAngle: slant }, ground, plank, new Vec2(px, pivot)))
    plank.setAngle(slant)
  }

  const sim: Sim = {
    design, level, world, chassis, front, rear, mast, carriage, pallet, cargo, plank, lift, tiltJoint, motor,
    slide: 0.5, targetSpeed: 0, tiltTarget: 0, events: [],
    wheelies: 0, airTime: 0, restTime: 0, spinTime: 0, time: 0,
    tipped: false, spilled: false, won: false, spinning: false,
  }
  weighChassis(sim)

  // Wet floor: replace the tyre's grip where it meets the wet stretch.
  world.on('pre-solve', (contact) => {
    const a = contact.getFixtureA()
    const b = contact.getFixtureB()
    const tyre = a.getUserData() === 'wheel' ? a : b.getUserData() === 'wheel' ? b : null
    if (!tyre || !level.wet) return
    const at = tyre.getBody().getPosition().x
    contact.setFriction(at > level.wet[0] && at < level.wet[1] ? tyres.wetGrip : tyres.dryGrip)
  })
  return sim
}

/** Height of the fork's top surface above the floor under the front axle. */
export const forkHeight = (sim: Sim): number =>
  sim.carriage.getPosition().y - groundAt(sim.level, sim.chassis.getPosition().x)

export const speed = (sim: Sim): number => sim.chassis.getLinearVelocity().x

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

export function step(sim: Sim, input: Input, dt = STEP): void {
  sim.time += dt
  const { design, level } = sim
  const motor = MOTORS[design.motor!]
  const live = !sim.tipped && !sim.won

  if (live && input.slide && design.slider) {
    sim.slide = Math.min(1, Math.max(0, sim.slide + Math.sign(input.slide) * 0.55 * dt))
    weighChassis(sim)
  }

  // Front wheels only. The target speed ramps gently; pushing against the motion brakes harder.
  const wanted = live ? Math.max(-1, Math.min(1, input.drive)) * (input.slow ? 0.45 : motor.speed) : 0
  const braking = wanted * sim.targetSpeed < 0
  const rate = (braking ? 2.4 : 0.8) * dt
  sim.targetSpeed += Math.max(-rate, Math.min(rate, wanted - sim.targetSpeed))
  sim.motor.setMotorSpeed(-sim.targetSpeed / WHEEL_RADIUS)
  sim.motor.setMaxMotorTorque(motor.force * WHEEL_RADIUS * (wanted === 0 || braking ? 1.6 : 1))

  sim.lift.setMotorSpeed(live ? Math.sign(input.lift) * 0.55 : 0)
  if (live) sim.tiltTarget = Math.max(TILT_FORWARD, Math.min(TILT_BACK, sim.tiltTarget + Math.sign(input.tilt) * 0.09 * dt))
  sim.tiltJoint.setMotorSpeed((sim.tiltTarget - sim.tiltJoint.getJointAngle()) * 8)

  sim.world.step(dt, 24, 8)

  const angle = sim.chassis.getAngle()
  const x = sim.chassis.getPosition().x
  const base = CHASSIS[design.chassis!].wheelbase
  const slope = Math.atan2(groundAt(level, x) - groundAt(level, x - base), base)
  // On the see-saw the truck is meant to lean with the plank.
  const lean = sim.plank && level.seesaw && Math.abs(x - level.seesaw.x) < level.seesaw.length / 2 + base ? 0.22 : 0

  if ((!touching(sim.front) || !touching(sim.rear)) && Math.abs(angle - slope) > 0.045 + lean) {
    sim.airTime += dt
    if (sim.airTime > 0.25 && sim.airTime - dt <= 0.25) {
      sim.wheelies++
      sim.events.push('wheelie')
    }
  } else sim.airTime = 0

  // Wheel surface speed far from road speed means the tyres are slipping.
  const slip = Math.abs(-sim.front.getAngularVelocity() * WHEEL_RADIUS - speed(sim))
  sim.spinTime = slip > 0.35 ? sim.spinTime + dt : 0
  const spinning = sim.spinTime > 0.25
  if (spinning && !sim.spinning) sim.events.push('spin')
  sim.spinning = spinning

  if (!sim.tipped && Math.abs(angle - slope) > 0.4 + lean) {
    sim.tipped = true
    sim.events.push('tip')
  }

  for (const item of sim.cargo) {
    if (!item.spilled && (touching(item.body, 'ground') || touching(item.body, 'plank'))) {
      item.spilled = true
      sim.spilled = true
      sim.events.push('spill')
    }
  }

  // Delivered: everything still, in the zone, on the right surface and clear of the forks.
  const { goal } = level
  const p = sim.pallet.getPosition()
  const settled = !sim.tipped && !sim.spilled && !touching(sim.carriage, 'pallet') && !touching(sim.carriage, 'cargo')
    && p.x >= goal.x0 - 0.05 && p.x + PALLET_WIDTH <= goal.x1 + 0.05 && Math.abs(p.y - goal.y) < 0.08
    && Math.abs(sim.pallet.getAngle()) < 0.08
    && [sim.pallet, ...sim.cargo.map((c) => c.body)].every((b) => b.getLinearVelocity().length() < 0.08)
  sim.restTime = settled ? sim.restTime + dt : 0
  if (!sim.won && sim.restTime > 0.5) {
    sim.won = true
    sim.events.push('success')
  }
}

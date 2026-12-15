/**
 * Simulation world factory and ECS facade.
 * Builds Planck rigid bodies as ECS entities and advances them via `src/sim/systems.ts`.
 */
import { Box, Circle, Polygon, PrismaticJoint, RevoluteJoint, Vec2, WheelJoint, World, type Body } from 'planck'
import { EcsWorld } from '../ecs/world.ts'
import { CELL, DECK_HEIGHT, ITEMS, PALLET_HEIGHT, PALLET_MASS, PALLET_WIDTH, POCKET, type Placed } from './cargo.ts'
import { createSimComponents, type CargoComp, type SimComponents, type SimEntities } from './components.ts'
import type { Level } from './levels.ts'
import {
  BODY_FRONT, CHASSIS, FORKS, FORK_THICKNESS, MASTS, MAST_FACE, MOTORS, REAR_OVERHANG, WHEELS, WHEEL_RADIUS,
  type Design,
} from './parts.ts'
import { PLANK_THICKNESS, groundAt, plankGeometry } from './queries.ts'
import { runSystems, setBodyMass, weighChassis } from './systems.ts'

export { FORK_THICKNESS }
export { PLANK_THICKNESS, forkHeight, groundAt, plankGeometry, speed, touching } from './queries.ts'

export const G = 9.81
export const STEP = 1 / 120
export const MIN_FORK = 0.13
export const BUMP_HEIGHT = 0.04
export const TILT_BACK = 0.14
export const TILT_FORWARD = -0.04

/** Collision categories: pallet feet stand on the floor while letting forks pass underneath. */
const GROUND = 1, TRUCK = 2, FORK = 4, DECK = 8, FEET = 16, CARGO = 32

export interface Input { drive: number; lift: number; tilt: number; slide: number; slow?: boolean }
export const idle = (): Input => ({ drive: 0, lift: 0, tilt: 0, slide: 0 })

export type SimEvent = 'spill' | 'wheelie' | 'tip' | 'spin' | 'success'
export type CargoBody = CargoComp

export interface Sim {
  design: Design
  level: Level
  world: World
  ecs: EcsWorld
  comps: SimComponents
  entities: SimEntities
  chassis: Body
  front: Body
  rear: Body
  mast: Body
  carriage: Body
  pallet: Body
  cargo: CargoComp[]
  plank: Body | null
  events: SimEvent[]
  time: number
  spilled: boolean
  /** Sliding weight position (0 forward, 1 back), backed by `ChassisComp`. */
  slide: number
  readonly targetSpeed: number
  readonly tiltTarget: number
  readonly wheelies: number
  readonly tipped: boolean
  readonly won: boolean
  readonly spinning: boolean
}

const rect = (x0: number, y0: number, x1: number, y1: number) =>
  new Box((x1 - x0) / 2, (y1 - y0) / 2, new Vec2((x0 + x1) / 2, (y0 + y1) / 2))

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

/** Create a new physics simulation and populate its ECS world with truck, pallet, cargo, and scenery entities. */
export function createSim(design: Design, level: Level, packed: Placed[]): Sim {
  const world = new World({ gravity: new Vec2(0, -G) })
  const ecs = new EcsWorld()
  const comps = createSimComponents(ecs)

  const groundEntity = ecs.createEntity()
  const ground = buildGround(world, level)
  comps.body.set(groundEntity, { body: ground, role: 'ground' })

  const base = CHASSIS[design.chassis!].wheelbase
  const x = level.start
  const y = groundAt(level, x)
  const reach = MASTS[design.mast!].reach
  const length = FORKS[design.forks!].length
  const tyres = WHEELS[design.wheels!]
  const motorSpec = MOTORS[design.motor!]

  const chassisEntity = ecs.createEntity()
  const chassisBody = world.createBody({ type: 'dynamic', position: new Vec2(x, y), allowSleep: false })
  chassisBody.createFixture({
    shape: rect(-base - REAR_OVERHANG, 0.17, BODY_FRONT, 0.82),
    density: 1, friction: 0.4, filterCategoryBits: TRUCK, filterMaskBits: GROUND | CARGO | FEET | DECK,
  })
  comps.body.set(chassisEntity, { body: chassisBody, role: 'chassis' })
  const chassisComp = comps.chassis.set(chassisEntity, {
    wheelbase: base, slide: 0.5, targetSpeed: 0, airTime: 0, spinTime: 0, spinning: false, tipped: false, wheelies: 0,
  })

  const wheelMass = tyres.mass / 2 + 40
  const spawnWheel = (dx: number, driven: boolean) => {
    const entity = ecs.createEntity()
    const body = world.createBody({ type: 'dynamic', position: new Vec2(x + dx, y + WHEEL_RADIUS), allowSleep: false })
    body.createFixture({
      shape: new Circle(WHEEL_RADIUS),
      density: wheelMass / (Math.PI * WHEEL_RADIUS ** 2),
      friction: tyres.dryGrip, filterCategoryBits: TRUCK, filterMaskBits: GROUND, userData: 'wheel',
    })
    const joint = world.createJoint(new WheelJoint(
      { frequencyHz: 12, dampingRatio: 0.9, enableMotor: driven, maxMotorTorque: 0, motorSpeed: 0 },
      chassisBody, body, body.getPosition(), new Vec2(0, 1),
    ))!
    comps.body.set(entity, { body, role: 'wheel' })
    comps.wheel.set(entity, { driven, dryGrip: tyres.dryGrip, wetGrip: tyres.wetGrip, radius: WHEEL_RADIUS })
    if (driven) comps.motor.set(entity, { joint, maxForce: motorSpec.force, maxSpeed: motorSpec.speed })
    return { entity, body }
  }
  const frontWheel = spawnWheel(0, true)
  const rearWheel = spawnWheel(-base, false)

  const mastEntity = ecs.createEntity()
  const mastBase = new Vec2(x + 0.25, y + 0.3)
  const mastBody = world.createBody({ type: 'dynamic', position: mastBase, allowSleep: false })
  setBodyMass(mastBody, MASTS[design.mast!].mass, 0, reach / 2, (reach * reach) / 12)
  const tiltJoint = world.createJoint(new RevoluteJoint(
    { enableLimit: true, lowerAngle: TILT_FORWARD, upperAngle: TILT_BACK, enableMotor: true, maxMotorTorque: 2e5, motorSpeed: 0 },
    chassisBody, mastBody, mastBase,
  ))!
  comps.body.set(mastEntity, { body: mastBody, role: 'mast' })
  const mastComp = comps.mast.set(mastEntity, { reach, tiltJoint, tiltTarget: 0 })

  const carriageEntity = ecs.createEntity()
  const startFork = 0.5
  const carriageBody = world.createBody({ type: 'dynamic', position: new Vec2(x + MAST_FACE, y + startFork), allowSleep: false })
  const forkPart = (x0: number, y0: number, x1: number, y1: number, mass: number) => carriageBody.createFixture({
    shape: rect(x0, y0, x1, y1), density: mass / ((x1 - x0) * (y1 - y0)), friction: 0.9,
    filterCategoryBits: FORK, filterMaskBits: GROUND | DECK | CARGO, userData: 'fork',
  })
  forkPart(0, -FORK_THICKNESS, length, 0, 40)
  forkPart(-0.1, -FORK_THICKNESS, 0, 0.85, 110)
  const liftJoint = world.createJoint(new PrismaticJoint(
    { enableLimit: true, lowerTranslation: MIN_FORK - startFork, upperTranslation: reach - startFork, enableMotor: true, maxMotorForce: 6e4, motorSpeed: 0 },
    mastBody, carriageBody, carriageBody.getPosition(), new Vec2(0, 1),
  ))!
  comps.body.set(carriageEntity, { body: carriageBody, role: 'carriage' })
  comps.carriage.set(carriageEntity, { liftJoint })

  // Pallet: a deck on two feet, leaving a pocket underneath for the forks.
  const palletEntity = ecs.createEntity()
  const floor = groundAt(level, level.pallet)
  const palletBody = world.createBody({ type: 'dynamic', position: new Vec2(level.pallet, floor) })
  const density = PALLET_MASS / (PALLET_WIDTH * DECK_HEIGHT + 0.28 * POCKET)
  const wood = (x0: number, y0: number, x1: number, y1: number, category: number) => palletBody.createFixture({
    shape: rect(x0, y0, x1, y1), density, friction: 0.9, filterCategoryBits: category, userData: 'pallet',
  })
  wood(0, POCKET, PALLET_WIDTH, PALLET_HEIGHT, DECK)
  wood(0, 0, 0.14, POCKET, FEET)
  wood(PALLET_WIDTH - 0.14, 0, PALLET_WIDTH, POCKET, FEET)
  comps.body.set(palletEntity, { body: palletBody, role: 'pallet' })
  const palletComp = comps.pallet.set(palletEntity, { restTime: 0, won: false })

  const cargoEntities = [] as SimEntities['cargo']
  const cargoList: CargoComp[] = packed.map(({ kind, column, row }) => {
    const t = ITEMS[kind]
    const w = t.w * CELL - 0.01
    const h = t.h * CELL
    const body = world.createBody({
      type: 'dynamic',
      position: new Vec2(level.pallet + (column + t.w / 2) * CELL, floor + PALLET_HEIGHT + row * CELL + h / 2 + 0.002),
    })
    body.createFixture({ shape: new Box(w / 2, h / 2), density: t.mass / (w * h), friction: 0.7, filterCategoryBits: CARGO, userData: 'cargo' })
    const entity = ecs.createEntity()
    const comp: CargoComp = { kind, body, spilled: false }
    comps.body.set(entity, { body, role: 'cargo' })
    comps.cargo.set(entity, comp)
    cargoEntities.push(entity)
    return comp
  })

  let plankEntity: SimEntities['plank'] = null
  let plankBody: Body | null = null
  if (level.seesaw) {
    const { x: px, length: len, height } = level.seesaw
    const { pivot, slant } = plankGeometry(level.seesaw)
    // Start tilted so the near end sits flush with the floor, ready to drive onto.
    plankBody = world.createBody({ type: 'dynamic', position: new Vec2(px, pivot), allowSleep: false, angularDamping: 1.5 })
    plankBody.createFixture({
      shape: new Box(len / 2, PLANK_THICKNESS / 2), density: 350 / (len * PLANK_THICKNESS),
      friction: 1, filterCategoryBits: GROUND, filterMaskBits: TRUCK | FORK | DECK | FEET | CARGO, userData: 'plank',
    })
    world.createJoint(new RevoluteJoint({ enableLimit: true, lowerAngle: -slant, upperAngle: slant }, ground, plankBody, new Vec2(px, pivot)))
    plankBody.setAngle(slant)
    plankEntity = ecs.createEntity()
    comps.body.set(plankEntity, { body: plankBody, role: 'plank' })
    comps.seesaw.set(plankEntity, { length: len, height })
  }

  const sim: Sim = {
    design,
    level,
    world,
    ecs,
    comps,
    entities: {
      ground: groundEntity,
      chassis: chassisEntity,
      frontWheel: frontWheel.entity,
      rearWheel: rearWheel.entity,
      mast: mastEntity,
      carriage: carriageEntity,
      pallet: palletEntity,
      plank: plankEntity,
      cargo: cargoEntities,
    },
    chassis: chassisBody,
    front: frontWheel.body,
    rear: rearWheel.body,
    mast: mastBody,
    carriage: carriageBody,
    pallet: palletBody,
    cargo: cargoList,
    plank: plankBody,
    events: [],
    time: 0,
    spilled: false,
    get slide() { return chassisComp.slide },
    set slide(v: number) { chassisComp.slide = v },
    get targetSpeed() { return chassisComp.targetSpeed },
    get tiltTarget() { return mastComp.tiltTarget },
    get wheelies() { return chassisComp.wheelies },
    get tipped() { return chassisComp.tipped },
    get won() { return palletComp.won },
    get spinning() { return chassisComp.spinning },
  }

  weighChassis(sim)

  // Wet floor: replace tyre grip dynamically when a wheel rolls over the wet stretch.
  world.on('pre-solve', (contact) => {
    if (!level.wet) return
    const a = contact.getFixtureA()
    const b = contact.getFixtureB()
    const tyre = a.getUserData() === 'wheel' ? a : b.getUserData() === 'wheel' ? b : null
    if (!tyre) return
    const at = tyre.getBody().getPosition().x
    contact.setFriction(at > level.wet[0] && at < level.wet[1] ? tyres.wetGrip : tyres.dryGrip)
  })

  return sim
}

/** Advance the simulation by `dt` seconds through the ordered ECS systems pipeline. */
export function step(sim: Sim, input: Input, dt = STEP): void {
  sim.time += dt
  runSystems(sim, input, dt)
}

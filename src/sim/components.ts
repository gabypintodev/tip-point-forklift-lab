/**
 * Pure ECS component definitions for the forklift simulation.
 * Components hold only data—all behaviour lives in `src/sim/systems.ts`.
 */
import type { Body, PrismaticJoint, RevoluteJoint, WheelJoint } from 'planck'
import type { ComponentStore, EcsWorld, Entity } from '../ecs/world.ts'
import type { ItemKind } from './cargo.ts'

export type BodyRole = 'ground' | 'chassis' | 'wheel' | 'mast' | 'carriage' | 'pallet' | 'cargo' | 'plank'

/** Links an ECS entity to its Planck rigid body. */
export interface RigidBodyComp {
  body: Body
  role: BodyRole
}

/** Vehicle chassis state, sliding counterweight position, and stability counters. */
export interface ChassisComp {
  wheelbase: number
  /** Sliding counterweight position: 0 is fully forward, 1 is fully back. */
  slide: number
  targetSpeed: number
  airTime: number
  spinTime: number
  spinning: boolean
  tipped: boolean
  wheelies: number
}

/** Tyre grip parameters for dry and wet surfaces. */
export interface WheelComp {
  driven: boolean
  dryGrip: number
  wetGrip: number
  radius: number
}

/** Front-axle wheel motor joint and force/speed limits. */
export interface DriveMotorComp {
  joint: WheelJoint
  maxForce: number
  maxSpeed: number
}

/** Tilting mast joint and target angle. */
export interface MastComp {
  reach: number
  tiltJoint: RevoluteJoint
  tiltTarget: number
}

/** Vertical fork carriage prismatic joint. */
export interface CarriageComp {
  liftJoint: PrismaticJoint
}

/** Delivery pallet and win-condition settlement timer. */
export interface PalletComp {
  restTime: number
  won: boolean
}

/** Individual cargo block on the pallet. */
export interface CargoComp {
  kind: ItemKind
  body: Body
  spilled: boolean
}

/** Optional seesaw bridge plank. */
export interface SeesawComp {
  length: number
  height: number
}

/** All component stores registered on a simulation's `EcsWorld`. */
export interface SimComponents {
  body: ComponentStore<RigidBodyComp>
  chassis: ComponentStore<ChassisComp>
  wheel: ComponentStore<WheelComp>
  motor: ComponentStore<DriveMotorComp>
  mast: ComponentStore<MastComp>
  carriage: ComponentStore<CarriageComp>
  pallet: ComponentStore<PalletComp>
  cargo: ComponentStore<CargoComp>
  seesaw: ComponentStore<SeesawComp>
}

/** Named entity handles for direct lookup by systems, renderer, and tests. */
export interface SimEntities {
  ground: Entity
  chassis: Entity
  frontWheel: Entity
  rearWheel: Entity
  mast: Entity
  carriage: Entity
  pallet: Entity
  plank: Entity | null
  cargo: Entity[]
}

/** Register and return all simulation component stores on `ecs`. */
export function createSimComponents(ecs: EcsWorld): SimComponents {
  return {
    body: ecs.createStore<RigidBodyComp>('body'),
    chassis: ecs.createStore<ChassisComp>('chassis'),
    wheel: ecs.createStore<WheelComp>('wheel'),
    motor: ecs.createStore<DriveMotorComp>('motor'),
    mast: ecs.createStore<MastComp>('mast'),
    carriage: ecs.createStore<CarriageComp>('carriage'),
    pallet: ecs.createStore<PalletComp>('pallet'),
    cargo: ecs.createStore<CargoComp>('cargo'),
    seesaw: ecs.createStore<SeesawComp>('seesaw'),
  }
}

/**
 * Ordered ECS systems executed on every fixed simulation tick.
 * Each system operates on specific component stores in `sim.comps`.
 */
import { Vec2, type Body } from 'planck'
import { PALLET_WIDTH } from './cargo.ts'
import { clamp } from './math.ts'
import { WHEEL_RADIUS, chassisMasses, momentOfInertia } from './parts.ts'
import { groundAt, speed, touching } from './queries.ts'
import { TILT_BACK, TILT_FORWARD, type Input, type Sim } from './sim.ts'

/** Apply mass, centre of mass, and rotational inertia about the body origin (Planck convention). */
export function setBodyMass(body: Body, mass: number, cx: number, cy: number, spread: number): void {
  body.setMassData({ mass, center: new Vec2(cx, cy), I: mass * (spread + cx * cx + cy * cy) })
}

/** Recompute the chassis body's mass and inertia from its parts and current slider position. */
export function weighChassis(sim: Sim): void {
  const chassis = sim.comps.chassis.require(sim.entities.chassis)
  const body = sim.comps.body.require(sim.entities.chassis).body
  const { m, cx, cy, about } = momentOfInertia(chassisMasses(sim.design, chassis.slide))
  setBodyMass(body, m, cx, cy, about + 0.1)
}

/** 1. Move the sliding counterweight along its rail and update chassis inertia. */
export function sliderSystem(sim: Sim, input: Input, dt: number): void {
  const chassis = sim.comps.chassis.require(sim.entities.chassis)
  const live = !chassis.tipped && !sim.won
  if (!live || !input.slide || !sim.design.slider) return
  chassis.slide = clamp(chassis.slide + Math.sign(input.slide) * 0.55 * dt, 0, 1)
  weighChassis(sim)
}

/** 2. Ramp target drive speed and apply motor torque to driven wheel joints. */
export function driveControlSystem(sim: Sim, input: Input, dt: number): void {
  const chassis = sim.comps.chassis.require(sim.entities.chassis)
  const live = !chassis.tipped && !sim.won

  for (const [, motor] of sim.comps.motor.entries()) {
    // Front wheels only. Target speed ramps gently; reversing against motion brakes harder.
    const wanted = live ? clamp(input.drive, -1, 1) * (input.slow ? 0.45 : motor.maxSpeed) : 0
    const braking = wanted * chassis.targetSpeed < 0
    const rate = (braking ? 2.4 : 0.8) * dt
    chassis.targetSpeed += clamp(wanted - chassis.targetSpeed, -rate, rate)
    motor.joint.setMotorSpeed(-chassis.targetSpeed / WHEEL_RADIUS)
    motor.joint.setMaxMotorTorque(motor.maxForce * WHEEL_RADIUS * (wanted === 0 || braking ? 1.6 : 1))
  }
}

/** 3. Drive the vertical fork carriage and mast tilt joints. */
export function mastControlSystem(sim: Sim, input: Input, dt: number): void {
  const chassis = sim.comps.chassis.require(sim.entities.chassis)
  const live = !chassis.tipped && !sim.won

  for (const [, carriage] of sim.comps.carriage.entries()) {
    carriage.liftJoint.setMotorSpeed(live ? Math.sign(input.lift) * 0.55 : 0)
  }
  for (const [, mast] of sim.comps.mast.entries()) {
    if (live) {
      mast.tiltTarget = clamp(mast.tiltTarget + Math.sign(input.tilt) * 0.09 * dt, TILT_FORWARD, TILT_BACK)
    }
    mast.tiltJoint.setMotorSpeed((mast.tiltTarget - mast.tiltJoint.getJointAngle()) * 8)
  }
}

/** 4. Step the Planck rigid-body world. */
export function physicsStepSystem(sim: Sim, dt: number): void {
  sim.world.step(dt, 24, 8)
}

/** 5. Detect wheelies, tyre spin, and tipping from chassis angle and wheel contacts. */
export function stabilitySystem(sim: Sim, dt: number): void {
  const chassis = sim.comps.chassis.require(sim.entities.chassis)
  const chassisBody = sim.comps.body.require(sim.entities.chassis).body
  const frontBody = sim.comps.body.require(sim.entities.frontWheel).body
  const rearBody = sim.comps.body.require(sim.entities.rearWheel).body

  const angle = chassisBody.getAngle()
  const x = chassisBody.getPosition().x
  const base = chassis.wheelbase
  const slope = Math.atan2(groundAt(sim.level, x) - groundAt(sim.level, x - base), base)

  // On the see-saw the truck is meant to lean with the plank, so widen the tolerance there.
  const lean = sim.plank && sim.level.seesaw && Math.abs(x - sim.level.seesaw.x) < sim.level.seesaw.length / 2 + base ? 0.22 : 0

  if ((!touching(frontBody) || !touching(rearBody)) && Math.abs(angle - slope) > 0.045 + lean) {
    chassis.airTime += dt
    if (chassis.airTime > 0.25 && chassis.airTime - dt <= 0.25) {
      chassis.wheelies++
      sim.events.push('wheelie')
    }
  } else {
    chassis.airTime = 0
  }

  // Wheel surface speed far from road speed means the driven tyres are slipping.
  const slip = Math.abs(-frontBody.getAngularVelocity() * WHEEL_RADIUS - speed(sim))
  chassis.spinTime = slip > 0.35 ? chassis.spinTime + dt : 0
  const spinning = chassis.spinTime > 0.25
  if (spinning && !chassis.spinning) sim.events.push('spin')
  chassis.spinning = spinning

  if (!chassis.tipped && Math.abs(angle - slope) > 0.4 + lean) {
    chassis.tipped = true
    sim.events.push('tip')
  }
}

/** 6. Mark any cargo item that touches the floor or seesaw plank as spilled. */
export function cargoSpillSystem(sim: Sim): void {
  for (const [, item] of sim.comps.cargo.entries()) {
    if (!item.spilled && (touching(item.body, 'ground') || touching(item.body, 'plank'))) {
      item.spilled = true
      sim.spilled = true
      sim.events.push('spill')
    }
  }
}

/** 7. Check whether the pallet and all cargo have come to rest inside the delivery zone. */
export function deliveryGoalSystem(sim: Sim, dt: number): void {
  const chassis = sim.comps.chassis.require(sim.entities.chassis)
  const pallet = sim.comps.pallet.require(sim.entities.pallet)
  const palletBody = sim.comps.body.require(sim.entities.pallet).body
  const carriageBody = sim.comps.body.require(sim.entities.carriage).body
  const { goal } = sim.level
  const p = palletBody.getPosition()

  const settled = !chassis.tipped
    && !sim.spilled
    && !touching(carriageBody, 'pallet')
    && !touching(carriageBody, 'cargo')
    && p.x >= goal.x0 - 0.05
    && p.x + PALLET_WIDTH <= goal.x1 + 0.05
    && Math.abs(p.y - goal.y) < 0.08
    && Math.abs(palletBody.getAngle()) < 0.08
    && [palletBody, ...sim.cargo.map((c) => c.body)].every((b) => b.getLinearVelocity().length() < 0.08)

  pallet.restTime = settled ? pallet.restTime + dt : 0
  if (!pallet.won && pallet.restTime > 0.5) {
    pallet.won = true
    sim.events.push('success')
  }
}

/** Execute the full simulation pipeline for one fixed timestep. */
export function runSystems(sim: Sim, input: Input, dt: number): void {
  sliderSystem(sim, input, dt)
  driveControlSystem(sim, input, dt)
  mastControlSystem(sim, input, dt)
  physicsStepSystem(sim, dt)
  stabilitySystem(sim, dt)
  cargoSpillSystem(sim)
  deliveryGoalSystem(sim, dt)
}

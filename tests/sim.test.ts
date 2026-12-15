import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EcsWorld } from '../src/ecs/world.ts'
import { bestAutoColumn, canPlaceItem, cargoMass, isTopItem, isWobbly, waitingCargo, type Placed } from '../src/sim/cargo.ts'
import { MAST_FACE, designCost, totalMass, truckMasses, type Design } from '../src/sim/parts.ts'
import { createSim } from '../src/sim/sim.ts'
import { build, deliver, driveTo, forks, level, pack, report, slide, until, wait } from './pilot.ts'

const counterweighted = { deck: ['battery', 'weight', null] } as Partial<Design>

const solutions: Record<string, { design: Design; packed: Placed[] }> = {
  'first-shift': { design: build({}), packed: pack([['box', 0], ['box', 1], ['box', 2], ['box', 3]]) },
  'bumpy-road': { design: build(counterweighted), packed: pack([['parts', 0], ['parts', 2], ['tower', 1], ['tower', 2], ['box', 0], ['box', 3]]) },
  seesaw: { design: build(counterweighted), packed: pack([['parts', 1], ['tower', 0], ['box', 3], ['box', 1]]) },
  'heavy-metal': { design: build({ ...counterweighted, slider: 'slider-heavy' }), packed: pack([['iron', 0], ['iron', 1], ['iron', 2], ['iron', 3], ['parts', 1]]) },
  'sky-shelf': { design: build({ ...counterweighted, mast: 'tall', slider: 'slider-heavy' }), packed: pack([['iron', 1], ['iron', 2], ['glass', 1], ['glass', 1]]) },
  'rainy-ramp': { design: build({ motor: 'turbo', wheels: 'grippy', slider: 'slider-light' }), packed: pack([['parts', 0], ['parts', 2], ['iron', 1], ['iron', 2]]) },
}

for (const [id, { design, packed }] of Object.entries(solutions)) {
  test(`${id} can be completed within its limits`, () => {
    const l = level(id)
    assert.ok(designCost(design) <= l.budget!, `cost ${designCost(design)}`)
    if (l.limit) assert.ok(totalMass(truckMasses(design, 0.2)) + cargoMass(l.cargo) <= l.limit)
    assert.deepEqual(packed.map((p) => p.kind).sort(), [...l.cargo].sort(), 'packs exactly the mission cargo')
    const sim = deliver(design, id, packed)
    assert.ok(sim.won, report(sim))
  })
}

test('an idle truck and pallet stay put', () => {
  const { design, packed } = solutions['bumpy-road']
  const sim = createSim(design, level('bumpy-road'), packed)
  wait(sim, 5)
  assert.equal(sim.spilled, false)
  assert.ok(Math.abs(sim.chassis.getPosition().x - 2.8) < 0.05)
  assert.ok(Math.abs(sim.pallet.getPosition().x - 5.2) < 0.02)
})

test('forks slide into the pallet pocket without shoving it', () => {
  const sim = createSim(build({}), level('first-shift'), solutions['first-shift'].packed)
  forks(sim, 0.18)
  driveTo(sim, sim.level.pallet - MAST_FACE - 0.05)
  assert.ok(Math.abs(sim.pallet.getPosition().x - sim.level.pallet) < 0.02)
})

test('a badly packed pallet drops cargo', () => {
  const badly = pack([['box', 0], ['tower', 0], ['parts', 0], ['parts', 0], ['tower', 1], ['box', 1]])
  assert.equal(deliver(build(counterweighted), 'bumpy-road', badly).spilled, true)
})

test('too little counterweight tips the truck forward', () => {
  const sim = createSim(build({}), level('heavy-metal'), solutions['heavy-metal'].packed)
  forks(sim, 0.18)
  driveTo(sim, sim.level.pallet - MAST_FACE - 0.05)
  until(sim, () => ({ lift: 1 }), () => false, 3)
  assert.ok(sim.chassis.getAngle() < -0.1 || sim.spilled, report(sim))
})

test('the sliding weight moves the balance while driving', () => {
  const angleAfterLifting = (position: number) => {
    const sim = createSim(build({ slider: 'slider-heavy' }), level('heavy-metal'), solutions['heavy-metal'].packed)
    forks(sim, 0.18)
    slide(sim, position)
    driveTo(sim, sim.level.pallet - MAST_FACE - 0.05)
    forks(sim, 0.55)
    wait(sim, 1)
    return sim.chassis.getAngle()
  }
  assert.ok(angleAfterLifting(1) > angleAfterLifting(0) + 0.1)
})

test('a weak motor on smooth tyres cannot climb the wet ramp', () => {
  const sim = deliver(build({}), 'rainy-ramp', solutions['rainy-ramp'].packed)
  assert.equal(sim.won, false)
})

test('EcsWorld creates, queries, and destroys entities cleanly', () => {
  const world = new EcsWorld()
  const pos = world.createStore<{ x: number }>('pos')
  const vel = world.createStore<{ vx: number }>('vel')
  const e1 = world.createEntity()
  const e2 = world.createEntity()
  pos.set(e1, { x: 10 })
  vel.set(e1, { vx: 2 })
  pos.set(e2, { x: 20 })

  const matches = [...world.query2(pos, vel)]
  assert.equal(matches.length, 1)
  assert.equal(matches[0][0], e1)
  assert.equal(matches[0][1].x, 10)
  assert.equal(matches[0][2].vx, 2)

  world.destroyEntity(e1)
  assert.equal(pos.has(e1), false)
  assert.equal(vel.has(e1), false)
  assert.equal(pos.has(e2), true)
})

test('cargo packing helpers detect top items, overhang wobble, and remaining items', () => {
  const stacked = pack([['parts', 0], ['box', 0]])
  assert.equal(isTopItem(stacked, 0), false)
  assert.equal(isTopItem(stacked, 1), true)
  assert.equal(isWobbly(stacked, stacked[1]), false)

  const overhanging: Placed[] = [
    { kind: 'box', column: 0, row: 0 },
    { kind: 'plank', column: 0, row: 1 },
  ]
  assert.equal(isWobbly(overhanging, overhanging[1]), true)
  assert.deepEqual(waitingCargo(['box', 'box', 'iron'], [{ kind: 'box', column: 0, row: 0 }]), ['box', 'iron'])
  assert.equal(canPlaceItem(stacked, 'box', 2), 0)
  assert.equal(bestAutoColumn([], 'parts'), 1)
})

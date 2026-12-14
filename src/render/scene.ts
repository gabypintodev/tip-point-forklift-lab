/** The world as the player sees it in drive mode. */
import { PLANK_THICKNESS, BUMP_HEIGHT, groundAt, plankGeometry, type Sim } from '../sim/sim.ts'
import { POCKET } from '../sim/cargo.ts'
import { MAST_FACE, WHEEL_RADIUS } from '../sim/parts.ts'
import type { Body } from 'planck'
import { box, carriageGroup, cargoItem, chassisGroup, disc, inWorld, label, mastGroup, palletFrame, wheel, type View } from './draw.ts'

type Ctx = CanvasRenderingContext2D

function inBody(ctx: Ctx, view: View, body: Body, draw: () => void): void {
  const p = body.getPosition()
  inWorld(ctx, view, p.x, p.y, () => {
    ctx.rotate(body.getAngle())
    draw()
  })
}

function scenery(ctx: Ctx, view: View, sim: Sim, time: number): void {
  const { level } = sim
  inWorld(ctx, view, 0, 0, () => {
    ctx.beginPath()
    ctx.moveTo(-10, -6)
    ctx.lineTo(-10, level.ground[0][1])
    for (const [x, y] of level.ground) ctx.lineTo(x, y)
    ctx.lineTo(level.width + 10, level.ground.at(-1)![1])
    ctx.lineTo(level.width + 10, -6)
    ctx.fillStyle = '#8796a8'
    ctx.fill()
    ctx.lineWidth = 0.08
    ctx.strokeStyle = '#5f6f82'
    ctx.stroke()
    for (let x = -1; x < level.width + 1; x += 0.9) box(ctx, x, -0.3, 0.45, 0.07, '#ffc531', 0.01, null)
    box(ctx, -6, 0, 6, 3.4, '#b8c9d8', 0.02)
    box(ctx, level.width, level.ground.at(-1)![1], 6, 3.4, '#b8c9d8', 0.02)

    if (level.wet) {
      const [a, b] = level.wet
      ctx.beginPath()
      ctx.moveTo(a, groundAt(level, a))
      ctx.lineTo(b, groundAt(level, b))
      ctx.lineWidth = 0.07
      ctx.strokeStyle = '#57b7ff'
      ctx.stroke()
      for (let i = 0; i < 16; i++) {
        const x = a + ((i * 0.618) % 1) * (b - a)
        disc(ctx, x, groundAt(level, x) + (1 - ((time * 0.9 + i * 0.37) % 1)) * 3.2, 0.026, '#57b7ffaa', null)
      }
      label(ctx, 'WET RAMP', (a + b) / 2, -0.6, 0.2, '#fff')
    }

    for (const x of level.bumps ?? []) {
      ctx.beginPath()
      ctx.moveTo(x - 0.3, 0)
      ctx.lineTo(x - 0.07, BUMP_HEIGHT)
      ctx.lineTo(x + 0.07, BUMP_HEIGHT)
      ctx.lineTo(x + 0.3, 0)
      ctx.fillStyle = '#ffc531'
      ctx.fill()
      ctx.lineWidth = 0.02
      ctx.strokeStyle = '#1d2b3a'
      ctx.stroke()
    }

    if (level.seesaw) {
      const { pivot } = plankGeometry(level.seesaw)
      ctx.beginPath()
      ctx.moveTo(level.seesaw.x, pivot - PLANK_THICKNESS / 2)
      ctx.lineTo(level.seesaw.x - 0.22, 0)
      ctx.lineTo(level.seesaw.x + 0.22, 0)
      ctx.fillStyle = '#ff8a3d'
      ctx.fill()
    }

    const { goal } = level
    ctx.fillStyle = `rgba(52, 211, 130, ${0.16 + Math.sin(time * 3) * 0.05})`
    ctx.fillRect(goal.x0, goal.y, goal.x1 - goal.x0, 1.2)
    for (const block of level.blocks) {
      const w = block.x1 - block.x0
      if (block.kind === 'lorry') {
        box(ctx, block.x0, 0.34, w, block.y1 - 0.34, '#3f6fb5', 0.05)
        box(ctx, block.x0, block.y1 - 0.08, w, 0.08, '#c3d0de', 0.01)
        box(ctx, block.x1 - 0.08, 0.38, 0.85, 1.4, '#ff5a4f', 0.22)
        box(ctx, block.x1 + 0.2, 1.16, 0.42, 0.42, '#bfe3f5', 0.08)
        for (const x of [block.x0 + 0.5, block.x0 + 1.2, block.x1 + 0.35]) {
          disc(ctx, x, 0.28, 0.28, '#263341')
          disc(ctx, x, 0.28, 0.11, '#dfe6ee')
        }
      } else {
        for (const x of [block.x0 + 0.04, block.x1 - 0.16]) box(ctx, x, 0, 0.12, 3.2, '#3d79c288', 0.02, null)
        box(ctx, block.x0, block.y0, w, block.y1 - block.y0, '#ff8a3d', 0.02)
      }
    }
    for (let x = goal.x0; x < goal.x1 - 0.05; x += 0.3) box(ctx, x, goal.y - 0.01, 0.16, 0.05, '#19b86b', 0.01, null)
    const middle = (goal.x0 + goal.x1) / 2
    label(ctx, 'PUT IT HERE', middle, goal.y + 1.62 + Math.sin(time * 4) * 0.06, 0.19, '#0f7a47')
    label(ctx, '▼', middle, goal.y + 1.38 + Math.sin(time * 4) * 0.06, 0.2, '#0f7a47')
  })
}

export function drawScene(ctx: Ctx, view: View, sim: Sim, time: number, xray: boolean): void {
  scenery(ctx, view, sim, time)
  const { design } = sim

  if (sim.plank && sim.level.seesaw) {
    const half = sim.level.seesaw.length / 2
    inBody(ctx, view, sim.plank, () => {
      box(ctx, -half, -PLANK_THICKNESS / 2, half * 2, PLANK_THICKNESS, '#c58b4a', 0.02)
      disc(ctx, 0, 0, 0.035, '#1d2b3a', null)
    })
  }

  inBody(ctx, view, sim.mast, () => mastGroup(ctx, design))
  inBody(ctx, view, sim.chassis, () => chassisGroup(ctx, design, sim.slide, time))
  inBody(ctx, view, sim.carriage, () => carriageGroup(ctx, design))
  for (const body of [sim.front, sim.rear]) {
    inBody(ctx, view, body, () => wheel(ctx, 0, 0, 0, design.wheels === 'grippy'))
  }
  inBody(ctx, view, sim.pallet, () => palletFrame(ctx))
  for (const item of sim.cargo) inBody(ctx, view, item.body, () => cargoItem(ctx, item.kind))

  // While the forks approach the pallet, show whether they will slide into the pocket.
  const pallet = sim.pallet.getPosition()
  const fork = sim.carriage.getPosition()
  const gap = pallet.x - (sim.chassis.getPosition().x + MAST_FACE)
  if (!sim.won && pallet.y - groundAt(sim.level, pallet.x) < 0.03 && gap > -0.05 && gap < 2.4 && Math.abs(sim.pallet.getAngle()) < 0.1) {
    const inside = fork.y - pallet.y
    const aligned = inside > 0.09 && inside < POCKET + 0.01
    inWorld(ctx, view, 0, 0, () => {
      ctx.fillStyle = aligned ? 'rgba(25, 184, 107, 0.45)' : 'rgba(255, 90, 79, 0.3)'
      ctx.fillRect(pallet.x - 0.6, pallet.y, 0.6, POCKET)
      label(ctx, aligned ? '✓' : inside > POCKET ? '▼' : '▲', pallet.x - 0.75, pallet.y + POCKET / 2, 0.22, aligned ? '#0f7a47' : '#b3261e')
    })
  }

  if (xray) {
    const centre = centreOfGravity(sim)
    const base = sim.rear.getPosition().x
    const front = sim.front.getPosition().x
    const floor = sim.front.getPosition().y - WHEEL_RADIUS
    inWorld(ctx, view, 0, 0, () => {
      box(ctx, base, floor - 0.1, front - base, 0.07, '#19b86b', 0.02)
      for (const x of [base, front]) {
        ctx.beginPath()
        ctx.moveTo(x, floor - 0.02)
        ctx.lineTo(x - 0.11, floor - 0.22)
        ctx.lineTo(x + 0.11, floor - 0.22)
        ctx.fillStyle = '#ff8a3d'
        ctx.fill()
      }
      ctx.setLineDash([0.08, 0.06])
      ctx.lineWidth = 0.03
      ctx.strokeStyle = '#d6246e'
      ctx.beginPath()
      ctx.moveTo(centre.x, centre.y)
      ctx.lineTo(centre.x, floor - 0.06)
      ctx.stroke()
      ctx.setLineDash([])
      disc(ctx, centre.x, centre.y, 0.13, '#fff', '#d6246e')
      disc(ctx, centre.x, centre.y, 0.065, '#d6246e', null)
      box(ctx, centre.x - 0.72, centre.y + 0.19, 1.44, 0.24, '#ffffffee', 0.1, null)
      label(ctx, 'centre of gravity', centre.x, centre.y + 0.31, 0.15, '#a3124f')
    })
  }
}

/** Combined centre of gravity of the truck and whatever it is holding up. */
export function centreOfGravity(sim: Sim): { x: number; y: number; carrying: boolean } {
  const bodies = [sim.chassis, sim.mast, sim.carriage, sim.front, sim.rear]
  const p = sim.pallet.getPosition()
  const fork = sim.carriage.getPosition()
  const carrying = p.y > groundAt(sim.level, p.x) + 0.04 && Math.abs(p.y + POCKET - fork.y) < 0.25 && p.x < fork.x + 1.4
    && !sim.level.blocks.some((b) => Math.abs(p.y - b.y1) < 0.03 && p.x >= b.x0 - 0.1)
  if (carrying) bodies.push(sim.pallet, ...sim.cargo.filter((c) => !c.spilled).map((c) => c.body))
  let m = 0, x = 0, y = 0
  for (const body of bodies) {
    const centre = body.getWorldCenter()
    m += body.getMass()
    x += body.getMass() * centre.x
    y += body.getMass() * centre.y
  }
  return { x: x / m, y: y / m, carrying }
}

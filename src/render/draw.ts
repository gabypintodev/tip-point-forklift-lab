/** All art is drawn with canvas primitives, in metres with +y up. */
import {
  CHASSIS, DECK, FORKS, FORK_THICKNESS, MAST_FACE, MASTS, BODY_FRONT, REAR_OVERHANG, WHEEL_RADIUS, DRIVER_X,
  SLIDERS, deckSlotX, sliderX, type ChassisId, type Design,
} from '../sim/parts.ts'
import { CELL, DECK_HEIGHT, ITEMS, PALLET_WIDTH, POCKET, type ItemKind } from '../sim/cargo.ts'

type Ctx = CanvasRenderingContext2D
export const INK = '#1d2b3a'

export interface View { ox: number; oy: number; s: number }

/** Convert browser client coordinates into world-space metres using `view`. */
export function screenToWorld(canvas: HTMLCanvasElement, view: View, clientX: number, clientY: number): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect()
  return { x: (clientX - rect.left - view.ox) / view.s, y: (view.oy - (clientY - rect.top)) / view.s }
}

/** True when browser client coordinates fall inside `canvas`'s bounding box. */
export function isInsideCanvas(canvas: HTMLCanvasElement, clientX: number, clientY: number): boolean {
  const rect = canvas.getBoundingClientRect()
  return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom
}

/** Create an offscreen-sized thumbnail canvas and invoke `draw` with its 2D context. */
export function createThumbnailCanvas(width: number, height: number, draw: (ctx: Ctx) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  return canvas
}

/** Run drawing code in a metre coordinate system whose origin is at world (x, y). */
export function inWorld(ctx: Ctx, view: View, x: number, y: number, draw: () => void): void {
  ctx.save()
  ctx.translate(view.ox + x * view.s, view.oy - y * view.s)
  ctx.scale(view.s, -view.s)
  draw()
  ctx.restore()
}

export function box(ctx: Ctx, x: number, y: number, w: number, h: number, fill: string, r = 0.04, stroke: string | null = INK): void {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2))
  ctx.fillStyle = fill
  ctx.fill()
  if (stroke) {
    ctx.lineWidth = 0.035
    ctx.strokeStyle = stroke
    ctx.stroke()
  }
}

export function disc(ctx: Ctx, x: number, y: number, r: number, fill: string, stroke: string | null = INK): void {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = fill
  ctx.fill()
  if (stroke) {
    ctx.lineWidth = 0.035
    ctx.strokeStyle = stroke
    ctx.stroke()
  }
}

/** Draw a filled triangle (used for pivot and axle markers). */
export function triangle(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, fill: string): void {
  ctx.beginPath()
  ctx.moveTo(x0, y0)
  ctx.lineTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
}

/** Draw a two-tone bullseye dot (used to mark centre of gravity). */
export function targetDot(ctx: Ctx, x: number, y: number, outerRadius: number, innerRadius: number): void {
  disc(ctx, x, y, outerRadius, '#fff', '#d6246e')
  disc(ctx, x, y, innerRadius, '#d6246e', null)
}

export function label(ctx: Ctx, text: string, x: number, y: number, size: number, color = INK): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(0.01, -0.01)
  ctx.font = `800 ${size * 100}px "Roboto Flex Variable", "Segoe UI", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color
  ctx.fillText(text, 0, 0)
  ctx.restore()
}

export function wheel(ctx: Ctx, x: number, y: number, spin: number, grippy: boolean): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(-spin)
  disc(ctx, 0, 0, WHEEL_RADIUS, '#263341')
  if (grippy) {
    ctx.strokeStyle = '#5b6b7d'
    ctx.lineWidth = 0.055
    for (let i = 0; i < 14; i++) {
      ctx.rotate((Math.PI * 2) / 14)
      ctx.beginPath()
      ctx.moveTo(0.21, 0)
      ctx.lineTo(0.29, 0.035)
      ctx.stroke()
    }
  }
  disc(ctx, 0, 0, 0.14, '#dfe6ee')
  for (let i = 0; i < 5; i++) {
    ctx.rotate((Math.PI * 2) / 5)
    disc(ctx, 0.085, 0, 0.022, '#6c7a8a', null)
  }
  disc(ctx, 0, 0, 0.038, '#ff8a3d')
  ctx.restore()
}

function driver(ctx: Ctx): void {
  // Roblox-style avatar, side view: blocky limbs, squircle cylinder head.
  const x = DRIVER_X
  const skin = '#f5cd30'
  box(ctx, x - 0.02, 0.83, 0.13, 0.26, '#4b974b', 0.02) // near-side shin
  box(ctx, x + 0.11, 0.83, 0.22, 0.07, '#2b2f3a', 0.02) // shoe
  box(ctx, x - 0.17, 0.97, 0.42, 0.13, '#4b974b', 0.025) // thigh
  box(ctx, x - 0.15, 1.08, 0.28, 0.34, '#0d69ac', 0.03) // torso
  box(ctx, x - 0.15, 1.08, 0.28, 0.05, '#0a4f82', 0.01, null) // hem
  box(ctx, x - 0.06, 1.2, 0.3, 0.1, skin, 0.025) // arm reaching the wheel
  box(ctx, x - 0.06, 1.3, 0.12, 0.1, '#0d69ac', 0.02, null) // sleeve
  box(ctx, x - 0.17, 1.42, 0.32, 0.3, skin, 0.11) // squircle head
  disc(ctx, x + 0.06, 1.62, 0.026, INK, null) // single eye: side view, looking forward
  ctx.beginPath()
  ctx.arc(x + 0.04, 1.545, 0.05, Math.PI + 0.35, Math.PI * 2 - 0.35) // smile, below the eye
  ctx.lineWidth = 0.018
  ctx.strokeStyle = INK
  ctx.stroke()
  box(ctx, x - 0.2, 1.68, 0.38, 0.07, '#ff5a4f', 0.03) // hard hat
  box(ctx, x - 0.12, 1.72, 0.24, 0.05, '#ff5a4f', 0.03)
}

export function deckPart(ctx: Ctx, id: 'battery' | 'weight', x: number): void {
  if (id === 'weight') {
    box(ctx, x - 0.24, 0.82, 0.48, 0.44, '#536173', 0.07)
    box(ctx, x - 0.1, 1.26, 0.2, 0.07, '#536173', 0.03)
    label(ctx, `${DECK.weight.mass}`, x, 1.08, 0.16, '#fff')
    label(ctx, 'kg', x, 0.92, 0.11, '#cdd6e0')
  } else {
    box(ctx, x - 0.24, 0.82, 0.48, 0.4, '#35b779', 0.06)
    box(ctx, x - 0.17, 1.22, 0.1, 0.07, '#dfe6ee', 0.01)
    box(ctx, x + 0.07, 1.22, 0.1, 0.07, '#dfe6ee', 0.01)
    ctx.beginPath()
    ctx.moveTo(x + 0.04, 1.18)
    ctx.lineTo(x - 0.1, 1.0)
    ctx.lineTo(x, 1.0)
    ctx.lineTo(x - 0.04, 0.85)
    ctx.lineTo(x + 0.11, 1.05)
    ctx.lineTo(x + 0.01, 1.05)
    ctx.fillStyle = '#fff6b0'
    ctx.fill()
  }
}

export function chassisBody(ctx: Ctx, chassis: ChassisId): void {
  const base = CHASSIS[chassis].wheelbase
  const rear = -base - REAR_OVERHANG
  ctx.beginPath()
  ctx.moveTo(rear + 0.14, 0.16)
  ctx.lineTo(rear, 0.34)
  ctx.lineTo(rear, 0.72)
  ctx.quadraticCurveTo(rear, 0.83, rear + 0.12, 0.83)
  ctx.lineTo(BODY_FRONT - 0.06, 0.83)
  ctx.quadraticCurveTo(BODY_FRONT, 0.83, BODY_FRONT, 0.76)
  ctx.lineTo(BODY_FRONT, 0.16)
  // wheel arches
  ctx.arc(0, WHEEL_RADIUS, 0.36, -0.4, Math.PI + 0.4)
  ctx.lineTo(-base + 0.34, 0.16)
  ctx.arc(-base, WHEEL_RADIUS, 0.36, -0.4, Math.PI + 0.4)
  ctx.closePath()
  ctx.fillStyle = '#ffc531'
  ctx.fill()
  ctx.lineWidth = 0.045
  ctx.strokeStyle = INK
  ctx.stroke()
  box(ctx, rear + 0.05, 0.72, base + REAR_OVERHANG + BODY_FRONT - 0.1, 0.07, '#ffdb6e', 0.02, null)
  box(ctx, rear + 0.03, 0.45, 0.07, 0.14, '#ff5a4f', 0.02)
}

/** The body of the truck, in the chassis frame: origin under the front axle. */
export function chassisGroup(ctx: Ctx, design: Design, slide: number, time: number): void {
  if (!design.chassis) return
  // overhead guard, behind everything
  ctx.strokeStyle = INK
  ctx.lineWidth = 0.09
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(DRIVER_X - 0.26, 0.8)
  ctx.lineTo(DRIVER_X - 0.18, 1.86)
  ctx.lineTo(DRIVER_X + 0.28, 1.86)
  ctx.lineTo(BODY_FRONT - 0.02, 0.8)
  ctx.stroke()
  disc(ctx, DRIVER_X, 1.93, 0.055, Math.floor(time * 4) % 2 ? '#ff8a3d' : '#ffe08a')
  driver(ctx)
  chassisBody(ctx, design.chassis)
  design.deck.forEach((id, i) => { if (id) deckPart(ctx, id, deckSlotX(design.chassis!, i)) })
  if (design.motor) {
    const x = -CHASSIS[design.chassis].wheelbase * 0.5
    const turbo = design.motor === 'turbo'
    box(ctx, x - 0.27, 0.22, 0.54, 0.3, '#24384d', 0.08)
    box(ctx, x - 0.18, 0.26, 0.36, 0.22, turbo ? '#ff6b57' : '#57b7ff', 0.08)
    for (let i = 0; i < (turbo ? 3 : 1); i++) box(ctx, x - (turbo ? 0.1 : 0.02) + i * 0.09, 0.28, 0.035, 0.18, '#ffffffaa', 0.01, null)
  }
  if (design.slider) sliderWeight(ctx, design.chassis, design.slider, slide)
}

export function sliderWeight(ctx: Ctx, chassis: ChassisId, id: 'slider-light' | 'slider-heavy', slide: number): void {
  const from = sliderX(chassis, 1)
  const to = sliderX(chassis, 0)
  box(ctx, from - 0.2, 0.61, to - from + 0.4, 0.05, '#24384d', 0.02, null)
  const x = sliderX(chassis, slide)
  const heavy = id === 'slider-heavy'
  box(ctx, x - 0.2, 0.48, 0.4, heavy ? 0.32 : 0.27, '#ff8a3d', 0.07)
  label(ctx, `${SLIDERS[id].mass}`, x, heavy ? 0.68 : 0.65, 0.13, '#fff')
  label(ctx, '◀ ▶', x, 0.54, 0.08, '#fff')
}

/** The mast, in its own frame: origin at the hinge near the foot. */
export function mastGroup(ctx: Ctx, design: Design): void {
  if (!design.mast) return
  const top = MASTS[design.mast].reach + 0.55
  const x = MAST_FACE - 0.25
  box(ctx, x - 0.24, -0.18, 0.12, top, design.mast === 'tall' ? '#46596e' : '#5c7188', 0.03)
  for (let y = 0.15; y < top - 0.2; y += 0.4) disc(ctx, x - 0.18, y, 0.022, '#aebccc', null)
  box(ctx, x - 0.27, top - 0.18, 0.18, 0.08, INK, 0.02)
}

/** Carriage and forks, in their frame: origin where the fork's top meets the carriage. */
export function carriageGroup(ctx: Ctx, design: Design): void {
  if (!design.mast) return
  box(ctx, -0.11, -FORK_THICKNESS, 0.11, 0.93, '#2f4256', 0.02)
  if (!design.forks) return
  const len = FORKS[design.forks].length
  ctx.beginPath()
  ctx.moveTo(-0.04, 0)
  ctx.lineTo(len - 0.12, 0)
  ctx.lineTo(len, -FORK_THICKNESS * 0.7)
  ctx.lineTo(len - 0.04, -FORK_THICKNESS)
  ctx.lineTo(-0.04, -FORK_THICKNESS)
  ctx.closePath()
  ctx.fillStyle = '#c3d0de'
  ctx.fill()
  ctx.lineWidth = 0.028
  ctx.strokeStyle = INK
  ctx.stroke()
}

/** The whole truck at rest, for the workshop. */
export function truck(ctx: Ctx, design: Design, forkHeight: number, time: number): void {
  if (!design.chassis) return
  chassisGroup(ctx, design, 0.5, time)
  ctx.save()
  ctx.translate(0.25, 0.3)
  mastGroup(ctx, design)
  ctx.restore()
  ctx.save()
  ctx.translate(MAST_FACE, forkHeight)
  carriageGroup(ctx, design)
  ctx.restore()
  if (!design.wheels) return
  for (const x of [0, -CHASSIS[design.chassis].wheelbase]) wheel(ctx, x, WHEEL_RADIUS, 0, design.wheels === 'grippy')
}

/** An empty pallet with its bottom-left corner at the origin. */
export function palletFrame(ctx: Ctx): void {
  const block = 0.14
  for (const x of [0, PALLET_WIDTH - block]) box(ctx, x, 0, block, POCKET, '#b97d3b', 0.01)
  box(ctx, 0, POCKET, PALLET_WIDTH, DECK_HEIGHT, '#d99b52', 0.02)
}

/** One piece of cargo, centred on the origin. */
export function cargoItem(ctx: Ctx, kind: ItemKind): void {
  const t = ITEMS[kind]
  const w = t.w * CELL - 0.012
  const h = t.h * CELL - 0.004
  const color = { box: '#ef6f8e', parts: '#2fb0a5', iron: '#59677a', plank: '#e8a95c', tower: '#8e7cf0', glass: '#3f8fe0' }[kind]
  box(ctx, -w / 2, -h / 2, w, h, color, kind === 'tower' ? 0.12 : 0.04)
  if (kind === 'glass') label(ctx, 'FRAGILE', 0, 0.04, 0.085, '#fff')
  else if (kind === 'tower') box(ctx, -w / 2 + 0.04, 0.1, w - 0.08, 0.06, '#ffffff66', 0.02, null)
  else if (kind === 'plank') for (const x of [-w / 4, w / 4]) box(ctx, x - 0.02, -h / 2 + 0.03, 0.04, h - 0.06, '#00000022', 0.01, null)
  else if (kind === 'parts') disc(ctx, -w / 4, 0.02, 0.06, '#ffffff66', null)
  label(ctx, `${t.mass}`, kind === 'parts' ? w / 8 : 0, kind === 'glass' ? -0.07 : -0.01, kind === 'glass' ? 0.085 : 0.11, '#fff')
}

/** Warehouse wall, windows, lamps and floor. Screen coordinates. */
export function backdrop(ctx: Ctx, width: number, height: number, view: View, time: number): void {
  const floor = view.oy
  const sky = ctx.createLinearGradient(0, 0, 0, floor)
  sky.addColorStop(0, '#bfe3f5')
  sky.addColorStop(1, '#e9f5fb')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, height)

  const s = view.s
  const step = s * 3.2
  const shift = ((view.ox * 0.5) % step) - step
  for (let x = shift; x < width + step; x += step) {
    ctx.fillStyle = '#d3e8f3'
    ctx.fillRect(x, 0, s * 0.18, floor)
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.roundRect(x + s * 0.7, floor - s * 4.6, s * 1.7, s * 1.1, s * 0.1)
    ctx.fill()
    ctx.fillStyle = '#a9d8ef'
    ctx.fillRect(x + s * 0.8, floor - s * 4.5, s * 0.7, s * 0.9)
    ctx.fillRect(x + s * 1.6, floor - s * 4.5, s * 0.7, s * 0.9)
    // background racking
    ctx.fillStyle = '#c3dcea'
    for (let level = 0; level < 2; level++) {
      const y = floor - s * (1 + level * 1.1)
      ctx.fillRect(x + s * 0.4, y, s * 2.3, s * 0.09)
      ctx.fillRect(x + s * 0.6, y - s * 0.6, s * 0.7, s * 0.6)
      ctx.fillRect(x + s * (1.5 + level * 0.2), y - s * 0.45, s * 0.8, s * 0.45)
    }
    // lamp
    const lx = x + s * 2.7
    const ly = floor - s * 5.4
    ctx.fillStyle = '#56708a'
    ctx.fillRect(lx - 1, 0, 2, Math.max(0, ly))
    ctx.beginPath()
    ctx.arc(lx, ly + s * 0.18, s * 0.22, Math.PI, 0)
    ctx.fill()
    ctx.fillStyle = `rgba(255, 224, 130, ${0.8 + Math.sin(time * 2 + x) * 0.1})`
    ctx.beginPath()
    ctx.arc(lx, ly + s * 0.2, s * 0.09, 0, Math.PI * 2)
    ctx.fill()
  }
}

import { box, chassisBody, deckPart, inWorld, label, sliderWeight, truck, wheel, type View } from '../render/draw.ts'
import { PALLET_WIDTH, cargoMass } from '../sim/cargo.ts'
import type { Level } from '../sim/levels.ts'
import {
  CHASSIS, MAST_FACE, MASTS, MOTORS, PARTS, WHEELS, WHEEL_RADIUS,
  deckSlotX, designCost, emptyDesign, missingParts, sliderX, totalMass, truckMasses,
  type Design, type PartId, type SlotKind,
} from '../sim/parts.ts'
import type { App } from './app.ts'
import { fitCanvas, icon as iconSvg, iconButton } from './md.ts'
import { steps } from './steps.ts'
import { copyDesign } from './store.ts'

const GROUPS: [string, PartId[]][] = [
  ['Chassis', ['compact', 'standard', 'long']],
  ['Tyres', ['smooth', 'grippy']],
  ['Motor', ['mini', 'turbo']],
  ['Power', ['battery', 'weight']],
  ['Mast', ['short', 'tall']],
  ['Forks', ['stubby', 'longfork']],
  ['Slider', ['slider-light', 'slider-heavy']],
]

interface Socket { kind: SlotKind; index: number; x: number; y: number; w: number; h: number }

function sockets(design: Design): Socket[] {
  if (!design.chassis) return [{ kind: 'chassis', index: 0, x: -0.8, y: 0.5, w: 2.6, h: 1 }]
  const base = CHASSIS[design.chassis].wheelbase
  const list: Socket[] = [
    { kind: 'wheels', index: 0, x: 0, y: WHEEL_RADIUS, w: 0.62, h: 0.62 },
    { kind: 'wheels', index: 1, x: -base, y: WHEEL_RADIUS, w: 0.62, h: 0.62 },
    { kind: 'motor', index: 0, x: -base * 0.5, y: 0.42, w: 0.56, h: 0.38 },
    { kind: 'mast', index: 0, x: 0.22, y: 1.45, w: 0.24, h: 0.9 },
    { kind: 'forks', index: 0, x: MAST_FACE + 0.45, y: 0.45, w: 0.8, h: 0.3 },
  ]
  for (let i = 0; i < CHASSIS[design.chassis].deckSlots; i++) {
    list.push({ kind: 'deck', index: i, x: deckSlotX(design.chassis, i), y: 1.03, w: 0.48, h: 0.44 })
  }
  list.push({ kind: 'slider', index: 0, x: sliderX(design.chassis, 0.5), y: 0.63, w: 0.44, h: 0.3 })
  return list
}

const partAt = (design: Design, socket: Socket): PartId | null =>
  socket.kind === 'deck' ? design.deck[socket.index] ?? null : design[socket.kind]

function setPart(design: Design, socket: Socket, id: PartId | null): void {
  if (socket.kind === 'deck') design.deck[socket.index] = id as Design['deck'][number]
  else if (socket.kind === 'chassis') {
    design.chassis = id as Design['chassis']
    const slots = design.chassis ? CHASSIS[design.chassis].deckSlots : 0
    const kept = design.deck.filter(Boolean)
    // Keep parts where they were when they still fit, otherwise shuffle them into free spots.
    const next = Array.from({ length: slots }, (_, i) => design.deck[i] ?? null)
    if (next.filter(Boolean).length < kept.length) kept.slice(0, slots).forEach((part, i) => { next[i] = part })
    design.deck = next
  } else Object.assign(design, { [socket.kind]: id })
}

function thumbnail(id: PartId): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 112
  canvas.height = 80
  const ctx = canvas.getContext('2d')!
  const part = PARTS[id]
  const at = (s: number, x: number, y: number, draw: () => void) => inWorld(ctx, { ox: 56, oy: 40, s }, -x, -y, draw)
  if (part.slot === 'chassis') {
    const base = CHASSIS[id as keyof typeof CHASSIS].wheelbase
    at(36, -base / 2 - 0.1, 0.45, () => chassisBody(ctx, id as keyof typeof CHASSIS))
  } else if (part.slot === 'wheels') at(110, 0, 0, () => wheel(ctx, 0, 0, 0, id === 'grippy'))
  else if (part.slot === 'deck') at(100, 0, 1.04, () => deckPart(ctx, id as 'battery' | 'weight', 0))
  else if (part.slot === 'motor') at(100, 0, 0.42, () => {
    box(ctx, -0.36, 0.2, 0.72, 0.44, '#24384d', 0.1)
    box(ctx, -0.24, 0.27, 0.48, 0.3, id === 'turbo' ? '#ff6b57' : '#57b7ff', 0.1)
    label(ctx, id === 'turbo' ? '⚡⚡' : '⚡', 0, 0.42, 0.18, '#fff')
  })
  else if (part.slot === 'slider') at(100, sliderX('standard', 0.5), 0.66, () => sliderWeight(ctx, 'standard', id as 'slider-light', 0.5))
  else if (part.slot === 'mast') {
    const h = id === 'tall' ? 1.5 : 0.85
    at(48, 0, h / 2, () => {
      box(ctx, -0.22, 0, 0.14, h, '#46596e')
      box(ctx, 0.08, 0, 0.14, h, '#46596e')
      for (let y = 0.15; y < h; y += 0.32) box(ctx, -0.08, y, 0.16, 0.08, '#aebccc', 0.02)
    })
  } else {
    const len = id === 'longfork' ? 1.4 : 0.8
    at(62, len / 2, 0.25, () => {
      box(ctx, 0, 0, 0.13, 0.55, '#2f4256')
      box(ctx, 0.05, 0, len - 0.05, 0.1, '#c3d0de', 0.03)
    })
  }
  return canvas
}

export function workshop(app: App, level: Level): () => void {
  const design = copyDesign(app.save.designs[level.id])
  const cargo = cargoMass(level.cargo)

  app.root.innerHTML = `
    <div class="screen">
      <header class="top-bar">
        ${iconButton('arrowBack', 'Back to missions', 'home')}
        <h1>${level.title}</h1>
        ${steps(level, 0)}
        <button class="btn text" data-a="reuse" ${app.save.last ? '' : 'hidden'}>Last truck</button>
        ${iconButton('remove', 'Remove all parts', 'clear')}
      </header>
      <div class="workshop">
        <aside class="tray" aria-label="Parts">
          <div class="chips" role="tablist">${GROUPS.map(([name], i) => `<button class="chip" role="tab" data-group="${i}">${name}</button>`).join('')}</div>
          <div class="parts">
            ${GROUPS.map(([, ids], i) => ids.map((id) => `
              <button class="part" data-id="${id}" data-group="${i}">
                <b>${PARTS[id].name}</b>
                <span>${PARTS[id].hint}</span>
                <small>${PARTS[id].mass} kg${level.budget === null ? '' : ` · ${PARTS[id].cost} coin${PARTS[id].cost > 1 ? 's' : ''}`}</small>
              </button>`).join('')).join('')}
          </div>
        </aside>
        <section class="bench">
          <canvas aria-label="Your forklift"></canvas>
          <p class="tip" role="status"></p>
        </section>
        <aside class="side">
          <p class="body">${level.brief}</p>
          ${level.budget === null ? '' : `<div class="meter budget"><span>Budget <b></b></span><progress max="${level.budget}"></progress></div>`}
          <div class="card outlined seesaw">
            <h2>Balance preview</h2>
            <svg viewBox="0 0 260 120" role="img" aria-label="See-saw comparing truck and cargo">
              <g class="beam">
                <line x1="20" y1="72" x2="240" y2="72"/>
                <g class="truck-weight"><rect x="14" y="44" width="56" height="26" rx="8"/><text x="42" y="61">TRUCK</text></g>
                <g class="cargo-weight"><rect x="190" y="44" width="56" height="26" rx="8"/><text x="218" y="61">CARGO</text></g>
              </g>
              <path d="M130 76 L112 108 H148 Z"/>
            </svg>
            <div class="sums"><span class="truck-sum"></span><span class="cargo-sum"></span></div>
            <p class="verdict"></p>
          </div>
          <dl class="specs"></dl>
          <button class="btn filled large" data-a="go"></button>
        </aside>
      </div>
    </div>`

  const $ = <T extends Element = HTMLElement>(selector: string) => app.root.querySelector<T>(selector)!
  const canvas = $<HTMLCanvasElement>('.bench canvas')
  const ctx = canvas.getContext('2d')!
  let view: View = { ox: 0, oy: 0, s: 100 }
  let drag: { id: PartId; from: Socket | null; x: number; y: number; startX: number; startY: number; ghost: HTMLElement } | null = null
  let frame = 0

  app.root.querySelectorAll<HTMLButtonElement>('.part').forEach((button) => {
    button.prepend(thumbnail(button.dataset.id as PartId))
    button.addEventListener('pointerdown', (e) => begin(e, button.dataset.id as PartId, null))
    // Keyboard users: Enter or Space fits the part into the first suitable spot.
    button.addEventListener('click', (e) => { if (e.detail === 0) autoFit(button.dataset.id as PartId) })
  })

  const openGroup = (index: number) => {
    app.root.querySelectorAll<HTMLElement>('.chip[data-group]').forEach((c) => c.setAttribute('aria-selected', String(c.dataset.group === String(index))))
    app.root.querySelectorAll<HTMLElement>('.part').forEach((p) => { p.hidden = p.dataset.group !== String(index) })
  }
  app.root.querySelectorAll<HTMLButtonElement>('.chip[data-group]').forEach((chip) => {
    chip.onclick = () => openGroup(Number(chip.dataset.group))
  })
  openGroup(0)

  function say(text: string): void {
    $('.tip').textContent = text
  }

  function refresh(): void {
    const masses = truckMasses(design, 0.2, 0.7)
    const truckMass = totalMass(masses)
    const cost = designCost(design)
    const total = truckMass + cargo
    const overBudget = level.budget !== null && cost > level.budget
    const tooHeavy = level.limit !== undefined && total > level.limit
    const missing = missingParts(design)

    // Lever sums about the front axle for a centred, fully seated pallet.
    const truckTurn = masses.reduce((s, p) => s - p.m * p.x, 0)
    const arm = MAST_FACE + PALLET_WIDTH / 2
    const cargoTurn = cargo * arm
    const ready = Boolean(design.chassis && design.forks && design.mast)
    const angle = ready ? Math.max(-12, Math.min(12, ((cargoTurn - truckTurn) / cargoTurn) * 34)) : 0
    $<SVGGElement>('.beam').style.transform = `rotate(${angle}deg)`
    $('.truck-sum').innerHTML = ready
      ? `${Math.round(truckMass)} kg × ${(truckTurn / truckMass).toFixed(2)} m<br><b>${Math.round(truckTurn)}</b>`
      : 'Truck'
    $('.cargo-sum').innerHTML = `${cargo} kg × ${arm.toFixed(2)} m<br><b>${Math.round(cargoTurn)}</b>`
    const margin = truckTurn / cargoTurn
    const verdict = $('.verdict')
    verdict.textContent = !ready ? 'Fit a chassis, mast and forks to weigh it up.'
      : margin < 1 ? 'The cargo wins. The back wheels will lift!'
      : margin < 1.2 ? 'Close! Drive gently and keep the weight back.'
      : 'The truck wins while standing still.'
    verdict.className = `verdict ${!ready ? '' : margin < 1 ? 'bad' : margin < 1.2 ? 'warn' : 'good'}`

    if (level.budget !== null) {
      $('.budget b').textContent = `${cost} / ${level.budget} coins`
      $<HTMLProgressElement>('.budget progress').value = cost
      $('.budget').classList.toggle('over', overBudget)
    }
    const motor = design.motor ? MOTORS[design.motor] : null
    $('.specs').innerHTML = `
      <dt>${level.limit ? 'Truck + cargo (floor limit)' : 'Truck weight'}</dt>
      <dd class="${tooHeavy ? 'bad' : ''}">${level.limit ? `${total} / ${level.limit}` : truckMass} kg</dd>
      <dt>Motor push</dt><dd>${motor ? `${motor.force.toLocaleString('en')} N` : '—'}</dd>
      <dt>Tyre grip when wet</dt><dd>${design.wheels ? WHEELS[design.wheels].wetGrip : '—'}</dd>
      <dt>Lift height</dt><dd>${design.mast ? `${MASTS[design.mast].reach} m` : '—'}</dd>`

    const go = $<HTMLButtonElement>('[data-a="go"]')
    go.disabled = missing.length > 0 || overBudget || tooHeavy
    go.innerHTML = missing.length ? `Still needs ${missing[0]}`
      : overBudget ? 'Over budget' : tooHeavy ? 'Too heavy for this floor'
      : level.preset ? `${iconSvg('play')} Test drive` : `${iconSvg('pallet')} Pack the pallet`
    say(!design.chassis ? 'Start by dragging a chassis onto the workshop floor.'
      : missing.length ? `Drag ${missing[0]} onto a glowing spot.`
      : design.slider ? 'Ready. Drag parts off the truck to remove them.' : 'Tip: a slider lets you shift weight while driving.')

    app.save.designs[level.id] = copyDesign(design)
    app.persist()
  }

  function local(x: number, y: number): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect()
    return { x: (x - rect.left - view.ox) / view.s, y: (view.oy - (y - rect.top)) / view.s }
  }
  const inside = (x: number, y: number): boolean => {
    const r = canvas.getBoundingClientRect()
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  }

  /** The nearest socket that accepts this kind of part, within a forgiving radius. */
  function target(kind: SlotKind, x: number, y: number): Socket | null {
    if (!inside(x, y)) return null
    const p = local(x, y)
    const fits = sockets(design).filter((s) => s.kind === kind)
    if (kind === 'chassis') return { kind: 'chassis', index: 0, x: 0, y: 0, w: 0, h: 0 }
    const near = fits.map((s) => ({ s, d: Math.hypot(Math.max(0, Math.abs(p.x - s.x) - s.w / 2), Math.max(0, Math.abs(p.y - s.y) - s.h / 2)) }))
      .sort((a, b) => a.d - b.d)[0]
    return near && near.d < 0.35 ? near.s : null
  }

  function autoFit(id: PartId): void {
    const slot = PARTS[id].slot
    if (slot !== 'chassis' && !design.chassis) return say('Fit a chassis first.')
    const options = slot === 'chassis' ? [{ kind: 'chassis' as const, index: 0, x: 0, y: 0, w: 0, h: 0 }]
      : sockets(design).filter((s) => s.kind === slot)
    const socket = slot === 'deck' ? options.find((s) => !partAt(design, s)) : options[0]
    if (!socket) return say('No free deck spot. Drag a part off first.')
    install(socket, id)
  }

  function install(socket: Socket, id: PartId): void {
    setPart(design, socket, id)
    // Move on to the next part that is still needed.
    const order: (keyof Design)[] = ['chassis', 'wheels', 'motor', 'deck', 'mast', 'forks']
    const next = order.findIndex((key) => key === 'deck' ? !design.deck.includes('battery') : !design[key])
    if (next >= 0 && socket.kind !== 'deck') openGroup(next)
    app.sound.thud()
    refresh()
  }

  function begin(e: PointerEvent, id: PartId, from: Socket | null): void {
    if (e.button !== 0 || drag) return
    e.preventDefault()
    const ghost = document.createElement('div')
    ghost.className = 'drag-ghost'
    ghost.append(thumbnail(id))
    ghost.hidden = true
    document.body.append(ghost)
    drag = { id, from, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, ghost }
  }

  const move = (e: PointerEvent) => {
    if (!drag) return
    drag.x = e.clientX
    drag.y = e.clientY
    if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6) drag.ghost.hidden = false
    drag.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`
  }

  const end = (e: PointerEvent) => {
    if (!drag) return
    const { id, from, ghost } = drag
    const moved = !ghost.hidden
    ghost.remove()
    drag = null
    if (e.type === 'pointercancel') return
    if (!moved) {
      if (!from) autoFit(id)
      else say(`${PARTS[id].name}: drag it to move it, or drag it off to remove it.`)
      return
    }
    const slot = PARTS[id].slot
    const socket = slot === 'chassis' || design.chassis ? target(slot, e.clientX, e.clientY) : null
    if (from) {
      if (socket) {
        setPart(design, from, partAt(design, socket))
        install(socket, id)
      } else {
        setPart(design, from, null)
        app.sound.tick()
        refresh()
      }
    } else if (socket) install(socket, id)
    else if (inside(e.clientX, e.clientY)) {
      app.sound.buzz()
      say(design.chassis ? `${PARTS[id].name} doesn't fit there. Look for the glowing spot.` : 'Fit a chassis first.')
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    const p = local(e.clientX, e.clientY)
    // Smallest sockets win so that parts drawn on top of the chassis can be grabbed.
    const hit = sockets(design)
      .filter((s) => s.kind !== 'chassis' && partAt(design, s) && Math.abs(p.x - s.x) <= s.w / 2 && Math.abs(p.y - s.y) <= s.h / 2)
      .sort((a, b) => a.w * a.h - b.w * b.h)[0]
    if (hit) begin(e, partAt(design, hit)!, hit)
  })
  addEventListener('pointermove', move)
  addEventListener('pointerup', end)
  addEventListener('pointercancel', end)

  function render(now: number): void {
    const rect = fitCanvas(canvas)
    ctx.clearRect(0, 0, rect.width, rect.height)
    const reach = design.mast ? MASTS[design.mast].reach : 1.3
    const s = Math.min(rect.width / 5.6, rect.height / (Math.max(2.1, reach + 0.75) + 0.75))
    view = { s, ox: rect.width / 2 + 0.45 * s, oy: rect.height - Math.max(46, s * 0.45) }

    // blueprint floor
    ctx.strokeStyle = '#ffffff14'
    ctx.lineWidth = 1
    for (let x = view.ox % (s / 2); x < rect.width; x += s / 2) ctx.strokeRect(x, -1, 0, rect.height + 2)
    for (let y = view.oy % (s / 2); y < rect.height; y += s / 2) ctx.strokeRect(-1, y, rect.width + 2, 0)
    ctx.fillStyle = '#ffffff55'
    ctx.fillRect(0, view.oy, rect.width, 3)

    inWorld(ctx, view, 0, 0, () => {
      truck(ctx, design, 0.2, now / 1000)
      if (design.chassis) {
        // pivot marker under the front axle
        ctx.beginPath()
        ctx.moveTo(0, -0.02)
        ctx.lineTo(-0.13, -0.24)
        ctx.lineTo(0.13, -0.24)
        ctx.fillStyle = '#ff8a3d'
        ctx.fill()
        label(ctx, 'PIVOT', 0, -0.34, 0.1, '#ffb37d')
      }
      const pulse = 0.55 + Math.sin(now / 220) * 0.25
      for (const socket of sockets(design)) {
        const wanted = drag && !drag.ghost.hidden && PARTS[drag.id].slot === socket.kind
        const empty = !partAt(design, socket)
        if (!wanted && !empty) continue
        ctx.beginPath()
        ctx.roundRect(socket.x - socket.w / 2, socket.y - socket.h / 2, socket.w, socket.h, 0.1)
        ctx.fillStyle = wanted ? `rgba(97, 240, 170, ${pulse * 0.55})` : 'rgba(255, 255, 255, 0.08)'
        ctx.fill()
        ctx.setLineDash([0.09, 0.07])
        ctx.lineWidth = wanted ? 0.045 : 0.022
        ctx.strokeStyle = wanted ? '#61f0aa' : '#ffffffaa'
        ctx.stroke()
        ctx.setLineDash([])
        if (empty && socket.index === 0 || empty && socket.kind === 'deck') {
          const name = { chassis: 'DROP CHASSIS HERE', wheels: 'TYRES', motor: 'MOTOR', mast: '', forks: 'FORKS', deck: '+', slider: 'SLIDER' }[socket.kind]
          label(ctx, name, socket.x, socket.y, socket.kind === 'deck' ? 0.2 : socket.kind === 'chassis' ? 0.16 : 0.1, '#ffffffdd')
          if (socket.kind === 'mast') label(ctx, 'MAST', socket.x, socket.y, 0.09, '#ffffffdd')
        }
      }
    })

    frame = requestAnimationFrame(render)
  }

  $('[data-a="home"]').onclick = app.home
  $('[data-a="clear"]').onclick = () => { Object.assign(design, emptyDesign()); openGroup(0); refresh() }
  $('[data-a="reuse"]').onclick = () => { Object.assign(design, copyDesign(app.save.last)); refresh() }
  $('[data-a="go"]').onclick = () => {
    app.save.last = copyDesign(design)
    app.persist()
    app.sound.tick()
    if (level.preset) app.drive(level, copyDesign(design), level.preset)
    else app.pack(level, copyDesign(design))
  }

  refresh()
  frame = requestAnimationFrame(render)

  return () => {
    cancelAnimationFrame(frame)
    drag?.ghost.remove()
    removeEventListener('pointermove', move)
    removeEventListener('pointerup', end)
    removeEventListener('pointercancel', end)
  }
}

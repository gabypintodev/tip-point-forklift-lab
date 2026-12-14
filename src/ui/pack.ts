/** Stack the mission cargo on the pallet. Where each piece goes decides how it behaves on the road. */
import { box, cargoItem, disc, inWorld, label, palletFrame, type View } from '../render/draw.ts'
import {
  CELL, ITEMS, PALLET_COLUMNS, PALLET_HEIGHT, PALLET_WIDTH, packedCentre, restingRow, type ItemKind, type Placed,
} from '../sim/cargo.ts'
import type { Level } from '../sim/levels.ts'
import type { Design } from '../sim/parts.ts'
import type { App } from './app.ts'
import { fitCanvas, icon, iconButton, snackbar } from './md.ts'
import { steps } from './steps.ts'

const MAX_ROWS = 5

export function pack(app: App, level: Level, design: Design): () => void {
  let placed: Placed[] = (app.packs.get(level.id) ?? []).map((p) => ({ ...p }))
  const free = level.budget === null
  let drag: { kind: ItemKind; x: number; y: number; startX: number; startY: number; moved: boolean; from: number } | null = null
  let view: View = { ox: 0, oy: 0, s: 100 }
  let frame = 0

  app.root.innerHTML = `
    <div class="screen">
      <header class="top-bar">
        ${iconButton('arrowBack', 'Back to workshop', 'back')}
        <h1>${level.title}</h1>
        ${steps(level, 1)}
        ${iconButton('remove', 'Unpack everything', 'clear')}
      </header>
      <div class="packing">
        <aside class="tray" aria-label="Cargo waiting to be packed">
          <h2>Cargo to pack</h2>
          <div class="parts cargo-list"></div>
        </aside>
        <section class="bench">
          <canvas aria-label="Your pallet"></canvas>
          <p class="tip">Drag cargo onto the pallet. Tap a piece on top to take it off.</p>
        </section>
        <aside class="side">
          <p class="body">${level.brief}</p>
          <div class="card outlined">
            <h2>Stack balance</h2>
            <div class="meter lean"><span>Lean <b></b></span><div class="scale"><i></i></div></div>
            <div class="meter tall"><span>Height of centre <b></b></span><progress max="1"></progress></div>
            <p class="verdict"></p>
          </div>
          <button class="btn filled large" data-a="go"></button>
        </aside>
      </div>
    </div>`

  const $ = <T extends Element = HTMLElement>(q: string) => app.root.querySelector<T>(q)!
  const canvas = $<HTMLCanvasElement>('canvas')
  const ctx = canvas.getContext('2d')!

  /** Items not yet on the pallet. */
  function waiting(): ItemKind[] {
    const left = [...level.cargo]
    for (const p of placed) left.splice(left.indexOf(p.kind), 1)
    return left
  }

  const isTop = (index: number): boolean => {
    const a = placed[index]
    return !placed.some((b) => b !== a && b.row >= a.row + ITEMS[a.kind].h
      && b.column < a.column + ITEMS[a.kind].w && a.column < b.column + ITEMS[b.kind].w)
  }

  /** A piece is wobbly when nothing is under its middle. */
  const wobbly = (p: Placed): boolean => {
    if (p.row === 0) return false
    const centre = p.column + ITEMS[p.kind].w / 2
    const under = placed.filter((q) => q.row + ITEMS[q.kind].h === p.row
      && q.column < p.column + ITEMS[p.kind].w && p.column < q.column + ITEMS[q.kind].w)
    // Stable when the middle lies between the outermost supports.
    return !(Math.min(...under.map((q) => q.column)) < centre && centre < Math.max(...under.map((q) => q.column + ITEMS[q.kind].w)))
  }

  function place(kind: ItemKind, column: number): boolean {
    const row = restingRow(placed, kind, column)
    if (row + ITEMS[kind].h > MAX_ROWS) return false
    placed.push({ kind, column, row })
    app.sound.thud()
    return true
  }

  function autoPlace(kind: ItemKind): void {
    const columns = Array.from({ length: PALLET_COLUMNS - ITEMS[kind].w + 1 }, (_, c) => c)
    const middle = (c: number) => Math.abs(c + ITEMS[kind].w / 2 - PALLET_COLUMNS / 2)
    columns.sort((a, b) => restingRow(placed, kind, a) - restingRow(placed, kind, b) || middle(a) - middle(b))
    if (!place(kind, columns[0])) snackbar('The stack is too tall. Take something off first.')
    refresh()
  }

  function refresh(): void {
    app.packs.set(level.id, placed)
    const left = waiting()
    const kinds = [...new Set(left)]
    $('.cargo-list').innerHTML = kinds.length ? kinds.map((kind) => `
      <button class="part" data-kind="${kind}">
        <b>${ITEMS[kind].name} × ${left.filter((k) => k === kind).length}</b>
        <span>${ITEMS[kind].w} wide · ${ITEMS[kind].h} tall</span>
        <small>${ITEMS[kind].mass} kg each</small>
      </button>`).join('') : '<p class="body">Everything is packed.</p>'
    app.root.querySelectorAll<HTMLButtonElement>('[data-kind]').forEach((button) => {
      const kind = button.dataset.kind as ItemKind
      const thumb = document.createElement('canvas')
      thumb.width = 112
      thumb.height = 80
      inWorld(thumb.getContext('2d')!, { ox: 56, oy: 40, s: ITEMS[kind].w > 2 ? 110 : ITEMS[kind].h > 1 ? 120 : 160 }, 0, 0, () => cargoItem(thumb.getContext('2d')!, kind))
      button.prepend(thumb)
      button.onpointerdown = (e) => begin(e, kind, -1)
      button.onclick = (e) => { if (e.detail === 0) autoPlace(kind) }
    })

    const centre = packedCentre(placed)
    const lean = (centre.x - PALLET_WIDTH / 2) / (PALLET_WIDTH / 2)
    const height = Math.min(1, Math.max(0, (centre.y - PALLET_HEIGHT) / 0.75))
    $<HTMLElement>('.scale i').style.left = `${50 + Math.max(-1, Math.min(1, lean * 2.5)) * 50}%`
    $('.lean b').textContent = Math.abs(lean) < 0.08 ? 'centred' : lean > 0 ? 'toward the fork tips' : 'toward the truck'
    $<HTMLProgressElement>('.tall progress').value = height
    $('.tall b').textContent = height < 0.35 ? 'low' : height < 0.65 ? 'medium' : 'high'
    const shaky = placed.some(wobbly)
    const verdict = $('.verdict')
    verdict.textContent = !placed.length ? 'The pallet is empty.'
      : shaky ? 'Something is hanging in the air. It will fall!'
      : height > 0.65 ? 'A tall stack. Bumps will rock it.'
      : lean > 0.12 ? 'Heavy at the tips: harder on your truck.'
      : 'Looks solid. Now test it.'
    verdict.className = `verdict ${!placed.length ? '' : shaky ? 'bad' : height > 0.65 || lean > 0.12 ? 'warn' : 'good'}`

    const go = $<HTMLButtonElement>('[data-a="go"]')
    go.disabled = free ? !placed.length : left.length > 0
    go.innerHTML = go.disabled ? (free ? 'Pack something first' : `${left.length} still to pack`) : `${icon('play')} Test drive`
  }

  const local = (x: number, y: number) => {
    const r = canvas.getBoundingClientRect()
    return { x: (x - r.left - view.ox) / view.s, y: (view.oy - (y - r.top)) / view.s }
  }
  /** The column a dragged piece would drop into, or null when it is not over the bench. */
  function columnAt(kind: ItemKind, x: number, y: number): number | null {
    const r = canvas.getBoundingClientRect()
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) return null
    const column = Math.round(local(x, y).x / CELL - ITEMS[kind].w / 2)
    return Math.max(0, Math.min(PALLET_COLUMNS - ITEMS[kind].w, column))
  }

  function begin(e: PointerEvent, kind: ItemKind, from: number): void {
    if (e.button !== 0 || drag) return
    e.preventDefault()
    drag = { kind, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, moved: false, from }
  }

  canvas.onpointerdown = (e) => {
    const p = local(e.clientX, e.clientY)
    const index = placed.findIndex((q) => p.x >= q.column * CELL && p.x < (q.column + ITEMS[q.kind].w) * CELL
      && p.y >= PALLET_HEIGHT + q.row * CELL && p.y < PALLET_HEIGHT + (q.row + ITEMS[q.kind].h) * CELL)
    if (index < 0) return
    if (!isTop(index)) return snackbar('Take off the pieces on top first.')
    begin(e, placed[index].kind, index)
  }

  const move = (e: PointerEvent) => {
    if (!drag) return
    drag.x = e.clientX
    drag.y = e.clientY
    if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6) {
      drag.moved = true
      if (drag.from >= 0) placed.splice(drag.from, 1)
    }
  }
  const end = (e: PointerEvent) => {
    if (!drag) return
    const { kind, moved, from } = drag
    drag = null
    if (e.type !== 'pointercancel') {
      if (!moved) {
        if (from >= 0) placed.splice(from, 1)
        else return autoPlace(kind)
      } else {
        const column = columnAt(kind, e.clientX, e.clientY)
        if (column !== null && !place(kind, column)) snackbar('The stack is too tall there.')
      }
    }
    refresh()
  }
  addEventListener('pointermove', move)
  addEventListener('pointerup', end)
  addEventListener('pointercancel', end)

  function drawItem(p: Placed, alpha = 1): void {
    const t = ITEMS[p.kind]
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate((p.column + t.w / 2) * CELL, PALLET_HEIGHT + (p.row + t.h / 2) * CELL)
    cargoItem(ctx, p.kind)
    ctx.restore()
  }

  function render(): void {
    const { width, height } = fitCanvas(canvas)
    const s = Math.min(width / (PALLET_WIDTH + 0.7), height / (PALLET_HEIGHT + MAX_ROWS * CELL + 0.45))
    view = { s, ox: width / 2 - (PALLET_WIDTH / 2) * s, oy: height - Math.max(24, (height - (PALLET_HEIGHT + MAX_ROWS * CELL + 0.3) * s) / 2) }
    ctx.clearRect(0, 0, width, height)
    inWorld(ctx, view, 0, 0, () => {
      box(ctx, -0.35, -0.04, PALLET_WIDTH + 0.7, 0.04, '#8796a8', 0.01, null)
      ctx.strokeStyle = '#8796a855'
      ctx.lineWidth = 0.008
      for (let c = 0; c <= PALLET_COLUMNS; c++) ctx.strokeRect(c * CELL, PALLET_HEIGHT, 0, MAX_ROWS * CELL)
      for (let r = 1; r <= MAX_ROWS; r++) ctx.strokeRect(0, PALLET_HEIGHT + r * CELL, PALLET_WIDTH, 0)
      palletFrame(ctx)
      for (const p of placed) {
        drawItem(p)
        if (wobbly(p)) box(ctx, p.column * CELL, PALLET_HEIGHT + p.row * CELL, ITEMS[p.kind].w * CELL, ITEMS[p.kind].h * CELL, '#ff5a4f33', 0.04, '#ff3b30')
      }
      if (drag?.moved) {
        const column = columnAt(drag.kind, drag.x, drag.y)
        if (column !== null) drawItem({ kind: drag.kind, column, row: restingRow(placed, drag.kind, column) }, 0.45)
        const p = local(drag.x, drag.y)
        ctx.save()
        ctx.translate(p.x, p.y)
        cargoItem(ctx, drag.kind)
        ctx.restore()
      }
      if (placed.length) {
        const c = packedCentre(placed)
        disc(ctx, c.x, c.y, 0.055, '#fff', '#d6246e')
        disc(ctx, c.x, c.y, 0.025, '#d6246e', null)
      }
      label(ctx, 'TRUCK', -0.22, 0.16, 0.08, '#8796a8')
      label(ctx, 'TIPS', PALLET_WIDTH + 0.2, 0.16, 0.08, '#8796a8')
    })
    frame = requestAnimationFrame(render)
  }

  $('[data-a="back"]').onclick = () => app.workshop(level)
  $('[data-a="clear"]').onclick = () => { placed = []; refresh() }
  $('[data-a="go"]').onclick = () => app.drive(level, design, placed.map((p) => ({ ...p })))
  refresh()
  render()

  return () => {
    cancelAnimationFrame(frame)
    removeEventListener('pointermove', move)
    removeEventListener('pointerup', end)
    removeEventListener('pointercancel', end)
  }
}

/**
 * Pallet packing screen: stack the mission cargo onto the pallet.
 * Domain rules live in `src/sim/cargo.ts`; this module handles UI, drag-and-drop, and canvas preview.
 */
import {
  box, cargoItem, createThumbnailCanvas, inWorld, isInsideCanvas, label, palletFrame,
  screenToWorld, targetDot, type View,
} from '../render/draw.ts'
import {
  CELL, ITEMS, MAX_PACK_ROWS, PALLET_COLUMNS, PALLET_HEIGHT, PALLET_WIDTH,
  bestAutoColumn, canPlaceItem, isTopItem, isWobbly, packedCentre, restingRow, waitingCargo,
  type ItemKind, type Placed,
} from '../sim/cargo.ts'
import type { Level } from '../sim/levels.ts'
import { clamp } from '../sim/math.ts'
import type { Design } from '../sim/parts.ts'
import type { App } from './app.ts'
import { createDragController } from './drag.ts'
import { fitCanvas, icon, iconButton, snackbar } from './md.ts'
import { steps } from './steps.ts'

export function pack(app: App, level: Level, design: Design): () => void {
  let placed: Placed[] = (app.packs.get(level.id) ?? []).map((p) => ({ ...p }))
  const free = level.budget === null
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

  function place(kind: ItemKind, column: number): boolean {
    const row = canPlaceItem(placed, kind, column)
    if (row === null) return false
    placed.push({ kind, column, row })
    app.sound.thud()
    return true
  }

  function autoPlace(kind: ItemKind): void {
    if (!place(kind, bestAutoColumn(placed, kind))) {
      app.sound.buzz()
      snackbar('The stack is too tall. Take something off first.')
    }
    refresh()
  }

  /** Map pointer position to a valid pallet column, or `null` when outside the canvas. */
  function columnAt(kind: ItemKind, clientX: number, clientY: number): number | null {
    if (!isInsideCanvas(canvas, clientX, clientY)) return null
    const column = Math.round(screenToWorld(canvas, view, clientX, clientY).x / CELL - ITEMS[kind].w / 2)
    return clamp(column, 0, PALLET_COLUMNS - ITEMS[kind].w)
  }

  const drag = createDragController<{ kind: ItemKind; from: number }>({
    onFirstMove(session) {
      if (session.payload.from >= 0) placed.splice(session.payload.from, 1)
    },
    onEnd(session, cancelled) {
      const { kind, from } = session.payload
      if (!cancelled) {
        if (!session.moved) {
          if (from >= 0) {
            placed.splice(from, 1)
            app.sound.tick()
          } else return autoPlace(kind)
        } else {
          const column = columnAt(kind, session.x, session.y)
          if (column !== null && !place(kind, column)) {
            app.sound.buzz()
            snackbar('The stack is too tall there.')
          }
        }
      }
      refresh()
    },
  })

  function refresh(): void {
    app.packs.set(level.id, placed)
    const left = waitingCargo(level.cargo, placed)
    const kinds = [...new Set(left)]
    $('.cargo-list').innerHTML = kinds.length ? kinds.map((kind) => `
      <button class="part" data-kind="${kind}">
        <b>${ITEMS[kind].name} × ${left.filter((k) => k === kind).length}</b>
        <span>${ITEMS[kind].w} wide · ${ITEMS[kind].h} tall</span>
        <small>${ITEMS[kind].mass} kg each</small>
      </button>`).join('') : '<p class="body">Everything is packed.</p>'

    app.root.querySelectorAll<HTMLButtonElement>('[data-kind]').forEach((button) => {
      const kind = button.dataset.kind as ItemKind
      const thumb = createThumbnailCanvas(112, 80, (tctx) => {
        const s = ITEMS[kind].w > 2 ? 110 : ITEMS[kind].h > 1 ? 120 : 160
        inWorld(tctx, { ox: 56, oy: 40, s }, 0, 0, () => cargoItem(tctx, kind))
      })
      button.prepend(thumb)
      button.onpointerdown = (e) => drag.begin(e, { kind, from: -1 })
      button.onclick = (e) => { if (e.detail === 0) autoPlace(kind) }
    })

    const centre = packedCentre(placed)
    const lean = (centre.x - PALLET_WIDTH / 2) / (PALLET_WIDTH / 2)
    const height = clamp((centre.y - PALLET_HEIGHT) / 0.75, 0, 1)
    $<HTMLElement>('.scale i').style.left = `${50 + clamp(lean * 2.5, -1, 1) * 50}%`
    $('.lean b').textContent = Math.abs(lean) < 0.08 ? 'centred' : lean > 0 ? 'toward the fork tips' : 'toward the truck'
    $<HTMLProgressElement>('.tall progress').value = height
    $('.tall b').textContent = height < 0.35 ? 'low' : height < 0.65 ? 'medium' : 'high'
    const shaky = placed.some((item) => isWobbly(placed, item))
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

  canvas.onpointerdown = (e) => {
    const p = screenToWorld(canvas, view, e.clientX, e.clientY)
    const index = placed.findIndex((q) =>
      p.x >= q.column * CELL && p.x < (q.column + ITEMS[q.kind].w) * CELL
      && p.y >= PALLET_HEIGHT + q.row * CELL && p.y < PALLET_HEIGHT + (q.row + ITEMS[q.kind].h) * CELL,
    )
    if (index < 0) return
    if (!isTopItem(placed, index)) return snackbar('Take off the pieces on top first.')
    drag.begin(e, { kind: placed[index].kind, from: index })
  }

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
    const s = Math.min(width / (PALLET_WIDTH + 0.7), height / (PALLET_HEIGHT + MAX_PACK_ROWS * CELL + 0.45))
    view = { s, ox: width / 2 - (PALLET_WIDTH / 2) * s, oy: height - Math.max(24, (height - (PALLET_HEIGHT + MAX_PACK_ROWS * CELL + 0.3) * s) / 2) }
    ctx.clearRect(0, 0, width, height)
    inWorld(ctx, view, 0, 0, () => {
      box(ctx, -0.35, -0.04, PALLET_WIDTH + 0.7, 0.04, '#8796a8', 0.01, null)
      ctx.strokeStyle = '#8796a855'
      ctx.lineWidth = 0.008
      for (let c = 0; c <= PALLET_COLUMNS; c++) ctx.strokeRect(c * CELL, PALLET_HEIGHT, 0, MAX_PACK_ROWS * CELL)
      for (let r = 1; r <= MAX_PACK_ROWS; r++) ctx.strokeRect(0, PALLET_HEIGHT + r * CELL, PALLET_WIDTH, 0)
      palletFrame(ctx)
      for (const p of placed) {
        drawItem(p)
        if (isWobbly(placed, p)) {
          box(ctx, p.column * CELL, PALLET_HEIGHT + p.row * CELL, ITEMS[p.kind].w * CELL, ITEMS[p.kind].h * CELL, '#ff5a4f33', 0.04, '#ff3b30')
        }
      }
      if (drag.current?.moved) {
        const { kind } = drag.current.payload
        const column = columnAt(kind, drag.current.x, drag.current.y)
        if (column !== null) drawItem({ kind, column, row: restingRow(placed, kind, column) }, 0.45)
        const p = screenToWorld(canvas, view, drag.current.x, drag.current.y)
        ctx.save()
        ctx.translate(p.x, p.y)
        cargoItem(ctx, kind)
        ctx.restore()
      }
      if (placed.length) {
        const c = packedCentre(placed)
        targetDot(ctx, c.x, c.y, 0.055, 0.025)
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
    drag.destroy()
  }
}

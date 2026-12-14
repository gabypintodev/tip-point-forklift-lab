import { backdrop, disc, inWorld, type View } from '../render/draw.ts'
import { centreOfGravity, drawScene } from '../render/scene.ts'
import type { Placed } from '../sim/cargo.ts'
import { LEVELS, type Level } from '../sim/levels.ts'
import { designCost, type Design } from '../sim/parts.ts'
import { STEP, createSim, groundAt, step, type Input, type Sim, type SimEvent } from '../sim/sim.ts'
import type { App } from './app.ts'
import { fitCanvas, hideSnackbar, icon, iconButton, snackbar, stars, type IconName } from './md.ts'

interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string; size: number; g: number }

const MESSAGES: Partial<Record<SimEvent, string>> = {
  wheelie: 'A wheel left the ground! Shift your balance.',
  spin: 'Front tyres spinning. They need more grip or more weight on them.',
  spill: 'Something fell off!',
}

export function drive(app: App, level: Level, design: Design, packed: Placed[]): () => void {
  let sim: Sim = createSim(design, level, packed)
  let particles: Particle[] = []
  let ended = 0
  let shown = false
  let turtle = false
  let xray = false
  let frame = 0
  let last = performance.now()
  let backlog = 0
  let cameraX = level.start
  let slideTarget = sim.slide
  const held = new Set<string>()

  const pad = (name: string, symbol: IconName, text: string) =>
    `<button class="pad" data-hold="${name}" aria-label="${text}">${icon(symbol)}</button>`

  app.root.innerHTML = `
    <div class="screen drive">
      <header class="top-bar">
        ${iconButton('arrowBack', 'Back to workshop', 'build')}
        <h1>${level.title}</h1>
        ${iconButton('xray', 'X-ray (X)', 'xray', 'aria-pressed="false"')}
        ${iconButton('slow', 'Slow mode (T)', 'turtle', 'aria-pressed="false"')}
        ${iconButton('restart', 'Restart (R)', 'restart')}
        ${iconButton(app.save.muted ? 'volumeOff' : 'volumeOn', 'Sound', 'mute')}
      </header>
      <div class="stage">
        <canvas aria-label="Warehouse"></canvas>
        <div class="hud">
          <p class="card filled brief">${level.brief}</p>
          <div class="card filled balance">
            <span>Balance <b></b></span>
            <div class="scale zones"><i></i></div>
            <div class="ends"><span>back wheels</span><span>front wheels</span></div>
          </div>
        </div>
      </div>
      <div class="controls">
        <div class="group"><span>Drive</span>${pad('left', 'back', 'Drive back')}${pad('right', 'forward', 'Drive forward')}</div>
        ${design.slider ? `<label class="slide"><span>Sliding weight <small>Q / E</small></span>
          <input type="range" class="md-slider" min="0" max="100" value="50" aria-label="Sliding weight, left is back">
          <span class="ends"><span>back</span><span>front</span></span></label>` : ''}
        <div class="group"><span>Tilt</span>${pad('tiltBack', 'tiltBack', 'Tilt mast back')}${pad('tiltForward', 'tiltForward', 'Tilt mast forward')}</div>
        <div class="group"><span>Forks</span>${pad('down', 'arrowDown', 'Lower forks')}${pad('up', 'arrowUp', 'Raise forks')}</div>
      </div>
      <dialog class="dialog"></dialog>
    </div>`

  const $ = <T extends Element = HTMLElement>(q: string) => app.root.querySelector<T>(q)!
  const canvas = $<HTMLCanvasElement>('canvas')
  const ctx = canvas.getContext('2d')!
  const dialog = $<HTMLDialogElement>('dialog')
  const range = app.root.querySelector<HTMLInputElement>('.md-slider')
  // The slider reads left (back) to right (front), the reverse of the sim's 0 = front.
  const showSlide = () => {
    if (!range) return
    range.value = String(Math.round((1 - slideTarget) * 100))
    range.style.setProperty('--fill', `${range.value}%`)
  }
  showSlide()
  range?.addEventListener('input', () => {
    slideTarget = 1 - Number(range.value) / 100
    range.style.setProperty('--fill', `${range.value}%`)
  })

  function restart(): void {
    sim = createSim(design, level, packed)
    particles = []
    ended = 0
    shown = false
    cameraX = level.start
    slideTarget = sim.slide
    showSlide()
    hideSnackbar()
    dialog.close()
  }

  function handle(event: SimEvent): void {
    const message = MESSAGES[event]
    if (message) snackbar(message)
    if (event === 'wheelie' || event === 'spin') app.sound.buzz()
    if (event === 'spill') app.sound.thud()
    if (event === 'tip') app.sound.crash()
    if ((event === 'tip' || event === 'spill') && !ended) ended = performance.now()
    if (event === 'success') {
      app.sound.success()
      ended = performance.now()
      const colors = ['#ffc531', '#ff5a4f', '#34d382', '#57b7ff', '#b79bff']
      const at = sim.pallet.getPosition()
      for (let i = 0; i < 140; i++) {
        const a = Math.random() * Math.PI
        const v = 1 + Math.random() * 3.5
        particles.push({ x: at.x + 0.6, y: at.y + 1.2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.8 + Math.random(), color: colors[i % 5], size: 0.025 + Math.random() * 0.045, g: -4 })
      }
    }
  }

  function result(): void {
    shown = true
    hideSnackbar()
    const index = LEVELS.findIndex((l) => l.id === level.id)
    const sandbox = level.budget === null
    const cost = designCost(design)
    const steady = sim.wheelies === 0
    const thrifty = level.par !== undefined && cost <= level.par
    const score = sim.won ? 1 + Number(steady) + Number(thrifty) : 0
    if (sim.won && !sandbox) {
      app.save.stars[level.id] = Math.max(score, app.save.stars[level.id] ?? 0)
      app.persist()
    }
    const next = sim.won ? LEVELS[index + 1] : undefined
    const row = (ok: boolean, text: string) => `<li class="${ok ? 'yes' : 'no'}">${icon(ok ? 'check' : 'cross')}${text}</li>`
    const why = sim.tipped
      ? 'The truck’s centre of gravity moved past its wheels. Add weight further from the load, slide your balance weight, or start and stop more gently.'
      : 'A load stays put only while its centre of gravity is over its support. Stack it low and centred, tilt the mast back, and avoid jerks and bumps.'
    dialog.innerHTML = `
      <p class="label">Engineer’s report</p>
      <h2>${sim.won ? 'Delivered!' : sim.tipped ? 'It tipped over!' : 'Cargo spilled!'}</h2>
      ${sim.won && !sandbox ? `${stars(score)}
        <ul>${row(true, 'Everything delivered')}${row(steady, steady ? 'Every wheel stayed down' : `Wheels lifted ${sim.wheelies} time${sim.wheelies > 1 ? 's' : ''}`)}${row(thrifty, `Spent ${cost} coins (target ${level.par})`)}</ul>` : ''}
      <p class="lesson"><b>${sim.won ? 'What you discovered' : 'Why?'}</b>${sim.won ? level.lesson : why}</p>
      <div class="actions">
        <button class="btn text" data-r="build">Change truck</button>
        ${level.preset ? '' : '<button class="btn text" data-r="pack">Restack</button>'}
        <button class="btn ${next ? 'text' : 'filled'}" data-r="again" ${next ? '' : 'autofocus'}>Try again</button>
        ${next ? '<button class="btn filled" data-r="next" autofocus>Next mission</button>' : ''}
      </div>`
    dialog.showModal()
    const on = (name: string, run: () => void) => dialog.querySelector<HTMLButtonElement>(`[data-r="${name}"]`)?.addEventListener('click', run)
    on('build', () => app.workshop(LEVELS[index]))
    on('pack', () => app.pack(level, design))
    on('again', restart)
    on('next', () => app.workshop(next!))
  }

  const KEYS: Record<string, string> = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down', KeyZ: 'tiltBack', KeyC: 'tiltForward', KeyQ: 'weightBack', KeyE: 'weightFront',
  }
  const toggle = (name: string, value: boolean) => $(`[data-a="${name}"]`).setAttribute('aria-pressed', String(value))
  const toggleTurtle = () => toggle('turtle', turtle = !turtle)
  const toggleXray = () => toggle('xray', xray = !xray)
  const keydown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || shown) return
    // Arrow keys belong to the drive controls, even while the slider has focus.
    const action = KEYS[e.code]
    if (action) {
      e.preventDefault()
      held.add(action)
    } else if (!e.repeat && e.code === 'KeyR') restart()
    else if (!e.repeat && e.code === 'KeyT') toggleTurtle()
    else if (!e.repeat && e.code === 'KeyX') toggleXray()
  }
  const keyup = (e: KeyboardEvent) => { if (KEYS[e.code]) held.delete(KEYS[e.code]) }
  const blur = () => held.clear()
  addEventListener('keydown', keydown)
  addEventListener('keyup', keyup)
  addEventListener('blur', blur)

  app.root.querySelectorAll<HTMLButtonElement>('[data-hold]').forEach((button) => {
    const action = button.dataset.hold!
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      button.setPointerCapture(e.pointerId)
      held.add(action)
    })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, () => held.delete(action))
    button.addEventListener('contextmenu', (e) => e.preventDefault())
  })
  $('[data-a="build"]').onclick = () => app.workshop(LEVELS.find((l) => l.id === level.id)!)
  $('[data-a="restart"]').onclick = restart
  $('[data-a="turtle"]').onclick = toggleTurtle
  $('[data-a="xray"]').onclick = toggleXray
  $('[data-a="mute"]').onclick = () => {
    app.save.muted = !app.save.muted
    app.sound.setMuted(app.save.muted)
    app.persist()
    $('[data-a="mute"]').innerHTML = icon(app.save.muted ? 'volumeOff' : 'volumeOn')
  }
  dialog.addEventListener('cancel', (e) => e.preventDefault())

  /** Where the centre of gravity sits between the axles: the heart of the balancing game. */
  function balance(): void {
    const centre = centreOfGravity(sim)
    const rear = sim.rear.getPosition().x
    const front = sim.front.getPosition().x
    const share = (centre.x - rear) / (front - rear)
    const marker = $<HTMLElement>('.balance i')
    marker.style.left = `${Math.max(0, Math.min(1, share)) * 100}%`
    const state = share > 0.86 ? 'front-heavy!' : share < 0.3 ? 'back-heavy' : 'steady'
    $('.balance b').textContent = `${Math.round(Math.max(0, Math.min(1, share)) * 100)}% on front · ${state}`
    $('.balance').classList.toggle('danger', share > 0.86)
  }

  function tick(now: number): void {
    const elapsed = Math.min(0.05, (now - last) / 1000)
    last = now
    backlog += elapsed
    const axis = (plus: string, minus: string) => Number(held.has(plus)) - Number(held.has(minus))
    const nudge = axis('weightBack', 'weightFront')
    if (nudge && design.slider) {
      slideTarget = Math.max(0, Math.min(1, slideTarget + nudge * elapsed * 0.7))
      showSlide()
    }
    let lifted = false
    while (backlog >= STEP) {
      const input: Input = shown ? { drive: 0, lift: 0, tilt: 0, slide: 0 } : {
        drive: axis('right', 'left'), lift: axis('up', 'down'), tilt: axis('tiltBack', 'tiltForward'),
        slide: Math.abs(slideTarget - sim.slide) > 0.006 ? slideTarget - sim.slide : 0, slow: turtle,
      }
      lifted ||= input.lift !== 0
      step(sim, input)
      backlog -= STEP
      for (const event of sim.events.splice(0)) handle(event)
    }
    if (lifted) app.sound.startHydraulic()
    else app.sound.stopHydraulic()

    for (const p of particles) {
      p.x += p.vx * elapsed
      p.y += p.vy * elapsed
      p.vy += p.g * elapsed
      p.life -= elapsed
    }
    particles = particles.filter((p) => p.life > 0)
    const truckX = sim.chassis.getPosition().x
    if (sim.spinning && Math.random() < 0.6) {
      particles.push({ x: truckX, y: groundAt(level, truckX) + 0.05, vx: -1 - Math.random(), vy: Math.random(), life: 0.4, color: '#e9f5fb', size: 0.05, g: -4 })
    }
    if (ended && !shown && now - ended > 1600) result()

    const { width, height } = fitCanvas(canvas)
    const floor = height - Math.max(46, height * 0.13)
    // Small screens zoom in and let the camera follow the truck.
    const s = Math.max(30, Math.min((floor - 90) / 3.7, Math.max(width / level.width, 62)))
    const half = width / s / 2
    const focus = level.width <= half * 2 ? level.width / 2 : Math.min(level.width - half + 0.5, Math.max(half - 0.5, truckX + 0.7))
    cameraX += (focus - cameraX) * Math.min(1, elapsed * 4)
    const view: View = { s, ox: width / 2 - cameraX * s, oy: floor }

    backdrop(ctx, width, height, view, now / 1000)
    drawScene(ctx, view, sim, now / 1000, xray)
    inWorld(ctx, view, 0, 0, () => { for (const p of particles) disc(ctx, p.x, p.y, p.size, p.color, null) })
    balance()
    frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)

  return () => {
    cancelAnimationFrame(frame)
    app.sound.stopHydraulic()
    removeEventListener('keydown', keydown)
    removeEventListener('keyup', keyup)
    removeEventListener('blur', blur)
  }
}

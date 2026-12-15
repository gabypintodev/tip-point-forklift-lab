/**
 * Drive mode screen: runs the fixed-timestep ECS simulation loop, maps keyboard/touch
 * inputs, updates the balance HUD, triggers sound/particles, and shows the Engineer's report.
 */
import { backdrop, type View } from '../render/draw.ts'
import { ParticleSystem } from '../render/particles.ts'
import { drawScene } from '../render/scene.ts'
import type { Placed } from '../sim/cargo.ts'
import { LEVELS, type Level } from '../sim/levels.ts'
import { clamp } from '../sim/math.ts'
import { designCost, type Design } from '../sim/parts.ts'
import { balanceShare, groundAt } from '../sim/queries.ts'
import { STEP, createSim, step, type Input, type Sim, type SimEvent } from '../sim/sim.ts'
import type { App } from './app.ts'
import { bindMuteButton, fitCanvas, hideSnackbar, icon, iconButton, snackbar, stars, type IconName } from './md.ts'

const MESSAGES: Partial<Record<SimEvent, string>> = {
  wheelie: 'A wheel left the ground! Shift your balance.',
  spin: 'Front tyres spinning. They need more grip or more weight on them.',
  spill: 'Something fell off!',
}

export function drive(app: App, level: Level, design: Design, packed: Placed[]): () => void {
  let sim: Sim = createSim(design, level, packed)
  const particles = new ParticleSystem()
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

  // UI slider reads left (back, 0%) to right (front, 100%), the inverse of sim.slide (0 = front).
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
    particles.clear()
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
    const at0 = sim.chassis.getPosition()
    const ground = groundAt(level, at0.x)
    if (event === 'wheelie') { app.sound.buzz(); particles.spawnWarning(at0.x, at0.y + 0.9) }
    if (event === 'spin') { app.sound.screech(); particles.spawnWarning(at0.x, ground + 0.1) }
    if (event === 'spill') { app.sound.spill(); particles.spawnSpill(at0.x + 0.9, ground + 0.1) }
    if (event === 'tip') { app.sound.crash(); particles.spawnCrash(at0.x, ground + 0.2) }
    if ((event === 'tip' || event === 'spill') && !ended) ended = performance.now()
    if (event === 'success') {
      app.sound.success()
      ended = performance.now()
      const at = sim.pallet.getPosition()
      particles.spawnSuccessBurst(at.x + 0.6, at.y + 1.2)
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
    // Arrow keys belong to the drive controls even when the slider has focus.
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
  bindMuteButton($('[data-a="mute"]'), app.sound, app.save, app.persist)
  dialog.addEventListener('cancel', (e) => e.preventDefault())

  /** Update the axle balance meter from the combined truck + cargo centre of gravity. */
  function updateBalanceHud(): void {
    const { share, clamped, state } = balanceShare(sim)
    $<HTMLElement>('.balance i').style.left = `${clamped * 100}%`
    $('.balance b').textContent = `${Math.round(clamped * 100)}% on front · ${state}`
    $('.balance').classList.toggle('danger', share > 0.86)
  }

  function tick(now: number): void {
    const elapsed = Math.min(0.05, (now - last) / 1000)
    last = now
    backlog += elapsed

    const axis = (plus: string, minus: string) => Number(held.has(plus)) - Number(held.has(minus))
    const nudge = axis('weightBack', 'weightFront')
    if (nudge && design.slider) {
      slideTarget = clamp(slideTarget + nudge * elapsed * 0.7, 0, 1)
      showSlide()
    }

    let lifted = false
    while (backlog >= STEP) {
      const input: Input = shown ? { drive: 0, lift: 0, tilt: 0, slide: 0 } : {
        drive: axis('right', 'left'),
        lift: axis('up', 'down'),
        tilt: axis('tiltBack', 'tiltForward'),
        slide: Math.abs(slideTarget - sim.slide) > 0.006 ? slideTarget - sim.slide : 0,
        slow: turtle,
      }
      lifted ||= input.lift !== 0
      step(sim, input)
      backlog -= STEP
      for (const event of sim.events.splice(0)) handle(event)
    }
    if (lifted) app.sound.startHydraulic()
    else app.sound.stopHydraulic()

    particles.update(elapsed)
    const truckX = sim.chassis.getPosition().x
    const vx = sim.chassis.getLinearVelocity().x
    const throttle = !shown && !sim.tipped && (held.has('left') || held.has('right'))
    if (!shown && !sim.tipped && !ended) app.sound.engine(vx, throttle ? 1 : 0, design.motor === 'turbo')
    else app.sound.stopEngine()
    if (design.motor && !sim.tipped && Math.random() < (throttle ? 0.5 : 0.1)) {
      particles.spawnExhaust(truckX - 1.1, groundAt(level, truckX) + 0.3, design.motor === 'turbo')
    }
    if (lifted && Math.random() < 0.5) particles.spawnHydraulic(truckX + 0.5, sim.chassis.getPosition().y + 0.9)
    if (Math.abs(vx) > 0.8 && !sim.spinning && Math.random() < 0.3) {
      particles.spawnRollDust(truckX - Math.sign(vx) * 0.3, groundAt(level, truckX) + 0.05, Math.sign(vx))
    }
    if (sim.spinning && Math.random() < 0.6) {
      particles.spawnWheelDust(truckX, groundAt(level, truckX) + 0.05)
    }
    if (ended && !shown && now - ended > 1600) result()

    const { width, height } = fitCanvas(canvas)
    const floor = height - Math.max(46, height * 0.13)
    // Small screens zoom in and let the camera follow the truck.
    const s = Math.max(30, Math.min((floor - 90) / 3.7, Math.max(width / level.width, 62)))
    const half = width / s / 2
    const focus = level.width <= half * 2 ? level.width / 2 : clamp(truckX + 0.7, half - 0.5, level.width - half + 0.5)
    cameraX += (focus - cameraX) * Math.min(1, elapsed * 4)
    const view: View = { s, ox: width / 2 - cameraX * s, oy: floor }

    backdrop(ctx, width, height, view, now / 1000)
    drawScene(ctx, view, sim, now / 1000, xray)
    particles.draw(ctx, view)
    updateBalanceHud()
    frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)

  return () => {
    cancelAnimationFrame(frame)
    app.sound.stopHydraulic()
    app.sound.stopEngine()
    removeEventListener('keydown', keydown)
    removeEventListener('keyup', keyup)
    removeEventListener('blur', blur)
  }
}

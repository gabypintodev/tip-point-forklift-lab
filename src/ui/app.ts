import { SoundFX } from '../audio/SoundFX.ts'
import type { Placed } from '../sim/cargo.ts'
import { LEVELS, type Level } from '../sim/levels.ts'
import type { Design } from '../sim/parts.ts'
import { drive } from './drive.ts'
import { hideSnackbar, icon, iconButton, installRipples, stars, type IconName } from './md.ts'
import { pack } from './pack.ts'
import { loadSave, writeSave, type Save } from './store.ts'
import { workshop } from './workshop.ts'

export interface App {
  root: HTMLElement
  save: Save
  sound: SoundFX
  /** The player's last stacking of each mission's pallet. */
  packs: Map<string, Placed[]>
  persist: () => void
  home: () => void
  workshop: (level: Level) => void
  pack: (level: Level, design: Design) => void
  drive: (level: Level, design: Design, packed: Placed[]) => void
}

type Screen = () => (() => void) | null

export function startApp(root: HTMLElement): void {
  let leave: (() => void) | null = null
  const show = (screen: Screen) => {
    leave?.()
    hideSnackbar()
    root.innerHTML = ''
    leave = screen()
  }
  const save = loadSave()
  const sound = new SoundFX()
  sound.setMuted(save.muted)
  installRipples()

  const app: App = {
    root, save, sound,
    packs: new Map(),
    persist: () => writeSave(save),
    home: () => show(() => home(app)),
    workshop: (level) => show(() => workshop(app, level)),
    pack: (level, design) => show(() => pack(app, level, design)),
    drive: (level, design, packed) => show(() => drive(app, level, design, packed)),
  }
  app.home()

  // Exhibit kiosks: add ?kiosk to return home after a quiet minute.
  if (new URLSearchParams(location.search).has('kiosk')) {
    let timer = 0
    const reset = () => {
      clearTimeout(timer)
      timer = window.setTimeout(app.home, 60_000)
    }
    addEventListener('pointerdown', reset)
    addEventListener('keydown', reset)
    reset()
  }
}

const MISSION_ICONS: Record<string, IconName> = {
  'first-shift': 'forklift', 'bumpy-road': 'pallet', seesaw: 'balance', 'heavy-metal': 'build',
  'sky-shelf': 'arrowUp', 'rainy-ramp': 'forward', 'free-lab': 'star',
}

function home(app: App): null {
  const total = Object.values(app.save.stars).reduce((a, b) => a + b, 0)
  const most = LEVELS.filter((l) => l.budget !== null).length * 3
  app.root.innerHTML = `
    <div class="screen">
      <header class="top-bar">
        <span class="brand">${icon('forklift')} Tip Point</span>
        <span class="chip static">${icon('star')} ${total} / ${most}</span>
        ${iconButton(app.save.muted ? 'volumeOff' : 'volumeOn', 'Sound', 'mute')}
      </header>
      <main class="home">
        <section class="hero">
          <h1>Build it. Balance it.<br>Don't let it tip!</h1>
          <p>Design your own forklift, stack your own pallet and drive it through real physics.</p>
        </section>
        <section class="missions" aria-label="Missions">
          ${LEVELS.map((level, i) => `
            <button class="card action filled" data-id="${level.id}">
              <span class="badge">${icon(MISSION_ICONS[level.id])}</span>
              <span class="label">${level.budget === null ? 'Sandbox' : `Mission ${i + 1}`}</span>
              <span class="title">${level.title}</span>
              <span class="support">${level.concept}</span>
              ${level.budget === null ? '' : stars(app.save.stars[level.id] ?? 0)}
            </button>`).join('')}
        </section>
      </main>
    </div>`
  app.root.querySelectorAll<HTMLButtonElement>('.card').forEach((card) => {
    card.onclick = () => {
      app.sound.tick()
      app.workshop(LEVELS.find((l) => l.id === card.dataset.id)!)
    }
  })
  const mute = app.root.querySelector<HTMLButtonElement>('[data-a="mute"]')!
  mute.onclick = () => {
    app.save.muted = !app.save.muted
    app.sound.setMuted(app.save.muted)
    app.persist()
    mute.innerHTML = icon(app.save.muted ? 'volumeOff' : 'volumeOn')
  }
  return null
}

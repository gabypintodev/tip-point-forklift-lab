/** Small Material 3 helpers: Material Symbols, ripples, icon buttons and the snackbar. */
import arrowBack from '@material-symbols/svg-400/rounded/arrow_back.svg?raw'
import arrowUp from '@material-symbols/svg-400/rounded/arrow_upward.svg?raw'
import arrowDown from '@material-symbols/svg-400/rounded/arrow_downward.svg?raw'
import back from '@material-symbols/svg-400/rounded/chevron_left-fill.svg?raw'
import forward from '@material-symbols/svg-400/rounded/chevron_right-fill.svg?raw'
import volumeOn from '@material-symbols/svg-400/rounded/volume_up.svg?raw'
import volumeOff from '@material-symbols/svg-400/rounded/volume_off.svg?raw'
import restart from '@material-symbols/svg-400/rounded/restart_alt.svg?raw'
import xray from '@material-symbols/svg-400/rounded/visibility.svg?raw'
import slow from '@material-symbols/svg-400/rounded/speed.svg?raw'
import star from '@material-symbols/svg-400/rounded/star-fill.svg?raw'
import build from '@material-symbols/svg-400/rounded/build.svg?raw'
import play from '@material-symbols/svg-400/rounded/play_arrow-fill.svg?raw'
import remove from '@material-symbols/svg-400/rounded/delete.svg?raw'
import pallet from '@material-symbols/svg-400/rounded/inventory_2.svg?raw'
import check from '@material-symbols/svg-400/rounded/check_circle-fill.svg?raw'
import cross from '@material-symbols/svg-400/rounded/cancel.svg?raw'
import balance from '@material-symbols/svg-400/rounded/balance.svg?raw'
import tiltBack from '@material-symbols/svg-400/rounded/rotate_left.svg?raw'
import tiltForward from '@material-symbols/svg-400/rounded/rotate_right.svg?raw'
import forklift from '@material-symbols/svg-400/rounded/forklift.svg?raw'

const ICONS = {
  arrowBack, arrowUp, arrowDown, back, forward, volumeOn, volumeOff, restart, xray, slow, star, build,
  play, remove, pallet, check, cross, balance, tiltBack, tiltForward, forklift,
}
export type IconName = keyof typeof ICONS

export const icon = (name: IconName): string => `<span class="icon" aria-hidden="true">${ICONS[name]}</span>`

export const iconButton = (name: IconName, label: string, action: string, extra = ''): string =>
  `<button class="icon-btn" data-a="${action}" aria-label="${label}" title="${label}" ${extra}>${icon(name)}</button>`

export const stars = (count: number): string =>
  `<span class="stars" aria-label="${count} of 3 stars">${[1, 2, 3].map((n) => `<span class="${n <= count ? 'on' : ''}">${icon('star')}</span>`).join('')}</span>`

/** Material ripple for every button-like element. */
export function installRipples(): void {
  addEventListener('pointerdown', (event) => {
    const target = (event.target as Element).closest<HTMLElement>('.btn, .icon-btn, .chip, .card.action, .part, .pad')
    if (!target || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const box = target.getBoundingClientRect()
    const size = Math.hypot(box.width, box.height) * 2
    const ripple = document.createElement('span')
    ripple.className = 'ripple'
    ripple.style.width = ripple.style.height = `${size}px`
    ripple.style.left = `${event.clientX - box.left - size / 2}px`
    ripple.style.top = `${event.clientY - box.top - size / 2}px`
    target.append(ripple)
    ripple.addEventListener('animationend', () => ripple.remove())
  })
}

let timer = 0
export function snackbar(text: string): void {
  let bar = document.querySelector<HTMLElement>('.snackbar')
  if (!bar) {
    bar = document.createElement('div')
    bar.className = 'snackbar'
    bar.setAttribute('role', 'status')
    document.body.append(bar)
  }
  bar.textContent = text
  bar.classList.add('show')
  clearTimeout(timer)
  timer = window.setTimeout(() => bar.classList.remove('show'), 3400)
}

export const hideSnackbar = (): void => { document.querySelector('.snackbar')?.classList.remove('show') }

/** Keep a canvas sharp at its CSS size, returning that size. */
export function fitCanvas(canvas: HTMLCanvasElement): { width: number; height: number } {
  const { width, height } = canvas.getBoundingClientRect()
  const dpr = Math.min(devicePixelRatio, 2)
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
  }
  canvas.getContext('2d')!.setTransform(dpr, 0, 0, dpr, 0, 0)
  return { width, height }
}

/** Wire a mute icon button to toggle audio state and persist the preference. */
export function bindMuteButton(
  button: HTMLElement,
  sound: { setMuted: (muted: boolean) => void },
  save: { muted: boolean },
  persist: () => void,
): void {
  button.onclick = () => {
    save.muted = !save.muted
    sound.setMuted(save.muted)
    persist()
    button.innerHTML = icon(save.muted ? 'volumeOff' : 'volumeOn')
  }
}

/**
 * Lightweight presentation-only particle system for drive mode
 * (wheel-spin dust and delivery-success confetti).
 */
import { disc, inWorld, type View } from './draw.ts'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  color: string
  size: number
  g: number
}

const CONFETTI_COLORS = ['#ffc531', '#ff5a4f', '#34d382', '#57b7ff', '#b79bff']

export class ParticleSystem {
  private items: Particle[] = []

  clear(): void {
    this.items = []
  }

  /** Spawn a celebratory confetti burst above `(x, y)`. */
  spawnSuccessBurst(x: number, y: number): void {
    for (let i = 0; i < 140; i++) {
      const a = Math.random() * Math.PI
      const v = 1 + Math.random() * 3.5
      this.items.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 0.8 + Math.random(),
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        size: 0.025 + Math.random() * 0.045,
        g: -4,
      })
    }
  }

  /** Spawn a small dust puff behind spinning front tyres. */
  spawnWheelDust(x: number, y: number): void {
    this.items.push({
      x, y,
      vx: -1 - Math.random(),
      vy: Math.random(),
      life: 0.4,
      color: '#e9f5fb',
      size: 0.05,
      g: -4,
    })
  }

  /** Advance particle kinematics and prune expired particles. */
  update(dt: number): void {
    for (const p of this.items) {
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy += p.g * dt
      p.life -= dt
    }
    this.items = this.items.filter((p) => p.life > 0)
  }

  /** Render all active particles in world coordinates. */
  draw(ctx: CanvasRenderingContext2D, view: View): void {
    if (!this.items.length) return
    inWorld(ctx, view, 0, 0, () => {
      for (const p of this.items) disc(ctx, p.x, p.y, p.size, p.color, null)
    })
  }
}

/**
 * Presentation-only particle system for drive mode: dust, exhaust, sparks,
 * debris, hydraulic puffs, impact rings and confetti.
 */
import { inWorld, type View } from './draw.ts'

type Shape = 'disc' | 'square' | 'spark' | 'ring' | 'star'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  color: string
  size: number
  grow: number
  g: number
  drag: number
  shape: Shape
  rot: number
  spin: number
}

const CONFETTI_COLORS = ['#ffc531', '#ff5a4f', '#34d382', '#57b7ff', '#b79bff']
const DEBRIS_COLORS = ['#ef6f8e', '#2fb0a5', '#e8a95c', '#8e7cf0', '#3f8fe0']
const rnd = (a: number, b: number) => a + Math.random() * (b - a)

export class ParticleSystem {
  private items: Particle[] = []

  clear(): void {
    this.items = []
  }

  private add(p: Partial<Particle> & { x: number; y: number; life: number }): void {
    this.items.push({
      vx: 0, vy: 0, color: '#fff', size: 0.05, grow: 0, g: 0, drag: 0, shape: 'disc', rot: 0, spin: 0,
      max: p.life, ...p,
    })
  }

  /** Confetti, stars and a ring above `(x, y)`. */
  spawnSuccessBurst(x: number, y: number): void {
    for (let i = 0; i < 160; i++) {
      const a = Math.random() * Math.PI
      const v = 1 + Math.random() * 4
      this.add({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(1, 2),
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length], size: rnd(0.025, 0.06),
        g: -4, drag: 0.8, shape: 'square', rot: rnd(0, 6), spin: rnd(-12, 12),
      })
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      this.add({ x, y, vx: Math.cos(a) * 2.4, vy: Math.sin(a) * 2.4, life: 0.9, color: '#ffe08a', size: 0.07, g: -1, drag: 2, shape: 'star', spin: 4 })
    }
    this.add({ x, y, life: 0.6, color: '#ffc531', size: 0.1, grow: 3.5, shape: 'ring' })
  }

  /** Dust kicked up behind spinning tyres. */
  spawnWheelDust(x: number, y: number): void {
    this.add({
      x, y, vx: -rnd(1, 2), vy: rnd(0.2, 1), life: rnd(0.4, 0.7), color: '#dfe6ee',
      size: rnd(0.04, 0.07), grow: 0.25, g: -0.5, drag: 1.5,
    })
  }

  /** Light dust puffs while driving normally, scaled by speed. */
  spawnRollDust(x: number, y: number, dir: number): void {
    this.add({
      x, y, vx: -dir * rnd(0.2, 0.6), vy: rnd(0.1, 0.4), life: rnd(0.3, 0.5), color: '#e9f5fb',
      size: rnd(0.025, 0.045), grow: 0.15, g: 0, drag: 2,
    })
  }

  /** Exhaust smoke from the motor. */
  spawnExhaust(x: number, y: number, turbo: boolean): void {
    this.add({
      x, y, vx: -rnd(0.3, 0.8), vy: rnd(0.3, 0.7), life: rnd(0.5, 0.9), color: turbo ? '#8a98a8' : '#b8c6d4',
      size: 0.03, grow: turbo ? 0.12 : 0.08, g: 0.3, drag: 1,
    })
    if (turbo && Math.random() < 0.3) {
      this.add({ x, y, vx: -rnd(1, 2), vy: rnd(-0.1, 0.3), life: 0.18, color: '#ff8a3d', size: 0.03, shape: 'spark', drag: 3 })
    }
  }

  /** Little steam puffs from the hydraulic ram while lifting. */
  spawnHydraulic(x: number, y: number): void {
    this.add({ x, y, vx: rnd(-0.1, 0.4), vy: rnd(0.1, 0.4), life: rnd(0.3, 0.5), color: '#ffffff', size: 0.02, grow: 0.12, drag: 1.5 })
  }

  /** Warning ring and sparks for a wheelie or wheel-spin. */
  spawnWarning(x: number, y: number): void {
    this.add({ x, y, life: 0.5, color: '#ff5a4f', size: 0.1, grow: 2.2, shape: 'ring' })
    for (let i = 0; i < 8; i++) {
      this.add({ x, y, vx: rnd(-1.5, 1.5), vy: rnd(0.5, 2), life: 0.3, color: '#ffc531', size: 0.03, shape: 'spark', g: -6 })
    }
  }

  /** Cargo hitting the floor: coloured shards and dust. */
  spawnSpill(x: number, y: number): void {
    for (let i = 0; i < 24; i++) {
      this.add({
        x, y, vx: rnd(-2.5, 2.5), vy: rnd(0.5, 3), life: rnd(0.6, 1.1), color: DEBRIS_COLORS[i % DEBRIS_COLORS.length],
        size: rnd(0.025, 0.05), g: -7, shape: 'square', rot: rnd(0, 6), spin: rnd(-10, 10),
      })
    }
    for (let i = 0; i < 10; i++) this.spawnWheelDust(x + rnd(-0.2, 0.2), y)
    this.add({ x, y, life: 0.4, color: '#ffffff', size: 0.1, grow: 3, shape: 'ring' })
  }

  /** Truck tipping: a shower of sparks, dust and a shock ring. */
  spawnCrash(x: number, y: number): void {
    for (let i = 0; i < 40; i++) {
      const a = rnd(0, Math.PI)
      const v = rnd(1, 5)
      this.add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.3, 0.7), color: i % 2 ? '#ffc531' : '#ff8a3d', size: 0.035, shape: 'spark', g: -8, drag: 0.5 })
    }
    for (let i = 0; i < 16; i++) {
      this.add({ x, y, vx: rnd(-2, 2), vy: rnd(0.2, 1.2), life: rnd(0.6, 1.1), color: '#c3d0de', size: 0.06, grow: 0.3, drag: 1.5 })
    }
    this.add({ x, y, life: 0.5, color: '#ffffff', size: 0.15, grow: 5, shape: 'ring' })
  }

  /** Advance particle kinematics and prune expired particles. */
  update(dt: number): void {
    for (const p of this.items) {
      const damp = Math.max(0, 1 - p.drag * dt)
      p.vx *= damp
      p.vy = p.vy * damp + p.g * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.size += p.grow * dt
      p.rot += p.spin * dt
      p.life -= dt
    }
    this.items = this.items.filter((p) => p.life > 0 && p.y > -0.5)
  }

  /** Render all active particles in world coordinates. */
  draw(ctx: CanvasRenderingContext2D, view: View): void {
    if (!this.items.length) return
    inWorld(ctx, view, 0, 0, () => {
      for (const p of this.items) {
        const k = Math.min(1, p.life / p.max)
        ctx.save()
        ctx.globalAlpha = p.shape === 'square' ? Math.min(1, k * 3) : k
        ctx.translate(p.x, p.y)
        ctx.rotate(p.shape === 'spark' ? Math.atan2(p.vy, p.vx) : p.rot)
        ctx.fillStyle = p.color
        ctx.strokeStyle = p.color
        if (p.shape === 'disc') {
          ctx.beginPath()
          ctx.arc(0, 0, p.size, 0, Math.PI * 2)
          ctx.fill()
        } else if (p.shape === 'square') {
          ctx.fillRect(-p.size, -p.size * 0.6, p.size * 2, p.size * 1.2)
        } else if (p.shape === 'spark') {
          ctx.lineWidth = p.size
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(-p.size * 3, 0)
          ctx.lineTo(p.size * 3, 0)
          ctx.stroke()
        } else if (p.shape === 'ring') {
          ctx.lineWidth = 0.035 * k
          ctx.beginPath()
          ctx.arc(0, 0, p.size, 0, Math.PI * 2)
          ctx.stroke()
        } else {
          ctx.beginPath()
          for (let i = 0; i < 10; i++) {
            const r = i % 2 ? p.size * 0.45 : p.size
            const a = (i / 10) * Math.PI * 2
            ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
          }
          ctx.closePath()
          ctx.fill()
        }
        ctx.restore()
      }
    })
  }
}

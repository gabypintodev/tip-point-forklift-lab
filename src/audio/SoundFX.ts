export class SoundFX {
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private humOscillator: OscillatorNode | null = null
  private humGain: GainNode | null = null
  private muted = false

  setMuted(muted: boolean): void {
    this.muted = muted
    if (this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.18, this.master.context.currentTime, 0.025)
  }

  startHydraulic(): void {
    const context = this.audio()
    if (this.muted || this.humOscillator) return
    this.humOscillator = context.createOscillator()
    this.humGain = context.createGain()
    this.humOscillator.type = 'triangle'
    this.humOscillator.frequency.value = 76
    this.humGain.gain.setValueAtTime(0.001, context.currentTime)
    this.humGain.gain.linearRampToValueAtTime(0.055, context.currentTime + 0.12)
    this.humOscillator.connect(this.humGain)
    this.humGain.connect(this.master!)
    this.humOscillator.start()
  }

  stopHydraulic(): void {
    if (!this.humOscillator || !this.context || !this.humGain) return
    const oscillator = this.humOscillator
    this.humGain.gain.setTargetAtTime(0.001, this.context.currentTime, 0.035)
    oscillator.stop(this.context.currentTime + 0.16)
    this.humOscillator = null
    this.humGain = null
  }

  thud(): void {
    this.tone(105, 48, 0.13, 'triangle', 0.22)
  }

  crash(): void {
    this.tone(660, 190, 0.2, 'square', 0.16)
    this.tone(310, 90, 0.28, 'sawtooth', 0.1, 0.04)
  }

  success(): void {
    this.tone(523, 784, 0.14, 'sine', 0.18)
    this.tone(659, 988, 0.14, 'sine', 0.16, 0.12)
    this.tone(784, 1175, 0.22, 'sine', 0.16, 0.24)
  }

  buzz(): void {
    this.tone(180, 140, 0.18, 'square', 0.09)
  }

  tick(): void {
    this.tone(880, 660, 0.055, 'sine', 0.12)
  }

  private tone(
    from: number,
    to: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    if (this.muted) return
    const context = this.audio()
    const start = context.currentTime + delay
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(from, start)
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + duration)
    gain.gain.setValueAtTime(0.001, start)
    gain.gain.linearRampToValueAtTime(volume, start + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration)
    oscillator.connect(gain)
    gain.connect(this.master!)
    oscillator.start(start)
    oscillator.stop(start + duration + 0.02)
  }

  private audio(): AudioContext {
    if (!this.context) {
      this.context = new AudioContext()
      this.master = this.context.createGain()
      this.master.gain.value = this.muted ? 0 : 0.18
      this.master.connect(this.context.destination)
    }
    if (this.context.state === 'suspended') {
      void this.context.resume().catch((error: unknown) => console.warn('Audio could not resume:', error))
    }
    return this.context
  }
}

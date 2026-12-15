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
    this.humOscillator.type = 'sawtooth'
    this.humOscillator.frequency.value = 76
    const lfo = context.createOscillator()
    const depth = context.createGain()
    lfo.frequency.value = 9
    depth.gain.value = 8
    lfo.connect(depth)
    depth.connect(this.humOscillator.frequency)
    lfo.start()
    this.humOscillator.addEventListener('ended', () => lfo.stop())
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

  private engineOsc: OscillatorNode | null = null
  private engineSub: OscillatorNode | null = null
  private engineGain: GainNode | null = null

  /** Continuous motor note; pitch and volume follow speed and throttle. */
  engine(speed: number, throttle: number, turbo = false): void {
    if (this.muted) return this.stopEngine()
    const context = this.audio()
    if (!this.engineOsc) {
      this.engineOsc = context.createOscillator()
      this.engineSub = context.createOscillator()
      this.engineGain = context.createGain()
      const filter = context.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 700
      this.engineOsc.type = 'sawtooth'
      this.engineSub.type = 'square'
      this.engineGain.gain.value = 0.001
      this.engineOsc.connect(filter)
      this.engineSub.connect(filter)
      filter.connect(this.engineGain)
      this.engineGain.connect(this.master!)
      this.engineOsc.start()
      this.engineSub.start()
    }
    const t = context.currentTime
    const base = (turbo ? 62 : 48) + Math.min(1, Math.abs(speed) / 6) * (turbo ? 90 : 60)
    this.engineOsc.frequency.setTargetAtTime(base, t, 0.08)
    this.engineSub!.frequency.setTargetAtTime(base * 0.5, t, 0.08)
    this.engineGain!.gain.setTargetAtTime(0.025 + (throttle ? 0.035 : 0), t, 0.08)
  }

  stopEngine(): void {
    if (!this.engineOsc || !this.context) return
    const t = this.context.currentTime
    this.engineGain!.gain.setTargetAtTime(0.0001, t, 0.06)
    this.engineOsc.stop(t + 0.4)
    this.engineSub!.stop(t + 0.4)
    this.engineOsc = this.engineSub = this.engineGain = null
  }

  /** Filtered noise burst. */
  private noise(duration: number, volume: number, from: number, to: number, delay = 0, type: BiquadFilterType = 'lowpass'): void {
    if (this.muted) return
    const context = this.audio()
    const start = context.currentTime + delay
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    const source = context.createBufferSource()
    source.buffer = buffer
    const filter = context.createBiquadFilter()
    filter.type = type
    filter.frequency.setValueAtTime(from, start)
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + duration)
    const gain = context.createGain()
    gain.gain.setValueAtTime(volume, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration)
    source.connect(filter)
    filter.connect(gain)
    gain.connect(this.master!)
    source.start(start)
  }

  /** Cargo or pallet landing. */
  thud(): void {
    this.tone(105, 45, 0.16, 'triangle', 0.26)
    this.noise(0.12, 0.3, 900, 120)
  }

  /** Cargo hitting the floor: thud, clatter and a rattle of pieces. */
  spill(): void {
    this.thud()
    this.noise(0.25, 0.18, 4000, 800, 0.05, 'bandpass')
    for (let i = 0; i < 4; i++) this.tone(900 + Math.random() * 900, 500, 0.04, 'square', 0.04, 0.08 + i * 0.06)
  }

  /** Truck tipping: metal crunch, boom and a falling groan. */
  crash(): void {
    this.noise(0.5, 0.45, 5000, 150)
    this.tone(660, 190, 0.2, 'square', 0.14)
    this.tone(310, 60, 0.45, 'sawtooth', 0.12, 0.04)
    this.tone(90, 35, 0.5, 'sine', 0.3)
  }

  /** Short fanfare with sparkle on top. */
  success(): void {
    const notes = [523, 659, 784, 1047]
    notes.forEach((f, i) => this.tone(f, f * 1.01, 0.2, 'triangle', 0.16, i * 0.1))
    this.tone(1568, 1568, 0.5, 'sine', 0.1, 0.4)
    this.tone(2093, 2093, 0.6, 'sine', 0.06, 0.48)
    this.noise(0.4, 0.06, 9000, 5000, 0.35, 'highpass')
  }

  /** Tyre screech for wheel-spin. */
  screech(): void {
    this.noise(0.28, 0.12, 3200, 1800, 0, 'bandpass')
    this.tone(1400, 900, 0.25, 'sawtooth', 0.025)
  }

  /** Part snapping into place. */
  snap(): void {
    this.tone(300, 520, 0.05, 'square', 0.1)
    this.noise(0.05, 0.12, 3000, 800)
    this.tone(1200, 1500, 0.08, 'sine', 0.06, 0.04)
  }

  buzz(): void {
    this.tone(180, 140, 0.12, 'square', 0.09)
    this.tone(170, 130, 0.14, 'square', 0.09, 0.15)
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

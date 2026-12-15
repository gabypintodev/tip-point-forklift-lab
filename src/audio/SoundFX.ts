export class SoundFX {
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private effects: GainNode | null = null
  private humOscillator: OscillatorNode | null = null
  private humGain: GainNode | null = null
  private muted = false
  private lastReverseBeep = -Infinity

  setMuted(muted: boolean): void {
    this.muted = muted
    if (this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.18, this.master.context.currentTime, 0.025)
  }

  startHydraulic(): void {
    const context = this.audio()
    if (this.muted || this.humOscillator) return
    this.humOscillator = context.createOscillator()
    this.humGain = context.createGain()
    const filter = context.createBiquadFilter()
    const lfo = context.createOscillator()
    const pitchDepth = context.createGain()
    const filterDepth = context.createGain()

    this.humOscillator.type = 'sawtooth'
    this.humOscillator.frequency.value = 72
    filter.type = 'lowpass'
    filter.frequency.value = 520
    filter.Q.value = 2.5
    lfo.type = 'sine'
    lfo.frequency.value = 11
    pitchDepth.gain.value = 5
    filterDepth.gain.value = 240
    lfo.connect(pitchDepth)
    lfo.connect(filterDepth)
    pitchDepth.connect(this.humOscillator.frequency)
    filterDepth.connect(filter.frequency)
    lfo.start()
    const hydraulicOscillator = this.humOscillator
    const hydraulicGain = this.humGain
    hydraulicOscillator.addEventListener('ended', () => {
      lfo.stop()
      hydraulicOscillator.disconnect()
      filter.disconnect()
      hydraulicGain.disconnect()
      pitchDepth.disconnect()
      filterDepth.disconnect()
    })

    this.humGain.gain.setValueAtTime(0.001, context.currentTime)
    this.humGain.gain.linearRampToValueAtTime(0.035, context.currentTime + 0.08)
    this.humOscillator.connect(filter)
    filter.connect(this.humGain)
    this.humGain.connect(this.master!)
    this.humOscillator.start()
  }

  stopHydraulic(): void {
    if (!this.humOscillator || !this.context || !this.humGain) return
    const oscillator = this.humOscillator
    const gain = this.humGain
    const stopAt = this.context.currentTime + 0.12
    gain.gain.setTargetAtTime(0.0001, this.context.currentTime, 0.025)
    oscillator.stop(stopAt)
    this.humOscillator = null
    this.humGain = null
  }

  private engineOsc: OscillatorNode | null = null
  private engineSub: OscillatorNode | null = null
  private engineGain: GainNode | null = null
  private engineFilter: BiquadFilterNode | null = null

  /** Continuous motor note; pitch and volume follow speed and throttle. */
  engine(speed: number, throttle: number, turbo = false): void {
    if (this.muted) return this.stopEngine()
    const context = this.audio()
    if (!this.engineOsc) {
      this.engineOsc = context.createOscillator()
      this.engineSub = context.createOscillator()
      this.engineGain = context.createGain()
      this.engineFilter = context.createBiquadFilter()
      this.engineFilter.type = 'lowpass'
      this.engineFilter.Q.value = 1.2
      this.engineOsc.type = 'sawtooth'
      this.engineSub.type = 'triangle'
      this.engineOsc.detune.value = -4
      this.engineSub.detune.value = 4
      this.engineGain.gain.value = 0.0001
      this.engineOsc.connect(this.engineFilter)
      this.engineSub.connect(this.engineFilter)
      this.engineFilter.connect(this.engineGain)
      this.engineGain.connect(this.master!)
      const oscillator = this.engineOsc
      const sub = this.engineSub
      const filter = this.engineFilter
      const gain = this.engineGain
      oscillator.addEventListener('ended', () => {
        oscillator.disconnect()
        sub.disconnect()
        filter.disconnect()
        gain.disconnect()
      })
      this.engineOsc.start()
      this.engineSub.start()
    }

    const t = context.currentTime
    const velocity = Math.min(1, Math.abs(speed) / 6)
    const load = Math.min(1, throttle)
    const base = (turbo ? 62 : 46) + velocity * (turbo ? 92 : 58) + load * (turbo ? 16 : 9)
    this.engineOsc.frequency.setTargetAtTime(base, t, 0.07)
    this.engineSub!.frequency.setTargetAtTime(base * (turbo ? 0.51 : 0.5), t, 0.07)
    this.engineFilter!.frequency.setTargetAtTime(360 + velocity * 500 + load * 420, t, 0.09)
    this.engineGain!.gain.setTargetAtTime(0.024 + load * (turbo ? 0.052 : 0.04), t, 0.06)

    if (speed < -0.2 && t - this.lastReverseBeep > 0.72) {
      this.lastReverseBeep = t
      this.tone(980, 920, 0.13, 'square', 0.035, 0, 0.18)
      this.tone(1960, 1840, 0.13, 'sine', 0.018, 0, -0.18)
    }
  }

  stopEngine(): void {
    if (!this.engineOsc || !this.context) return
    const t = this.context.currentTime
    this.engineGain!.gain.setTargetAtTime(0.0001, t, 0.06)
    this.engineOsc.stop(t + 0.4)
    this.engineSub!.stop(t + 0.4)
    this.engineOsc = this.engineSub = this.engineGain = this.engineFilter = null
  }

  /** Filtered noise burst. */
  private noise(
    duration: number,
    volume: number,
    from: number,
    to: number,
    delay = 0,
    type: BiquadFilterType = 'lowpass',
    pan = 0,
  ): void {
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
    const output = this.sendEffect(gain, pan)
    source.addEventListener('ended', () => {
      filter.disconnect()
      gain.disconnect()
      output.disconnect()
    })
    source.start(start)
  }

  /** Cargo settling onto a wooden pallet. */
  thud(): void {
    this.tone(108, 44, 0.18, 'sine', 0.24)
    this.tone(210, 130, 0.08, 'triangle', 0.09, 0.005, -0.18)
    this.noise(0.1, 0.24, 1500, 140, 0, 'lowpass')
    this.tone(420, 300, 0.09, 'triangle', 0.025, 0.025, 0.2)
  }

  /** Cargo hitting the floor: a heavy hit, then loose pieces rattling away. */
  spill(): void {
    this.thud()
    this.noise(0.36, 0.2, 5200, 650, 0.035, 'bandpass', -0.12)
    for (let i = 0; i < 6; i++) {
      const pan = (Math.random() - 0.5) * 1.5
      this.tone(700 + Math.random() * 1100, 380, 0.035 + Math.random() * 0.03, 'square', 0.025, 0.07 + i * 0.055, pan)
    }
  }

  /** Truck tipping: metal crunch, low boom and a falling resonant groan. */
  crash(): void {
    this.noise(0.56, 0.5, 6500, 90, 0, 'lowpass')
    this.noise(0.32, 0.18, 8500, 1200, 0.015, 'bandpass', 0.25)
    this.tone(780, 150, 0.34, 'sawtooth', 0.13, 0, -0.22)
    this.tone(330, 58, 0.52, 'triangle', 0.16, 0.025, 0.16)
    this.tone(92, 32, 0.62, 'sine', 0.32, 0.035)
    this.tone(1450, 420, 0.18, 'square', 0.035, 0.12, -0.35)
  }

  /** Short harmonic fanfare with a room-filling shimmer. */
  success(): void {
    const notes = [392, 523, 659, 784]
    notes.forEach((frequency, index) => {
      const pan = (index - 1.5) * 0.14
      this.tone(frequency, frequency * 1.005, 0.42, 'triangle', 0.12, index * 0.085, pan)
      this.tone(frequency * 2, frequency * 2.01, 0.34, 'sine', 0.045, index * 0.085 + 0.025, -pan)
    })
    this.tone(196, 196, 0.72, 'sine', 0.1, 0.03)
    this.noise(0.6, 0.045, 11000, 4300, 0.24, 'highpass')
  }

  /** Tyre screech for wheel-spin, with a rough rubber edge. */
  screech(): void {
    this.noise(0.38, 0.18, 4100, 1500, 0, 'bandpass', -0.18)
    this.noise(0.26, 0.07, 2200, 700, 0.04, 'highpass', 0.24)
    this.tone(1550, 760, 0.32, 'sawtooth', 0.024, 0, 0.12)
  }

  /** Part locking mechanically into a socket. */
  snap(): void {
    this.noise(0.075, 0.16, 4200, 700, 0, 'bandpass', -0.08)
    this.tone(310, 560, 0.055, 'square', 0.075)
    this.tone(920, 1220, 0.11, 'sine', 0.07, 0.035, 0.12)
    this.tone(460, 390, 0.09, 'triangle', 0.045, 0.06, -0.12)
  }

  buzz(): void {
    this.tone(220, 165, 0.13, 'square', 0.065, 0, -0.12)
    this.tone(205, 150, 0.15, 'square', 0.06, 0.14, 0.12)
    this.noise(0.04, 0.04, 1200, 350, 0.01, 'bandpass')
  }

  tick(): void {
    this.tone(1180, 720, 0.038, 'sine', 0.075)
    this.tone(240, 180, 0.025, 'triangle', 0.025, 0.004)
  }

  private tone(
    from: number,
    to: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
    pan = 0,
  ): void {
    if (this.muted) return
    const context = this.audio()
    const start = context.currentTime + delay
    const attack = Math.min(0.012, duration * 0.25)
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(from, start)
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + duration)
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.linearRampToValueAtTime(volume, start + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    oscillator.connect(gain)
    const output = this.sendEffect(gain, pan)
    oscillator.addEventListener('ended', () => {
      gain.disconnect()
      output.disconnect()
    })
    oscillator.start(start)
    oscillator.stop(start + duration + 0.025)
  }

  private sendEffect(source: AudioNode, pan: number): StereoPannerNode {
    const context = this.audio()
    const panner = context.createStereoPanner()
    panner.pan.value = Math.max(-1, Math.min(1, pan))
    source.connect(panner)
    panner.connect(this.effects!)
    return panner
  }

  private audio(): AudioContext {
    if (!this.context) {
      this.context = new AudioContext()
      this.master = this.context.createGain()
      this.effects = this.context.createGain()
      const room = this.context.createConvolver()
      const wet = this.context.createGain()
      const compressor = this.context.createDynamicsCompressor()
      const impulse = this.context.createBuffer(2, Math.ceil(this.context.sampleRate * 0.32), this.context.sampleRate)
      for (let channel = 0; channel < impulse.numberOfChannels; channel++) {
        const samples = impulse.getChannelData(channel)
        for (let index = 0; index < samples.length; index++) {
          samples[index] = (Math.random() * 2 - 1) * Math.pow(1 - index / samples.length, 2.8)
        }
      }
      room.buffer = impulse
      this.effects.gain.value = 0.82
      wet.gain.value = 0.13
      compressor.threshold.value = -18
      compressor.knee.value = 14
      compressor.ratio.value = 5
      compressor.attack.value = 0.004
      compressor.release.value = 0.18
      this.master.gain.value = this.muted ? 0 : 0.18
      this.effects.connect(this.master)
      this.effects.connect(room)
      room.connect(wet)
      wet.connect(this.master)
      this.master.connect(compressor)
      compressor.connect(this.context.destination)
    }
    if (this.context.state === 'suspended') {
      void this.context.resume().catch((error: unknown) => console.warn('Audio could not resume:', error))
    }
    return this.context
  }
}

export class AudioEngine {
  constructor() {
    this.ctx = null
    this.analyser = null
    this.freqData = null
    this.prevFreqData = null
    this.isActive = false
    this.sampleRate = 44100
    this.globalEnergy = 0
    this.spectralCentroid = 0
    this.spectralFlux = 0
    this.silenceFrames = 0
    this.isSilent = false
    this.transientFramesLeft = 0
  }

  async init() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    this.ctx = new AudioCtx()
    this.sampleRate = this.ctx.sampleRate

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
    const source = this.ctx.createMediaStreamSource(stream)

    this.analyser = this.ctx.createAnalyser()
    this.analyser.fftSize = 4096
    this.analyser.smoothingTimeConstant = 0.78

    source.connect(this.analyser)

    this.freqData = new Uint8Array(this.analyser.frequencyBinCount)
    this.prevFreqData = new Uint8Array(this.analyser.frequencyBinCount)
    this.isActive = true
  }

  update() {
    if (!this.isActive) return

    this.prevFreqData.set(this.freqData)
    this.analyser.getByteFrequencyData(this.freqData)

    let flux = 0
    for (let i = 0; i < this.freqData.length; i++) {
      const delta = this.freqData[i] - this.prevFreqData[i]
      if (delta > 0) flux += delta
    }
    this.spectralFlux = flux

    let weightedSum = 0
    let totalEnergy = 0
    const binSize = this.sampleRate / this.analyser.fftSize
    for (let i = 0; i < this.freqData.length; i++) {
      weightedSum += i * binSize * this.freqData[i]
      totalEnergy += this.freqData[i]
    }
    this.spectralCentroid = totalEnergy > 0 ? weightedSum / totalEnergy : 0

    // Sustained transient burst: 8-frame window so velocity kick propagates visually
    if (this.spectralFlux > 6000 && this.globalEnergy > 0.1) {
      this.transientFramesLeft = 8
    } else if (this.transientFramesLeft > 0) {
      this.transientFramesLeft--
    }
  }

  getBandEnergy(freqLow, freqHigh) {
    if (!this.isActive) return 0
    const binSize = this.sampleRate / this.analyser.fftSize
    const binStart = Math.max(0, Math.round(freqLow / binSize))
    const binEnd = Math.min(this.freqData.length - 1, Math.round(freqHigh / binSize))
    if (binEnd <= binStart) return 0

    let sum = 0
    for (let i = binStart; i <= binEnd; i++) sum += this.freqData[i]
    let energy = sum / ((binEnd - binStart + 1) * 255)

    // Noise floor: anything below this is mic noise, not speech
    if (energy < 0.02) return 0

    // Mid-frequency boost: speech clarity bell curve centered at 1 kHz
    const bandCenter = (freqLow + freqHigh) * 0.5
    if (bandCenter > 200 && bandCenter < 4000) {
      const proximity = Math.max(0, 1 - Math.abs(Math.log10(bandCenter / 1000)))
      energy *= 1 + proximity * 0.3
    }

    // High-frequency compression: reduces sibilant jitter
    if (freqLow > 4000) {
      energy *= 0.65
    } else if (freqLow > 2500) {
      energy *= 0.85
    }

    return Math.min(1, energy)
  }

  isTransient() {
    return this.transientFramesLeft > 0
  }
}

import type { PlayerSettings } from '../save/progress';

/**
 * 100% Procedural Web Audio API synthesizer for Forgotten Feline:
 * - Continuous rain bed (filtered pink/white noise scaled by rainIntensity + shelter muffling)
 * - Continuous harbour wind & subtle waves
 * - Weight-scaled one-shots: soft cat paws, jump whoosh, landing thud, eat crunch, purr, shopkeeper alert murmur, door latch
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private initialized = false;
  private suspended = false;
  private settings: PlayerSettings = {
    masterVolume: 0.75,
    rainVolume: 0.7,
    muted: false,
    rainParticlesEnabled: true,
  };

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.setupAmbience();
    }
    if (this.ctx && this.ctx.state === 'suspended' && !this.suspended) {
      this.ctx.resume().catch(() => {});
    }
  }

  private createNoiseBuffer(seconds: number): AudioBuffer | null {
    if (!this.ctx) return null;
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buffer = this.ctx.createBuffer(1, len, rate);
    const data = buffer.getChannelData(0);
    let b0 = 0,
      b1 = 0,
      b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.12) * 0.35;
    }
    return buffer;
  }

  private setupAmbience(): void {
    if (!this.ctx || this.initialized) return;
    this.initialized = true;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.settings.muted ? 0 : this.settings.masterVolume;
    this.masterGain.connect(this.ctx.destination);

    const noiseBuf = this.createNoiseBuffer(3.0);
    if (!noiseBuf) return;

    // Rain loop
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = noiseBuf;
    rainSrc.loop = true;

    this.rainFilter = this.ctx.createBiquadFilter();
    this.rainFilter.type = 'bandpass';
    this.rainFilter.frequency.value = 1800;
    this.rainFilter.Q.value = 0.65;

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;

    rainSrc.connect(this.rainFilter);
    this.rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    rainSrc.start();

    // Wind / harbour loop
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 260;
    this.windFilter.Q.value = 1.6;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.04;

    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);
    windSrc.start();
  }

  public applySettings(settings: PlayerSettings): void {
    this.settings = { ...settings };
    if (this.masterGain && this.ctx) {
      const target = settings.muted ? 0 : settings.masterVolume;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.06);
    }
  }

  public setPaused(paused: boolean): void {
    this.suspended = paused;
    if (!this.ctx) return;
    if (paused && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    } else if (!paused && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public updateAmbience(
    rainIntensity: number,
    windIntensity: number,
    isSheltered: boolean
  ): void {
    if (!this.ctx || !this.rainGain || !this.rainFilter || !this.windGain || !this.windFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    const muffle = isSheltered ? 0.55 : 1.0;
    const targetRain = rainIntensity * this.settings.rainVolume * 0.42 * muffle;
    const targetFreq = isSheltered ? 780 : 1850;
    this.rainGain.gain.setTargetAtTime(targetRain, now, 0.18);
    this.rainFilter.frequency.setTargetAtTime(targetFreq, now, 0.2);

    const targetWind = (0.04 + windIntensity * 0.18) * (isSheltered ? 0.5 : 1.0);
    this.windGain.gain.setTargetAtTime(targetWind, now, 0.25);
    this.windFilter.frequency.setTargetAtTime(220 + windIntensity * 260, now, 0.25);
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number
  ): void {
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    const jitter = 0.94 + Math.random() * 0.12;
    osc.frequency.setValueAtTime(freqStart * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd * jitter), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playJump(): void {
    this.playTone(210, 390, 0.11, 'sine', 0.12);
  }

  public playLand(): void {
    this.playTone(135, 62, 0.09, 'triangle', 0.14);
  }

  public playEat(): void {
    this.playTone(340, 260, 0.09, 'triangle', 0.16);
    setTimeout(() => this.playTone(460, 580, 0.14, 'sine', 0.14), 80);
  }

  public playRestPurr(): void {
    this.playTone(110, 128, 0.26, 'sine', 0.12);
  }

  public playAlert(): void {
    this.playTone(310, 440, 0.14, 'triangle', 0.18);
  }

  public playDoorClose(): void {
    this.playTone(145, 58, 0.22, 'sawtooth', 0.14);
  }

  public playVictory(): void {
    this.playTone(330, 330, 0.22, 'sine', 0.14);
    setTimeout(() => this.playTone(440, 440, 0.26, 'sine', 0.14), 140);
    setTimeout(() => this.playTone(554.37, 554.37, 0.42, 'sine', 0.15), 290);
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}

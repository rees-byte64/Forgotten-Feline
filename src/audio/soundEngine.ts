import { DEFAULT_SETTINGS, type PlayerSettings } from '../save/progress';

/**
 * 100% Procedural Web Audio API synthesizer for Forgotten Feline:
 * - Continuous rain bed (filtered pink/white noise scaled by rainIntensity + shelter muffling)
 * - Continuous harbour wind & subtle waves
 * - Weight-scaled one-shots: soft cat paws, jump whoosh, landing thud, eat crunch, purr, shopkeeper alert murmur, door latch
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rainSrc: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private windSrc: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private hospitalGain: GainNode | null = null;
  private laundromatGain: GainNode | null = null;
  private dinerGain: GainNode | null = null;
  private initialized = false;
  private suspended = false;
  private settings: PlayerSettings = { ...DEFAULT_SETTINGS };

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
    this.rainSrc = rainSrc;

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
    this.windSrc = windSrc;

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

    // Distance-based ambient building hums (routed through masterGain so mute/volume apply)
    const makeHum = (freq: number, type: OscillatorType, cutoff: number): GainNode => {
      const osc = this.ctx!.createOscillator();
      const filter = this.ctx!.createBiquadFilter();
      const gain = this.ctx!.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      gain.gain.value = 0;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain!);
      osc.start();
      return gain;
    };
    this.hospitalGain = makeHum(85, 'sine', 160);
    this.laundromatGain = makeHum(110, 'triangle', 210);
    this.dinerGain = makeHum(180, 'sawtooth', 420);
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
    isSheltered: boolean,
    context?: {
      inGreenhouse?: boolean;
      pondProximity?: number;
      envHums?: { hospital: number; laundromat: number; diner: number };
    }
  ): void {
    if (!this.ctx || !this.rainGain || !this.rainFilter || !this.windGain || !this.windFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    const inGreenhouse = Boolean(context?.inGreenhouse);
    const pondProximity = Math.max(0, Math.min(1, context?.pondProximity ?? 0));
    const muffle = inGreenhouse ? 0.68 : isSheltered ? 0.55 : 1.0;
    const targetRain = rainIntensity * this.settings.rainVolume * 0.42 * muffle;
    const targetFreq = inGreenhouse
      ? 1320
      : isSheltered
        ? 780
        : 1850 + pondProximity * 240;
    const targetQ = inGreenhouse ? 1.2 : 0.65;
    this.rainGain.gain.setTargetAtTime(targetRain, now, 0.18);
    this.rainFilter.frequency.setTargetAtTime(targetFreq, now, 0.2);
    this.rainFilter.Q.setTargetAtTime(targetQ, now, 0.2);

    const targetWind = (0.04 + windIntensity * 0.18) * (isSheltered ? 0.5 : 1.0);
    this.windGain.gain.setTargetAtTime(targetWind, now, 0.25);
    this.windFilter.frequency.setTargetAtTime(220 + windIntensity * 260, now, 0.25);

    const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
    const h = clamp01(context?.envHums?.hospital ?? 0);
    const l = clamp01(context?.envHums?.laundromat ?? 0);
    const d = clamp01(context?.envHums?.diner ?? 0);
    if (this.hospitalGain) {
      this.hospitalGain.gain.setTargetAtTime(h * 0.028, now, 0.22);
    }
    if (this.laundromatGain) {
      this.laundromatGain.gain.setTargetAtTime(l * 0.025, now, 0.22);
    }
    if (this.dinerGain) {
      this.dinerGain.gain.setTargetAtTime(d * 0.015, now, 0.22);
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    offsetSec = 0
  ): void {
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const t0 = this.ctx.currentTime + offsetSec;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    const jitter = 0.94 + Math.random() * 0.12;
    osc.frequency.setValueAtTime(freqStart * jitter, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd * jitter), t0 + duration);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  public playJump(): void {
    this.playTone(210, 390, 0.11, 'sine', 0.12);
  }

  public playLand(): void {
    this.playTone(135, 62, 0.09, 'triangle', 0.14);
  }

  public playEat(): void {
    this.playTone(340, 260, 0.09, 'triangle', 0.16);
    this.playTone(460, 580, 0.14, 'sine', 0.14, 0.08);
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
    this.playTone(440, 440, 0.26, 'sine', 0.14, 0.14);
    this.playTone(554.37, 554.37, 0.42, 'sine', 0.15, 0.29);
  }

  public dispose(): void {
    try {
      this.rainSrc?.stop();
      this.rainSrc?.disconnect();
      this.windSrc?.stop();
      this.windSrc?.disconnect();
      this.masterGain?.disconnect();
    } catch {
      // Ignore already-stopped AudioNode errors
    }
    this.rainSrc = null;
    this.windSrc = null;
    this.masterGain = null;
    this.rainGain = null;
    this.rainFilter = null;
    this.windGain = null;
    this.windFilter = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}

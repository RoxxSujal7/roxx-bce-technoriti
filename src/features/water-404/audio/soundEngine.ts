/**
 * 100% Procedural Web Audio API Sound Engine for AQUA OS.
 * Initializes strictly after user interaction; synthesizes low-frequency tsunami rumble,
 * wave crash, dynamic kinetic-energy-linked water sloshing, object splashes, underwater
 * bubbles, drain vortex whoosh, reverse-time crystalline chimes, and ambient music pulse.
 */

export class AquaSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private sloshGain: GainNode | null = null;
  private sloshFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;
  private muted = false;
  private unlocked = false;

  // Ambient music player loop
  private musicInterval: number | null = null;
  private musicStep = 0;

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.05);
    }
  }

  /**
   * Must be invoked from a direct user gesture (click / pointerdown).
   */
  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 2.5);
      this.setupContinuousSlosh();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Pink-weighted noise for organic water texture
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.08;
    }
    return buffer;
  }

  private setupContinuousSlosh(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 340;
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();

    this.sloshFilter = filter;
    this.sloshGain = gain;

    // Gentle deep underwater ambience
    const ambSrc = this.ctx.createBufferSource();
    ambSrc.buffer = this.noiseBuffer;
    ambSrc.loop = true;
    const ambFilter = this.ctx.createBiquadFilter();
    ambFilter.type = 'lowpass';
    ambFilter.frequency.value = 180;
    const ambGain = this.ctx.createGain();
    ambGain.gain.value = 0;

    ambSrc.connect(ambFilter);
    ambFilter.connect(ambGain);
    ambGain.connect(this.masterGain);
    ambSrc.start();
    this.ambientGain = ambGain;
  }

  updateContinuousWater(kineticEnergy: number, fillRatio: number): void {
    if (!this.unlocked || !this.ctx || !this.sloshGain || !this.sloshFilter || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const hasWater = fillRatio > 0.05;
    const targetSlosh = hasWater ? Math.min(0.28, (kineticEnergy / 70) * 0.26) : 0;
    const targetFreq = 260 + Math.min(820, kineticEnergy * 11);
    const targetAmb = hasWater ? 0.055 * Math.min(1, fillRatio * 1.6) : 0;

    this.sloshGain.gain.setTargetAtTime(targetSlosh, now, 0.08);
    this.sloshFilter.frequency.setTargetAtTime(targetFreq, now, 0.08);
    this.ambientGain.gain.setTargetAtTime(targetAmb, now, 0.25);
  }

  playRumble(): void {
    if (!this.unlocked || this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(42, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 1.45);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.26, now + 0.55);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.65);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.7);
  }

  playWaveCrash(): void {
    if (!this.unlocked || this.muted || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 2.2);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.42, now + 0.16);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 2.4);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 2.45);

    // Subtle glass-wall resonance impact thump
    const thump = this.ctx.createOscillator();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(112, now + 0.45);
    thump.frequency.exponentialRampToValueAtTime(38, now + 0.85);
    const tGain = this.ctx.createGain();
    tGain.gain.setValueAtTime(0.001, now + 0.45);
    tGain.gain.linearRampToValueAtTime(0.22, now + 0.49);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    thump.connect(tGain);
    tGain.connect(this.masterGain);
    thump.start(now + 0.45);
    thump.stop(now + 0.92);
  }

  playSplash(intensity = 0.5): void {
    if (!this.unlocked || this.muted || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const amp = Math.max(0.08, Math.min(0.32, intensity * 0.3));

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(980, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.36);
    filter.Q.value = 1.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(amp, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.45);
  }

  playBubble(intensity = 0.5): void {
    if (!this.unlocked || this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const startFreq = 260 + Math.random() * 140;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 2.15, now + 0.11);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.075 * intensity, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playDrain(): void {
    if (!this.unlocked || this.muted || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + 1.8);
    filter.Q.value = 3.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.9);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 1.95);
  }

  playRestore(): void {
    if (!this.unlocked || this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [329.63, 392.0, 493.88, 587.33, 659.25];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.095;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.08, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.6);
    });
  }

  playIceCrack(intensity = 0.7): void {
    if (!this.unlocked || this.muted || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const amp = Math.max(0.12, Math.min(0.45, intensity * 0.4));

    // Sharp crystalline brittle snap burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2200, now);
    hp.frequency.exponentialRampToValueAtTime(6400, now + 0.08);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    src.connect(hp);
    hp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.18);

    // High crystalline ping harmonics
    [1860, 2740, 3920].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.022;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.78, t + 0.14);
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(0.001, t);
      og.gain.linearRampToValueAtTime(0.08 * intensity, t + 0.005);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(og);
      og.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }

  playThaw(): void {
    if (!this.unlocked || this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.08;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.06, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  setMusicPlaying(playing: boolean): void {
    if (this.musicInterval !== null) {
      window.clearInterval(this.musicInterval);
      this.musicInterval = null;
    }
    if (!playing) return;

    this.unlock();
    const scale = [220.0, 261.63, 329.63, 392.0, 329.63, 293.66, 246.94, 329.63];
    const playPulse = () => {
      if (!this.unlocked || this.muted || !this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;
      const freq = scale[this.musicStep % scale.length];
      this.musicStep++;

      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 720;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.06, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.52);
    };

    playPulse();
    this.musicInterval = window.setInterval(playPulse, 560);
  }

  dispose(): void {
    if (this.musicInterval !== null) {
      window.clearInterval(this.musicInterval);
      this.musicInterval = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

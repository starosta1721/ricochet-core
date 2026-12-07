const SOUND_MUTE_STORAGE_KEY = 'ricochet_core_sound_muted';

// C Major Pentatonic across 3+ octaves (in semitones from C4 = 261.63 Hz)
const PENTATONIC_SEMITONES: readonly number[] = [
  0, 2, 4, 7, 9,
  12, 14, 16, 19, 21,
  24, 26, 28, 31, 33,
  36
];

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext;
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean;

  private lastLaunchAt = 0;
  private lastWallAt = 0;
  private lastHitAt = 0;
  private lastDestroyAt = 0;
  private lastLightningAt = 0;
  private lastCritAt = 0;
  private lastReactorAt = 0;

  constructor() {
    this.muted = this.loadMutedPreference();
  }

  private loadMutedPreference(): boolean {
    try {
      return window.localStorage.getItem(SOUND_MUTE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  private saveMutedPreference(muted: boolean): void {
    try {
      window.localStorage.setItem(SOUND_MUTE_STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // Ignore storage errors in restricted environments
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public isEnabled(): boolean {
    return !this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.saveMutedPreference(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.48, this.ctx.currentTime, 0.01);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.unlock();
      this.playUiClick();
    }
    return this.muted;
  }

  /**
   * Safely initializes or resumes the AudioContext after the first user interaction.
   */
  public unlock(): void {
    const AudioCtx =
      window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
        compressor.knee.setValueAtTime(18, this.ctx.currentTime);
        compressor.ratio.setValueAtTime(10, this.ctx.currentTime);
        compressor.attack.setValueAtTime(0.002, this.ctx.currentTime);
        compressor.release.setValueAtTime(0.12, this.ctx.currentTime);

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.muted ? 0 : 0.48, this.ctx.currentTime);

        this.masterGain.connect(compressor);
        compressor.connect(this.ctx.destination);
        this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      } catch {
        this.ctx = null;
        this.masterGain = null;
        return;
      }
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Ignore resume rejection outside user gesture
      });
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.4);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private getReadyContext(): { ctx: AudioContext; out: GainNode; now: number } | null {
    if (this.muted || !this.ctx || !this.masterGain) return null;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return { ctx: this.ctx, out: this.masterGain, now: this.ctx.currentTime };
  }

  public playUiClick(): void {
    const audio = this.getReadyContext();
    if (!audio) return;

    const { ctx, out, now } = audio;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.045);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /**
   * Core launch pulse.
   */
  public playLaunch(): void {
    const audio = this.getReadyContext();
    if (!audio) return;

    const { ctx, out, now } = audio;
    if (now - this.lastLaunchAt < 0.028) return;
    this.lastLaunchAt = now;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(460, now);
    osc.frequency.exponentialRampToValueAtTime(185, now + 0.065);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.15, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  /**
   * Wall ricochet ping.
   */
  public playWallBounce(): void {
    const audio = this.getReadyContext();
    if (!audio) return;

    const { ctx, out, now } = audio;
    if (now - this.lastWallAt < 0.024) return;
    this.lastWallAt = now;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(300, now);
    osc.frequency.exponentialRampToValueAtTime(170, now + 0.045);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  /**
   * Block hit ascending along a pentatonic scale based on turn combo.
   */
  public playBlockHit(comboCount: number): void {
    const audio = this.getReadyContext();
    if (!audio) return;

    const { ctx, out, now } = audio;
    if (now - this.lastHitAt < 0.022) return;
    this.lastHitAt = now;

    const idx = Math.min(Math.max(0, comboCount - 1), PENTATONIC_SEMITONES.length - 1);
    const baseFreq = 261.63 * Math.pow(2, PENTATONIC_SEMITONES[idx] / 12);

    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const harmonicGain = ctx.createGain();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.94, now + 0.07);

    harmonic.type = 'sine';
    harmonic.frequency.setValueAtTime(baseFreq * 2, now);

    harmonicGain.gain.setValueAtTime(0.24, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.19, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    harmonic.connect(harmonicGain);
    harmonicGain.connect(gain);
    gain.connect(out);

    osc.start(now);
    harmonic.start(now);
    osc.stop(now + 0.085);
    harmonic.stop(now + 0.085);
  }

  /**
   * Plasma critical strike punch.
   */
  public playCritHit(): void {
    const audio = this.getReadyContext();
    if (!audio) return;

    const { ctx, out, now } = audio;
    if (now - this.lastCritAt < 0.03) return;
    this.lastCritAt = now;

    // Sharp plasma snap + punchy low thump
    const snap = ctx.createOscillator();
    const snapGain = ctx.createGain();
    snap.type = 'sawtooth';
    snap.frequency.setValueAtTime(1250, now);
    snap.frequency.exponentialRampToValueAtTime(240, now + 0.09);

    snapGain.gain.setValueAtTime(0.001, now);
    snapGain.gain.linearRampToValueAtTime(0.22, now + 0.004);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(160, now);
    thump.frequency.exponentialRampToValueAtTime(48, now + 0.12);

    thumpGain.gain.setValueAtTime(0.001, now);
    thumpGain.gain.linearRampToValueAtTime(0.32, now + 0.006);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    snap.connect(snapGain);
    snapGain.connect(out);
    thump.connect(thumpGain);
    thumpGain.connect(out);

    snap.start(now);
    thump.start(now);
    snap.stop(now + 0.11);
    thump.stop(now + 0.14);
  }

  /**
   * Standard / strong / boss block destruction.
   */
  public playBlockDestroy(isHeavy: boolean, comboCount: number): void {
    const audio = this.getReadyContext();
    if (!audio) return;

    const { ctx, out, now } = audio;
    if (now - this.lastDestroyAt < 0.025) return;
    this.lastDestroyAt = now;

    const duration = isHeavy ? 0.24 : 0.14;
    const idx = Math.min(Math.max(0, comboCount - 1), PENTATONIC_SEMITONES.length - 1);
    const toneFreq = (isHeavy ? 185 : 310) * Math.pow(2, PENTATONIC_SEMITONES[idx] / 24);

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = isHeavy ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(toneFreq, now);
    osc.frequency.exponentialRampToValueAtTime(isHeavy ? 52 : 92, now + duration);

    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(isHeavy ? 0.28 : 0.2, now + 0.007);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(oscGain);
    oscGain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.01);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(isHeavy ? 950 : 1700, now);
      filter.frequency.exponentialRampToValueAtTime(280, now + duration);
      filter.Q.setValueAtTime(1.3, now);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.001, now);
      noiseGain.gain.linearRampToValueAtTime(isHeavy ? 0.26 : 0.15, now + 0.005);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(out);

      noise.start(now);
      noise.stop(now + duration + 0.01);
    }
  }

  /**
   * Deep sub-bass detonation for REACTOR blocks (scales on chain detonations).
   */
  public playReactorExplosion(chainDepth: number = 0): void {
    const audio = this.getReadyContext();
    if (!audio) return;

    const { ctx, out, now } = audio;
    if (now - this.lastReactorAt < 0.04) return;
    this.lastReactorAt = now;

    const boost = Math.min(chainDepth, 4) * 14;

    // 1) Deep sub-bass drop
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(105 + boost, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.42);

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.46, now + 0.012);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    sub.connect(subGain);
    subGain.connect(out);
    sub.start(now);
    sub.stop(now + 0.46);

    // 2) Gritty mid-bass sawtooth roar through lowpass
    const mid = ctx.createOscillator();
    const midFilter = ctx.createBiquadFilter();
    const midGain = ctx.createGain();
    mid.type = 'sawtooth';
    mid.frequency.setValueAtTime(165 + boost, now);
    mid.frequency.exponentialRampToValueAtTime(38, now + 0.3);

    midFilter.type = 'lowpass';
    midFilter.frequency.setValueAtTime(880, now);
    midFilter.frequency.exponentialRampToValueAtTime(120, now + 0.32);

    midGain.gain.setValueAtTime(0.001, now);
    midGain.gain.linearRampToValueAtTime(0.24, now + 0.01);
    midGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    mid.connect(midFilter);
    midFilter.connect(midGain);
    midGain.connect(out);
    mid.start(now);
    mid.stop(now + 0.34);

    // 3) Low-passed noise blast
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.frequency.exponentialRampToValueAtTime(180, now + 0.36);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.001, now);
      noiseGain.gain.linearRampToValueAtTime(0.32, now + 0.008);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(out);

      noise.start(now);
      noise.stop(now + 0.39);
    }
  }

  /**
   * Electric crackle/zap for CHAIN_LIGHTNING perk.
   */
  public playLightning(): void {
    const audio = this.getReadyContext();
    if (!audio) return;

    const { ctx, out, now } = audio;
    if (now - this.lastLightningAt < 0.035) return;
    this.lastLightningAt = now;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(2100, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.035);
    osc.frequency.setValueAtTime(1650, now + 0.04);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.11);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2200, now);
    filter.Q.setValueAtTime(2.0, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.115);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.12);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3200, now);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.18, now + 0.004);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

      noise.connect(hp);
      hp.connect(nGain);
      nGain.connect(out);
      noise.start(now);
      noise.stop(now + 0.095);
    }
  }

  /**
   * Bright chime for +1 BONUS_BALL pickup.
   */
  public playBonusPickup(): void {
    const audio = this.getReadyContext();
    if (!audio) return;

    const { ctx, out, now } = audio;
    const notes = [880, 1174.66, 1567.98];

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.042;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.007);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.12);

      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.13);
    });
  }

  /**
   * Celebratory futuristic chord chime for selecting a Roguelite perk.
   */
  public playPerkSelect(): void {
    const audio = this.getReadyContext();
    if (!audio) return;

    const { ctx, out, now } = audio;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);

      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.25);
    });
  }

  /**
   * Dramatic descending synth motif for GAME_OVER.
   */
  public playGameOver(): void {
    const audio = this.getReadyContext();
    if (!audio) return;

    const { ctx, out, now } = audio;
    const notes = [330, 277.18, 220, 146.83];

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.12;
      const len = idx === notes.length - 1 ? 0.42 : 0.16;

      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.86, start + len);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1100, start);
      filter.frequency.exponentialRampToValueAtTime(220, start + len);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.24, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + len);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);

      osc.start(start);
      osc.stop(start + len + 0.02);
    });
  }
}

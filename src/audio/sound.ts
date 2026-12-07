const SOUND_MUTE_STORAGE_KEY = 'ricochet_core_sound_muted';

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
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.45, this.ctx.currentTime, 0.01);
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
   * Safely initializes or resumes the AudioContext after user gesture.
   */
  public unlock(): void {
    const AudioCtx =
      window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
        compressor.knee.setValueAtTime(18, this.ctx.currentTime);
        compressor.ratio.setValueAtTime(8, this.ctx.currentTime);
        compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
        compressor.release.setValueAtTime(0.12, this.ctx.currentTime);

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.muted ? 0 : 0.45, this.ctx.currentTime);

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
        // Ignore resume rejection if triggered outside user gesture
      });
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.25);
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
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.045);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /**
   * Core shot / ball launch pulse.
   */
  public playLaunch(): void {
    const audio = this.getReadyContext();
    if (!audio) return;

    const { ctx, out, now } = audio;
    if (now - this.lastLaunchAt < 0.03) return;
    this.lastLaunchAt = now;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.065);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  /**
   * Subtle metallic/glass wall ricochet.
   */
  public playWallBounce(): void {
    const audio = this.getReadyContext();
    if (!audio) return;

    const { ctx, out, now } = audio;
    if (now - this.lastWallAt < 0.025) return;
    this.lastWallAt = now;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(290, now);
    osc.frequency.exponentialRampToValueAtTime(165, now + 0.045);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.1, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  /**
   * Block hit with pitch climbing across the current turn's ricochet combo.
   */
  public playBlockHit(comboCount: number): void {
    const audio = this.getReadyContext();
    if (!audio) return;

    const { ctx, out, now } = audio;
    if (now - this.lastHitAt < 0.022) return;
    this.lastHitAt = now;

    const step = Math.min(Math.max(0, comboCount - 1), 28);
    // Pentatonic-like pleasant ascent (~2 octaves across 28 hits)
    const baseFreq = 260 * Math.pow(2, step / 14);

    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.86, now + 0.065);

    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(baseFreq * 2, now);
    overtone.frequency.exponentialRampToValueAtTime(baseFreq * 1.5, now + 0.05);

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.28, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    osc.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(out);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + 0.08);
    overtone.stop(now + 0.08);
  }

  /**
   * Block shatter/explosion sound (heavier punch for strong 2x HP blocks).
   */
  public playBlockDestroy(isStrong: boolean, comboCount: number): void {
    const audio = this.getReadyContext();
    if (!audio) return;

    const { ctx, out, now } = audio;
    if (now - this.lastDestroyAt < 0.028) return;
    this.lastDestroyAt = now;

    const duration = isStrong ? 0.22 : 0.14;
    const step = Math.min(Math.max(0, comboCount - 1), 24);
    const toneFreq = (isStrong ? 190 : 320) * Math.pow(2, step / 24);

    // Punchy tonal drop
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = isStrong ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(toneFreq, now);
    osc.frequency.exponentialRampToValueAtTime(isStrong ? 58 : 95, now + duration);

    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(isStrong ? 0.28 : 0.2, now + 0.008);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(oscGain);
    oscGain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.01);

    // Filtered noise shatter burst
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(isStrong ? 900 : 1600, now);
      filter.frequency.exponentialRampToValueAtTime(320, now + duration);
      filter.Q.setValueAtTime(1.4, now);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.001, now);
      noiseGain.gain.linearRampToValueAtTime(isStrong ? 0.26 : 0.16, now + 0.006);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(out);

      noise.start(now);
      noise.stop(now + duration + 0.01);
    }
  }

  /**
   * Bright ascending chime for +1 BONUS_BALL pickup.
   */
  public playBonusPickup(): void {
    const audio = this.getReadyContext();
    if (!audio) return;

    const { ctx, out, now } = audio;
    const notes = [880, 1174.66, 1567.98]; // A5 -> D6 -> G6

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.12);

      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.13);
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
      const len = idx === notes.length - 1 ? 0.36 : 0.15;

      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.88, start + len);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1100, start);
      filter.frequency.exponentialRampToValueAtTime(240, start + len);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.22, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + len);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);

      osc.start(start);
      osc.stop(start + len + 0.02);
    });
  }
}

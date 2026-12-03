import type { AudioCueType } from '@/types/game';

export type BgmTrackType = Extract<
  AudioCueType,
  'bgm_title' | 'bgm_hub' | 'bgm_combat' | 'bgm_boss_final'
>;

export const BGM_TRACK_TYPES: readonly BgmTrackType[] = [
  'bgm_title',
  'bgm_hub',
  'bgm_combat',
  'bgm_boss_final',
] as const;

export function isBgmTrackType(type: AudioCueType): type is BgmTrackType {
  return (
    type === 'bgm_title' ||
    type === 'bgm_hub' ||
    type === 'bgm_combat' ||
    type === 'bgm_boss_final'
  );
}

interface BgmStepPattern {
  bpm: number;
  stepsPerBeat: number;
  length: number;
  melody: ReadonlyArray<number | null>;
  bass: ReadonlyArray<number | null>;
  kick: ReadonlyArray<number>;
  snare: ReadonlyArray<number>;
  hat: ReadonlyArray<number>;
  stab?: ReadonlyArray<ReadonlyArray<number> | null>;
}

/** MIDI note number to frequency in Hz */
function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Procedural looping BGM patterns:
 * - bgm_title: Dark pentatonic guzheng/ink ambience (D minor pentatonic: D, F, G, A, C)
 * - bgm_hub: Chill quirky cat-town pentatonic groove (D major pentatonic: D, E, F#, A, B)
 * - bgm_combat: Energetic Chinese rock + bouncy Hachimi/Mambo bassline (E minor pentatonic)
 * - bgm_boss_final: Epic dramatic final showdown vs 圆头耄耋 × 百吨王大运 (D minor / Phrygian stabs)
 */
const BGM_PATTERNS: Record<BgmTrackType, BgmStepPattern> = {
  bgm_title: {
    bpm: 74,
    stepsPerBeat: 2, // eighth notes
    length: 16,
    // Spacious dark guzheng pentatonic phrasing
    melody: [62, null, 65, null, 69, null, 67, 65, 62, null, 57, null, 60, null, 62, null],
    bass: [38, null, null, null, 41, null, null, null, 45, null, null, null, 43, null, 41, null],
    kick: [1, 0, 0, 0, 0, 0, 0, 0, 0.7, 0, 0, 0, 0, 0, 0, 0],
    snare: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    hat: [0, 0, 0.25, 0, 0, 0, 0.2, 0, 0, 0, 0.25, 0, 0, 0, 0.3, 0],
  },
  bgm_hub: {
    bpm: 108,
    stepsPerBeat: 2,
    length: 16,
    // Quirky bouncy cat-town shamisen/marimba melody
    melody: [62, 64, 66, null, 69, null, 71, 69, 66, null, 64, 62, 69, null, 66, null],
    bass: [50, null, 57, null, 50, null, 54, null, 47, null, 54, null, 45, null, 52, 55],
    kick: [0.8, 0, 0, 0, 0.6, 0, 0, 0.4, 0.8, 0, 0, 0, 0.6, 0, 0.35, 0],
    snare: [0, 0, 0, 0, 0.45, 0, 0, 0, 0, 0, 0, 0, 0.45, 0, 0, 0.25],
    hat: [0.3, 0.15, 0.35, 0.15, 0.3, 0.15, 0.35, 0.2, 0.3, 0.15, 0.35, 0.15, 0.3, 0.15, 0.4, 0.2],
  },
  bgm_combat: {
    bpm: 136,
    stepsPerBeat: 4, // 16th notes
    length: 16,
    // Energetic Chinese rock + Hachimi Mambo hook
    melody: [64, null, 67, 69, 71, null, 69, 67, 64, null, 71, null, 74, 71, 69, 67],
    bass: [40, null, 40, 43, 45, null, 43, null, 40, null, 47, 45, 43, null, 45, 47],
    kick: [1, 0, 0, 0.5, 0, 0, 0.8, 0, 1, 0, 0.4, 0, 0, 0.7, 0, 0.4],
    snare: [0, 0, 0, 0, 0.9, 0, 0, 0.25, 0, 0, 0, 0, 0.95, 0, 0.3, 0],
    hat: [0.4, 0.2, 0.5, 0.25, 0.4, 0.2, 0.55, 0.25, 0.4, 0.2, 0.5, 0.25, 0.4, 0.25, 0.6, 0.3],
    stab: [
      [52, 59],
      null,
      null,
      null,
      null,
      null,
      [55, 62],
      null,
      [52, 59],
      null,
      null,
      null,
      [57, 64],
      null,
      [55, 62],
      null,
    ],
  },
  bgm_boss_final: {
    bpm: 148,
    stepsPerBeat: 4,
    length: 16,
    // Intense Black-Myth taiko + brassy stabs vs 100-Ton Truck
    melody: [62, 65, 69, 70, 69, 65, 62, 69, 74, null, 73, 74, 70, 69, 65, 64],
    bass: [38, 38, 45, 38, 46, 38, 45, 41, 38, 38, 45, 38, 50, 48, 46, 45],
    kick: [1, 0, 0.85, 0, 1, 0, 0.75, 0.6, 1, 0, 0.85, 0, 1, 0.6, 0.9, 0.5],
    snare: [0, 0, 0, 0, 1, 0, 0, 0.35, 0, 0, 0, 0, 1, 0, 0.5, 0.4],
    hat: [0.5, 0.3, 0.55, 0.3, 0.5, 0.3, 0.6, 0.35, 0.5, 0.3, 0.55, 0.3, 0.55, 0.35, 0.65, 0.4],
    stab: [
      [50, 57, 62],
      null,
      null,
      [50, 57, 62],
      null,
      null,
      [53, 60, 65],
      null,
      [50, 57, 62],
      null,
      [49, 56, 61],
      null,
      [58, 65, 70],
      null,
      [57, 64, 69],
      null,
    ],
  },
};

/**
 * Self-contained lookahead procedural BGM sequencer using Web Audio API.
 * Produces zero external asset requests and gracefully no-ops when AudioContext is unavailable.
 */
export class BgmSequencer {
  private ctx: AudioContext | null = null;
  private output: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private currentTrack: BgmTrackType | null = null;
  private volume = 0.42;
  private stepIndex = 0;
  private nextNoteTime = 0;
  private timerId: ReturnType<typeof setInterval> | null = null;

  private readonly lookaheadMs = 40;
  private readonly scheduleAheadSec = 0.14;

  attach(ctx: AudioContext, destination: AudioNode, noiseBuffer: AudioBuffer | null): void {
    this.ctx = ctx;
    this.noiseBuffer = noiseBuffer;
    if (!this.output) {
      this.output = ctx.createGain();
      this.output.gain.setValueAtTime(this.volume, ctx.currentTime);
      this.output.connect(destination);
    }
  }

  getCurrentTrack(): BgmTrackType | null {
    return this.currentTrack;
  }

  isPlaying(): boolean {
    return this.currentTrack !== null && this.timerId !== null;
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.ctx && this.output) {
      this.output.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  play(track: BgmTrackType, volume?: number): void {
    if (volume !== undefined) {
      this.setVolume(volume);
    }
    // Already running the same track -> keep groove seamless
    if (this.currentTrack === track && this.timerId !== null) {
      return;
    }

    this.stop();
    this.currentTrack = track;

    if (!this.ctx || !this.output) {
      return;
    }

    this.stepIndex = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.04;
    this.scheduleTick();
    this.timerId = setInterval(() => this.scheduleTick(), this.lookaheadMs);
  }

  stop(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this.currentTrack = null;
  }

  dispose(): void {
    this.stop();
    if (this.output) {
      try {
        this.output.disconnect();
      } catch {
        // Ignore already-disconnected errors
      }
      this.output = null;
    }
    this.ctx = null;
    this.noiseBuffer = null;
  }

  private scheduleTick(): void {
    if (!this.ctx || !this.output || !this.currentTrack) return;
    if (this.ctx.state !== 'running') return;

    const pattern = BGM_PATTERNS[this.currentTrack];
    const secondsPerStep = 60 / pattern.bpm / pattern.stepsPerBeat;

    // Catch up cleanly if the tab was backgrounded
    if (this.nextNoteTime < this.ctx.currentTime - 0.5) {
      this.nextNoteTime = this.ctx.currentTime + 0.03;
    }

    let safety = 0;
    while (this.nextNoteTime < this.ctx.currentTime + this.scheduleAheadSec && safety < 16) {
      this.scheduleStep(this.currentTrack, pattern, this.stepIndex, this.nextNoteTime, secondsPerStep);
      this.nextNoteTime += secondsPerStep;
      this.stepIndex = (this.stepIndex + 1) % pattern.length;
      safety++;
    }
  }

  private scheduleStep(
    track: BgmTrackType,
    pattern: BgmStepPattern,
    step: number,
    time: number,
    stepDur: number,
  ): void {
    if (!this.ctx || !this.output) return;

    const melodyNote = pattern.melody[step];
    if (melodyNote !== null && melodyNote !== undefined) {
      this.triggerMelody(track, midiToFreq(melodyNote), time, stepDur);
    }

    const bassNote = pattern.bass[step];
    if (bassNote !== null && bassNote !== undefined) {
      this.triggerBass(track, midiToFreq(bassNote), time, stepDur);
    }

    const kickVel = pattern.kick[step] ?? 0;
    if (kickVel > 0) {
      this.triggerKick(time, kickVel, track === 'bgm_boss_final');
    }

    const snareVel = pattern.snare[step] ?? 0;
    if (snareVel > 0) {
      this.triggerSnare(time, snareVel, track === 'bgm_hub');
    }

    const hatVel = pattern.hat[step] ?? 0;
    if (hatVel > 0) {
      this.triggerHat(time, hatVel);
    }

    const stabChord = pattern.stab?.[step];
    if (stabChord && stabChord.length > 0) {
      this.triggerStab(track, stabChord, time, stepDur * 1.6);
    }
  }

  private triggerMelody(track: BgmTrackType, freq: number, time: number, stepDur: number): void {
    if (!this.ctx || !this.output) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    if (track === 'bgm_title') {
      // Plucked guzheng-style string
      osc.type = 'triangle';
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(freq * 4.5, time);
      filter.frequency.exponentialRampToValueAtTime(Math.max(240, freq * 1.1), time + stepDur * 1.8);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.22, time + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + stepDur * 2.2);
      osc.frequency.setValueAtTime(freq, time);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.output);
      osc.start(time);
      osc.stop(time + stepDur * 2.25);
      return;
    }

    if (track === 'bgm_hub') {
      // Quirky playful marimba/pluck
      osc.type = 'sine';
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(freq * 1.5, time);
      filter.Q.setValueAtTime(1.2, time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.22, time + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + stepDur * 0.85);
      osc.frequency.setValueAtTime(freq, time);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.output);
      osc.start(time);
      osc.stop(time + stepDur * 0.9);
      return;
    }

    // Combat / Boss Final: energetic synth-rock lead
    osc.type = track === 'bgm_boss_final' ? 'sawtooth' : 'square';
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(track === 'bgm_boss_final' ? 5 : 3, time);
    filter.frequency.setValueAtTime(track === 'bgm_boss_final' ? 2800 : 2100, time);
    filter.frequency.exponentialRampToValueAtTime(520, time + stepDur * 0.9);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(track === 'bgm_boss_final' ? 0.16 : 0.13, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + stepDur * 0.95);

    osc.frequency.setValueAtTime(freq, time);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.output);
    osc.start(time);
    osc.stop(time + stepDur);
  }

  private triggerBass(track: BgmTrackType, freq: number, time: number, stepDur: number): void {
    if (!this.ctx || !this.output) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = track === 'bgm_title' ? 'sine' : 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(track === 'bgm_boss_final' ? 560 : 380, time);
    filter.Q.setValueAtTime(2.5, time);

    const dur = track === 'bgm_title' ? stepDur * 3.5 : stepDur * 0.92;
    const peak = track === 'bgm_title' ? 0.24 : 0.22;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.output);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private triggerKick(time: number, velocity: number, heavyTaiko: boolean): void {
    if (!this.ctx || !this.output) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const startFreq = heavyTaiko ? 135 : 118;
    const endFreq = heavyTaiko ? 36 : 42;
    const dur = heavyTaiko ? 0.22 : 0.16;

    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(endFreq, time + dur * 0.75);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.36 * velocity, time + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(gain);
    gain.connect(this.output);
    osc.start(time);
    osc.stop(time + dur + 0.01);
  }

  private triggerSnare(time: number, velocity: number, woodblock: boolean): void {
    if (!this.ctx || !this.output) return;

    if (woodblock) {
      // Crisp wooden clack for cat-town hub groove
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(760, time);
      osc.frequency.exponentialRampToValueAtTime(420, time + 0.05);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.2 * velocity, time + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.06);
      osc.connect(gain);
      gain.connect(this.output);
      osc.start(time);
      osc.stop(time + 0.065);
      return;
    }

    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1850, time);
      filter.Q.setValueAtTime(1.0, time);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.22 * velocity, time + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.output);
      noise.start(time);
      noise.stop(time + 0.14);
    }
  }

  private triggerHat(time: number, velocity: number): void {
    if (!this.ctx || !this.output || !this.noiseBuffer) return;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hpf = this.ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.setValueAtTime(7200, time);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.09 * velocity, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

    noise.connect(hpf);
    hpf.connect(gain);
    gain.connect(this.output);
    noise.start(time);
    noise.stop(time + 0.05);
  }

  private triggerStab(
    track: BgmTrackType,
    notes: ReadonlyArray<number>,
    time: number,
    dur: number,
  ): void {
    if (!this.ctx || !this.output) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(track === 'bgm_boss_final' ? 2400 : 1700, time);
    filter.frequency.exponentialRampToValueAtTime(480, time + dur);

    const gain = this.ctx.createGain();
    const peak = (track === 'bgm_boss_final' ? 0.11 : 0.08) / Math.max(1, notes.length * 0.5);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    filter.connect(gain);
    gain.connect(this.output);

    for (const midi of notes) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(midi), time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    }
  }
}

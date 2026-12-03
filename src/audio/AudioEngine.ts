import type { AudioCue, AudioCueType, IAudioEngine, IEventBus } from '@/types/game';
import { BgmSequencer, isBgmTrackType, type BgmTrackType } from '@/audio/BgmSequencer';

export const ALL_AUDIO_CUE_TYPES: readonly AudioCueType[] = [
  'haqi_hiss',
  'laowu_howl',
  'laowu_slam',
  'air_paw',
  'chew_gum',
  'box_deploy',
  'truck_horn',
  'truck_impact',
  'happy_jump',
  'oiia_spin',
  'banana_cry',
  'banana_slip',
  'pop_cat',
  'mambo',
  'wang_lock',
  'adhesion_snap',
  'hit_light',
  'hit_heavy',
  'dodge_whoosh',
  'claustro_ding',
  'boss_intro_gong',
  'boss_phase2',
  'root_unlock',
  'victory_gong',
  'defeat_bell',
  'ui_click',
  'bgm_title',
  'bgm_hub',
  'bgm_combat',
  'bgm_boss_final',
] as const;

export interface AudioEngineOptions {
  /** Optional custom AudioContext factory (primarily for tests) */
  createContext?: () => AudioContext | null;
  /** Initial master volume 0..1 */
  masterVolume?: number;
}

type ActiveStoppable = {
  type: AudioCueType;
  stop: () => void;
};

function defaultCreateAudioContext(): AudioContext | null {
  const g = globalThis as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  const k = Math.max(1, amount);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

/**
 * 100% self-contained procedural Web Audio synthesizer for 《哈神话·老悟》 (HumorHachimi).
 * Zero external audio assets; safe graceful no-op in headless/Node environments without AudioContext.
 */
export class AudioEngine implements IAudioEngine {
  private readonly createContextFn: () => AudioContext | null;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;

  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private hornCurve: Float32Array<ArrayBuffer> | null = null;

  private readonly bgm = new BgmSequencer();
  private pendingBgm: { track: BgmTrackType; volume?: number } | null = null;

  private readonly activeVoices = new Set<ActiveStoppable>();
  private readonly unsubscribers: Array<() => void> = [];

  private muted = false;
  private masterVolume: number;
  private disposed = false;

  constructor(options: AudioEngineOptions = {}) {
    this.createContextFn = options.createContext ?? defaultCreateAudioContext;
    this.masterVolume = clamp(options.masterVolume ?? 0.85, 0, 1);
  }

  init(events: IEventBus): void {
    this.clearSubscriptions();
    this.disposed = false;

    this.unsubscribers.push(
      events.on('audio:play', (cue) => {
        this.play(cue);
      }),
      events.on('audio:stop', ({ type, allBgm }) => {
        this.stop(type, allBgm);
      }),
    );
  }

  unlock(): void {
    if (this.disposed) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void Promise.resolve(ctx.resume()).then(() => {
        this.flushPendingBgm();
      }).catch(() => {
        // Ignore autoplay rejection in restricted contexts
      });
    } else {
      this.flushPendingBgm();
    }
  }

  play(cue: AudioCue): void {
    if (this.disposed) return;

    // Track BGM request even if muted or AudioContext hasn't unlocked yet
    if (isBgmTrackType(cue.type)) {
      this.pendingBgm = { track: cue.type, volume: cue.volume };
      const ctx = this.ensureContext();
      if (!ctx) return;
      if (ctx.state === 'running') {
        this.bgm.play(cue.type, cue.volume);
      }
      return;
    }

    if (this.muted) return;

    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const vol = clamp(cue.volume ?? 1, 0, 2);
    const pitch = clamp(cue.pitch ?? 1, 0.25, 4);
    const now = ctx.currentTime;

    switch (cue.type) {
      case 'haqi_hiss':
        this.synthHaqiHiss(ctx, now, vol, pitch);
        break;
      case 'laowu_howl':
        this.synthLaowuHowl(ctx, now, vol, pitch);
        break;
      case 'laowu_slam':
        this.synthLaowuSlam(ctx, now, vol, pitch);
        break;
      case 'air_paw':
        this.synthAirPaw(ctx, now, vol, pitch);
        break;
      case 'chew_gum':
        this.synthChewGum(ctx, now, vol, pitch);
        break;
      case 'box_deploy':
        this.synthBoxDeploy(ctx, now, vol, pitch);
        break;
      case 'claustro_ding':
        this.synthClaustroDing(ctx, now, vol, pitch);
        break;
      case 'truck_horn':
        this.synthTruckHorn(ctx, now, vol, pitch);
        break;
      case 'truck_impact':
        this.synthTruckImpact(ctx, now, vol, pitch);
        break;
      case 'happy_jump':
        this.synthHappyJump(ctx, now, vol, pitch);
        break;
      case 'oiia_spin':
        this.synthOiiaSpin(ctx, now, vol, pitch);
        break;
      case 'banana_cry':
        this.synthBananaCry(ctx, now, vol, pitch);
        break;
      case 'banana_slip':
        this.synthBananaSlip(ctx, now, vol, pitch);
        break;
      case 'pop_cat':
        this.synthPopCat(ctx, now, vol, pitch);
        break;
      case 'mambo':
        this.synthMambo(ctx, now, vol, pitch);
        break;
      case 'wang_lock':
        this.synthWangLock(ctx, now, vol, pitch);
        break;
      case 'adhesion_snap':
        this.synthAdhesionSnap(ctx, now, vol, pitch);
        break;
      case 'boss_intro_gong':
        this.synthBossIntroGong(ctx, now, vol, pitch);
        break;
      case 'boss_phase2':
        this.synthBossPhase2(ctx, now, vol, pitch);
        break;
      case 'root_unlock':
        this.synthRootUnlock(ctx, now, vol, pitch);
        break;
      case 'victory_gong':
        this.synthVictoryGong(ctx, now, vol, pitch);
        break;
      case 'defeat_bell':
        this.synthDefeatBell(ctx, now, vol, pitch);
        break;
      case 'hit_light':
        this.synthHitLight(ctx, now, vol, pitch);
        break;
      case 'hit_heavy':
        this.synthHitHeavy(ctx, now, vol, pitch);
        break;
      case 'dodge_whoosh':
        this.synthDodgeWhoosh(ctx, now, vol, pitch);
        break;
      case 'ui_click':
        this.synthUiClick(ctx, now, vol, pitch);
        break;
      default: {
        const _exhaustive: never = cue.type;
        void _exhaustive;
      }
    }
  }

  stop(type?: AudioCueType, allBgm?: boolean): void {
    if (allBgm || (!type && allBgm === undefined)) {
      this.bgm.stop();
      this.pendingBgm = null;
    }

    if (type && isBgmTrackType(type)) {
      if (this.bgm.getCurrentTrack() === type) {
        this.bgm.stop();
      }
      if (this.pendingBgm?.track === type) {
        this.pendingBgm = null;
      }
      return;
    }

    for (const voice of Array.from(this.activeVoices)) {
      if (!type || voice.type === type) {
        try {
          voice.stop();
        } catch {
          // Ignore already stopped Web Audio nodes
        }
        this.activeVoices.delete(voice);
      }
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      const target = muted ? 0 : this.masterVolume;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  getCurrentBgm(): BgmTrackType | null {
    return this.bgm.getCurrentTrack() ?? this.pendingBgm?.track ?? null;
  }

  dispose(): void {
    this.disposed = true;
    this.clearSubscriptions();
    this.stop(undefined, true);
    this.bgm.dispose();

    for (const node of [this.sfxGain, this.compressor, this.masterGain]) {
      if (node) {
        try {
          node.disconnect();
        } catch {
          // Ignore already disconnected nodes
        }
      }
    }

    if (this.ctx) {
      try {
        if (typeof this.ctx.close === 'function' && this.ctx.state !== 'closed') {
          void this.ctx.close();
        }
      } catch {
        // Ignore close errors in mock/headless contexts
      }
    }

    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.compressor = null;
    this.whiteNoiseBuffer = null;
    this.pinkNoiseBuffer = null;
  }

  private clearSubscriptions(): void {
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers.length = 0;
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const ctx = this.createContextFn();
    if (!ctx) return null;

    this.ctx = ctx;

    // Build master bus: [sfxGain + bgm] -> compressor -> masterGain -> destination
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(this.muted ? 0 : this.masterVolume, ctx.currentTime);
    masterGain.connect(ctx.destination);
    this.masterGain = masterGain;

    let busTarget: AudioNode = masterGain;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-12, ctx.currentTime);
      comp.knee.setValueAtTime(18, ctx.currentTime);
      comp.ratio.setValueAtTime(6, ctx.currentTime);
      comp.attack.setValueAtTime(0.005, ctx.currentTime);
      comp.release.setValueAtTime(0.15, ctx.currentTime);
      comp.connect(masterGain);
      this.compressor = comp;
      busTarget = comp;
    }

    const sfxGain = ctx.createGain();
    sfxGain.gain.setValueAtTime(0.95, ctx.currentTime);
    sfxGain.connect(busTarget);
    this.sfxGain = sfxGain;

    this.whiteNoiseBuffer = this.buildNoiseBuffer(ctx, 'white', 1.5);
    this.pinkNoiseBuffer = this.buildNoiseBuffer(ctx, 'pink', 1.5);
    this.hornCurve = makeDistortionCurve(45);

    this.bgm.attach(ctx, busTarget, this.whiteNoiseBuffer);
    return ctx;
  }

  private flushPendingBgm(): void {
    if (!this.pendingBgm || !this.ctx || this.ctx.state !== 'running') return;
    this.bgm.play(this.pendingBgm.track, this.pendingBgm.volume);
  }

  private buildNoiseBuffer(ctx: AudioContext, kind: 'white' | 'pink', seconds: number): AudioBuffer {
    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.max(1, Math.floor(sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    if (kind === 'white') {
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    // Paul Kellet's pink noise filter approximation
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private trackVoice(type: AudioCueType, node: AudioScheduledSourceNode): void {
    const entry: ActiveStoppable = {
      type,
      stop: () => {
        try {
          node.stop();
        } catch {
          // Ignore if already ended
        }
      },
    };
    this.activeVoices.add(entry);
    node.onended = () => {
      this.activeVoices.delete(entry);
    };
  }

  private createNoiseSource(ctx: AudioContext, pink = false): AudioBufferSourceNode {
    const src = ctx.createBufferSource();
    src.buffer = pink ? this.pinkNoiseBuffer : this.whiteNoiseBuffer;
    src.loop = true;
    return src;
  }

  // =========================================================================
  // Procedural Meme SFX Synthesizers (all 26 SFX cues)
  // =========================================================================

  /** 1. 哈气 (HPF 2800Hz white noise + 1200Hz formant hiss) */
  private synthHaqiHiss(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;
    const dur = 0.38;

    // Layer A: High-pass fierce air hiss
    const hissSrc = this.createNoiseSource(ctx, false);
    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.setValueAtTime(2800 * pitch, now);
    hpf.Q.setValueAtTime(1.5, now);

    const hissGain = ctx.createGain();
    hissGain.gain.setValueAtTime(0.0001, now);
    hissGain.gain.linearRampToValueAtTime(0.42 * vol, now + 0.02);
    hissGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    hissSrc.connect(hpf);
    hpf.connect(hissGain);
    hissGain.connect(this.sfxGain);
    this.trackVoice('haqi_hiss', hissSrc);
    hissSrc.start(now);
    hissSrc.stop(now + dur + 0.02);

    // Layer B: 1200Hz feline throat formant resonance
    const formantSrc = this.createNoiseSource(ctx, false);
    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.setValueAtTime(1200 * pitch, now);
    bpf.frequency.exponentialRampToValueAtTime(1650 * pitch, now + 0.1);
    bpf.frequency.exponentialRampToValueAtTime(980 * pitch, now + dur);
    bpf.Q.setValueAtTime(6.0, now);

    const formantGain = ctx.createGain();
    formantGain.gain.setValueAtTime(0.0001, now);
    formantGain.gain.linearRampToValueAtTime(0.48 * vol, now + 0.015);
    formantGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    formantSrc.connect(bpf);
    bpf.connect(formantGain);
    formantGain.connect(this.sfxGain);
    this.trackVoice('haqi_hiss', formantSrc);
    formantSrc.start(now);
    formantSrc.stop(now + dur + 0.02);
  }

  /** 2. 老吴嚎叫 (dramatic vibrato saw+tri pitch glide 380 -> 640 -> 420Hz "老——吴——!") */
  private synthLaowuHowl(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;
    const dur = 0.68;

    const saw = ctx.createOscillator();
    const tri = ctx.createOscillator();
    saw.type = 'sawtooth';
    tri.type = 'triangle';

    // Pitch glide: "老(380) —— 吴(640) —— !(420)"
    for (const osc of [saw, tri]) {
      osc.frequency.setValueAtTime(380 * pitch, now);
      osc.frequency.exponentialRampToValueAtTime(640 * pitch, now + 0.24);
      osc.frequency.exponentialRampToValueAtTime(590 * pitch, now + 0.42);
      osc.frequency.exponentialRampToValueAtTime(420 * pitch, now + dur);
    }

    // 7Hz dramatic vibrato LFO
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(7, now);
    lfoGain.gain.setValueAtTime(26 * pitch, now);
    lfo.connect(lfoGain);
    lfoGain.connect(saw.frequency);
    lfoGain.connect(tri.frequency);

    // Vocal formant bandpass sweeping "ao -> wu"
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.Q.setValueAtTime(3.2, now);
    formant.frequency.setValueAtTime(1050 * pitch, now);
    formant.frequency.exponentialRampToValueAtTime(620 * pitch, now + 0.35);
    formant.frequency.exponentialRampToValueAtTime(480 * pitch, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.36 * vol, now + 0.05);
    gain.gain.setValueAtTime(0.32 * vol, now + 0.45);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    saw.connect(formant);
    tri.connect(formant);
    formant.connect(gain);
    gain.connect(this.sfxGain);

    this.trackVoice('laowu_howl', saw);
    this.trackVoice('laowu_howl', tri);
    this.trackVoice('laowu_howl', lfo);

    saw.start(now);
    tri.start(now);
    lfo.start(now);
    saw.stop(now + dur + 0.02);
    tri.stop(now + dur + 0.02);
    lfo.stop(now + dur + 0.02);
  }

  /** 3. 老吴撼地掌 (sub-bass 120 -> 35Hz impact boom + pink noise ground shock) */
  private synthLaowuSlam(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;

    // Sub-bass earth drop
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(120 * pitch, now);
    sub.frequency.exponentialRampToValueAtTime(Math.max(20, 35 * pitch), now + 0.34);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(0.65 * vol, now + 0.008);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    this.trackVoice('laowu_slam', sub);
    sub.start(now);
    sub.stop(now + 0.44);

    // Pink noise ground crunch
    const noise = this.createNoiseSource(ctx, true);
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(1100, now);
    lpf.frequency.exponentialRampToValueAtTime(180, now + 0.28);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.linearRampToValueAtTime(0.45 * vol, now + 0.006);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);

    noise.connect(lpf);
    lpf.connect(nGain);
    nGain.connect(this.sfxGain);
    this.trackVoice('laowu_slam', noise);
    noise.start(now);
    noise.stop(now + 0.32);
  }

  /** 4. 空气猫拳 (snappy rapid paw slaps) */
  private synthAirPaw(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;
    const offsets = [0, 0.055, 0.11];
    offsets.forEach((off, i) => {
      const t = now + off;
      const pScale = pitch * (1 + i * 0.09);

      const slap = this.createNoiseSource(ctx, false);
      const bpf = ctx.createBiquadFilter();
      bpf.type = 'bandpass';
      bpf.frequency.setValueAtTime(1600 * pScale, t);
      bpf.Q.setValueAtTime(2.2, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.28 * vol, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
      slap.connect(bpf);
      bpf.connect(g);
      g.connect(this.sfxGain!);
      this.trackVoice('air_paw', slap);
      slap.start(t);
      slap.stop(t + 0.06);

      const thip = ctx.createOscillator();
      thip.type = 'triangle';
      thip.frequency.setValueAtTime(340 * pScale, t);
      thip.frequency.exponentialRampToValueAtTime(130 * pScale, t + 0.045);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.0001, t);
      tg.gain.linearRampToValueAtTime(0.2 * vol, t + 0.004);
      tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      thip.connect(tg);
      tg.connect(this.sfxGain!);
      this.trackVoice('air_paw', thip);
      thip.start(t);
      thip.stop(t + 0.055);
    });
  }

  /** 5. 嚼口香糖回血 (3 bouncy bandpass chews + crisp bubble pop) */
  private synthChewGum(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;

    // 3 bouncy elastic chews
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.17;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(175 * pitch, t);
      osc.frequency.exponentialRampToValueAtTime(260 * pitch, t + 0.06);
      osc.frequency.exponentialRampToValueAtTime(150 * pitch, t + 0.13);

      const bpf = ctx.createBiquadFilter();
      bpf.type = 'bandpass';
      bpf.Q.setValueAtTime(4.5, t);
      bpf.frequency.setValueAtTime(250 * pitch, t);
      bpf.frequency.exponentialRampToValueAtTime(900 * pitch, t + 0.065);
      bpf.frequency.exponentialRampToValueAtTime(310 * pitch, t + 0.13);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.32 * vol, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

      osc.connect(bpf);
      bpf.connect(g);
      g.connect(this.sfxGain);
      this.trackVoice('chew_gum', osc);
      osc.start(t);
      osc.stop(t + 0.15);
    }

    // Crisp bubble pop (400Hz -> 1400Hz in 0.045s)
    const popTime = now + 0.54;
    const pop = ctx.createOscillator();
    pop.type = 'sine';
    pop.frequency.setValueAtTime(400 * pitch, popTime);
    pop.frequency.exponentialRampToValueAtTime(1400 * pitch, popTime + 0.042);

    const popGain = ctx.createGain();
    popGain.gain.setValueAtTime(0.0001, popTime);
    popGain.gain.linearRampToValueAtTime(0.45 * vol, popTime + 0.004);
    popGain.gain.exponentialRampToValueAtTime(0.0001, popTime + 0.055);

    pop.connect(popGain);
    popGain.connect(this.sfxGain);
    this.trackVoice('chew_gum', pop);
    pop.start(popTime);
    pop.stop(popTime + 0.06);
  }

  /** 6. 纸箱扣下 (hollow cardboard thud + papery rustle) */
  private synthBoxDeploy(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;

    const thud = ctx.createOscillator();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(195 * pitch, now);
    thud.frequency.exponentialRampToValueAtTime(76 * pitch, now + 0.14);

    const resonance = ctx.createBiquadFilter();
    resonance.type = 'bandpass';
    resonance.frequency.setValueAtTime(185 * pitch, now);
    resonance.Q.setValueAtTime(3.0, now);

    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(0.0001, now);
    thudGain.gain.linearRampToValueAtTime(0.55 * vol, now + 0.006);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    thud.connect(resonance);
    resonance.connect(thudGain);
    thudGain.connect(this.sfxGain);
    this.trackVoice('box_deploy', thud);
    thud.start(now);
    thud.stop(now + 0.2);

    // Cardboard papery scrape
    const paper = this.createNoiseSource(ctx, true);
    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.setValueAtTime(920, now);
    bpf.Q.setValueAtTime(1.4, now);
    const pGain = ctx.createGain();
    pGain.gain.setValueAtTime(0.0001, now);
    pGain.gain.linearRampToValueAtTime(0.24 * vol, now + 0.01);
    pGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    paper.connect(bpf);
    bpf.connect(pGain);
    pGain.connect(this.sfxGain);
    this.trackVoice('box_deploy', paper);
    paper.start(now);
    paper.stop(now + 0.14);
  }

  /** 7. 幽闭牛逼症金钟罩 (invincible golden temple bell) */
  private synthClaustroDing(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;
    const partials = [
      { freq: 528, amp: 0.34, dur: 1.05 },
      { freq: 1056, amp: 0.22, dur: 0.82 },
      { freq: 1592, amp: 0.14, dur: 0.62 },
      { freq: 2140, amp: 0.09, dur: 0.44 },
      { freq: 2810, amp: 0.06, dur: 0.32 },
    ];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq * pitch, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(p.amp * vol, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + p.dur);
      osc.connect(g);
      g.connect(this.sfxGain);
      this.trackVoice('claustro_ding', osc);
      osc.start(now);
      osc.stop(now + p.dur + 0.02);
    }
  }

  /** 8. 百吨王重卡气喇叭 (massive discordant twin air horn 185Hz + 233Hz with distortion!) */
  private synthTruckHorn(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;
    // Two blasts: short warning HONK + massive sustained HONK
    const blasts = [
      { start: 0, dur: 0.22 },
      { start: 0.28, dur: 0.65 },
    ];

    for (const blast of blasts) {
      const t = now + blast.start;
      const shaper = ctx.createWaveShaper();
      if (this.hornCurve) {
        shaper.curve = this.hornCurve;
      }
      shaper.oversample = '2x';

      const lpf = ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.setValueAtTime(1850 * pitch, t);
      lpf.Q.setValueAtTime(2.0, t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.32 * vol, t + 0.018);
      g.gain.setValueAtTime(0.29 * vol, t + blast.dur - 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, t + blast.dur);

      shaper.connect(lpf);
      lpf.connect(g);
      g.connect(this.sfxGain);

      // Twin discordant air horn frequencies: 185Hz (F#3) + 233Hz (A#3) + chorus detune
      const freqs = [185, 186.4, 233, 234.8];
      for (const f of freqs) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f * pitch, t);
        osc.connect(shaper);
        this.trackVoice('truck_horn', osc);
        osc.start(t);
        osc.stop(t + blast.dur + 0.02);
      }
    }
  }

  /** 9. 大卡车撞击 (metallic crunch + massive bass drop) */
  private synthTruckImpact(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;

    // Massive sub bass drop
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115 * pitch, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.45);
    const subG = ctx.createGain();
    subG.gain.setValueAtTime(0.0001, now);
    subG.gain.linearRampToValueAtTime(0.7 * vol, now + 0.006);
    subG.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    sub.connect(subG);
    subG.connect(this.sfxGain);
    this.trackVoice('truck_impact', sub);
    sub.start(now);
    sub.stop(now + 0.52);

    // Metallic FM crunch
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    carrier.type = 'square';
    mod.type = 'sawtooth';
    carrier.frequency.setValueAtTime(220 * pitch, now);
    carrier.frequency.exponentialRampToValueAtTime(70 * pitch, now + 0.35);
    mod.frequency.setValueAtTime(317 * pitch, now);
    modGain.gain.setValueAtTime(480, now);
    modGain.gain.exponentialRampToValueAtTime(20, now + 0.35);

    const metalGain = ctx.createGain();
    metalGain.gain.setValueAtTime(0.0001, now);
    metalGain.gain.linearRampToValueAtTime(0.32 * vol, now + 0.004);
    metalGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(metalGain);
    metalGain.connect(this.sfxGain);
    this.trackVoice('truck_impact', carrier);
    this.trackVoice('truck_impact', mod);
    carrier.start(now);
    mod.start(now);
    carrier.stop(now + 0.4);
    mod.stop(now + 0.4);

    // Crunch noise burst
    const crunch = this.createNoiseSource(ctx, false);
    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.setValueAtTime(1400, now);
    bpf.frequency.exponentialRampToValueAtTime(320, now + 0.35);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.0001, now);
    cg.gain.linearRampToValueAtTime(0.42 * vol, now + 0.004);
    cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    crunch.connect(bpf);
    bpf.connect(cg);
    cg.connect(this.sfxGain);
    this.trackVoice('truck_impact', crunch);
    crunch.start(now);
    crunch.stop(now + 0.4);
  }

  /** 10. Happy猫蹦跳 (bright major arpeggio C5-E5-G5-C6 pitch-shifted by cue.pitch) */
  private synthHappyJump(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const t = now + i * 0.055;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * pitch * 0.94, t);
      osc.frequency.exponentialRampToValueAtTime(freq * pitch * 1.03, t + 0.05);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.28 * vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);

      osc.connect(g);
      g.connect(this.sfxGain!);
      this.trackVoice('happy_jump', osc);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }

  /** 11. OIIA旋转猫 (150 BPM Psytrance resonant synth burst E4-G4-A4-E5) */
  private synthOiiaSpin(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;
    const step = 60 / 150 / 4; // 150 BPM 16th note = 0.1s
    const notes = [329.63, 392.0, 440.0, 659.25]; // E4, G4, A4, E5

    notes.forEach((freq, i) => {
      const t = now + i * step;
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(freq * pitch, t);

      const lpf = ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.Q.setValueAtTime(8.0, t);
      lpf.frequency.setValueAtTime(420 * pitch, t);
      lpf.frequency.exponentialRampToValueAtTime(3200 * pitch, t + step * 0.45);
      lpf.frequency.exponentialRampToValueAtTime(520 * pitch, t + step * 0.95);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.25 * vol, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + step * 0.95);

      osc.connect(lpf);
      lpf.connect(g);
      g.connect(this.sfxGain!);
      this.trackVoice('oiia_spin', osc);
      osc.start(t);
      osc.stop(t + step);
    });
  }

  /** 12. 香蕉猫哭泣 (wobbly descending sad cry "呜呜呜呜～") */
  private synthBananaCry(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;
    const dur = 0.62;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(680 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(530 * pitch, now + 0.2);
    osc.frequency.exponentialRampToValueAtTime(420 * pitch, now + 0.42);
    osc.frequency.exponentialRampToValueAtTime(330 * pitch, now + dur);

    // Sobbing 9Hz wobble
    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(9, now);
    lfoG.gain.setValueAtTime(22 * pitch, now);
    lfo.connect(lfoG);
    lfoG.connect(osc.frequency);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.32 * vol, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(g);
    g.connect(this.sfxGain);
    this.trackVoice('banana_cry', osc);
    this.trackVoice('banana_cry', lfo);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.02);
    lfo.stop(now + dur + 0.02);
  }

  /** 13. 香蕉皮打滑 (classic cartoon slide whistle up -> wobble -> plummet!) */
  private synthBananaSlip(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;
    const dur = 0.44;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(1680 * pitch, now + 0.16);
    osc.frequency.exponentialRampToValueAtTime(1420 * pitch, now + 0.21);
    osc.frequency.exponentialRampToValueAtTime(240 * pitch, now + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.34 * vol, now + 0.02);
    g.gain.setValueAtTime(0.3 * vol, now + 0.34);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(g);
    g.connect(this.sfxGain);
    this.trackVoice('banana_slip', osc);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  /** 14. Pop猫 (resonant lip pop) */
  private synthPopCat(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(740 * pitch, now + 0.032);

    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.setValueAtTime(660 * pitch, now);
    bpf.Q.setValueAtTime(3.8, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.5 * vol, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);

    osc.connect(bpf);
    bpf.connect(g);
    g.connect(this.sfxGain);
    this.trackVoice('pop_cat', osc);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  /** 15. 曼波 / 哈基米南北绿豆 (catchy bouncy Hachimi/Mambo fanfare) */
  private synthMambo(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;
    const melody = [
      { f: 392.0, t: 0.0, d: 0.09 },  // G4
      { f: 440.0, t: 0.09, d: 0.09 }, // A4
      { f: 523.25, t: 0.18, d: 0.1 }, // C5
      { f: 587.33, t: 0.29, d: 0.09 },// D5
      { f: 659.25, t: 0.39, d: 0.12 },// E5
      { f: 783.99, t: 0.52, d: 0.24 },// G5!
    ];

    for (const n of melody) {
      const start = now + n.t;
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(n.f * pitch, start);

      const lpf = ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.setValueAtTime(2400 * pitch, start);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(0.22 * vol, start + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, start + n.d);

      osc.connect(lpf);
      lpf.connect(g);
      g.connect(this.sfxGain);
      this.trackVoice('mambo', osc);
      osc.start(start);
      osc.stop(start + n.d + 0.015);
    }

    // Playful octave bass bounce
    [0, 0.26, 0.52].forEach((offset, i) => {
      const start = now + offset;
      const bass = ctx.createOscillator();
      bass.type = 'triangle';
      bass.frequency.setValueAtTime((i === 1 ? 146.83 : 196.0) * pitch, start);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.0001, start);
      bg.gain.linearRampToValueAtTime(0.32 * vol, start + 0.01);
      bg.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);
      bass.connect(bg);
      bg.connect(this.sfxGain!);
      this.trackVoice('mambo', bass);
      bass.start(start);
      bass.stop(start + 0.22);
    });
  }

  /** 16. 王不见王锁定 (western standoff twang + low ominous drum) */
  private synthWangLock(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;

    // Western spaghetti twang
    const twang = ctx.createOscillator();
    twang.type = 'sawtooth';
    twang.frequency.setValueAtTime(146.83 * pitch, now);
    twang.frequency.exponentialRampToValueAtTime(138.59 * pitch, now + 0.14);
    twang.frequency.exponentialRampToValueAtTime(174.61 * pitch, now + 0.32);

    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.setValueAtTime(820 * pitch, now);
    bpf.Q.setValueAtTime(4.0, now);

    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.0001, now);
    tg.gain.linearRampToValueAtTime(0.32 * vol, now + 0.012);
    tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    twang.connect(bpf);
    bpf.connect(tg);
    tg.connect(this.sfxGain);
    this.trackVoice('wang_lock', twang);
    twang.start(now);
    twang.stop(now + 0.44);

    // Low standoff drum hit
    const drum = ctx.createOscillator();
    drum.type = 'sine';
    drum.frequency.setValueAtTime(92 * pitch, now);
    drum.frequency.exponentialRampToValueAtTime(44 * pitch, now + 0.22);
    const dg = ctx.createGain();
    dg.gain.setValueAtTime(0.0001, now);
    dg.gain.linearRampToValueAtTime(0.45 * vol, now + 0.006);
    dg.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    drum.connect(dg);
    dg.connect(this.sfxGain);
    this.trackVoice('wang_lock', drum);
    drum.start(now);
    drum.stop(now + 0.28);
  }

  /** 17. 猫猫自动吸附 (magnetic hum rising into crisp snap) */
  private synthAdhesionSnap(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;

    const hum = ctx.createOscillator();
    hum.type = 'sine';
    hum.frequency.setValueAtTime(145 * pitch, now);
    hum.frequency.exponentialRampToValueAtTime(430 * pitch, now + 0.11);
    const hg = ctx.createGain();
    hg.gain.setValueAtTime(0.0001, now);
    hg.gain.linearRampToValueAtTime(0.24 * vol, now + 0.04);
    hg.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    hum.connect(hg);
    hg.connect(this.sfxGain);
    this.trackVoice('adhesion_snap', hum);
    hum.start(now);
    hum.stop(now + 0.14);

    // Metallic snap at 0.10s
    const snapTime = now + 0.1;
    const snap = ctx.createOscillator();
    snap.type = 'triangle';
    snap.frequency.setValueAtTime(980 * pitch, snapTime);
    snap.frequency.exponentialRampToValueAtTime(320 * pitch, snapTime + 0.045);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, snapTime);
    sg.gain.linearRampToValueAtTime(0.36 * vol, snapTime + 0.003);
    sg.gain.exponentialRampToValueAtTime(0.0001, snapTime + 0.06);
    snap.connect(sg);
    sg.connect(this.sfxGain);
    this.trackVoice('adhesion_snap', snap);
    snap.start(snapTime);
    snap.stop(snapTime + 0.065);
  }

  /** 18. 黑神话定场铜锣 + 大鼓 (epic taiko drum + FM bronze gong) */
  private synthBossIntroGong(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;

    // Taiko war drum boom
    const taiko = ctx.createOscillator();
    taiko.type = 'sine';
    taiko.frequency.setValueAtTime(98 * pitch, now);
    taiko.frequency.exponentialRampToValueAtTime(36 * pitch, now + 0.45);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.0001, now);
    tg.gain.linearRampToValueAtTime(0.62 * vol, now + 0.01);
    tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    taiko.connect(tg);
    tg.connect(this.sfxGain);
    this.trackVoice('boss_intro_gong', taiko);
    taiko.start(now);
    taiko.stop(now + 0.58);

    // FM bronze gong shimmer
    const dur = 2.1;
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    carrier.type = 'sine';
    mod.type = 'sine';
    carrier.frequency.setValueAtTime(146.83 * pitch, now);
    mod.frequency.setValueAtTime(211.4 * pitch, now); // Inharmonic bronze ratio
    modGain.gain.setValueAtTime(260 * pitch, now);
    modGain.gain.exponentialRampToValueAtTime(18 * pitch, now + dur);

    const gongGain = ctx.createGain();
    gongGain.gain.setValueAtTime(0.0001, now);
    gongGain.gain.linearRampToValueAtTime(0.38 * vol, now + 0.025);
    gongGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(gongGain);
    gongGain.connect(this.sfxGain);
    this.trackVoice('boss_intro_gong', carrier);
    this.trackVoice('boss_intro_gong', mod);
    carrier.start(now);
    mod.start(now);
    carrier.stop(now + dur + 0.05);
    mod.stop(now + dur + 0.05);

    // Metallic overtone shimmer
    const overtones = [293.66, 441.5, 682.0];
    for (const f of overtones) {
      const ov = ctx.createOscillator();
      ov.type = 'triangle';
      ov.frequency.setValueAtTime(f * pitch, now);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.0001, now);
      og.gain.linearRampToValueAtTime(0.11 * vol, now + 0.03);
      og.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
      ov.connect(og);
      og.connect(this.sfxGain);
      this.trackVoice('boss_intro_gong', ov);
      ov.start(now);
      ov.stop(now + 1.55);
    }
  }

  /** 19. Boss二阶段暴走 (dramatic power swell + crash roar) */
  private synthBossPhase2(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;
    const freqs = [110, 164.81, 220, 261.63]; // A minor dramatic power swell
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * pitch * 0.75, now);
      osc.frequency.exponentialRampToValueAtTime(f * pitch, now + 0.35);

      const lpf = ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.setValueAtTime(400, now);
      lpf.frequency.exponentialRampToValueAtTime(2800, now + 0.45);
      lpf.frequency.exponentialRampToValueAtTime(600, now + 1.0);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.16 * vol, now + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.05);

      osc.connect(lpf);
      lpf.connect(g);
      g.connect(this.sfxGain);
      this.trackVoice('boss_phase2', osc);
      osc.start(now);
      osc.stop(now + 1.08);
    }

    // Impact noise roar
    const noise = this.createNoiseSource(ctx, true);
    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.setValueAtTime(600, now + 0.2);
    bpf.frequency.exponentialRampToValueAtTime(1800, now + 0.45);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now + 0.2);
    ng.gain.linearRampToValueAtTime(0.35 * vol, now + 0.35);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
    noise.connect(bpf);
    bpf.connect(ng);
    ng.connect(this.sfxGain);
    this.trackVoice('boss_phase2', noise);
    noise.start(now + 0.2);
    noise.stop(now + 1.0);
  }

  /** 20. 六根入手 (sacred ascending pentatonic guzheng chime cascade) */
  private synthRootUnlock(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;
    // D major pentatonic ascent: D5, E5, F#5, A5, B5, D6
    const notes = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66];
    notes.forEach((f, i) => {
      const t = now + i * 0.08;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * pitch, t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.24 * vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);

      osc.connect(g);
      g.connect(this.sfxGain!);
      this.trackVoice('root_unlock', osc);
      osc.start(t);
      osc.stop(t + 0.58);
    });
  }

  /** 21. 降伏胜利铜锣 (triumphant gong + heroic major chord fanfare) */
  private synthVictoryGong(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;
    this.synthBossIntroGong(ctx, now, vol * 0.85, pitch * 1.15);

    const chord = [293.66, 440.0, 587.33, 739.99]; // D major heroic chord
    chord.forEach((f, idx) => {
      const t = now + 0.12 + idx * 0.06;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * pitch, t);

      const lpf = ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.setValueAtTime(2200, t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.14 * vol, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.35);

      osc.connect(lpf);
      lpf.connect(g);
      g.connect(this.sfxGain!);
      this.trackVoice('victory_gong', osc);
      osc.start(t);
      osc.stop(t + 1.4);
    });
  }

  /** 22. 道心破碎丧钟 (somber low temple bell) */
  private synthDefeatBell(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;
    const partials = [
      { f: 196.0, a: 0.36, d: 1.8 },
      { f: 233.08, a: 0.2, d: 1.4 }, // somber minor third
      { f: 293.66, a: 0.18, d: 1.2 },
      { f: 392.0, a: 0.1, d: 0.9 },
    ];
    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.f * pitch, now);
      osc.frequency.exponentialRampToValueAtTime(p.f * pitch * 0.96, now + p.d);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(p.a * vol, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + p.d);

      osc.connect(g);
      g.connect(this.sfxGain);
      this.trackVoice('defeat_bell', osc);
      osc.start(now);
      osc.stop(now + p.d + 0.03);
    }
  }

  /** 23. 轻击命中 (snappy meaty slap) */
  private synthHitLight(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;
    const punch = ctx.createOscillator();
    punch.type = 'sine';
    punch.frequency.setValueAtTime(260 * pitch, now);
    punch.frequency.exponentialRampToValueAtTime(105 * pitch, now + 0.075);
    const pg = ctx.createGain();
    pg.gain.setValueAtTime(0.0001, now);
    pg.gain.linearRampToValueAtTime(0.36 * vol, now + 0.004);
    pg.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    punch.connect(pg);
    pg.connect(this.sfxGain);
    this.trackVoice('hit_light', punch);
    punch.start(now);
    punch.stop(now + 0.09);

    const crack = this.createNoiseSource(ctx, false);
    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.setValueAtTime(1900 * pitch, now);
    bpf.Q.setValueAtTime(1.5, now);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.0001, now);
    cg.gain.linearRampToValueAtTime(0.26 * vol, now + 0.003);
    cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    crack.connect(bpf);
    bpf.connect(cg);
    cg.connect(this.sfxGain);
    this.trackVoice('hit_light', crack);
    crack.start(now);
    crack.stop(now + 0.06);
  }

  /** 24. 重击命中 (crunchy heavy impact) */
  private synthHitHeavy(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(155 * pitch, now);
    sub.frequency.exponentialRampToValueAtTime(42 * pitch, now + 0.22);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.linearRampToValueAtTime(0.55 * vol, now + 0.005);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    sub.connect(sg);
    sg.connect(this.sfxGain);
    this.trackVoice('hit_heavy', sub);
    sub.start(now);
    sub.stop(now + 0.26);

    const crunch = this.createNoiseSource(ctx, true);
    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.setValueAtTime(1250 * pitch, now);
    bpf.frequency.exponentialRampToValueAtTime(340, now + 0.2);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.0001, now);
    cg.gain.linearRampToValueAtTime(0.42 * vol, now + 0.004);
    cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    crunch.connect(bpf);
    bpf.connect(cg);
    cg.connect(this.sfxGain);
    this.trackVoice('hit_heavy', crunch);
    crunch.start(now);
    crunch.stop(now + 0.24);
  }

  /** 25. 液体滑步 (silky swoosh + liquid blip) */
  private synthDodgeWhoosh(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;
    const dur = 0.22;
    const air = this.createNoiseSource(ctx, false);
    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.Q.setValueAtTime(2.6, now);
    bpf.frequency.setValueAtTime(360 * pitch, now);
    bpf.frequency.exponentialRampToValueAtTime(2200 * pitch, now + 0.08);
    bpf.frequency.exponentialRampToValueAtTime(520 * pitch, now + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.32 * vol, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    air.connect(bpf);
    bpf.connect(g);
    g.connect(this.sfxGain);
    this.trackVoice('dodge_whoosh', air);
    air.start(now);
    air.stop(now + dur + 0.02);

    // Liquid cat droplet blip
    const blip = ctx.createOscillator();
    blip.type = 'sine';
    blip.frequency.setValueAtTime(480 * pitch, now);
    blip.frequency.exponentialRampToValueAtTime(860 * pitch, now + 0.09);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.0001, now);
    bg.gain.linearRampToValueAtTime(0.16 * vol, now + 0.01);
    bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    blip.connect(bg);
    bg.connect(this.sfxGain);
    this.trackVoice('dodge_whoosh', blip);
    blip.start(now);
    blip.stop(now + 0.12);
  }

  /** 26. UI点击 (crisp bamboo / ink-seal click) */
  private synthUiClick(ctx: AudioContext, now: number, vol: number, pitch: number): void {
    if (!this.sfxGain) return;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(920 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(420 * pitch, now + 0.032);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.24 * vol, now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);

    osc.connect(g);
    g.connect(this.sfxGain);
    this.trackVoice('ui_click', osc);
    osc.start(now);
    osc.stop(now + 0.045);
  }
}

import { describe, expect, it, vi } from 'vitest';
import { AudioEngine, ALL_AUDIO_CUE_TYPES, BGM_TRACK_TYPES } from '@/audio';
import { EventBus } from '@/core/EventBus';

interface MockAudioStats {
  oscillatorsCreated: number;
  bufferSourcesCreated: number;
  filtersCreated: number;
  gainsCreated: number;
  waveShapersCreated: number;
  resumedCount: number;
  closedCount: number;
  stoppedSources: number;
  masterGainTargets: number[];
}

function createMockAudioContext(initialState: AudioContextState = 'running'): {
  ctx: AudioContext;
  stats: MockAudioStats;
} {
  const stats: MockAudioStats = {
    oscillatorsCreated: 0,
    bufferSourcesCreated: 0,
    filtersCreated: 0,
    gainsCreated: 0,
    waveShapersCreated: 0,
    resumedCount: 0,
    closedCount: 0,
    stoppedSources: 0,
    masterGainTargets: [],
  };

  const createParam = (trackTargets = false) => ({
    value: 1,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn((val: number) => {
      if (trackTargets) {
        stats.masterGainTargets.push(val);
      }
    }),
  });

  const ctx = {
    state: initialState,
    currentTime: 1.0,
    sampleRate: 44100,
    destination: { connect: vi.fn(), disconnect: vi.fn() },
    resume: vi.fn(async () => {
      stats.resumedCount++;
      ctx.state = 'running';
    }),
    close: vi.fn(async () => {
      stats.closedCount++;
      ctx.state = 'closed';
    }),
    createGain: vi.fn(() => {
      stats.gainsCreated++;
      const isMaster = stats.gainsCreated === 1;
      return {
        gain: createParam(isMaster),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
    }),
    createDynamicsCompressor: vi.fn(() => ({
      threshold: createParam(),
      knee: createParam(),
      ratio: createParam(),
      attack: createParam(),
      release: createParam(),
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createOscillator: vi.fn(() => {
      stats.oscillatorsCreated++;
      const osc = {
        type: 'sine' as OscillatorType,
        frequency: createParam(),
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(() => {
          stats.stoppedSources++;
        }),
        onended: null as (() => void) | null,
      };
      return osc;
    }),
    createBiquadFilter: vi.fn(() => {
      stats.filtersCreated++;
      return {
        type: 'lowpass' as BiquadFilterType,
        frequency: createParam(),
        Q: createParam(),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
    }),
    createWaveShaper: vi.fn(() => {
      stats.waveShapersCreated++;
      return {
        curve: null as Float32Array | null,
        oversample: 'none' as OverSampleType,
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
    }),
    createBuffer: vi.fn((_channels: number, length: number, sampleRate: number) => {
      const data = new Float32Array(length);
      return {
        length,
        sampleRate,
        getChannelData: () => data,
      };
    }),
    createBufferSource: vi.fn(() => {
      stats.bufferSourcesCreated++;
      return {
        buffer: null as AudioBuffer | null,
        loop: false,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(() => {
          stats.stoppedSources++;
        }),
        onended: null as (() => void) | null,
      };
    }),
  };

  return { ctx: ctx as unknown as AudioContext, stats };
}

describe('AudioEngine', () => {
  it('safely no-ops in headless/Node environments without AudioContext for every cue type', () => {
    const events = new EventBus();
    const engine = new AudioEngine({ createContext: () => null });
    engine.init(events);
    engine.unlock();

    expect(engine.isMuted()).toBe(false);

    for (const cueType of ALL_AUDIO_CUE_TYPES) {
      expect(() => events.emit('audio:play', { type: cueType, volume: 0.8, pitch: 1.1 })).not.toThrow();
    }

    expect(() => engine.setMuted(true)).not.toThrow();
    expect(engine.isMuted()).toBe(true);
    expect(() => events.emit('audio:stop', { allBgm: true })).not.toThrow();
    expect(() => engine.dispose()).not.toThrow();
  });

  it('synthesizes every AudioCueType cleanly with Web Audio API and wires EventBus', () => {
    const events = new EventBus();
    const { ctx, stats } = createMockAudioContext('running');
    const engine = new AudioEngine({ createContext: () => ctx });
    engine.init(events);
    engine.unlock();

    for (const cueType of ALL_AUDIO_CUE_TYPES) {
      expect(() =>
        events.emit('audio:play', {
          type: cueType,
          volume: 0.9,
          pitch: cueType === 'happy_jump' ? 0.65 : 1.0,
        }),
      ).not.toThrow();
    }

    expect(stats.oscillatorsCreated).toBeGreaterThan(30);
    expect(stats.bufferSourcesCreated).toBeGreaterThan(5);
    expect(stats.filtersCreated).toBeGreaterThan(15);
    expect(stats.waveShapersCreated).toBeGreaterThanOrEqual(2); // twin blasts of truck_horn

    engine.dispose();
    expect(stats.closedCount).toBe(1);
  });

  it('handles mute toggle cleanly and suppresses SFX while muted', () => {
    const events = new EventBus();
    const { ctx, stats } = createMockAudioContext('running');
    const engine = new AudioEngine({ createContext: () => ctx });
    engine.init(events);
    engine.unlock();

    engine.play({ type: 'ui_click' });
    const afterFirstClick = stats.oscillatorsCreated;
    expect(afterFirstClick).toBeGreaterThan(0);

    engine.setMuted(true);
    expect(engine.isMuted()).toBe(true);
    expect(stats.masterGainTargets).toContain(0);

    engine.play({ type: 'laowu_howl' });
    expect(stats.oscillatorsCreated).toBe(afterFirstClick);

    engine.setMuted(false);
    expect(engine.isMuted()).toBe(false);
    engine.play({ type: 'laowu_howl' });
    expect(stats.oscillatorsCreated).toBeGreaterThan(afterFirstClick);

    engine.dispose();
  });

  it('unlocks suspended AudioContext and starts queued BGM seamlessly', async () => {
    const events = new EventBus();
    const { ctx, stats } = createMockAudioContext('suspended');
    const engine = new AudioEngine({ createContext: () => ctx });
    engine.init(events);

    // Queue BGM before user gesture unlocks audio
    events.emit('audio:play', { type: 'bgm_title', loop: true });
    expect(engine.getCurrentBgm()).toBe('bgm_title');

    engine.unlock();
    // Wait a microtask for ctx.resume() promise to resolve
    await Promise.resolve();
    await Promise.resolve();

    expect(stats.resumedCount).toBe(1);
    expect(engine.getCurrentBgm()).toBe('bgm_title');

    // Switch through all BGM tracks and stop cleanly
    for (const track of BGM_TRACK_TYPES) {
      events.emit('audio:play', { type: track, volume: 0.5 });
      expect(engine.getCurrentBgm()).toBe(track);
    }

    events.emit('audio:stop', { allBgm: true });
    expect(engine.getCurrentBgm()).toBeNull();

    engine.dispose();
  });

  it('unsubscribes from EventBus on dispose()', () => {
    const events = new EventBus();
    const { ctx, stats } = createMockAudioContext('running');
    const engine = new AudioEngine({ createContext: () => ctx });
    engine.init(events);
    engine.unlock();

    expect(events.listenerCount('audio:play')).toBe(1);
    expect(events.listenerCount('audio:stop')).toBe(1);

    engine.dispose();
    expect(events.listenerCount('audio:play')).toBe(0);
    expect(events.listenerCount('audio:stop')).toBe(0);

    const oscBefore = stats.oscillatorsCreated;
    events.emit('audio:play', { type: 'truck_horn' });
    expect(stats.oscillatorsCreated).toBe(oscBefore);
  });
});

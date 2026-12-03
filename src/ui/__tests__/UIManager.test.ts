import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '@/core/EventBus';
import type {
  AudioCueType,
  BossId,
  BossState,
  GamePhase,
  IGameContext,
  PlayerState,
  RootId,
} from '@/types/game';
import {
  DEFAULT_DANMAKU_LANE_COUNT,
  DEFAULT_DANMAKU_MAX_CONCURRENT,
  DanmakuSystem,
  computeDanmakuLaneTopPercent,
} from '@/ui/DanmakuSystem';
import {
  deriveBossStatusChips,
  derivePlayerStatusChips,
  formatCombatEventLog,
} from '@/ui/HudView';
import {
  BOSS_ORDER,
  FALLBACK_BOSS_CATALOG,
  MEME_ENCYCLOPEDIA_ENTRIES,
  ROOT_METADATA,
  filterEncyclopediaEntries,
} from '@/ui/MemeEncyclopedia';
import { OpeningCutscene, STORY_SCENES } from '@/ui/OpeningCutscene';
import { UIManager, getDefeatStampText, getNextBossId } from '@/ui/UIManager';

/** Minimal DOM-like fake element so UIManager can mount & run in Vitest's Node env without jsdom */
class FakeElement {
  readonly tagName: string;
  className = '';
  textContent = '';
  value = '';
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  children: FakeElement[] = [];
  parentElement: FakeElement | null = null;
  private attrs = new Map<string, string>();
  private listeners = new Map<string, Array<(e: unknown) => void>>();
  private _innerHTML = '';

  readonly classList = {
    add: (...names: string[]) => {
      const set = new Set(this.className.split(/\s+/).filter(Boolean));
      names.forEach((n) => set.add(n));
      this.className = Array.from(set).join(' ');
    },
    remove: (...names: string[]) => {
      const set = new Set(this.className.split(/\s+/).filter(Boolean));
      names.forEach((n) => set.delete(n));
      this.className = Array.from(set).join(' ');
    },
    toggle: (name: string, force?: boolean) => {
      const has = this.classList.contains(name);
      const next = force ?? !has;
      if (next) this.classList.add(name);
      else this.classList.remove(name);
      return next;
    },
    contains: (name: string) => this.className.split(/\s+/).includes(name),
  };

  constructor(tagName: string) {
    this.tagName = tagName.toUpperCase();
  }

  get innerHTML(): string {
    return this._innerHTML;
  }

  set innerHTML(val: string) {
    this._innerHTML = val;
  }

  setAttribute(name: string, val: string): void {
    this.attrs.set(name, val);
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }

  appendChild(child: FakeElement): FakeElement {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  removeChild(child: FakeElement): FakeElement {
    this.children = this.children.filter((c) => c !== child);
    child.parentElement = null;
    return child;
  }

  addEventListener(type: string, fn: (e: unknown) => void): void {
    const arr = this.listeners.get(type) ?? [];
    arr.push(fn);
    this.listeners.set(type, arr);
  }

  dispatch(type: string, event: unknown = {}): void {
    for (const fn of this.listeners.get(type) ?? []) {
      fn(event);
    }
  }

  querySelector(_selector: string): FakeElement | null {
    return null;
  }

  querySelectorAll(_selector: string): FakeElement[] {
    return [];
  }
}

function withFakeDocument<T>(fn: () => T): T {
  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement: (tag: string) => new FakeElement(tag),
  };
  try {
    return fn();
  } finally {
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  }
}

function makeMockPlayerState(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    position: { x: 0, y: 0, z: 5 },
    velocity: { x: 0, y: 0, z: 0 },
    facingAngle: Math.PI,
    radius: 0.75,
    hp: 85,
    maxHp: 100,
    haqi: 60,
    maxHaqi: 100,
    stamina: 80,
    maxStamina: 100,
    gumCharges: 3,
    maxGumCharges: 4,
    action: 'idle',
    actionTimer: 0,
    comboStep: 0,
    invincibleTimer: 0,
    isUnderCover: false,
    isInBox: false,
    boxCooldown: 0,
    haqiCooldown: 0,
    scale: 1,
    poise: 100,
    maxPoise: 100,
    activeEffects: [],
    collectedRoots: [],
    adhesionStrength: 0.42,
    truckPullStrength: 0,
    ...overrides,
  };
}

function makeMockBossState(overrides: Partial<BossState> = {}): BossState {
  return {
    id: 'lao_wu',
    name: '棘背道祖·老吴',
    title: '第三回 幽闭纱窗观',
    hp: 500,
    maxHp: 780,
    phase: 1,
    position: { x: 0, y: 0, z: -5 },
    velocity: { x: 0, y: 0, z: 0 },
    facingAngle: 0,
    radius: 1.15,
    scale: 1.2,
    currentAttack: 'idle',
    attackTimer: 0,
    isEnraged: false,
    isInvincible: false,
    isUnderCover: false,
    stagger: 35,
    maxStagger: 100,
    activeEffects: [],
    alive: true,
    ...overrides,
  };
}

function makeMockContext(initialPhase: GamePhase = 'title') {
  const events = new EventBus();
  let phase: GamePhase = initialPhase;
  let activeBossId: BossId = 'happy_cat';
  const collectedRoots: RootId[] = [];
  let playerState = makeMockPlayerState();
  let bossState: BossState | null = makeMockBossState();
  const triggerVirtualAction = vi.fn();

  const ctx = {
    events,
    input: {
      attach: vi.fn(),
      detach: vi.fn(),
      getSnapshot: vi.fn(),
      endFrame: vi.fn(),
      setVirtualAxis: vi.fn(),
      triggerVirtualAction,
      setEnabled: vi.fn(),
    },
    cameraController: {
      isLockedOn: true,
      currentRollRad: 0.14,
      currentRollDeg: 8.2,
      setCombatLock: vi.fn(),
      triggerShake: vi.fn(),
      triggerHitZoom: vi.fn(),
      triggerTruckWhipPan: vi.fn(),
      startBossIntro: vi.fn(),
      update: vi.fn(),
    },
    getPhase: () => phase,
    setPhase: (next: GamePhase, bossId?: BossId) => {
      const prev = phase;
      phase = next;
      if (bossId) activeBossId = bossId;
      events.emit('phase:change', { from: prev, to: next, bossId: activeBossId });
    },
    getActiveTrucks: () => [],
    setActiveTrucks: vi.fn(),
    getActiveArena: () => FALLBACK_BOSS_CATALOG[0].arena,
    getPlayerState: () => playerState,
    getBossState: () => bossState,
    getCollectedRoots: () => [...collectedRoots],
    grantRoot: (rootId: RootId, bossId: BossId) => {
      if (!collectedRoots.includes(rootId)) {
        collectedRoots.push(rootId);
        events.emit('root:collected', {
          rootId,
          bossId,
          totalCollected: collectedRoots.length,
        });
      }
    },
    triggerHitstop: vi.fn(),
    getBossRegistry: () => ({
      listConfigs: () => [...FALLBACK_BOSS_CATALOG],
      getConfig: (id: BossId) => FALLBACK_BOSS_CATALOG.find((c) => c.id === id),
      createBoss: vi.fn(),
    }),
  } as unknown as IGameContext;

  return {
    ctx,
    events,
    triggerVirtualAction,
    setPlayerState: (next: PlayerState) => {
      playerState = next;
    },
    setBossState: (next: BossState | null) => {
      bossState = next;
    },
  };
}

describe('DanmakuSystem', () => {
  it('allocates distinct lanes to avoid overlap and enforces maxConcurrent cap', () => {
    let clock = 1000;
    const danmaku = new DanmakuSystem({
      laneCount: 5,
      maxConcurrent: 4,
      laneCooldownMs: 1200,
      now: () => clock,
    });
    const events = new EventBus();
    danmaku.init(null, events);

    const r1 = danmaku.push({ text: '老吴撼地掌！' });
    const r2 = danmaku.push({ text: '王不见王歪斜锁定！' });
    const r3 = danmaku.push({ text: '幽闭牛逼症发作！' });

    expect(r1).not.toBeNull();
    expect(r2).not.toBeNull();
    expect(r3).not.toBeNull();
    const lanes = new Set([r1!.lane, r2!.lane, r3!.lane]);
    expect(lanes.size).toBe(3);

    // Push 2 more to verify cap=4 evicts oldest
    danmaku.push({ text: '第4条弹幕' });
    danmaku.push({ text: '第5条弹幕' });
    expect(danmaku.getActiveRecords().length).toBe(4);
    expect(danmaku.getActiveRecords().some((r) => r.text === '老吴撼地掌！')).toBe(false);

    // Advance clock past expiry
    clock += 10_000;
    expect(danmaku.getActiveRecords().length).toBe(0);

    danmaku.dispose();
  });

  it('responds to danmaku:push and combat:event and respects enable/disable toggle', () => {
    let clock = 5000;
    const events = new EventBus();
    const danmaku = new DanmakuSystem({ now: () => clock });
    danmaku.init(null, events);

    events.emit('danmaku:push', { text: '哈神话·老悟牛逼！', color: '#ffe08a', emphasis: true });
    expect(danmaku.getActiveRecords().length).toBe(1);

    events.emit('combat:event', { kind: 'truck_warning', timestamp: clock });
    expect(danmaku.getActiveRecords().length).toBe(2);

    // Toggle off clears queue and ignores subsequent pushes
    expect(danmaku.toggle()).toBe(false);
    expect(danmaku.getActiveRecords().length).toBe(0);
    events.emit('danmaku:push', { text: '关闭时不应显示' });
    expect(danmaku.getActiveRecords().length).toBe(0);

    // Toggle back on
    expect(danmaku.toggle()).toBe(true);
    clock += 5000;
    events.emit('combat:event', { kind: 'claustro_block', timestamp: clock });
    expect(danmaku.getActiveRecords().length).toBe(1);

    danmaku.dispose();
  });

  it('confines default danmaku lanes to upper 12%-32% band with max 7 simultaneous items', () => {
    expect(DEFAULT_DANMAKU_LANE_COUNT).toBeLessThanOrEqual(5);
    expect(DEFAULT_DANMAKU_MAX_CONCURRENT).toBe(7);

    for (let lane = 0; lane < DEFAULT_DANMAKU_LANE_COUNT; lane++) {
      const top = computeDanmakuLaneTopPercent(lane, DEFAULT_DANMAKU_LANE_COUNT);
      expect(top).toBeGreaterThanOrEqual(12);
      expect(top).toBeLessThanOrEqual(32);
    }

    const danmaku = new DanmakuSystem({ now: () => 10_000 });
    const events = new EventBus();
    danmaku.init(null, events);
    for (let i = 0; i < 12; i++) {
      danmaku.push({ text: `弹幕 #${i}` });
    }
    expect(danmaku.getActiveRecords().length).toBe(7);
    danmaku.dispose();
  });
});

describe('OpeningCutscene', () => {
  it('defines all 6 story scenes culminating in 《哈神话·老悟》 and auto-advances to completion', () => {
    expect(STORY_SCENES.length).toBe(6);
    expect(STORY_SCENES[5].title).toContain('哈神话·老悟');

    const events = new EventBus();
    const playedAudio: AudioCueType[] = [];
    events.on('audio:play', (cue) => playedAudio.push(cue.type));

    const onComplete = vi.fn();
    const cutscene = new OpeningCutscene({ events, onComplete });
    cutscene.start();

    expect(cutscene.isActive()).toBe(true);
    expect(cutscene.getCurrentSceneIndex()).toBe(0);

    // Step through typewriter in scene 1
    cutscene.update(0.2);
    const subEarly = cutscene.getVisibleSubtitle();
    cutscene.update(0.2);
    cutscene.update(0.2);
    const subLater = cutscene.getVisibleSubtitle();
    expect(subLater.length).toBeGreaterThanOrEqual(subEarly.length);

    // Auto-advance through all 6 scenes in 0.2s ticks
    for (let i = 0; i < 200 && !cutscene.isFinished(); i++) {
      cutscene.update(0.2);
    }

    expect(cutscene.isFinished()).toBe(true);
    expect(cutscene.isActive()).toBe(false);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(playedAudio).toContain('boss_intro_gong');
    expect(playedAudio).toContain('haqi_hiss');
    expect(playedAudio).toContain('truck_horn');
    expect(playedAudio).toContain('chew_gum');
    expect(playedAudio).toContain('mambo');

    cutscene.dispose();
  });

  it('supports manual nextScene() and immediate skip()', () => {
    const onComplete = vi.fn();
    const cutscene = new OpeningCutscene({ onComplete });
    cutscene.start();

    expect(cutscene.getCurrentSceneIndex()).toBe(0);
    cutscene.nextScene();
    expect(cutscene.getCurrentSceneIndex()).toBe(1);
    cutscene.nextScene();
    expect(cutscene.getCurrentSceneIndex()).toBe(2);

    cutscene.skip();
    expect(cutscene.isFinished()).toBe(true);
    expect(onComplete).toHaveBeenCalledTimes(1);

    cutscene.dispose();
  });
});

describe('MemeEncyclopedia & Catalog Metadata', () => {
  it('contains 20+ meme entries across all 4 categories and supports keyword/category search', () => {
    expect(MEME_ENCYCLOPEDIA_ENTRIES.length).toBeGreaterThanOrEqual(20);

    const categories = new Set(MEME_ENCYCLOPEDIA_ENTRIES.map((e) => e.category));
    expect(categories).toEqual(new Set(['laowu', 'hachimi', 'maodie', 'global']));

    const truckMatches = filterEncyclopediaEntries('大卡车');
    expect(truckMatches.length).toBeGreaterThan(0);
    expect(truckMatches.some((e) => e.id === 'truck_auto_adhesion')).toBe(true);

    const oiiaGlobal = filterEncyclopediaEntries('OIIA', 'global');
    expect(oiiaGlobal.length).toBe(1);
    expect(oiiaGlobal[0].id).toBe('oiia_cat');

    const mismatch = filterEncyclopediaEntries('OIIA', 'laowu');
    expect(mismatch.length).toBe(0);
  });

  it('aligns all 6 Roots and 6 fallback Bosses with canonical BossId/RootId contracts', () => {
    expect(ROOT_METADATA.length).toBe(6);
    expect(FALLBACK_BOSS_CATALOG.length).toBe(6);
    expect(FALLBACK_BOSS_CATALOG.map((b) => b.id)).toEqual([...BOSS_ORDER]);

    const rootIds = new Set(ROOT_METADATA.map((r) => r.id));
    for (const boss of FALLBACK_BOSS_CATALOG) {
      expect(rootIds.has(boss.rootReward)).toBe(true);
    }
  });
});

describe('HudView Helpers & UIManager Phase Orchestration', () => {
  it('derives boss & player meme status chips accurately', () => {
    const boss = makeMockBossState({
      id: 'happy_cat',
      scale: 2.2,
      isUnderCover: true,
      isEnraged: true,
      activeEffects: [
        { effect: 'chewing_gum', duration: 4, remaining: 2, intensity: 1 },
        { effect: 'banana_slip', duration: 2, remaining: 1, intensity: 1 },
      ],
    });
    const bossChips = deriveBossStatusChips(boss);
    expect(bossChips.some((c) => c.label.includes('幽闭牛逼症'))).toBe(true);
    expect(bossChips.some((c) => c.label.includes('嚼口香糖回血'))).toBe(true);
    expect(bossChips.some((c) => c.label.includes('Happy巨化'))).toBe(true);
    expect(bossChips.some((c) => c.label.includes('香蕉皮打滑'))).toBe(true);

    const player = makeMockPlayerState({
      isInBox: true,
      activeEffects: [{ effect: 'parkour_3am', duration: 2.5, remaining: 1.5, intensity: 1 }],
    });
    const playerChips = derivePlayerStatusChips(player);
    expect(playerChips.some((c) => c.label.includes('幽闭牛逼症'))).toBe(true);
    expect(playerChips.some((c) => c.label.includes('凌晨三点跑酷'))).toBe(true);

    expect(formatCombatEventLog({ kind: 'truck_hit', timestamp: 1 })?.level).toBe('ERR');
    expect(getDefeatStampText(false)).toBe('道心破碎');
    expect(getDefeatStampText(true)).toBe('我以为是减速带');
    expect(getNextBossId('happy_cat')).toBe('fresh_bro');
    expect(getNextBossId('maodie_truck')).toBeNull();
  });

  it('orchestrates all game phases, pause modal, mute toggle, and truck defeat detection cleanly', () => {
    withFakeDocument(() => {
      const { ctx, events } = makeMockContext('title');
      const root = new FakeElement('div') as unknown as HTMLElement;
      const danmakuLayer = new FakeElement('div') as unknown as HTMLElement;

      const ui = new UIManager();
      ui.init(root, danmakuLayer, ctx);

      expect(ui.getCurrentPhase()).toBe('title');

      // Transition to intro & skip -> automatically moves to hub!
      ctx.setPhase('intro');
      expect(ui.getCurrentPhase()).toBe('intro');
      expect(ui.getCutscene()?.isActive()).toBe(true);
      ui.getCutscene()?.skip();
      expect(ui.getCurrentPhase()).toBe('hub');

      // Boss intro -> Combat
      ctx.setPhase('boss_intro', 'maodie_truck');
      expect(ui.getCurrentPhase()).toBe('boss_intro');
      ctx.setPhase('combat', 'maodie_truck');
      expect(ui.getCurrentPhase()).toBe('combat');

      // Update loop runs safely during combat
      ui.update(0.016);

      // Pause toggle via event bus
      events.emit('ui:pause', { paused: true });
      expect(ui.isPaused()).toBe(true);
      events.emit('ui:pause', { paused: false });
      expect(ui.isPaused()).toBe(false);

      // Truck hit marks defeat as killed by truck ("我以为是减速带")
      events.emit('combat:event', { kind: 'truck_hit', timestamp: Date.now() });
      ctx.setPhase('defeat', 'maodie_truck');
      expect(ui.getCurrentPhase()).toBe('defeat');
      expect(ui.isLastDefeatByTruck()).toBe(true);

      // Victory & Ending transitions
      ctx.grantRoot('mind_truck', 'maodie_truck');
      ctx.setPhase('victory', 'maodie_truck');
      expect(ui.getCurrentPhase()).toBe('victory');
      ctx.setPhase('ending', 'maodie_truck');
      expect(ui.getCurrentPhase()).toBe('ending');

      // Mute & Danmaku toggles
      expect(ui.toggleMute()).toBe(true);
      expect(ui.isMuted()).toBe(true);
      expect(ui.toggleDanmaku()).toBe(false);
      expect(ui.getDanmakuSystem().isEnabled()).toBe(false);

      ui.dispose();
    });
  });

  it('clears stale danmaku and resets HUD system log when switching bosses or phases', () => {
    withFakeDocument(() => {
      const { ctx, events } = makeMockContext('combat');
      const root = new FakeElement('div') as unknown as HTMLElement;
      const danmakuLayer = new FakeElement('div') as unknown as HTMLElement;

      const ui = new UIManager();
      ui.init(root, danmakuLayer, ctx);

      // Simulate Boss 5 (OIIA) emitting danmaku & custom log
      ctx.setPhase('combat', 'oiia_cat');
      events.emit('danmaku:push', { text: 'O-I-I-A-O-I-I-A!!' });
      ui.getHudView()?.pushLog({ level: 'WARN', message: 'Happy 1.35x 残留日志' });
      expect(ui.getDanmakuSystem().getActiveRecords().some((r) => r.text.includes('O-I-I-A'))).toBe(true);
      expect(ui.getHudView()?.getLogs().some((l) => l.message.includes('Happy 1.35x'))).toBe(true);

      // Switching directly to Boss 6 combat clears Boss 5 danmaku and resets HUD log!
      ctx.setPhase('combat', 'maodie_truck');
      expect(ui.getDanmakuSystem().getActiveRecords().length).toBe(0);
      expect(ui.getHudView()?.getLogs().some((l) => l.message.includes('Happy 1.35x'))).toBe(false);
      expect(ui.getHudView()?.getLogs().some((l) => l.message.includes('圆头耄耋'))).toBe(true);

      // Returning to hub also clears any lingering danmaku
      events.emit('danmaku:push', { text: '百吨王来了！' });
      expect(ui.getDanmakuSystem().getActiveRecords().length).toBe(1);
      ctx.setPhase('hub');
      expect(ui.getDanmakuSystem().getActiveRecords().length).toBe(0);

      ui.dispose();
    });
  });
});

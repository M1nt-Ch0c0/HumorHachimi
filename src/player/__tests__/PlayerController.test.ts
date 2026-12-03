import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraController } from '@/core/CameraController';
import { CombatPhysics } from '@/core/CombatPhysics';
import { DEFAULT_ARENA } from '@/core/DefaultStubs';
import { EventBus } from '@/core/EventBus';
import { PlayerController } from '@/player/PlayerController';
import { computeRootBonuses, ROOT_CONFIGS } from '@/player/SixRoots';
import type {
  ArenaConfig,
  AudioCue,
  BossState,
  CombatEvent,
  DamagePacket,
  GamePhase,
  IGameContext,
  IInputManager,
  InputSnapshot,
  RootId,
  TruckHazardState,
  VfxCue,
} from '@/types/game';

function createEmptySnapshot(): InputSnapshot {
  return {
    moveX: 0,
    moveZ: 0,
    dodgePressed: false,
    lightAttackPressed: false,
    heavyAttackPressed: false,
    haqiPressed: false,
    gumPressed: false,
    ultPressed: false,
    finisherPressed: false,
    menuPressed: false,
    confirmPressed: false,
    lightAttackHeld: false,
    heavyAttackHeld: false,
  };
}

class MockInputManager implements IInputManager {
  snapshot: InputSnapshot = createEmptySnapshot();
  attach(): void {}
  detach(): void {}
  getSnapshot(): InputSnapshot {
    return { ...this.snapshot };
  }
  endFrame(): void {
    this.snapshot = createEmptySnapshot();
  }
  setVirtualAxis(x: number, z: number): void {
    this.snapshot.moveX = x;
    this.snapshot.moveZ = z;
  }
  triggerVirtualAction(): void {}
  setEnabled(): void {}
}

interface TestHarness {
  player: PlayerController;
  input: MockInputManager;
  events: EventBus;
  boss: BossState;
  roots: RootId[];
  trucks: TruckHazardState[];
  arena: ArenaConfig;
  damages: DamagePacket[];
  combatEvents: CombatEvent[];
  audioCues: AudioCue[];
  vfxCues: VfxCue[];
  step(seconds: number, dt?: number): void;
}

function createHarness(initialRoots: RootId[] = []): TestHarness {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.1, 100);
  const events = new EventBus();
  const input = new MockInputManager();
  const physics = new CombatPhysics();
  const cameraController = new CameraController(camera);

  let phase: GamePhase = 'combat';
  let trucks: TruckHazardState[] = [];
  const roots: RootId[] = [...initialRoots];
  const arena: ArenaConfig = { ...DEFAULT_ARENA };

  const boss: BossState = {
    id: 'lao_wu',
    name: '棘背道祖·老吴',
    title: '第三回 老吴家浴室客厅',
    hp: 800,
    maxHp: 800,
    phase: 1,
    position: { x: 0, y: 0, z: 3.2 },
    velocity: { x: 0, y: 0, z: 0 },
    facingAngle: 0,
    radius: 1.1,
    scale: 1.2,
    currentAttack: 'idle',
    attackTimer: 0,
    isEnraged: false,
    isInvincible: false,
    isUnderCover: false,
    stagger: 0,
    maxStagger: 100,
    activeEffects: [],
    alive: true,
  };

  const damages: DamagePacket[] = [];
  const combatEvents: CombatEvent[] = [];
  const audioCues: AudioCue[] = [];
  const vfxCues: VfxCue[] = [];

  events.on('combat:damage', (p) => damages.push(p));
  events.on('combat:event', (e) => combatEvents.push(e));
  events.on('audio:play', (a) => audioCues.push(a));
  events.on('vfx:spawn', (v) => vfxCues.push(v));

  const player = new PlayerController();

  const ctx: IGameContext = {
    scene,
    camera,
    renderer: {} as THREE.WebGLRenderer,
    events,
    input,
    physics,
    cameraController,
    getPhase: () => phase,
    setPhase: (next) => {
      phase = next;
    },
    getActiveTrucks: () => trucks,
    setActiveTrucks: (t) => {
      trucks = t;
    },
    getActiveArena: () => arena,
    getPlayerState: () => player.getState(),
    getBossState: () => boss,
    getCollectedRoots: () => [...roots],
    grantRoot: (rootId) => {
      if (!roots.includes(rootId)) roots.push(rootId);
    },
    triggerHitstop: (s) => physics.triggerHitstop(s),
  };

  player.init(ctx);
  player.resetForArena({ x: 0, y: 0, z: 6 });

  const step = (seconds: number, dt = 0.02): void => {
    let remaining = seconds;
    while (remaining > 1e-6) {
      const slice = Math.min(dt, remaining);
      player.update(slice, boss);
      input.endFrame();
      remaining -= slice;
    }
  };

  return {
    player,
    input,
    events,
    boss,
    roots,
    trucks,
    arena,
    damages,
    combatEvents,
    audioCues,
    vfxCues,
    step,
  };
}

describe('SixRoots configuration & bonus calculations', () => {
  it('defines all 6 meme roots aligned with MEME_DESIGN.md', () => {
    expect(ROOT_CONFIGS).toHaveLength(6);
    expect(ROOT_CONFIGS.map((r) => r.id)).toEqual([
      'eye_happy',
      'nose_fresh',
      'ear_laowu',
      'tongue_banana',
      'body_oiia',
      'mind_truck',
    ]);
  });

  it('computes combined root passive multipliers accurately', () => {
    const bonuses = computeRootBonuses(
      ['eye_happy', 'nose_fresh', 'ear_laowu', 'tongue_banana', 'body_oiia', 'mind_truck'],
      { comboCount: 6, coverEmpowered: true, freshRageActive: true },
    );

    expect(bonuses.scaleMultiplier).toBeCloseTo(1.25, 4);
    expect(bonuses.lightRangeMultiplier).toBe(1.25);
    expect(bonuses.happyFinisherBonusDamage).toBe(12);
    expect(bonuses.gumHealFraction).toBeCloseTo(0.48, 4);
    expect(bonuses.gumDurationMultiplier).toBeLessThan(0.8);
    expect(bonuses.attackSpeedMultiplier).toBe(1.25);
    expect(bonuses.heavyDoubleShockwave).toBe(true);
    expect(bonuses.coverDamageMultiplier).toBe(2.0);
    expect(bonuses.dropsBananaPeelOnDodge).toBe(true);
    expect(bonuses.haqiOiiaShieldSeconds).toBe(0.8);
    expect(bonuses.immuneToTruckMagnet).toBe(true);
    expect(bonuses.canUseFinisherAnywhere).toBe(true);
  });
});

describe('PlayerController — Core Move Kit', () => {
  it('executes 4-hit 空气猫拳 combo, builds Haqi, and deals escalating damage', () => {
    const h = createHarness();
    const initialHaqi = h.player.getState().haqi;

    for (let i = 0; i < 4; i++) {
      h.input.snapshot.lightAttackPressed = true;
      h.step(0.22);
    }

    const bossHits = h.damages.filter((d) => d.target === 'boss');
    expect(bossHits).toHaveLength(4);
    expect(bossHits.map((d) => d.amount)).toEqual([10, 10, 12, 18]);
    expect(bossHits[3].isHeavy).toBe(true);
    expect(h.player.getState().haqi).toBe(initialHaqi + 32);
    expect(h.audioCues.some((a) => a.type === 'air_paw')).toBe(true);
    expect(h.vfxCues.some((v) => v.type === 'slash_arc')).toBe(true);
  });

  it('performs 老吴撼地掌 heavy slam with laowu_howl, ground_slam, and heavy damage', () => {
    const h = createHarness();
    h.input.snapshot.heavyAttackPressed = true;
    h.step(0.05);

    const heavyHit = h.damages.find((d) => d.attackName === '老吴撼地掌');
    expect(heavyHit).toBeDefined();
    expect(heavyHit?.amount).toBe(34);
    expect(heavyHit?.isHeavy).toBe(true);
    expect(h.audioCues.some((a) => a.type === 'laowu_howl')).toBe(true);
    expect(h.audioCues.some((a) => a.type === 'laowu_slam')).toBe(true);
    expect(h.vfxCues.some((v) => v.type === 'ground_slam')).toBe(true);
  });

  it('performs 液体滑步 with i-frames and triggers 凌晨三点跑酷 on perfect dodge', () => {
    const h = createHarness();
    h.boss.currentAttack = 'laowu_slam';
    h.boss.attackTimer = 0.25;

    h.input.snapshot.dodgePressed = true;
    h.input.snapshot.moveX = 1;
    h.step(0.04);

    // Must be invincible during dodge
    const damaged = h.player.applyDamage({
      source: 'boss',
      target: 'player',
      amount: 30,
      knockback: 5,
      direction: { x: 0, y: 0, z: 1 },
      attackName: 'boss_swipe',
    });
    expect(damaged).toBe(false);
    expect(h.player.getState().hp).toBe(100);
    expect(h.combatEvents.some((e) => e.kind === 'perfect_dodge')).toBe(true);
    expect(h.player.getState().activeEffects.some((e) => e.effect === 'parkour_3am')).toBe(true);
    // Auto-adhesion suppressed during liquid dodge immunity window
    expect(h.player.getState().adhesionStrength).toBe(0);
  });

  it('heals 38% HP via 嚼口香糖回血 (E) across 3 chew ticks and emits heal_gum', () => {
    const h = createHarness();
    h.player.applyDamage({
      source: 'boss',
      target: 'player',
      amount: 60,
      knockback: 0,
      direction: { x: 0, y: 0, z: 1 },
      attackName: 'test_hit',
    });
    expect(h.player.getState().hp).toBe(40);
    // Wait for brief 0.22s hitstun to finish before chewing gum
    h.step(0.25);

    const chargesBefore = h.player.getState().gumCharges;
    h.input.snapshot.gumPressed = true;
    h.step(1.2);

    expect(h.player.getState().gumCharges).toBe(chargesBefore - 1);
    expect(h.player.getState().hp).toBeCloseTo(78, 1);
    expect(h.audioCues.some((a) => a.type === 'chew_gum')).toBe(true);
    expect(h.vfxCues.some((v) => v.type === 'gum_bubble')).toBe(true);
    expect(h.combatEvents.some((e) => e.kind === 'heal_gum')).toBe(true);
  });

  it('deploys 幽闭纸箱 (R): parries incoming hit for massive stagger & +40 Haqi, or says Huh? if unhit', () => {
    // Case A: Parry incoming hit
    const hParry = createHarness();
    const haqiStart = hParry.player.getState().haqi;
    hParry.input.snapshot.ultPressed = true;
    hParry.step(0.04);

    expect(hParry.player.getState().isInBox).toBe(true);
    const hitApplied = hParry.player.applyDamage({
      source: 'boss',
      target: 'player',
      amount: 40,
      knockback: 6,
      direction: { x: 0, y: 0, z: 1 },
      attackName: 'boss_slam',
    });
    expect(hitApplied).toBe(false);
    expect(hParry.player.getState().hp).toBe(100);
    expect(hParry.player.getState().haqi).toBe(haqiStart + 40);
    expect(hParry.combatEvents.some((e) => e.kind === 'claustro_block')).toBe(true);
    expect(hParry.damages.some((d) => d.attackName === '幽闭纸箱·无敌弹反')).toBe(true);

    // Case B: No hit during box -> emits "Huh?" floating text upon expiry
    const hMiss = createHarness();
    hMiss.input.snapshot.ultPressed = true;
    hMiss.step(1.55);

    expect(hMiss.player.getState().isInBox).toBe(false);
    expect(hMiss.vfxCues.some((v) => v.type === 'floating_text' && v.text === 'Huh?')).toBe(true);
  });

  it('triggers mid-range Q 自动吸附飞扑 (5–12m) and closes distance straight into the boss', () => {
    const h = createHarness();
    // Build Haqi to >= 50 via light hits first
    for (let i = 0; i < 3; i++) {
      h.input.snapshot.lightAttackPressed = true;
      h.step(0.22);
    }
    expect(h.player.getState().haqi).toBeGreaterThanOrEqual(50);

    // Move boss to mid-range (9m away)
    h.boss.position = { x: 0, y: 0, z: -3.0 };
    const startZ = h.player.getState().position.z;

    h.input.snapshot.haqiPressed = true;
    h.step(0.32);

    expect(h.player.getState().position.z).toBeLessThan(startZ - 4.0);
    expect(h.combatEvents.some((e) => e.kind === 'adhesion_engage')).toBe(true);
    expect(h.damages.some((d) => d.attackName === '自动吸附飞扑·哈气炸裂')).toBe(true);
  });
});

describe('PlayerController — Six Roots Passives & Actives', () => {
  it('eye_happy scales 天命咪 to 1.25x at 6 combo and fires 4th-hit rainbow burst', () => {
    const h = createHarness(['eye_happy']);
    for (let i = 0; i < 8; i++) {
      h.input.snapshot.lightAttackPressed = true;
      h.step(0.22);
    }
    expect(h.player.getComboCount()).toBeGreaterThanOrEqual(6);
    expect(h.player.getState().scale).toBeCloseTo(1.25, 3);
    expect(h.damages.some((d) => d.attackName === '眼看哈·彩虹音符爆破')).toBe(true);
  });

  it('ear_laowu fires double shockwave on heavy slam and doubles damage after entering overhead cover', () => {
    const h = createHarness(['ear_laowu']);
    // Stand under arena overhead cover (-6.5, -4.5) and bring boss next to us
    h.player.resetForArena({ x: -6.5, y: 0, z: -4.5 });
    h.boss.position = { x: -6.5, y: 0, z: -6.8 };
    h.step(0.04);
    expect(h.player.getState().isUnderCover).toBe(true);

    h.input.snapshot.heavyAttackPressed = true;
    h.step(0.3);

    const firstHit = h.damages.find((d) => d.attackName === '老吴撼地掌');
    const secondWave = h.damages.find((d) => d.attackName === '耳听吴·老吴二段震波');
    expect(firstHit?.amount).toBe(68); // 34 * 2x cover empowerment!
    expect(secondWave).toBeDefined();
  });

  it('tongue_banana drops banana peel on dodge that slips the boss for damage', () => {
    const h = createHarness(['tongue_banana']);
    h.input.snapshot.dodgePressed = true;
    h.input.snapshot.moveX = 1;
    h.step(0.04);

    expect(h.player.getActiveBananaPeelCount()).toBe(1);
    // Boss walks onto dodge origin (0, 0, 6)
    h.boss.position = { x: 0, y: 0, z: 6.0 };
    h.step(0.04);

    expect(h.player.getActiveBananaPeelCount()).toBe(0);
    expect(h.damages.some((d) => d.attackName === '委屈香蕉皮·打滑破防')).toBe(true);
  });

  it('body_oiia activates 360° OIIA reflection shield on Q and reflects incoming damage 150%', () => {
    const h = createHarness(['body_oiia']);
    // Gain enough Haqi for Q
    for (let i = 0; i < 3; i++) {
      h.input.snapshot.lightAttackPressed = true;
      h.step(0.22);
    }

    h.input.snapshot.haqiPressed = true;
    h.step(0.04);
    expect(h.player.getState().activeEffects.some((e) => e.effect === 'oiia_spin')).toBe(true);

    const applied = h.player.applyDamage({
      source: 'boss',
      target: 'player',
      amount: 20,
      knockback: 3,
      direction: { x: 0, y: 0, z: 1 },
      attackName: 'laser',
    });
    expect(applied).toBe(false);
    const reflected = h.damages.find((d) => d.attackName === 'OIIA超频反弹');
    expect(reflected?.amount).toBe(30);
  });

  it('mind_truck grants immunity to Big Truck auto-adhesion and unlocks F 天命奥义·南北绿豆曼波阵', () => {
    const truck: TruckHazardState = {
      id: 'baidunwang',
      position: { x: 4, y: 0, z: 6 },
      velocity: { x: 0, y: 0, z: 15 },
      direction: { x: 0, y: 0, z: 1 },
      radius: 2.2,
      length: 9,
      width: 3.2,
      magnetRadius: 16,
      magnetStrength: 12,
      damage: 50,
      active: true,
    };

    // Without mind_truck: pulled by truck magnetism
    const hVulnerable = createHarness([]);
    hVulnerable.trucks.push(truck);
    hVulnerable.step(0.05);
    expect(hVulnerable.player.getState().truckPullStrength).toBeGreaterThan(0.5);

    // With mind_truck: completely immune to truck magnetism!
    const hImmune = createHarness(['mind_truck']);
    hImmune.trucks.push(truck);
    // Build 100 Haqi via 9 light hits (30 + 9*8 >= 100)
    for (let i = 0; i < 9; i++) {
      hImmune.input.snapshot.lightAttackPressed = true;
      hImmune.step(0.22);
    }
    expect(hImmune.player.getState().haqi).toBe(100);
    expect(hImmune.player.getState().truckPullStrength).toBe(0);

    hImmune.input.snapshot.finisherPressed = true;
    hImmune.step(0.05);

    const ultHit = hImmune.damages.find((d) => d.attackName === '天命奥义·南北绿豆曼波阵');
    expect(ultHit).toBeDefined();
    expect(ultHit?.amount).toBe(135);
    expect(ultHit?.ignoreInvincibility).toBe(true);
    expect(hImmune.player.getState().haqi).toBe(0);
    expect(hImmune.audioCues.some((a) => a.type === 'mambo')).toBe(true);
  });

  it('nose_fresh accelerates gum heal (+48% HP) and spawns fresh cat food bowl after 20s', () => {
    const h = createHarness(['nose_fresh']);
    h.player.applyDamage({
      source: 'boss',
      target: 'player',
      amount: 70,
      knockback: 0,
      direction: { x: 0, y: 0, z: 1 },
      attackName: 'big_hit',
    });
    expect(h.player.getState().hp).toBe(30);
    h.step(0.25);

    h.input.snapshot.gumPressed = true;
    // Faster duration (~0.815s vs 1.1s)
    h.step(0.86);
    expect(h.player.getState().hp).toBeCloseTo(78, 1);

    // Advance 20 seconds -> fresh cat food bowl spawns!
    h.step(20.0, 0.05);
    expect(h.player.getActiveFreshFoodCount()).toBe(1);
  });
});

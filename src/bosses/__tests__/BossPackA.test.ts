import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BOSS_CONFIGS, BOSS_ORDER } from '@/bosses/BossData';
import { FreshBroBoss } from '@/bosses/FreshBroBoss';
import { HappyCatBoss } from '@/bosses/HappyCatBoss';
import { LaoWuBoss } from '@/bosses/LaoWuBoss';
import { CameraController } from '@/core/CameraController';
import { CombatPhysics } from '@/core/CombatPhysics';
import { EventBus } from '@/core/EventBus';
import { InputManager } from '@/core/InputManager';
import type {
  ArenaConfig,
  CombatEvent,
  DamagePacket,
  GamePhase,
  IGameContext,
  PlayerState,
  RootId,
  TruckHazardState,
} from '@/types/game';

function createMockPlayerState(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    position: { x: 0, y: 0, z: 6 },
    velocity: { x: 0, y: 0, z: 0 },
    facingAngle: Math.PI,
    radius: 0.75,
    hp: 100,
    maxHp: 100,
    haqi: 100,
    maxHaqi: 100,
    stamina: 100,
    maxStamina: 100,
    gumCharges: 4,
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
    adhesionStrength: 0,
    truckPullStrength: 0,
    ...overrides,
  };
}

function createMockContext(arena: ArenaConfig, playerState = createMockPlayerState()): {
  ctx: IGameContext;
  events: EventBus;
  combatEvents: CombatEvent[];
  playerDamageReceived: DamagePacket[];
} {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.1, 200);
  const events = new EventBus();
  const input = new InputManager();
  const physics = new CombatPhysics();
  const cameraController = new CameraController(camera);

  const combatEvents: CombatEvent[] = [];
  const playerDamageReceived: DamagePacket[] = [];
  events.on('combat:event', (ev) => combatEvents.push(ev));
  events.on('combat:damage', (pkt) => {
    if (pkt.target === 'player') {
      playerDamageReceived.push(pkt);
    }
  });

  let phase: GamePhase = 'combat';
  let activeTrucks: TruckHazardState[] = [];
  const collectedRoots: RootId[] = [];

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
    getActiveTrucks: () => activeTrucks,
    setActiveTrucks: (t) => {
      activeTrucks = t;
    },
    getActiveArena: () => arena,
    getPlayerState: () => playerState,
    getBossState: () => null,
    getCollectedRoots: () => collectedRoots,
    grantRoot: (rootId) => {
      if (!collectedRoots.includes(rootId)) collectedRoots.push(rootId);
    },
    triggerHitstop: (s) => physics.triggerHitstop(s),
  };

  return { ctx, events, combatEvents, playerDamageReceived };
}

function makeBossHitPacket(overrides: Partial<DamagePacket> = {}): DamagePacket {
  return {
    source: 'player',
    target: 'boss',
    amount: 20,
    knockback: 4,
    direction: { x: 0, y: 0, z: -1 },
    attackName: '空气猫拳',
    isHeavy: false,
    ...overrides,
  };
}

describe('BossData — Complete 6-Boss Registry Metadata', () => {
  it('defines BOSS_ORDER and rich configs for all 6 bosses', () => {
    expect(BOSS_ORDER).toEqual([
      'happy_cat',
      'fresh_bro',
      'lao_wu',
      'banana_silver',
      'oiia_cat',
      'maodie_truck',
    ]);

    for (const id of BOSS_ORDER) {
      const cfg = BOSS_CONFIGS[id];
      expect(cfg).toBeDefined();
      expect(cfg.id).toBe(id);
      expect(cfg.maxHp).toBeGreaterThan(0);
      expect(cfg.introLines.length).toBeGreaterThan(0);
      expect(cfg.danmakuPool.length).toBeGreaterThan(0);
      expect(cfg.memeTags.length).toBeGreaterThan(0);
    }

    expect(BOSS_CONFIGS.lao_wu.arena.overheadCovers.length).toBe(3);
    expect(BOSS_CONFIGS.maodie_truck.arena.truckLanes.length).toBeGreaterThan(0);
  });
});

describe('Boss 1 — HappyCatBoss (Standing Jump Growth & Balloon Deflation)', () => {
  it('grows happyScale step-by-step after completing Happy 连环跳 and expands shockwave AoE', () => {
    const boss = new HappyCatBoss();
    const player = createMockPlayerState({ position: { x: 0, y: 0, z: 8 } });
    const { ctx } = createMockContext(boss.config.arena, player);
    boss.init(ctx);

    expect(boss.getHappyScale()).toBeCloseTo(1.0, 3);
    expect(boss.getShockwaveRadius()).toBeCloseTo(3.5, 2);

    // Simulate forward until Happy Cat completes its first Happy 连环跳 (idle 0.7s + charge 0.78s + 3 hops * 0.46s)
    for (let i = 0; i < 65; i++) {
      boss.update(0.05, player);
    }

    expect(boss.getScaleTier()).toBeGreaterThanOrEqual(1);
    expect(boss.getHappyScale()).toBeGreaterThan(1.3);
    expect(boss.getState().scale).toBeGreaterThan(1.3);
    expect(boss.getState().radius).toBeGreaterThan(boss.config.radius * 1.25);
    expect(boss.getShockwaveRadius()).toBeGreaterThan(4.5);

    // Advancing all tiers reaches max 2.8x scale and 11.0m shockwave AoE!
    boss.growOneTier();
    boss.growOneTier();
    boss.growOneTier();
    for (let i = 0; i < 40; i++) {
      boss.update(0.05, player);
    }
    expect(boss.getScaleTier()).toBe(4);
    expect(boss.getHappyScale()).toBeCloseTo(2.8, 1);
    expect(boss.getShockwaveRadius()).toBeCloseTo(11.0, 1);

    boss.dispose();
  });

  it('deflates back to 1.0x and staggers for 2.5s when hit by a heavy attack during jump-charge', () => {
    const boss = new HappyCatBoss();
    const player = createMockPlayerState({ position: { x: 0, y: 0, z: 5 } });
    const { ctx, combatEvents } = createMockContext(boss.config.arena, player);
    boss.init(ctx);

    // Pre-grow Happy Cat to 2.2x so deflation is unmistakable
    boss.growOneTier();
    boss.growOneTier();
    boss.growOneTier();
    for (let i = 0; i < 30; i++) {
      boss.update(0.02, player);
      if (boss.isJumpCharging()) break;
    }

    // Ensure we stepped into jump_charge
    for (let i = 0; i < 60 && !boss.isJumpCharging(); i++) {
      boss.update(0.05, player);
    }
    expect(boss.isJumpCharging()).toBe(true);
    expect(boss.getHappyScale()).toBeGreaterThan(1.8);

    // Hit with heavy attack during standing jump-charge -> balloon deflation!
    const applied = boss.applyDamage(
      makeBossHitPacket({
        amount: 34,
        isHeavy: true,
        attackName: '老吴撼地掌',
      }),
    );

    expect(applied).toBe(true);
    expect(boss.getScaleTier()).toBe(0);
    expect(boss.getHappyScale()).toBeCloseTo(1.0, 3);
    expect(boss.getState().scale).toBeCloseTo(1.0, 3);
    expect(boss.getState().currentAttack).toBe('staggered');
    expect(combatEvents.some((e) => e.kind === 'boss_stagger')).toBe(true);

    boss.dispose();
  });

  it('transitions to Phase 2 at 50% HP and instantly inflates to >= 2.2x without double-applying EventBus damage', () => {
    const boss = new HappyCatBoss();
    const { ctx, events, combatEvents } = createMockContext(boss.config.arena);
    boss.init(ctx);

    // Simulate GameApp forwarding combat:damage to boss.applyDamage BEFORE BaseBoss listener runs
    events.on('combat:damage', (pkt) => {
      if (pkt.target === 'boss') {
        boss.applyDamage(pkt);
      }
    });

    const startHp = boss.getState().hp;
    events.emit('combat:damage', makeBossHitPacket({ amount: 50 }));
    // Must only deduct 50 once (no double damage!)
    expect(boss.getState().hp).toBe(startHp - 50);

    // Push HP below 50% -> Phase 2!
    events.emit('combat:damage', makeBossHitPacket({ amount: Math.ceil(startHp * 0.5) }));
    expect(boss.getState().phase).toBe(2);
    expect(boss.getHappyScale()).toBeGreaterThanOrEqual(2.2);
    expect(combatEvents.some((e) => e.kind === 'boss_phase_change')).toBe(true);

    boss.dispose();
  });
});

describe('Boss 2 — FreshBroBoss (Fresh Food Heal/Rage & Stale Food Disgust Stun)', () => {
  it('heals and gains fresh_rage when touching a Fresh Food bowl', () => {
    const boss = new FreshBroBoss();
    const player = createMockPlayerState({ position: { x: 0, y: 0, z: 12 } });
    const { ctx } = createMockContext(boss.config.arena, player);
    boss.init(ctx);

    // Deal damage first so heal is measurable
    boss.applyDamage(makeBossHitPacket({ amount: 150 }));
    const damagedHp = boss.getState().hp;

    const bossPos = boss.getState().position;
    boss.spawnFoodPair(
      { x: bossPos.x, y: 0, z: bossPos.z + 0.2 }, // Fresh bowl right on Boss
      { x: 10, y: 0, z: 10 },
    );

    boss.update(0.05, player);

    expect(boss.getState().hp).toBeGreaterThan(damagedHp);
    expect(boss.getState().activeEffects.some((e) => e.effect === 'fresh_rage')).toBe(true);

    boss.dispose();
  });

  it('triggers disgust_stun (+50% damage taken, 3s stun) when kicked Stale Food bowl hits Fresh Bro', () => {
    const boss = new FreshBroBoss();
    const player = createMockPlayerState({ position: { x: 0, y: 0, z: 10 } });
    const { ctx, combatEvents } = createMockContext(boss.config.arena, player);
    boss.init(ctx);

    const bossPos = boss.getState().position;
    const { stale } = boss.spawnFoodPair(
      { x: -10, y: 0, z: -10 },
      { x: bossPos.x + 2.5, y: 0, z: bossPos.z },
    );

    // Player kicks the stale food bowl toward Fresh Bro!
    expect(boss.kickBowlTowardBoss(stale.id)).toBe(true);

    // Step simulation so kicked bowl slides into Fresh Bro
    for (let i = 0; i < 15; i++) {
      boss.update(0.04, player);
    }

    const state = boss.getState();
    expect(state.currentAttack).toBe('staggered');
    expect(state.activeEffects.some((e) => e.effect === 'disgust_stun')).toBe(true);
    expect(combatEvents.some((e) => e.kind === 'boss_stagger')).toBe(true);

    // Verify +50% damage taken during disgust_stun!
    const hpBefore = state.hp;
    boss.applyDamage(makeBossHitPacket({ amount: 40 }));
    expect(hpBefore - boss.getState().hp).toBe(60);

    boss.dispose();
  });
});

describe('Boss 3 — LaoWuBoss (幽闭牛逼症 Invincibility, 嚼口香糖 Heal Interrupt & Phase 2 Shower Stress)', () => {
  it('grants claustro_invincible under intact shelters and strips it when player heavy attack smashes the shelter', () => {
    const boss = new LaoWuBoss();
    const player = createMockPlayerState({ position: { x: 0, y: 0, z: 10 } });
    const { ctx } = createMockContext(boss.config.arena, player);
    boss.init(ctx);

    expect(boss.getIntactShelterCount()).toBe(3);
    const firstShelter = boss.getShelters()[0];

    // Place Lao Wu directly beneath the intact cardboard pavilion shelter
    (boss as unknown as { state: { position: { x: number; y: number; z: number } } }).state.position =
      { ...firstShelter.zone.center };
    boss.update(0.05, player);

    expect(boss.getState().isUnderCover).toBe(true);
    expect(boss.getState().isInvincible).toBe(true);
    expect(boss.getState().activeEffects.some((e) => e.effect === 'claustro_invincible')).toBe(
      true,
    );

    // Light attack deals 0 damage under claustro invincibility!
    const hpBeforeLight = boss.getState().hp;
    const lightApplied = boss.applyDamage(makeBossHitPacket({ amount: 25, isHeavy: false }));
    expect(lightApplied).toBe(false);
    expect(boss.getState().hp).toBe(hpBeforeLight);

    // Heavy attack smashes the overhead shelter, stripping invincibility & staggering Lao Wu!
    boss.applyDamage(makeBossHitPacket({ amount: 34, isHeavy: true, attackName: '老吴撼地掌' }));
    expect(boss.getIntactShelterCount()).toBe(2);
    expect(boss.getState().isInvincible).toBe(false);
    expect(boss.getState().currentAttack).toBe('staggered');

    // Follow-up light attack now damages Lao Wu normally!
    const followUp = boss.applyDamage(makeBossHitPacket({ amount: 20, isHeavy: false }));
    expect(followUp).toBe(true);
    expect(boss.getState().hp).toBeLessThan(hpBeforeLight);

    boss.dispose();
  });

  it('starts 嚼口香糖回血 at 75% HP, heals HP over time, and gets interrupted for a 2s stagger by Heavy/Haqi', () => {
    const boss = new LaoWuBoss();
    const player = createMockPlayerState({ position: { x: 0, y: 0, z: 8 } });
    const { ctx, combatEvents } = createMockContext(boss.config.arena, player);
    boss.init(ctx);

    const maxHp = boss.getState().maxHp;
    // Drop HP below 75% threshold
    boss.applyDamage(makeBossHitPacket({ amount: Math.ceil(maxHp * 0.28) }));
    boss.update(0.05, player);

    expect(boss.isChewingGum()).toBe(true);
    expect(boss.getState().activeEffects.some((e) => e.effect === 'chewing_gum')).toBe(true);

    // Let Lao Wu chew for 0.5s -> heals ~2% max HP
    const hpAtGumStart = boss.getState().hp;
    for (let i = 0; i < 10; i++) {
      boss.update(0.05, player);
    }
    expect(boss.getState().hp).toBeGreaterThan(hpAtGumStart);

    // Interrupt with Haqi wave -> pops bubble in face & staggers!
    boss.applyDamage(makeBossHitPacket({ amount: 35, isHeavy: false, attackName: '哈气波' }));
    expect(boss.isChewingGum()).toBe(false);
    expect(boss.getState().currentAttack).toBe('staggered');
    expect(combatEvents.some((e) => e.kind === 'boss_stagger')).toBe(true);

    boss.dispose();
  });

  it('activates Phase 2 ceiling showerheads and shocks Lao Wu into a 3s stagger when lured into a water jet', () => {
    const boss = new LaoWuBoss();
    const player = createMockPlayerState({ position: { x: 0, y: 0, z: 12 } });
    const { ctx, combatEvents } = createMockContext(boss.config.arena, player);
    boss.init(ctx);

    // Push HP below 50% to enter Phase 2
    boss.applyDamage(makeBossHitPacket({ amount: Math.ceil(boss.config.maxHp * 0.52) }));
    expect(boss.getState().phase).toBe(2);

    const activeJets = boss.getActiveShowerZones();
    expect(activeJets.length).toBeGreaterThan(0);

    // Move Lao Wu into an active showerhead water jet -> 3s shock stagger!
    const jet = activeJets[0];
    (boss as unknown as { state: { position: { x: number; y: number; z: number } } }).state.position =
      { ...jet.center };
    boss.update(0.05, player);

    expect(boss.getState().currentAttack).toBe('staggered');
    expect(
      combatEvents.some(
        (e) => e.kind === 'boss_stagger' && (e.label ?? '').includes('洗澡水'),
      ),
    ).toBe(true);

    boss.dispose();
  });

  it('clears Lao Wu Haqi projectiles when the player emits haqi_burst', () => {
    const boss = new LaoWuBoss();
    const player = createMockPlayerState({ position: { x: 0, y: 0, z: -2 } });
    const { ctx, events } = createMockContext(boss.config.arena, player);
    boss.init(ctx);

    // Spawn a Haqi projectile directly via BaseBoss helper
    (
      boss as unknown as {
        spawnProjectile: (opts: Record<string, unknown>) => void;
      }
    ).spawnProjectile({
      position: { x: 0, y: 0.8, z: -4 },
      velocity: { x: 0, y: 0, z: 10 },
      damage: 16,
      attackName: '哈气第一公式',
      clearableByHaqi: true,
    });

    expect((boss as unknown as { projectiles: unknown[] }).projectiles.length).toBe(1);

    events.emit('combat:event', {
      kind: 'haqi_burst',
      timestamp: 100,
      source: 'player',
      position: { x: 0, y: 0, z: -2 },
    });

    expect((boss as unknown as { projectiles: unknown[] }).projectiles.length).toBe(0);
    boss.dispose();
  });
});

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  BananaSilverBoss,
  BOSS_ORDER,
  BossRegistry,
  buildDayunTruck,
  buildHighwayTruck,
  MaodieTruckBoss,
  OiiaCatBoss,
} from '@/bosses';
import { CombatPhysics } from '@/core/CombatPhysics';
import { EventBus } from '@/core/EventBus';
import type {
  ArenaConfig,
  CombatEvent,
  DamagePacket,
  IGameContext,
  PlayerState,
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
    haqi: 50,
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

function createMockContext(arena: ArenaConfig): {
  ctx: IGameContext;
  events: EventBus;
  physics: CombatPhysics;
  combatEvents: CombatEvent[];
  audioCues: string[];
} {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.1, 200);
  const events = new EventBus();
  const physics = new CombatPhysics();
  const combatEvents: CombatEvent[] = [];
  const audioCues: string[] = [];
  let activeTrucks: TruckHazardState[] = [];

  events.on('combat:event', (ev) => combatEvents.push(ev));
  events.on('audio:play', (cue) => audioCues.push(cue.type));

  const ctx: IGameContext = {
    scene,
    camera,
    renderer: {} as THREE.WebGLRenderer,
    events,
    input: {
      attach: () => {},
      detach: () => {},
      getSnapshot: () => ({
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
      }),
      endFrame: () => {},
      setVirtualAxis: () => {},
      triggerVirtualAction: () => {},
      setEnabled: () => {},
    },
    physics,
    cameraController: {
      isLockedOn: true,
      currentRollRad: 0.12,
      currentRollDeg: 7,
      setCombatLock: () => {},
      triggerShake: () => {},
      triggerHitZoom: () => {},
      triggerTruckWhipPan: () => {},
      startBossIntro: () => {},
      update: () => {},
    },
    getPhase: () => 'combat',
    setPhase: () => {},
    getActiveTrucks: () => activeTrucks,
    setActiveTrucks: (t) => {
      activeTrucks = t;
    },
    getActiveArena: () => arena,
    getPlayerState: () => createMockPlayerState(),
    getBossState: () => null,
    getCollectedRoots: () => [],
    grantRoot: () => {},
    triggerHitstop: () => {},
  };

  return { ctx, events, physics, combatEvents, audioCues };
}

function makeBossHitPacket(amount: number, isHeavy = false): DamagePacket {
  return {
    source: 'player',
    target: 'boss',
    amount,
    knockback: isHeavy ? 8 : 3,
    direction: { x: 0, y: 0, z: -1 },
    attackName: isHeavy ? '老吴撼地掌' : '空气猫拳',
    isHeavy,
  };
}

describe('TruckMeshBuilder', () => {
  it('builds 100-ton Dayun heavy semi-truck with 6 spinning tires, headlights, suction vortex, and 35° tilt', () => {
    const truck = buildDayunTruck();
    expect(truck.wheels).toHaveLength(6);
    expect(truck.headlightCones).toHaveLength(2);
    expect(truck.vortexGroup.visible).toBe(false);

    const initialWheelRot = truck.wheels[0].rotation.x;
    truck.update(0.25, {
      speed: 20,
      suctionActive: true,
      suctionIntensity: 1,
      tiltAngle: (35 * Math.PI) / 180,
      headlightFlash: true,
    });

    expect(truck.wheels[0].rotation.x).toBeGreaterThan(initialWheelRot);
    expect(truck.vortexGroup.visible).toBe(true);
    expect(truck.bodyGroup.rotation.z).toBeGreaterThan(0.2);

    truck.dispose();
  });

  it('builds a smaller passing highway semi-truck variant', () => {
    const highwayTruck = buildHighwayTruck();
    expect(highwayTruck.wheels).toHaveLength(6);
    expect(highwayTruck.root.scale.x).toBeCloseTo(0.72, 2);
    highwayTruck.dispose();
  });
});

describe('Boss 4 — BananaSilverBoss (香蕉哭泣魔 & 邪恶银渐层)', () => {
  it('mitigates damage with "画大饼" shield and shatters + staggers both when Evil Silver slips on a banana peel', () => {
    const boss = new BananaSilverBoss();
    const { ctx, combatEvents, audioCues } = createMockContext(boss.config.arena);
    boss.init(ctx);

    // Activate Evil Silver's "画大饼" shield and verify damage mitigation
    boss.activatePieShield(150);
    expect(boss.isShieldActive()).toBe(true);
    const hpBefore = boss.getState().hp;
    boss.applyDamage(makeBossHitPacket(50));
    const dmgWithShield = hpBefore - boss.getState().hp;
    expect(dmgWithShield).toBeLessThan(25);

    // Place a banana peel directly along Evil Silver's swoop path!
    const silverStart = boss.getEvilSilverPosition();
    const targetPos = { x: silverStart.x, y: 0, z: silverStart.z + 6.0 };
    const peelPos = { x: silverStart.x, y: 0, z: silverStart.z + 3.0 };
    boss.spawnBananaPeel(peelPos);
    expect(boss.getBananaPeels().length).toBeGreaterThanOrEqual(1);

    boss.startSilverSwoop(targetPos, true);

    const player = createMockPlayerState({ position: { x: 8, y: 0, z: 8 } });
    for (let i = 0; i < 20; i++) {
      boss.update(0.05, player);
    }

    const postState = boss.getState();
    expect(boss.isShieldActive()).toBe(false);
    expect(postState.currentAttack).toBe('staggered');
    expect(postState.activeEffects.some((e) => e.effect === 'banana_slip')).toBe(true);
    expect(audioCues).toContain('banana_slip');
    expect(combatEvents.some((e) => e.kind === 'boss_stagger')).toBe(true);

    boss.dispose();
  });
});

describe('Boss 5 — OiiaCatBoss (超频陀螺·OIIA旋转猫)', () => {
  it('spawns 4 neon subwoofer speaker pillars and stuns for 3s when blind dash crashes into a pillar', () => {
    const boss = new OiiaCatBoss();
    const { ctx, combatEvents } = createMockContext(boss.config.arena);
    boss.init(ctx);

    const pillars = boss.getSpeakerPillars();
    expect(pillars).toHaveLength(4);
    expect(boss.isSpinning()).toBe(false);

    // Bait OIIA Cat's blind sound-tracking dash straight into pillar #1!
    const targetPillar = pillars[0];
    boss.startBlindDash(targetPillar.position, true);
    expect(boss.isSpinning()).toBe(true);
    expect(boss.getSpinSpeed()).toBeGreaterThanOrEqual(18);

    const player = createMockPlayerState({ position: { x: 0, y: 0, z: 12 } });
    for (let i = 0; i < 30; i++) {
      boss.update(0.05, player);
      if (boss.getState().currentAttack === 'staggered') break;
    }

    const postState = boss.getState();
    expect(postState.currentAttack).toBe('staggered');
    expect(boss.isSpinning()).toBe(false);
    expect(combatEvents.some((e) => e.kind === 'boss_stagger')).toBe(true);

    boss.dispose();
  });
});

describe('Boss 6 — MaodieTruckBoss (圆头耄耋残影 × 百吨王大运重卡)', () => {
  it('activates highway truck magnetism in Phase 1 and transitions to 100-ton Dayun Truck in Phase 2 with live magnetism & 35° banana peel drift-tilt', () => {
    const boss = new MaodieTruckBoss();
    const { ctx, physics, combatEvents, audioCues } = createMockContext(boss.config.arena);
    boss.init(ctx);

    // Phase 1: 圆头耄耋 with permanent airplane ears
    expect(boss.isTruckPhaseActive()).toBe(false);
    expect(boss.getState().activeEffects.some((e) => e.effect === 'airplane_ears')).toBe(true);

    // Trigger Phase 1 passing highway truck -> activates getActiveTrucks() magnetism!
    boss.triggerHighwayFlybyNow();
    const p1Trucks = boss.getActiveTrucks();
    expect(p1Trucks.length).toBe(1);
    expect(p1Trucks[0].active).toBe(true);

    // Advance highway truck into range of player near north wall
    const nearHighwayPlayer = createMockPlayerState({ position: { x: -18, y: 0, z: -8 } });
    boss.update(0.2, nearHighwayPlayer);
    const p1Magnet = physics.computeTruckMagnetism(nearHighwayPlayer.position, boss.getActiveTrucks());
    expect(p1Magnet.strength).toBeGreaterThan(0);

    // Deal damage crossing 50% HP threshold -> Phase 2 Dramatic Wall-Smash & 百吨王大运重卡!
    const halfHp = Math.ceil(boss.config.maxHp * 0.52);
    boss.applyDamage(makeBossHitPacket(halfHp, true));

    expect(boss.getState().phase).toBe(2);
    expect(boss.isTruckPhaseActive()).toBe(true);
    expect(boss.isWallSmashed()).toBe(true);
    expect(combatEvents.some((e) => e.kind === 'boss_phase_change')).toBe(true);
    expect(audioCues).toContain('truck_horn');

    // Step past wall-smash intro and verify live Boss Truck exerts strong magnetic pull on 天命咪!
    const courtyardPlayer = createMockPlayerState({ position: { x: 0, y: 0, z: 4 } });
    for (let i = 0; i < 30; i++) {
      boss.update(0.05, courtyardPlayer);
    }
    const p2Trucks = boss.getActiveTrucks();
    expect(p2Trucks.length).toBe(1);
    expect(p2Trucks[0].id).toBe('boss_dayun_100t');
    expect(p2Trucks[0].active).toBe(true);

    const p2Magnet = physics.computeTruckMagnetism(courtyardPlayer.position, p2Trucks);
    expect(p2Magnet.strength).toBeGreaterThan(0.2);
    // Pull vector draws player toward the truck's front grille (negative Z direction from z=4)
    expect(p2Magnet.pullVector.z).toBeLessThan(0);

    // Counterplay: drop a banana peel in front of the charging 100-ton truck -> 35° drift-tilt!
    const truckPos = boss.getState().position;
    boss.dropPlayerBananaPeel({ x: truckPos.x, y: 0, z: truckPos.z + 3.2 });
    boss.startTruckChargeNow({ x: truckPos.x, y: 0, z: truckPos.z + 10 }, true);

    for (let i = 0; i < 20; i++) {
      boss.update(0.05, createMockPlayerState({ position: { x: 10, y: 0, z: 10 } }));
      if (boss.isTruckTilted()) break;
    }

    expect(boss.isTruckTilted()).toBe(true);
    expect(boss.getTruckTiltAngle()).toBeCloseTo((35 * Math.PI) / 180, 2);
    expect(boss.getState().currentAttack).toBe('staggered');

    // Verify weak-belly 2x damage multiplier while tilted!
    const hpBeforeWeakHit = boss.getState().hp;
    boss.applyDamage(makeBossHitPacket(40));
    expect(hpBeforeWeakHit - boss.getState().hp).toBe(80);

    boss.dispose();
  });
});

describe('BossRegistry — All 6 《哈神话·老悟》 Bosses', () => {
  it('lists all 6 bosses in canonical order and instantiates every boss cleanly', () => {
    const registry = new BossRegistry();
    const configs = registry.listConfigs();
    expect(configs.map((c) => c.id)).toEqual(BOSS_ORDER);
    expect(configs).toHaveLength(6);

    for (const id of BOSS_ORDER) {
      const cfg = registry.getConfig(id);
      expect(cfg).toBeDefined();
      const { ctx } = createMockContext(cfg!.arena);
      const instance = registry.createBoss(id, ctx);
      expect(instance.config.id).toBe(id);
      expect(instance.getState().alive).toBe(true);
      expect(instance.getState().hp).toBe(cfg!.maxHp);
      instance.update(0.016, createMockPlayerState());
      instance.dispose();
    }
  });
});

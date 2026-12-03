import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraController } from '@/core/CameraController';
import { CombatPhysics } from '@/core/CombatPhysics';
import { DEFAULT_ARENA } from '@/core/DefaultStubs';
import type { ArenaConfig, TruckHazardState } from '@/types/game';

describe('CombatPhysics — Cat Auto-Adhesion & 王不见王', () => {
  const physics = new CombatPhysics();

  it('pulls the player cat magnetically toward the boss within engagement range', () => {
    const res = physics.computeCatAutoAdhesion(
      { x: 0, y: 0, z: 6 },
      { x: 0, y: 0, z: 0 },
    );

    expect(res.distance).toBeCloseTo(6, 4);
    expect(res.pullVector.z).toBeLessThan(0); // Pulled along -Z toward boss
    expect(res.pullVector.x).toBeCloseTo(0, 4);
    expect(res.adhesionStrength).toBeGreaterThan(0.2);
    expect(res.wangBuJianWangActive).toBe(true);
  });

  it('amplifies auto-adhesion pull during dash and attack actions', () => {
    const idle = physics.computeCatAutoAdhesion(
      { x: 0, y: 0, z: 7 },
      { x: 0, y: 0, z: 0 },
    );
    const dashing = physics.computeCatAutoAdhesion(
      { x: 0, y: 0, z: 7 },
      { x: 0, y: 0, z: 0 },
      { isDashing: true },
    );
    const attacking = physics.computeCatAutoAdhesion(
      { x: 0, y: 0, z: 7 },
      { x: 0, y: 0, z: 0 },
      { isAttacking: true },
    );

    expect(Math.abs(dashing.pullVector.z)).toBeGreaterThan(Math.abs(idle.pullVector.z));
    expect(Math.abs(attacking.pullVector.z)).toBeGreaterThan(Math.abs(dashing.pullVector.z));
  });

  it('generates perpendicular 王不见王 orbital tension that flips with orbitDirection', () => {
    const cw = physics.computeCatAutoAdhesion(
      { x: 0, y: 0, z: 5 },
      { x: 0, y: 0, z: 0 },
      { orbitDirection: 1 },
    );
    const ccw = physics.computeCatAutoAdhesion(
      { x: 0, y: 0, z: 5 },
      { x: 0, y: 0, z: 0 },
      { orbitDirection: -1 },
    );

    // Axis is (0, 0, -1), so perpendicular tangent lies purely along X
    const dot = cw.pullVector.x * cw.orbitVector.x + cw.pullVector.z * cw.orbitVector.z;
    expect(Math.abs(dot)).toBeLessThan(1e-5);
    expect(Math.abs(cw.orbitVector.x)).toBeGreaterThan(1.0);
    expect(cw.orbitVector.x).toBeCloseTo(-ccw.orbitVector.x, 5);
  });

  it('disables adhesion outside engagement range and softens radial pull inside minDistance', () => {
    const far = physics.computeCatAutoAdhesion(
      { x: 0, y: 0, z: 25 },
      { x: 0, y: 0, z: 0 },
      { engagementRange: 14 },
    );
    expect(far.adhesionStrength).toBe(0);
    expect(far.wangBuJianWangActive).toBe(false);
    expect(far.totalForce).toEqual({ x: 0, y: 0, z: 0 });

    const overlapping = physics.computeCatAutoAdhesion(
      { x: 0, y: 0, z: 1.0 },
      { x: 0, y: 0, z: 0 },
      { minDistance: 1.8 },
    );
    expect(overlapping.pullVector.x).toBeCloseTo(0, 5);
    expect(overlapping.pullVector.z).toBeCloseTo(0, 5);
    // Still circles slightly in 王不见王 stance!
    expect(Math.hypot(overlapping.orbitVector.x, overlapping.orbitVector.z)).toBeGreaterThan(0);
  });
});

describe('CombatPhysics — Big Truck Magnetism (自动吸附大卡车 / 百吨王大运)', () => {
  const physics = new CombatPhysics();

  const makeTruck = (overrides: Partial<TruckHazardState> = {}): TruckHazardState => ({
    id: 'baidunwang_1',
    position: { x: 4, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 18 },
    direction: { x: 0, y: 0, z: 1 },
    radius: 2.2,
    length: 7.5,
    width: 2.8,
    magnetRadius: 12,
    magnetStrength: 9.5,
    damage: 45,
    active: true,
    label: '百吨王·大运重卡',
    ...overrides,
  });

  it('attracts cats strongly toward active oncoming trucks and ramps up with proximity', () => {
    const truck = makeTruck({ position: { x: 6, y: 0, z: 0 } });

    const farPull = physics.computeTruckMagnetism({ x: -3, y: 0, z: 0 }, [truck]);
    const nearPull = physics.computeTruckMagnetism({ x: 3, y: 0, z: 0 }, [truck]);

    expect(farPull.pullVector.x).toBeGreaterThan(0);
    expect(nearPull.pullVector.x).toBeGreaterThan(farPull.pullVector.x);
    expect(nearPull.strength).toBeGreaterThan(farPull.strength);
    expect(nearPull.closestTruck?.id).toBe('baidunwang_1');
  });

  it('ignores inactive trucks and detects OBB truck collision', () => {
    const inactive = makeTruck({ active: false });
    const mag = physics.computeTruckMagnetism({ x: 3, y: 0, z: 0 }, [inactive]);
    expect(mag.strength).toBe(0);
    expect(mag.closestTruck).toBeNull();

    const active = makeTruck({ position: { x: 0, y: 0, z: 0 }, length: 8, width: 3 });
    const hit = physics.checkTruckCollision({ x: 1.2, y: 0, z: 3.5 }, 0.8, [active]);
    const miss = physics.checkTruckCollision({ x: 5.0, y: 0, z: 0 }, 0.8, [active]);

    expect(hit.collided).toBe(true);
    expect(hit.truck?.id).toBe('baidunwang_1');
    expect(miss.collided).toBe(false);
  });
});

describe('CombatPhysics — Arena Bounds, 幽闭牛逼症 Cover & Hitstop', () => {
  const physics = new CombatPhysics();

  it('clamps positions to circular and rectangular arenas', () => {
    const clampedCircle = physics.clampToArena({ x: 30, y: -2, z: 0 }, 1, DEFAULT_ARENA);
    expect(clampedCircle.x).toBeCloseTo(DEFAULT_ARENA.radius - 1, 4);
    expect(clampedCircle.y).toBe(0);

    const rectArena: ArenaConfig = {
      ...DEFAULT_ARENA,
      shape: 'rect',
      halfWidth: 10,
      halfDepth: 6,
    };
    const clampedRect = physics.clampToArena({ x: -20, y: 0, z: 12 }, 1.5, rectArena);
    expect(clampedRect.x).toBeCloseTo(-8.5, 4);
    expect(clampedRect.z).toBeCloseTo(4.5, 4);
  });

  it('detects 幽闭牛逼症 overhead cover zones and cardboard box state', () => {
    const underTable = physics.isUnderOverheadCover(
      { x: -6.5, y: 0, z: -4.5 },
      DEFAULT_ARENA.overheadCovers,
      false,
    );
    expect(underTable.underCover).toBe(true);
    expect(underTable.coverZone?.id).toBe('courtyard_table');

    const openAir = physics.isUnderOverheadCover(
      { x: 0, y: 0, z: 0 },
      DEFAULT_ARENA.overheadCovers,
      false,
    );
    expect(openAir.underCover).toBe(false);

    const inBox = physics.isUnderOverheadCover(
      { x: 0, y: 0, z: 0 },
      DEFAULT_ARENA.overheadCovers,
      true,
    );
    expect(inBox.underCover).toBe(true);
    expect(inBox.coverZone?.id).toBe('player_cardboard_box');
  });

  it('freezes simulation delta time during hitstop and releases leftover dt', () => {
    physics.resetHitstop();
    physics.triggerHitstop(0.08);
    expect(physics.stepHitstop(0.05)).toBe(0);
    expect(physics.hitstopRemaining).toBeCloseTo(0.03, 5);
    expect(physics.stepHitstop(0.05)).toBeCloseTo(0.02, 5);
    expect(physics.hitstopRemaining).toBe(0);
  });
});

describe('CameraController — Mandatory Lock-On & Crooked Dutch-Angle Tilt Invariants', () => {
  it('enforces mandatory lock-on during combat and cannot be unlocked', () => {
    const cam = new THREE.PerspectiveCamera(54, 16 / 9, 0.1, 100);
    const controller = new CameraController(cam);

    controller.update(0.016, 'combat', { x: 0, y: 0, z: 6 }, { x: 0, y: 0, z: -4 });
    expect(controller.isLockedOn).toBe(true);

    // Attempting to unlock during combat MUST be ignored
    controller.setCombatLock(false);
    expect(controller.isLockedOn).toBe(true);

    controller.update(0.016, 'combat', { x: 2, y: 0, z: 5 }, { x: -1, y: 0, z: -3 });
    expect(controller.isLockedOn).toBe(true);
  });

  it('maintains crooked Dutch-angle roll strictly inside 5°–12° during combat and intensifies under adhesion/王不见王', () => {
    const cam = new THREE.PerspectiveCamera(54, 16 / 9, 0.1, 100);
    const controller = new CameraController(cam);

    // Warm up baseline combat tilt
    for (let i = 0; i < 40; i++) {
      controller.update(0.016, 'combat', { x: 0, y: 0, z: 8 }, { x: 0, y: 0, z: -6 }, {
        adhesionStrength: 0,
        wangBuJianWangActive: false,
        truckPullStrength: 0,
      });
    }
    const baseTilt = Math.abs(controller.currentRollDeg);
    expect(baseTilt).toBeGreaterThanOrEqual(CameraController.MIN_COMBAT_ROLL_DEG - 1e-4);
    expect(baseTilt).toBeLessThanOrEqual(CameraController.MAX_COMBAT_ROLL_DEG + 1e-4);

    // Intensify with 王不见王 + 自动吸附 + 百吨王大运 magnetism
    for (let i = 0; i < 60; i++) {
      controller.update(0.016, 'combat', { x: 0, y: 0, z: 3 }, { x: 0, y: 0, z: -1 }, {
        adhesionStrength: 1,
        wangBuJianWangActive: true,
        truckPullStrength: 0.9,
      });
    }
    const intenseTilt = Math.abs(controller.currentRollDeg);
    expect(intenseTilt).toBeGreaterThan(baseTilt);
    expect(intenseTilt).toBeLessThanOrEqual(CameraController.MAX_COMBAT_ROLL_DEG + 1e-4);
  });

  it('applies hit-zoom FOV punch and recovers cleanly', () => {
    const cam = new THREE.PerspectiveCamera(54, 16 / 9, 0.1, 100);
    const controller = new CameraController(cam);

    controller.triggerHitZoom(8, 0.2);
    controller.update(0.1, 'combat', { x: 0, y: 0, z: 6 }, { x: 0, y: 0, z: -4 });
    expect(cam.fov).toBeLessThan(50);

    controller.update(0.15, 'combat', { x: 0, y: 0, z: 6 }, { x: 0, y: 0, z: -4 });
    controller.update(0.05, 'combat', { x: 0, y: 0, z: 6 }, { x: 0, y: 0, z: -4 });
    expect(cam.fov).toBeCloseTo(54, 2);
  });
});

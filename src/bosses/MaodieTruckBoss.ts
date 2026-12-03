import * as THREE from 'three';
import { BaseBoss } from '@/bosses/BaseBoss';
import { BOSS_CONFIGS } from '@/bosses/BossData';
import {
  buildDayunTruck,
  buildHighwayTruck,
  type DayunTruckRig,
} from '@/bosses/TruckMeshBuilder';
import { buildProceduralCat, type ProceduralCatRig } from '@/core/ProceduralCatBuilder';
import type {
  BossConfig,
  CombatEvent,
  IGameContext,
  PlayerState,
  TruckHazardState,
  Vec3Like,
} from '@/types/game';

interface BrickChunk {
  mesh: THREE.Mesh;
  origin: Vec3Like;
  velocity: Vec3Like;
  rotVel: Vec3Like;
}

interface HornShockwaveRing {
  origin: Vec3Like;
  currentRadius: number;
  maxRadius: number;
  speed: number;
  hitPlayer: boolean;
  mesh: THREE.Mesh;
}

interface DroppedPeelHazard {
  position: Vec3Like;
  radius: number;
  remaining: number;
  mesh: THREE.Group;
}

type Phase1Attack =
  | 'p1_idle'
  | 'p1_bogu_leap'
  | 'p1_bogu_swoop'
  | 'p1_paw_combo'
  | 'p1_laowu_slam';

type Phase2Attack =
  | 'p2_wall_smash_intro'
  | 'p2_idle'
  | 'p2_grille_suction'
  | 'p2_charge_telegraph'
  | 'p2_full_insurance_charge'
  | 'p2_gutter_drift'
  | 'p2_air_horn_shockwave';

const BOGU_SHELF_POS: Vec3Like = { x: 0, y: 0, z: -4.5 };
const BOGU_TOP_Y = 3.25;
const TILT_35_DEG_RAD = (35 * Math.PI) / 180; // ~0.6109 rad

/**
 * Boss 6 (Final Dual-Phase Boss):
 * 哈气祖师 · 圆头耄耋残影 × 异界超度 · 百吨王大运重卡
 *
 * Arena: 白手套院子 × 绝命国道
 * - Iconic 3-tier wooden 博古架 (Curio Shelf), scattered cat food bags,
 *   breakable red-brick courtyard wall facing the dark 绝命国道 (Highway) with yellow lines,
 *   and procedural 3D 马犬旺财 (Malinois dog) spectating & reacting at the courtyard gate!
 *
 * Phase 1 (HP 100% -> 50% · 圆头耄耋残影):
 * - Classic orange-white round-head cat with permanent `airplane_ears` (`maodie` face) + golden ink aura.
 * - Leaps onto 博古架 to fire golden Haqi waves & swoop down; rapid cat-paw combos + 老吴撼地掌.
 * - Every 16s a passing highway semi-truck roars past outside the brick wall, activating `getActiveTrucks()`
 *   with strong 大卡车自动吸附!
 *
 * Phase 2 (HP 50% -> 0% · 百吨王大运重卡):
 * - Dramatic red-brick wall-smash! The giant 11m 百吨王·大运重卡 crashes into the courtyard while
 *   圆头耄耋's golden phantom peacefully orbits beside 天命咪 (cheering & restoring spirit)!
 * - Exposes the live boss truck in `getActiveTrucks()` so `CombatPhysics.computeTruckMagnetism`
 *   continuously pulls 天命咪 toward the front chrome grille!
 * - Attacks: 黑洞格栅强制大卡车自动吸附 (4s massive suction + red black-hole vortex + truck_horn),
 *   全险半挂撞大运冲锋 (red tire-track lane telegraph; banana peel or close dodge triggers 35° drift-tilt
 *   exposing its glowing weak belly for 2x damage!), 百吨王排水渠漂移, and 震天气喇叭 3-ring shockwave!
 */
export class MaodieTruckBoss extends BaseBoss {
  private readonly maodieRig: ProceduralCatRig;
  private readonly goldenAuraRing: THREE.Mesh;
  private readonly bossTruckRig: DayunTruckRig;
  private readonly highwayTruckRig: DayunTruckRig;
  private readonly worldGroup: THREE.Group;
  private readonly maodiePhantomGroup: THREE.Group;

  private readonly brickChunks: BrickChunk[] = [];
  private readonly hornRings: HornShockwaveRing[] = [];
  private readonly playerPeels: DroppedPeelHazard[] = [];

  private wangcaiGroup: THREE.Group | null = null;
  private wangcaiTail: THREE.Mesh | null = null;
  private wangcaiExcitement = 0;

  // Phase 1 state
  private p1Attack: Phase1Attack = 'p1_idle';
  private p1Timer = 1.25;
  private p1Cycle = 0;
  private swoopDir: Vec3Like = { x: 0, y: 0, z: 1 };
  private swoopHitPlayer = false;
  private pawSwingsLeft = 0;
  private pawSwingTimer = 0;

  // Passing Highway Truck (Phase 1 every 16s)
  private highwayCooldown = 16.0;
  private highwayActive = false;
  private highwayPos: Vec3Like = { x: -24, y: 0, z: -13.5 };
  private highwayHitPlayer = false;

  // Phase 2 state (百吨王·大运重卡)
  private truckPhaseActive = false;
  private wallSmashed = false;
  private p2Attack: Phase2Attack = 'p2_idle';
  private p2Timer = 1.5;
  private p2Cycle = 0;

  private suctionActive = false;
  private suctionVfxTimer = 0;
  private suctionBumperCooldown = 0;
  private chargeDir: Vec3Like = { x: 0, y: 0, z: 1 };
  private chargeHitPlayer = false;
  private chargeHeadlightsFlash = false;
  private truckLinearSpeed = 0;
  private truckTargetTilt = 0;
  private truckTilted = false;

  private driftAngle = 0;
  private driftBoxesDropped = 0;
  private driftBoxTimer = 0;
  private hornRingsFired = 0;
  private hornRingTimer = 0;

  // Golden Maodie Phantom ally orbiting player in Phase 2
  private phantomOrbitAngle = 0;
  private phantomCheerTimer = 5.0;

  // Guard to avoid re-triggering tilt from own banana_slip status emission
  private applyingOwnSlip = false;

  constructor(config: BossConfig = BOSS_CONFIGS.maodie_truck) {
    super(config, 120);

    this.worldGroup = new THREE.Group();
    this.worldGroup.name = 'maodie_truck_world_group';

    // 1. 圆头耄耋 (Phase 1 Boss -> becomes Golden Phantom ally in Phase 2!)
    this.maodieRig = buildProceduralCat({
      furColor: 0xd9944a,
      bellyColor: 0xf7f1e6,
      earInnerColor: 0xe6a09a,
      pawColor: 0xffffff,
      roundHead: true,
      expression: 'maodie',
      accessories: ['halo'],
      scale: 1.32,
    });
    this.mesh.add(this.maodieRig.root);

    // Golden Ink Aura Ring around 圆头耄耋
    this.goldenAuraRing = new THREE.Mesh(
      this.trackDisposable(new THREE.TorusGeometry(1.42, 0.08, 10, 32)),
      this.trackDisposable(
        new THREE.MeshBasicMaterial({
          color: 0xffcc44,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    this.goldenAuraRing.rotation.x = Math.PI / 2;
    this.goldenAuraRing.position.y = 0.25;
    this.maodieRig.root.add(this.goldenAuraRing);

    // Phantom carrier group used in Phase 2 so Maodie orbits peacefully beside 天命咪!
    this.maodiePhantomGroup = new THREE.Group();
    this.maodiePhantomGroup.visible = false;
    this.worldGroup.add(this.maodiePhantomGroup);

    // 2. Giant 11m 百吨王·大运重卡 (hidden in Phase 1, becomes main Boss mesh in Phase 2!)
    this.bossTruckRig = buildDayunTruck({ scale: 1.0 });
    this.bossTruckRig.root.visible = false;
    this.mesh.add(this.bossTruckRig.root);

    // 3. Smaller Passing Highway Semi-Truck (Phase 1 road flybys outside brick wall)
    this.highwayTruckRig = buildHighwayTruck();
    this.highwayTruckRig.root.visible = false;
    this.worldGroup.add(this.highwayTruckRig.root);
  }

  protected override onInit(ctx: IGameContext): void {
    if (!this.worldGroup.parent) {
      ctx.scene.add(this.worldGroup);
    }
    this.setArenaDecor(this.buildCourtyardHighwayDecor());

    // Listen for player's 舌尝蕉 banana_slip status applied to the Boss Truck!
    this.unsubscribers.push(
      ctx.events.on('status:applied', ({ target, effect }) => {
        if (
          target === 'boss' &&
          effect.effect === 'banana_slip' &&
          this.truckPhaseActive &&
          !this.applyingOwnSlip &&
          !this.truckTilted
        ) {
          this.triggerTruckBananaDriftTilt('天命咪的香蕉皮让百吨王侧倾 35°！');
        }
      }),
    );
  }

  protected override onReset(): void {
    this.clearDynamicPhaseProps();

    // Restore 圆头耄耋 onto this.mesh for Phase 1
    if (this.maodieRig.root.parent !== this.mesh) {
      this.maodiePhantomGroup.remove(this.maodieRig.root);
      this.mesh.add(this.maodieRig.root);
    }
    this.maodieRig.root.position.set(0, 0, 0);
    this.maodieRig.root.rotation.set(0, 0, 0);
    this.maodieRig.root.visible = true;
    this.maodieRig.setExpression('maodie');
    this.maodiePhantomGroup.visible = false;

    this.bossTruckRig.root.visible = false;
    this.highwayTruckRig.root.visible = false;

    this.state.position = { x: 0, y: 0, z: -6.2 };
    this.state.radius = this.config.radius;
    this.state.scale = 1.32;
    this.state.title = this.config.title;

    this.p1Attack = 'p1_idle';
    this.p1Timer = 1.15;
    this.p1Cycle = 0;

    const laneInterval = this.config.arena.truckLanes[0]?.intervalSeconds ?? 16;
    this.highwayCooldown = laneInterval;
    this.highwayActive = false;
    this.highwayPos = { x: -24, y: 0, z: -13.5 };
    this.highwayHitPlayer = false;

    this.truckPhaseActive = false;
    this.wallSmashed = false;
    this.p2Attack = 'p2_idle';
    this.p2Timer = 1.4;
    this.p2Cycle = 0;
    this.suctionActive = false;
    this.chargeHeadlightsFlash = false;
    this.truckLinearSpeed = 0;
    this.truckTargetTilt = 0;
    this.truckTilted = false;
    this.wangcaiExcitement = 0;

    // Reset breakable brick wall chunks back into intact wall formation
    for (const chunk of this.brickChunks) {
      chunk.mesh.position.set(chunk.origin.x, chunk.origin.y, chunk.origin.z);
      chunk.mesh.rotation.set(0, 0, 0);
      chunk.velocity = { x: 0, y: 0, z: 0 };
      chunk.rotVel = { x: 0, y: 0, z: 0 };
    }

    this.activeTrucks = [];
    this.applyStatus('airplane_ears', 999, 1.0, '圆头飞机耳');
  }

  protected override onPlayerCombatEvent(event: CombatEvent): void {
    // Close-range perfect dodge during 全险半挂撞大运冲锋 also causes the 100-ton truck to oversteer-tilt!
    if (
      event.kind === 'perfect_dodge' &&
      this.truckPhaseActive &&
      this.p2Attack === 'p2_full_insurance_charge' &&
      !this.truckTilted
    ) {
      this.triggerTruckBananaDriftTilt('极限液体闪避诱使百吨王紧急甩尾侧倾 35°！');
    }
  }

  protected override onPhase2Enter(): void {
    if (this.truckPhaseActive) return;
    this.truckPhaseActive = true;
    this.highwayActive = false;
    this.highwayTruckRig.root.visible = false;
    this.clearProjectiles();

    // 1. 圆头耄耋 approves of 天命咪 and becomes a peaceful Golden Phantom ally!
    this.mesh.remove(this.maodieRig.root);
    this.maodiePhantomGroup.add(this.maodieRig.root);
    this.maodieRig.root.position.set(0, 0.55, 0);
    this.maodieRig.setExpression('happy');
    this.maodiePhantomGroup.visible = true;

    // 2. Dramatic Red-Brick Wall Smash!
    this.smashRedBrickWall();

    // 3. Swap Boss body to the giant 11m 百吨王·大运重卡 crashing through the north wall!
    this.bossTruckRig.root.visible = true;
    this.state.position = { x: 0, y: 0, z: -13.5 };
    this.state.facingAngle = 0; // Facing +Z straight into the courtyard!
    this.state.radius = 2.55;
    this.state.scale = 1.0;
    this.state.title = '终极灾厄 绝命国道 · 百吨王大运重卡';

    this.p2Attack = 'p2_wall_smash_intro';
    this.p2Timer = 1.25;
    this.truckLinearSpeed = 16;
    this.chargeHeadlightsFlash = true;
    this.wangcaiExcitement = 3.5;

    this.removeStatus('airplane_ears');
    this.applyStatus('truck_magnet', 999, 1.0, '百吨王大卡车自动吸附');

    this.emitAudio('truck_horn', 0.92, 1.0);
    this.emitAudio('truck_impact', 0.85, 1.0);
    this.emitShake(1.0, 0.75);
    this.ctx?.events.emit('camera:truck_whip', {
      truckPosition: { ...this.state.position },
      duration: 1.0,
    });
    this.ctx?.events.emit('combat:event', {
      kind: 'truck_warning',
      timestamp: performance.now(),
      position: { ...this.state.position },
      source: 'truck',
      label: '百吨王·大运重卡破墙入场！',
    });

    this.emitDanmaku('圆头耄耋：「不错……你这个级别的基米，已有资格哈我。但小心身后——」', '#ffd76a', true);
    this.emitDanmaku('⚠️ 警告：百吨王·大运重卡破墙入场！「我以为是减速带！跟我的全险半挂说去吧！」', '#ff3b30', true);

    // Immediately register live boss truck hazard so getActiveTrucks() is active right away!
    this.syncBossTruckHazard();
  }

  protected override onStaggerEnd(): void {
    this.truckTilted = false;
    this.truckTargetTilt = 0;
    if (this.truckPhaseActive) {
      this.p2Attack = 'p2_idle';
      this.p2Timer = 1.1;
    } else {
      this.p1Attack = 'p1_idle';
      this.p1Timer = 0.9;
    }
  }

  protected override onDefeated(): void {
    this.activeTrucks = [];
    this.suctionActive = false;
    this.chargeHeadlightsFlash = false;
    this.wangcaiExcitement = 5.0;
    this.emitAudio('mambo', 1.0, 1.0);
    this.emitVfx('heavy_shockwave', this.elevatedPos(1.5), { color: 0xffd75e, scale: 3.0 });
    this.emitDanmaku('卧槽！天命咪 × 圆头耄耋把百吨王大运重卡震飞上天了！！', '#ffe066', true);
    this.emitDanmaku('耄耋安息，哈气永存！第六根【意吸运】归位！', '#ffaa33', true);
  }

  protected override onUpdateStaggered(dt: number, playerState: PlayerState): void {
    this.updateWangcaiAndBricks(dt);
    this.updateHornRings(dt, playerState);

    if (this.truckPhaseActive) {
      this.truckLinearSpeed = Math.max(0, this.truckLinearSpeed - dt * 14);
      this.suctionActive = false;
      this.bossTruckRig.update(dt, {
        speed: this.truckLinearSpeed,
        suctionActive: false,
        tiltAngle: this.truckTargetTilt,
        headlightFlash: false,
        engineRumble: 0.45,
        exposeWeakBelly: this.truckTilted,
      });
      this.updateMaodiePhantom(dt, playerState);
      this.syncBossTruckHazard();
    } else {
      this.updateHighwayFlyby(dt, playerState);
      this.maodieRig.applyPose({
        airplaneEars: 1.0,
        walkAmount: 0,
        spinosaurusArch: 0.2,
      });
    }
  }

  protected override onUpdate(dt: number, playerState: PlayerState): void {
    this.updateWangcaiAndBricks(dt);
    this.updateHornRings(dt, playerState);
    this.updatePlayerPeels(dt);

    if (!this.truckPhaseActive) {
      this.updatePhase1Maodie(dt, playerState);
      this.updateHighwayFlyby(dt, playerState);
    } else {
      this.updatePhase2DayunTruck(dt, playerState);
      this.updateMaodiePhantom(dt, playerState);
      this.syncBossTruckHazard();
    }
  }

  protected override onDispose(): void {
    this.clearDynamicPhaseProps();
    if (this.ctx) {
      this.ctx.scene.remove(this.worldGroup);
    }
    this.maodieRig.dispose();
    this.bossTruckRig.dispose();
    this.highwayTruckRig.dispose();
    this.brickChunks.length = 0;
    this.wangcaiGroup = null;
    this.wangcaiTail = null;
  }

  // ---------------------------------------------------------------------------
  // Public Inspection & Deterministic Test Helpers
  // ---------------------------------------------------------------------------

  isTruckPhaseActive(): boolean {
    return this.truckPhaseActive;
  }

  isWallSmashed(): boolean {
    return this.wallSmashed;
  }

  isGrilleSuctionActive(): boolean {
    return this.suctionActive;
  }

  isTruckTilted(): boolean {
    return this.truckTilted;
  }

  getTruckTiltAngle(): number {
    return this.truckTargetTilt;
  }

  /** Triggers a Phase 1 highway truck flyby immediately (for tests & scripted pacing) */
  triggerHighwayFlybyNow(): void {
    if (this.truckPhaseActive) return;
    this.startHighwayFlyby();
  }

  /** Drops a banana peel hazard that can cause the 100-ton Dayun Truck to drift-tilt 35°! */
  dropPlayerBananaPeel(pos: Vec3Like): void {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffe033,
      emissive: 0x664d00,
      emissiveIntensity: 0.4,
      roughness: 0.4,
    });
    const geo = new THREE.ConeGeometry(0.22, 0.65, 5);
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Mesh(geo, mat);
      const a = (i / 3) * Math.PI * 2;
      p.position.set(Math.cos(a) * 0.24, 0.14, Math.sin(a) * 0.24);
      p.rotation.z = -Math.cos(a) * 1.15;
      p.rotation.x = Math.sin(a) * 1.15;
      group.add(p);
    }
    group.position.set(pos.x, 0.04, pos.z);
    this.worldGroup.add(group);
    this.playerPeels.push({
      position: { x: pos.x, y: 0, z: pos.z },
      radius: 1.8,
      remaining: 10.0,
      mesh: group,
    });
  }

  /** Starts the Phase 2 全险半挂撞大运冲锋 attack immediately (for combat & tests) */
  startTruckChargeNow(targetPos: Vec3Like, skipTelegraph = false): void {
    if (!this.truckPhaseActive) return;
    const dx = targetPos.x - this.state.position.x;
    const dz = targetPos.z - this.state.position.z;
    const len = Math.hypot(dx, dz) || 1;
    this.chargeDir = { x: dx / len, y: 0, z: dz / len };
    this.state.facingAngle = Math.atan2(dx, dz);
    this.chargeHitPlayer = false;
    this.suctionActive = false;

    if (skipTelegraph) {
      this.p2Attack = 'p2_full_insurance_charge';
      this.p2Timer = 1.6;
      this.chargeHeadlightsFlash = true;
      this.truckLinearSpeed = 22.0;
    } else {
      this.p2Attack = 'p2_charge_telegraph';
      this.p2Timer = 1.05;
      this.chargeHeadlightsFlash = true;
      this.truckLinearSpeed = 2.0;
      this.spawnLaneTelegraph(
        this.state.position,
        this.state.facingAngle,
        24,
        4.2,
        1.05,
        0xff2222,
      );
      this.emitAudio('truck_horn', 1.0, 0.95);
      this.emitDanmaku('⚠️ 全险半挂撞大运冲锋！快放香蕉皮或横滑躲开红车辙！', '#ff4444', true);
    }
  }

  // ---------------------------------------------------------------------------
  // Phase 1: 圆头耄耋残影 AI + Passing Highway Truck
  // ---------------------------------------------------------------------------

  private updatePhase1Maodie(dt: number, playerState: PlayerState): void {
    this.goldenAuraRing.rotation.z += dt * 2.2;
    this.p1Timer -= dt;
    this.state.attackTimer = Math.max(0, this.p1Timer);
    this.state.currentAttack = this.p1Attack;

    switch (this.p1Attack) {
      case 'p1_idle': {
        this.state.position.y = Math.max(0, this.state.position.y - dt * 8);
        const dist = this.distanceTo(playerState.position);
        const angle = this.angleTo(playerState.position);
        this.state.facingAngle = angle;

        // Intense cat-to-cat circling standoff ("王不见王")
        const strafe = Math.sin(this.elapsed * 1.3) >= 0 ? 1 : -1;
        const dx = playerState.position.x - this.state.position.x;
        const dz = playerState.position.z - this.state.position.z;
        const len = Math.max(0.1, dist);
        const approach = dist > 5.2 ? 0.85 : dist < 3.0 ? -0.4 : 0.1;
        const speed = this.config.baseSpeed * 0.72;
        this.state.velocity.x = ((dx / len) * approach - (dz / len) * strafe * 0.75) * speed;
        this.state.velocity.z = ((dz / len) * approach + (dx / len) * strafe * 0.75) * speed;
        this.state.position.x += this.state.velocity.x * dt;
        this.state.position.z += this.state.velocity.z * dt;
        this.applyArenaClamp();

        if (this.p1Timer <= 0) {
          this.choosePhase1Attack(playerState);
        }
        break;
      }

      case 'p1_bogu_leap': {
        // Leap onto top tier of 博古架!
        const dx = BOGU_SHELF_POS.x - this.state.position.x;
        const dz = BOGU_SHELF_POS.z - this.state.position.z;
        this.state.position.x += dx * Math.min(1, dt * 6);
        this.state.position.z += dz * Math.min(1, dt * 6);
        this.state.position.y += (BOGU_TOP_Y - this.state.position.y) * Math.min(1, dt * 7);
        this.state.facingAngle = this.angleTo(playerState.position);

        if (this.p1Timer <= 0) {
          // Fire 5 golden Haqi waves from atop the 博古架, then swoop!
          this.fireGoldenHaqiFan(playerState);
          this.p1Attack = 'p1_bogu_swoop';
          this.p1Timer = 0.85;
          this.swoopHitPlayer = false;
          const sdx = playerState.position.x - this.state.position.x;
          const sdz = playerState.position.z - this.state.position.z;
          const slen = Math.hypot(sdx, sdz) || 1;
          this.swoopDir = { x: sdx / slen, y: 0, z: sdz / slen };
          this.emitAudio('haqi_hiss', 1.15, 0.9);
        }
        break;
      }

      case 'p1_bogu_swoop': {
        this.state.position.x += this.swoopDir.x * 16.5 * dt;
        this.state.position.z += this.swoopDir.z * 16.5 * dt;
        this.state.position.y = Math.max(0, this.state.position.y - dt * 5.2);
        this.applyArenaClamp();

        if (!this.swoopHitPlayer && this.distanceTo(playerState.position) <= this.state.radius + playerState.radius + 0.5) {
          this.swoopHitPlayer = true;
          this.dealDamageToPlayer(19, '博古架战神俯冲', {
            knockback: 9,
            direction: this.swoopDir,
          });
        }

        if (this.p1Timer <= 0) {
          this.state.position.y = 0;
          this.p1Attack = 'p1_idle';
          this.p1Timer = 1.15;
        }
        break;
      }

      case 'p1_paw_combo': {
        this.moveToward(playerState.position, 8.2, dt);
        this.pawSwingTimer -= dt;
        if (this.pawSwingTimer <= 0 && this.pawSwingsLeft > 0) {
          this.pawSwingTimer = 0.22;
          this.pawSwingsLeft--;
          this.emitAudio('air_paw', 0.95 + (5 - this.pawSwingsLeft) * 0.08, 0.8);
          if (this.distanceTo(playerState.position) <= 3.1) {
            this.dealDamageToPlayer(9, '祖师九连猫拳', { knockback: 3.5 });
          }
        }
        if (this.p1Timer <= 0) {
          this.p1Attack = 'p1_laowu_slam';
          this.p1Timer = 0.65;
          this.spawnConeTelegraph(this.state.position, this.state.facingAngle, 5.4, Math.PI * 0.55, 0.55, 0xffaa33);
          this.emitAudio('laowu_howl', 0.95, 0.85);
        }
        break;
      }

      case 'p1_laowu_slam': {
        this.state.velocity = { x: 0, y: 0, z: 0 };
        if (this.p1Timer <= 0) {
          this.emitAudio('laowu_slam', 0.9, 1.0);
          this.emitVfx('ground_slam', this.state.position, { color: 0xffcc44, scale: 1.8 });
          this.emitShake(0.5, 0.3);
          if (this.distanceTo(playerState.position) <= 5.6) {
            this.dealDamageToPlayer(24, '圆头耄耋·老吴撼地掌', { knockback: 10, isHeavy: true });
          }
          this.p1Attack = 'p1_idle';
          this.p1Timer = 1.3;
        }
        break;
      }
    }

    // Permanent round-head 飞机耳 pose for 圆头耄耋!
    const speedMag = Math.hypot(this.state.velocity.x, this.state.velocity.z);
    this.maodieRig.applyPose({
      walkCycle: this.elapsed * 11,
      walkAmount: Math.min(1, speedMag / 5.5),
      airplaneEars: 1.0,
      spinosaurusArch: this.p1Attack === 'p1_laowu_slam' ? 0.85 : 0.35,
      pawSwipe: this.p1Attack === 'p1_paw_combo' ? Math.sin(this.elapsed * 32) : 0,
      jawOpen: this.p1Attack === 'p1_bogu_leap' ? 0.85 : 0.2,
      tailWagPhase: this.elapsed * 7,
      tailPuff: 0.8,
    });
  }

  private choosePhase1Attack(playerState: PlayerState): void {
    const seq: Phase1Attack[] = ['p1_bogu_leap', 'p1_paw_combo', 'p1_bogu_leap'];
    const next = seq[this.p1Cycle % seq.length];
    this.p1Cycle++;

    if (next === 'p1_bogu_leap') {
      this.p1Attack = 'p1_bogu_leap';
      this.p1Timer = 0.85;
      this.emitDanmaku('圆头耄耋跃上博古架！「按理来说，你这个级别的基米还无权哈我！」', '#ffd76a');
    } else {
      this.p1Attack = 'p1_paw_combo';
      this.p1Timer = 1.25;
      this.pawSwingsLeft = 5;
      this.pawSwingTimer = 0.1;
      this.state.facingAngle = this.angleTo(playerState.position);
      this.emitDanmaku('祖师九连猫拳接老吴撼地掌！', '#ffaa44');
    }
  }

  private fireGoldenHaqiFan(playerState: PlayerState): void {
    const baseAngle = this.angleTo(playerState.position);
    for (let i = -2; i <= 2; i++) {
      const ang = baseAngle + i * 0.24;
      this.spawnProjectile({
        position: {
          x: this.state.position.x + Math.sin(ang) * 0.9,
          y: 1.15,
          z: this.state.position.z + Math.cos(ang) * 0.9,
        },
        velocity: { x: Math.sin(ang) * 10.5, y: 0, z: Math.cos(ang) * 10.5 },
        radius: 0.48,
        damage: 14,
        knockback: 5.5,
        attackName: '博古架金色哈气圣波',
        maxLifetime: 2.4,
        color: 0xffd75e,
        shape: 'disc',
        spinSpeed: 9,
      });
    }
  }

  private startHighwayFlyby(): void {
    const lane = this.config.arena.truckLanes[0];
    this.highwayActive = true;
    this.highwayHitPlayer = false;
    this.highwayPos = {
      x: lane?.start.x ?? -24,
      y: 0,
      z: lane?.start.z ?? -13.5,
    };
    this.highwayTruckRig.root.visible = true;
    this.highwayTruckRig.root.position.set(this.highwayPos.x, 0, this.highwayPos.z);
    this.highwayTruckRig.root.rotation.y = Math.PI / 2; // Traveling along +X!
    this.wangcaiExcitement = 2.0;

    this.emitAudio('truck_horn', 1.05, 0.95);
    this.ctx?.events.emit('camera:truck_whip', {
      truckPosition: { ...this.highwayPos },
      duration: 0.65,
    });
    this.ctx?.events.emit('combat:event', {
      kind: 'truck_warning',
      timestamp: performance.now(),
      position: { ...this.highwayPos },
      source: 'truck',
      label: '绝命国道重卡过境！自动吸附启动！',
    });
    this.emitDanmaku('⚠️ 绝命国道大运呼啸而过！大卡车自动吸附拉扯中！快抓紧博古架！', '#ff5544', true);
    this.syncHighwayTruckHazard();
  }

  private updateHighwayFlyby(dt: number, playerState: PlayerState): void {
    const lane = this.config.arena.truckLanes[0];
    const interval = lane?.intervalSeconds ?? 16;
    const speed = lane?.speed ?? 24;
    const endX = lane?.end.x ?? 24;

    if (!this.highwayActive) {
      this.highwayCooldown -= dt;
      if (this.highwayCooldown <= 0) {
        this.highwayCooldown = interval;
        this.startHighwayFlyby();
      }
      return;
    }

    this.highwayPos.x += speed * dt;
    this.highwayTruckRig.root.position.set(this.highwayPos.x, 0, this.highwayPos.z);
    this.highwayTruckRig.update(dt, {
      speed,
      suctionActive: true,
      suctionIntensity: 0.85,
      headlightFlash: true,
      engineRumble: 0.5,
    });
    this.syncHighwayTruckHazard();

    if (!this.highwayHitPlayer) {
      const dist = Math.hypot(
        playerState.position.x - this.highwayPos.x,
        playerState.position.z - this.highwayPos.z,
      );
      if (dist <= 3.2) {
        this.highwayHitPlayer = true;
        this.emitAudio('truck_impact', 1.0, 0.95);
        this.dealDamageToPlayer(28, '国道大运刮擦', {
          knockback: 14,
          source: 'truck',
          direction: { x: 1, y: 0, z: 0.5 },
        });
      }
    }

    if (this.highwayPos.x >= endX) {
      this.highwayActive = false;
      this.highwayTruckRig.root.visible = false;
      this.activeTrucks = [];
    }
  }

  private syncHighwayTruckHazard(): void {
    const lane = this.config.arena.truckLanes[0];
    const hazard: TruckHazardState = {
      id: 'highway_flyby_truck',
      position: { ...this.highwayPos },
      velocity: { x: lane?.speed ?? 24, y: 0, z: 0 },
      direction: { x: 1, y: 0, z: 0 },
      radius: 2.2,
      length: 8.0,
      width: lane?.width ?? 3.2,
      magnetRadius: lane?.magnetRadius ?? 18,
      magnetStrength: lane?.magnetStrength ?? 11.5,
      damage: 28,
      active: this.highwayActive,
      label: '国道疾驰大运',
    };
    this.activeTrucks = this.highwayActive ? [hazard] : [];
  }

  // ---------------------------------------------------------------------------
  // Phase 2: 百吨王 · 大运重卡 AI
  // ---------------------------------------------------------------------------

  private updatePhase2DayunTruck(dt: number, playerState: PlayerState): void {
    this.p2Timer -= dt;
    this.state.attackTimer = Math.max(0, this.p2Timer);
    this.state.currentAttack = this.p2Attack;
    this.suctionBumperCooldown = Math.max(0, this.suctionBumperCooldown - dt);

    switch (this.p2Attack) {
      case 'p2_wall_smash_intro': {
        // Crash into courtyard down to z = -6.0
        this.state.position.z += 6.2 * dt;
        this.truckLinearSpeed = 14;
        if (this.p2Timer <= 0 || this.state.position.z >= -6.0) {
          this.state.position.z = Math.min(-5.8, this.state.position.z);
          this.chargeHeadlightsFlash = false;
          this.truckLinearSpeed = 0;
          this.p2Attack = 'p2_idle';
          this.p2Timer = 1.1;
        }
        break;
      }

      case 'p2_idle': {
        // Slowly turn chrome front grille toward 天命咪 with menacing diesel rumble
        const desiredAngle = this.angleTo(playerState.position);
        this.state.facingAngle = this.lerpAngle(this.state.facingAngle, desiredAngle, dt * 2.2);
        this.truckLinearSpeed = 2.0;
        this.suctionActive = false;
        this.chargeHeadlightsFlash = false;

        if (this.p2Timer <= 0) {
          this.choosePhase2Attack(playerState);
        }
        break;
      }

      case 'p2_grille_suction': {
        // 4.0s Black-Hole Grille Suction! Huge magnetRadius = 22, magnetStrength = 14.5!
        this.suctionActive = true;
        this.truckLinearSpeed = 0;
        const desiredAngle = this.angleTo(playerState.position);
        this.state.facingAngle = this.lerpAngle(this.state.facingAngle, desiredAngle, dt * 1.4);

        this.suctionVfxTimer -= dt;
        if (this.suctionVfxTimer <= 0) {
          this.suctionVfxTimer = 0.25;
          const grillePos = this.getFrontGrilleWorldPos();
          this.emitVfx('truck_magnet_lines', grillePos, {
            targetPosition: { ...playerState.position },
            color: 0xff2244,
            scale: 1.5,
          });
        }

        // If 天命咪 gets sucked all the way into the bumper/grille, smash!
        const grillePos = this.getFrontGrilleWorldPos();
        const distGrille = Math.hypot(
          playerState.position.x - grillePos.x,
          playerState.position.z - grillePos.z,
        );
        if (distGrille <= 2.35 && this.suctionBumperCooldown <= 0) {
          this.suctionBumperCooldown = 1.1;
          this.emitAudio('truck_impact', 0.95, 1.0);
          this.dealDamageToPlayer(24, '黑洞格栅吸撞减速带', {
            knockback: 13,
            source: 'truck',
            isHeavy: true,
          });
          this.emitDanmaku('我以为是减速带！！天命咪被吸到进气格栅上了！', '#ff3b30', true);
        }

        if (this.p2Timer <= 0) {
          this.suctionActive = false;
          this.p2Attack = 'p2_idle';
          this.p2Timer = 1.15;
        }
        break;
      }

      case 'p2_charge_telegraph': {
        this.chargeHeadlightsFlash = true;
        this.truckLinearSpeed = 3.0;
        if (this.p2Timer <= 0) {
          this.p2Attack = 'p2_full_insurance_charge';
          this.p2Timer = 1.55;
          this.truckLinearSpeed = 22.0;
          this.emitAudio('truck_horn', 0.88, 1.0);
        }
        break;
      }

      case 'p2_full_insurance_charge': {
        const chargeSpeed = 22.0;
        this.truckLinearSpeed = chargeSpeed;
        this.state.velocity.x = this.chargeDir.x * chargeSpeed;
        this.state.velocity.z = this.chargeDir.z * chargeSpeed;
        this.state.position.x += this.state.velocity.x * dt;
        this.state.position.z += this.state.velocity.z * dt;
        this.applyArenaClamp();

        // COUNTERPLAY CHECK: Did the 100-ton truck hit a banana peel?!
        for (let i = this.playerPeels.length - 1; i >= 0; i--) {
          const peel = this.playerPeels[i];
          const distPeel = Math.hypot(
            this.state.position.x - peel.position.x,
            this.state.position.z - peel.position.z,
          );
          if (distPeel <= peel.radius + 2.4) {
            this.removePeelAt(i);
            this.triggerTruckBananaDriftTilt('百吨王踩到香蕉皮漂移侧倾 35°！底盘弱点暴露！');
            return;
          }
        }

        // Check bumper collision with player
        if (!this.chargeHitPlayer) {
          const distPlayer = this.distanceTo(playerState.position);
          if (distPlayer <= this.state.radius + playerState.radius + 0.7) {
            this.chargeHitPlayer = true;
            this.emitAudio('truck_impact', 0.85, 1.0);
            this.emitShake(0.85, 0.45);
            this.dealDamageToPlayer(32, '全险半挂·撞大运冲锋', {
              knockback: 16,
              direction: this.chargeDir,
              source: 'truck',
              isHeavy: true,
            });
            this.emitDanmaku('跟我的全险半挂说去吧！！', '#ff3b30', true);
          }
        }

        if (this.p2Timer <= 0) {
          this.state.velocity = { x: 0, y: 0, z: 0 };
          this.chargeHeadlightsFlash = false;
          this.p2Attack = 'p2_idle';
          this.p2Timer = 1.25;
        }
        break;
      }

      case 'p2_gutter_drift': {
        // 百吨王排水渠漂移 — wide sweeping circle around the courtyard dropping 4 exploding crates!
        this.driftAngle += dt * 1.45;
        const rx = Math.cos(this.driftAngle) * 11.2;
        const rz = Math.sin(this.driftAngle) * 9.5;
        const dx = rx - this.state.position.x;
        const dz = rz - this.state.position.z;
        this.state.position.x += dx * Math.min(1, dt * 3.8);
        this.state.position.z += dz * Math.min(1, dt * 3.8);
        this.state.facingAngle = Math.atan2(dx, dz) + 0.38; // Drift slip angle!
        this.truckLinearSpeed = 16.5;
        this.truckTargetTilt = 0.16;

        this.driftBoxTimer -= dt;
        if (this.driftBoxTimer <= 0 && this.driftBoxesDropped < 4) {
          this.driftBoxTimer = 0.65;
          this.driftBoxesDropped++;
          const toPlayerAngle = this.angleTo(playerState.position);
          this.spawnProjectile({
            position: { x: this.state.position.x, y: 1.4, z: this.state.position.z },
            velocity: {
              x: Math.sin(toPlayerAngle) * 9.5,
              y: 4.5,
              z: Math.cos(toPlayerAngle) * 9.5,
            },
            radius: 0.72,
            damage: 16,
            knockback: 8,
            attackName: '百吨王甩飞爆裂快递箱',
            maxLifetime: 2.2,
            gravity: 11.0,
            color: 0xd99b52,
            shape: 'bowl',
            spinSpeed: 8,
          });
        }

        if (this.p2Timer <= 0) {
          this.truckTargetTilt = 0;
          this.p2Attack = 'p2_idle';
          this.p2Timer = 1.2;
        }
        break;
      }

      case 'p2_air_horn_shockwave': {
        this.truckLinearSpeed = 0;
        this.hornRingTimer -= dt;
        if (this.hornRingTimer <= 0 && this.hornRingsFired < 3) {
          this.hornRingTimer = 0.65;
          this.hornRingsFired++;
          this.spawnHornShockwaveRing();
          this.emitAudio('truck_horn', 0.9 + this.hornRingsFired * 0.08, 0.95);
          this.emitShake(0.45, 0.25);
        }

        if (this.p2Timer <= 0) {
          this.p2Attack = 'p2_idle';
          this.p2Timer = 1.2;
        }
        break;
      }
    }

    // Update 3D Dayun Truck animations (6 wheels, black-hole vortex, 35° tilt, headlights)
    this.bossTruckRig.update(dt, {
      speed: this.truckLinearSpeed,
      suctionActive: this.suctionActive,
      suctionIntensity: this.suctionActive ? 1.0 : 0.0,
      tiltAngle: this.truckTargetTilt,
      headlightFlash: this.chargeHeadlightsFlash,
      engineRumble: this.suctionActive ? 0.95 : 0.3,
      exposeWeakBelly: this.truckTilted,
    });
  }

  private choosePhase2Attack(playerState: PlayerState): void {
    const seq: Phase2Attack[] = [
      'p2_grille_suction',
      'p2_charge_telegraph',
      'p2_air_horn_shockwave',
      'p2_gutter_drift',
    ];
    const next = seq[this.p2Cycle % seq.length];
    this.p2Cycle++;

    switch (next) {
      case 'p2_grille_suction':
        this.p2Attack = 'p2_grille_suction';
        this.p2Timer = 4.0;
        this.suctionActive = true;
        this.suctionVfxTimer = 0;
        this.emitAudio('truck_horn', 0.82, 1.0);
        this.ctx?.events.emit('combat:event', {
          kind: 'truck_magnet_pull',
          timestamp: performance.now(),
          position: this.getFrontGrilleWorldPos(),
          source: 'truck',
          label: '黑洞格栅强制大卡车自动吸附！',
        });
        this.emitDanmaku('⚠️ 黑洞格栅开启！大卡车自动吸附 4 秒！快横向液体滑步！', '#ff2244', true);
        break;

      case 'p2_charge_telegraph':
        this.startTruckChargeNow(playerState.position, false);
        break;

      case 'p2_gutter_drift':
        this.p2Attack = 'p2_gutter_drift';
        this.p2Timer = 2.9;
        this.driftAngle = Math.atan2(this.state.position.z, this.state.position.x);
        this.driftBoxesDropped = 0;
        this.driftBoxTimer = 0.25;
        this.emitAudio('truck_horn', 1.05, 0.85);
        this.emitDanmaku('百吨王排水渠过弯漂移！！', '#ff8833', true);
        break;

      case 'p2_air_horn_shockwave':
        this.p2Attack = 'p2_air_horn_shockwave';
        this.p2Timer = 2.25;
        this.hornRingsFired = 0;
        this.hornRingTimer = 0.15;
        this.emitDanmaku('震天双音气喇叭 3 连冲击波！！HONK——HONK——', '#ffdd44', true);
        break;

      default:
        this.p2Attack = 'p2_idle';
        this.p2Timer = 1.0;
        break;
    }
  }

  /**
   * Signature Boss 6 Counterplay:
   * 100-ton Dayun Truck hilariously drifts & tilts 35° on a banana peel,
   * exposing its glowing red-hot weak belly for 3.5s (2.0x damage)!
   */
  private triggerTruckBananaDriftTilt(message: string): void {
    this.truckTilted = true;
    this.truckTargetTilt = TILT_35_DEG_RAD;
    this.suctionActive = false;
    this.chargeHeadlightsFlash = false;
    this.state.velocity = { x: 0, y: 0, z: 0 };
    this.wangcaiExcitement = 3.0;

    this.emitAudio('banana_slip', 0.72, 1.0);
    this.emitVfx('dust_puff', this.state.position, { color: 0xffd75e, scale: 2.4 });
    this.emitVfx('floating_text', this.elevatedPos(3.2), {
      color: 0xffe033,
      text: '百吨王侧倾 35°！弱点暴露！',
    });

    this.applyingOwnSlip = true;
    this.triggerStagger(3.5, message, 'banana_slip', 2.0);
    this.applyingOwnSlip = false;
  }

  private syncBossTruckHazard(): void {
    const fwdX = Math.sin(this.state.facingAngle);
    const fwdZ = Math.cos(this.state.facingAngle);
    const grillePos = this.getFrontGrilleWorldPos();

    const bossTruckHazard: TruckHazardState = {
      id: 'boss_dayun_100t',
      position: grillePos,
      velocity: { ...this.state.velocity },
      direction: { x: fwdX, y: 0, z: fwdZ },
      radius: 2.6,
      length: 11.0,
      width: 3.6,
      magnetRadius: this.suctionActive ? 22.0 : 18.0,
      magnetStrength: this.truckTilted ? 0 : this.suctionActive ? 14.5 : 10.0,
      damage: 30,
      active: this.state.alive && this.truckPhaseActive && !this.truckTilted,
      label: this.suctionActive ? '百吨王黑洞格栅强吸' : '百吨王·大运重卡',
    };
    this.activeTrucks = [bossTruckHazard];
  }

  private getFrontGrilleWorldPos(): Vec3Like {
    const fwdX = Math.sin(this.state.facingAngle);
    const fwdZ = Math.cos(this.state.facingAngle);
    return {
      x: this.state.position.x + fwdX * 4.8,
      y: 1.5,
      z: this.state.position.z + fwdZ * 4.8,
    };
  }

  private updateMaodiePhantom(dt: number, playerState: PlayerState): void {
    this.phantomOrbitAngle += dt * 1.65;
    const px = playerState.position.x + Math.cos(this.phantomOrbitAngle) * 2.1;
    const pz = playerState.position.z + Math.sin(this.phantomOrbitAngle) * 2.1;
    const py = 0.65 + Math.sin(this.elapsed * 3.5) * 0.25;
    this.maodiePhantomGroup.position.set(px, py, pz);
    this.maodiePhantomGroup.rotation.y = Math.atan2(
      this.state.position.x - px,
      this.state.position.z - pz,
    );
    this.goldenAuraRing.rotation.z += dt * 3.0;

    this.maodieRig.applyPose({
      airplaneEars: 0.75,
      tailWagPhase: this.elapsed * 6,
      walkAmount: 0.2,
    });

    // Periodic golden spirit cheer from 圆头耄耋!
    this.phantomCheerTimer -= dt;
    if (this.phantomCheerTimer <= 0) {
      this.phantomCheerTimer = 7.5;
      this.emitVfx('haqi_wave', { x: px, y: 1.0, z: pz }, { color: 0xffd75e, scale: 0.9 });
      this.emitDanmaku('圆头耄耋残影护法：「哈气稳住！莫被大运吸走！」', '#ffe066');
    }
  }

  // ---------------------------------------------------------------------------
  // Arena Decor: 白手套院子 × 博古架 × Breakable Red-Brick Wall × 绝命国道 × 马犬旺财
  // ---------------------------------------------------------------------------

  private buildCourtyardHighwayDecor(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'baishoutao_courtyard_decor';
    this.brickChunks.length = 0;

    // 1. Iconic 3-Tier Wooden 博古架 (Curio Shelf) at (0, 0, -4.5)
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c361e, roughness: 0.78 });
    const vaseMat = new THREE.MeshStandardMaterial({ color: 0x2d7ea8, roughness: 0.28, metalness: 0.15 });
    const bowlMat = new THREE.MeshStandardMaterial({ color: 0xd98a3b, roughness: 0.5 });

    const shelfGroup = new THREE.Group();
    shelfGroup.position.set(BOGU_SHELF_POS.x, 0, BOGU_SHELF_POS.z);

    // 4 vertical corner posts
    const postGeo = new THREE.BoxGeometry(0.18, 3.3, 0.18);
    for (const [px, pz] of [
      [-1.55, -0.55],
      [1.55, -0.55],
      [-1.55, 0.55],
      [1.55, 0.55],
    ]) {
      const post = new THREE.Mesh(postGeo, woodMat);
      post.position.set(px, 1.65, pz);
      post.castShadow = true;
      shelfGroup.add(post);
    }
    // 3 open tiers + top plank
    const plankGeo = new THREE.BoxGeometry(3.35, 0.14, 1.35);
    for (const ty of [0.95, 2.05, 3.2]) {
      const plank = new THREE.Mesh(plankGeo, woodMat);
      plank.position.set(0, ty, 0);
      plank.castShadow = true;
      plank.receiveShadow = true;
      shelfGroup.add(plank);
    }
    // Decorative blue porcelain vase & cat food bowl on the curio shelf
    const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.55, 12), vaseMat);
    vase.position.set(-0.9, 1.3, 0);
    const shelfBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.16, 12), bowlMat);
    shelfBowl.position.set(0.85, 2.2, 0);
    shelfGroup.add(vase, shelfBowl);
    group.add(shelfGroup);

    // 2. Scattered Cat Food Bags near courtyard edges
    const bagMat = new THREE.MeshStandardMaterial({ color: 0xe3b859, roughness: 0.85 });
    const bagGeo = new THREE.BoxGeometry(0.85, 1.05, 0.55);
    for (const [bx, bz] of [
      [-5.5, -6.5],
      [5.8, -6.2],
      [-9.5, 4.5],
    ]) {
      const bag = new THREE.Mesh(bagGeo, bagMat);
      bag.position.set(bx, 0.52, bz);
      bag.rotation.y = bx * 0.2;
      bag.castShadow = true;
      group.add(bag);
    }

    // 3. Dark 绝命国道 (Highway) behind north wall (z = -11.0 to -16.5)
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x181a1f, roughness: 0.92 });
    const road = new THREE.Mesh(new THREE.PlaneGeometry(54, 6.2), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.02, -13.6);
    road.receiveShadow = true;
    group.add(road);

    // Glowing yellow highway center dashes
    const yellowLineMat = new THREE.MeshBasicMaterial({ color: 0xffd738 });
    const dashGeo = new THREE.PlaneGeometry(2.6, 0.22);
    for (let x = -22; x <= 22; x += 4.8) {
      const dash = new THREE.Mesh(dashGeo, yellowLineMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(x, 0.035, -13.6);
      group.add(dash);
    }

    // Reflective roadside signposts along the highway
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x888e99, metalness: 0.7 });
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xffcc00,
      emissive: 0x553300,
      emissiveIntensity: 0.5,
    });
    for (const sx of [-13.5, 13.5]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.2, 8), poleMat);
      pole.position.set(sx, 1.6, -10.8);
      const board = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 0.1), signMat);
      board.position.set(sx, 3.0, -10.8);
      board.rotation.z = Math.PI / 4;
      group.add(pole, board);
    }

    // 4. Breakable Red-Brick Courtyard Wall (z = -10.2) — explodes in Phase 2!
    const brickMat = new THREE.MeshStandardMaterial({ color: 0x9b3b2e, roughness: 0.88 });
    const brickGeo = new THREE.BoxGeometry(2.05, 0.95, 0.55);
    for (let row = 0; row < 3; row++) {
      for (let col = -4; col <= 4; col++) {
        const bx = col * 2.15 + (row % 2 === 0 ? 0 : 0.45);
        const by = 0.48 + row * 0.98;
        const bz = -10.2;
        const brick = new THREE.Mesh(brickGeo, brickMat);
        brick.position.set(bx, by, bz);
        brick.castShadow = true;
        brick.receiveShadow = true;
        group.add(brick);

        this.brickChunks.push({
          mesh: brick,
          origin: { x: bx, y: by, z: bz },
          velocity: { x: 0, y: 0, z: 0 },
          rotVel: { x: 0, y: 0, z: 0 },
        });
      }
    }

    // 5. Procedural 3D 马犬旺财 (Malinois Dog) spectating at the courtyard gate!
    const dogGroup = new THREE.Group();
    dogGroup.position.set(-13.5, 0, -8.2);
    dogGroup.rotation.y = 0.65;

    const fawnMat = new THREE.MeshStandardMaterial({ color: 0xb98249, roughness: 0.78 });
    const blackMaskMat = new THREE.MeshStandardMaterial({ color: 0x1d1815, roughness: 0.72 });

    const dogBody = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.72, 1.65), fawnMat);
    dogBody.position.set(0, 0.96, 0);
    dogBody.castShadow = true;
    const dogHead = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.5, 0.62), fawnMat);
    dogHead.position.set(0, 1.48, 0.9);
    const dogSnout = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.46), blackMaskMat);
    dogSnout.position.set(0, 1.38, 1.32);

    const earGeo = new THREE.ConeGeometry(0.14, 0.36, 4);
    const dogEarL = new THREE.Mesh(earGeo, blackMaskMat);
    dogEarL.position.set(-0.18, 1.86, 0.85);
    const dogEarR = new THREE.Mesh(earGeo, blackMaskMat);
    dogEarR.position.set(0.18, 1.86, 0.85);

    const legGeo = new THREE.CylinderGeometry(0.1, 0.08, 0.85, 8);
    for (const [lx, lz] of [
      [-0.26, 0.56],
      [0.26, 0.56],
      [-0.26, -0.56],
      [0.26, -0.56],
    ]) {
      const leg = new THREE.Mesh(legGeo, fawnMat);
      leg.position.set(lx, 0.44, lz);
      dogGroup.add(leg);
    }

    const dogTail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.75, 8), blackMaskMat);
    dogTail.position.set(0, 1.15, -0.95);
    dogTail.rotation.x = -0.7;
    dogGroup.add(dogBody, dogHead, dogSnout, dogEarL, dogEarR, dogTail);
    group.add(dogGroup);

    this.wangcaiGroup = dogGroup;
    this.wangcaiTail = dogTail;

    return group;
  }

  private smashRedBrickWall(): void {
    this.wallSmashed = true;
    for (let i = 0; i < this.brickChunks.length; i++) {
      const chunk = this.brickChunks[i];
      const spreadX = chunk.origin.x * 1.15 + ((i % 3) - 1) * 3.2;
      chunk.velocity = {
        x: spreadX,
        y: 5.5 + (i % 4) * 2.1,
        z: 9.0 + (i % 5) * 2.4,
      };
      chunk.rotVel = {
        x: 4.5 + (i % 3) * 2.0,
        y: 3.0 - (i % 2) * 6.0,
        z: 5.0,
      };
    }
  }

  private updateWangcaiAndBricks(dt: number): void {
    // Animate flying bricks after wall-smash!
    if (this.wallSmashed) {
      for (const chunk of this.brickChunks) {
        if (chunk.mesh.position.y > 0.35 || chunk.velocity.y > 0) {
          chunk.velocity.y -= 18 * dt;
          chunk.mesh.position.x += chunk.velocity.x * dt;
          chunk.mesh.position.y = Math.max(0.32, chunk.mesh.position.y + chunk.velocity.y * dt);
          chunk.mesh.position.z += chunk.velocity.z * dt;
          chunk.mesh.rotation.x += chunk.rotVel.x * dt;
          chunk.mesh.rotation.y += chunk.rotVel.y * dt;
          chunk.mesh.rotation.z += chunk.rotVel.z * dt;
          if (chunk.mesh.position.y <= 0.33) {
            chunk.velocity.x *= 0.4;
            chunk.velocity.z *= 0.4;
            chunk.velocity.y = 0;
          }
        }
      }
    }

    // Animate 马犬旺财 spectating & hopping excitedly!
    if (this.wangcaiGroup && this.wangcaiTail) {
      this.wangcaiExcitement = Math.max(0, this.wangcaiExcitement - dt);
      const wagSpeed = this.wangcaiExcitement > 0 ? 18 : 7;
      this.wangcaiTail.rotation.z = Math.sin(this.elapsed * wagSpeed) * 0.55;
      this.wangcaiGroup.position.y =
        this.wangcaiExcitement > 0 ? Math.abs(Math.sin(this.elapsed * 12)) * 0.55 : 0;
    }
  }

  private spawnHornShockwaveRing(): void {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(1.0, 0.22, 10, 44),
      new THREE.MeshBasicMaterial({
        color: 0xff4433,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(this.state.position.x, 0.8, this.state.position.z);
    this.worldGroup.add(mesh);

    this.hornRings.push({
      origin: { ...this.state.position },
      currentRadius: 2.0,
      maxRadius: 21.0,
      speed: 13.0,
      hitPlayer: false,
      mesh,
    });
  }

  private updateHornRings(dt: number, playerState: PlayerState): void {
    for (let i = this.hornRings.length - 1; i >= 0; i--) {
      const ring = this.hornRings[i];
      ring.currentRadius += ring.speed * dt;
      ring.mesh.scale.set(ring.currentRadius, ring.currentRadius, 1);

      if (!ring.hitPlayer) {
        const dist = Math.hypot(
          playerState.position.x - ring.origin.x,
          playerState.position.z - ring.origin.z,
        );
        if (Math.abs(dist - ring.currentRadius) <= 0.95) {
          ring.hitPlayer = true;
          this.dealDamageToPlayer(18, '百吨王震天气喇叭', {
            knockback: 10,
            source: 'truck',
            direction: {
              x: playerState.position.x - ring.origin.x,
              y: 0,
              z: playerState.position.z - ring.origin.z,
            },
          });
        }
      }

      if (ring.currentRadius >= ring.maxRadius) {
        this.worldGroup.remove(ring.mesh);
        ring.mesh.geometry.dispose();
        (ring.mesh.material as THREE.Material).dispose();
        this.hornRings.splice(i, 1);
      }
    }
  }

  private updatePlayerPeels(dt: number): void {
    for (let i = this.playerPeels.length - 1; i >= 0; i--) {
      const peel = this.playerPeels[i];
      peel.remaining -= dt;
      peel.mesh.rotation.y += dt * 1.2;
      if (peel.remaining <= 0) {
        this.removePeelAt(i);
      }
    }
  }

  private removePeelAt(index: number): void {
    const peel = this.playerPeels[index];
    this.worldGroup.remove(peel.mesh);
    this.disposeObject3D(peel.mesh);
    this.playerPeels.splice(index, 1);
  }

  private clearDynamicPhaseProps(): void {
    for (const ring of this.hornRings) {
      this.worldGroup.remove(ring.mesh);
      ring.mesh.geometry.dispose();
      (ring.mesh.material as THREE.Material).dispose();
    }
    this.hornRings.length = 0;

    while (this.playerPeels.length > 0) {
      this.removePeelAt(this.playerPeels.length - 1);
    }
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = b - a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * Math.min(1, t);
  }
}

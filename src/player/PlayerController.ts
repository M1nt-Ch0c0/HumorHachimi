import * as THREE from 'three';
import {
  buildProceduralCat,
  type CatFaceExpression,
  type ProceduralCatRig,
} from '@/core/ProceduralCatBuilder';
import { computeRootBonuses, type PlayerRootBonuses } from '@/player/SixRoots';
import type {
  BossState,
  DamagePacket,
  IGameContext,
  IPlayerController,
  MemeStatusEffect,
  PlayerState,
  StatusEffectInstance,
  Vec3Like,
} from '@/types/game';

interface BananaPeelTrap {
  id: string;
  position: Vec3Like;
  remaining: number;
  mesh: THREE.Group;
}

interface FreshFoodPickup {
  id: string;
  position: Vec3Like;
  remaining: number;
  mesh: THREE.Group;
}

interface PendingHeavyWave {
  timer: number;
  origin: Vec3Like;
  direction: Vec3Like;
  damage: number;
  radius: number;
}

const LIGHT_COMBO_DAMAGE = [10, 10, 12, 18] as const;
const LIGHT_COMBO_DURATION = 0.18;
const COMBO_RESET_WINDOW = 0.72;
const HEAVY_DAMAGE = 34;
const HEAVY_COOLDOWN = 1.8;
const HEAVY_STAMINA_COST = 20;
const DODGE_DURATION = 0.32;
const DODGE_ADHESION_IMMUNITY = 0.38;
const DODGE_STAMINA_COST = 18;
const DODGE_SPEED = 14.5;
const GUM_BASE_DURATION = 1.1;
const HAQI_COST = 50;
const HAQI_COOLDOWN = 1.0;
const BOX_DURATION = 1.4;
const BOX_COOLDOWN = 9.0;
const FINISHER_COST = 100;
const BASE_MOVE_SPEED = 6.8;
const FRESH_FOOD_INTERVAL = 20.0;

/**
 * Protagonist **天命咪 (Destined Meow)** controller for 《哈神话·老悟》.
 *
 * Implements the complete move kit, 6-Root passives/actives, polar boss-locked movement,
 * Cat-to-Cat Auto-Adhesion + 王不见王 orbital tension, Big Truck magnetism,
 * 幽闭牛逼症 cover/box parry, 嚼口香糖回血, and 天命奥义·南北绿豆曼波阵.
 */
export class PlayerController implements IPlayerController {
  readonly mesh: THREE.Group;

  private readonly rig: ProceduralCatRig;
  private readonly scarfTail: THREE.Mesh;
  private readonly gumBubble: THREE.Mesh;
  private readonly oiiaRing: THREE.Mesh;
  private readonly extraDisposables: Array<{ dispose(): void }> = [];

  private ctx: IGameContext | null = null;
  private worldPropsGroup: THREE.Group | null = null;

  private readonly state: PlayerState = {
    position: { x: 0, y: 0, z: 6 },
    velocity: { x: 0, y: 0, z: 0 },
    facingAngle: Math.PI,
    radius: 0.75,
    hp: 100,
    maxHp: 100,
    haqi: 30,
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
  };

  // Internal combat timers & state
  private comboCount = 0;
  private comboDecayTimer = 0;
  private comboResetTimer = 0;
  private heavyCooldown = 0;
  private dodgeAdhesionImmunity = 0;
  private dodgeElapsed = 0;
  private dodgeDir: Vec3Like = { x: 0, y: 0, z: -1 };
  private orbitDirection: 1 | -1 = 1;

  // Chew gum state
  private gumDuration = GUM_BASE_DURATION;
  private gumElapsed = 0;
  private gumTicksApplied = 0;

  // Claustro box state
  private boxRemaining = 0;
  private boxParriedHit = false;
  private boxHissTick = 0;

  // Cover empowerment (耳听吴) & buffs
  private coverEmpowered = false;
  private hyperArmorTimer = 0;
  private parkourTimer = 0;
  private parkourCritReady = false;
  private freshRageTimer = 0;
  private oiiaShieldTimer = 0;
  private finisherAirTimer = 0;

  // Haqi pounce state
  private pounceTimer = 0;
  private pounceTarget: Vec3Like | null = null;
  private pounceImpactApplied = false;

  // Delayed heavy 2nd shockwave (耳听吴)
  private pendingHeavyWave: PendingHeavyWave | null = null;

  // Spawned world props (banana peels & fresh cat food)
  private bananaPeels: BananaPeelTrap[] = [];
  private freshFoodPickups: FreshFoodPickup[] = [];
  private freshFoodSpawnTimer = FRESH_FOOD_INTERVAL;

  // Telemetry & animation helpers
  private walkPhase = 0;
  private pawSwipeAnim = 0;
  private spinAnimAngle = 0;
  private truckWhipThrottle = 0;
  private wangDanmakuThrottle = 0;
  private lastBossPhase: 1 | 2 = 1;
  private currentExpression: CatFaceExpression = 'normal';
  private propCounter = 0;

  constructor() {
    this.rig = buildProceduralCat({
      furColor: 0xe29244,
      bellyColor: 0xfff5e4,
      earInnerColor: 0xf4a0b2,
      pawColor: 0xffffff,
      expression: 'normal',
      accessories: [],
    });
    this.mesh = this.rig.root;

    const track = <T extends { dispose(): void }>(res: T): T => {
      this.extraDisposables.push(res);
      return res;
    };

    // Signature Red Destiny Scarf ("天命领巾") around neck
    const scarfMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xd92b2b,
        emissive: 0x3b0808,
        roughness: 0.65,
      }),
    );
    const scarfCollar = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.32, 0.065, 8, 20)),
      scarfMat,
    );
    scarfCollar.rotation.x = Math.PI * 0.48;
    scarfCollar.position.set(0, 0.14, 0.56);
    this.rig.bodyPivot.add(scarfCollar);

    this.scarfTail = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.16, 0.04, 0.52)),
      scarfMat,
    );
    this.scarfTail.position.set(0.08, 0.1, 0.24);
    this.scarfTail.rotation.y = 0.22;
    this.rig.bodyPivot.add(this.scarfTail);

    // Cute top ahoge ("呆毛")
    const ahoge = new THREE.Mesh(
      track(new THREE.ConeGeometry(0.055, 0.24, 6)),
      track(new THREE.MeshStandardMaterial({ color: 0xe29244, roughness: 0.78 })),
    );
    ahoge.position.set(0, 0.46, 0.05);
    ahoge.rotation.x = -0.35;
    this.rig.headGroup.add(ahoge);

    // Inflating pink chewing-gum bubble mesh
    const bubbleMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xff84b8,
        emissive: 0x6b173a,
        transparent: true,
        opacity: 0.86,
        roughness: 0.18,
        metalness: 0.1,
      }),
    );
    this.gumBubble = new THREE.Mesh(track(new THREE.SphereGeometry(0.22, 14, 12)), bubbleMat);
    this.gumBubble.position.set(0, -0.08, 0.52);
    this.gumBubble.visible = false;
    this.rig.headGroup.add(this.gumBubble);

    // OIIA 360° spin shield ring (身本旋)
    this.oiiaRing = new THREE.Mesh(
      track(new THREE.TorusGeometry(1.35, 0.07, 10, 32)),
      track(
        new THREE.MeshStandardMaterial({
          color: 0x7ef7ff,
          emissive: 0x33d9ff,
          emissiveIntensity: 0.9,
          transparent: true,
          opacity: 0.78,
        }),
      ),
    );
    this.oiiaRing.rotation.x = Math.PI * 0.5;
    this.oiiaRing.position.y = 0.65;
    this.oiiaRing.visible = false;
    this.mesh.add(this.oiiaRing);
  }

  init(ctx: IGameContext): void {
    this.ctx = ctx;
    this.worldPropsGroup = new THREE.Group();
    this.worldPropsGroup.name = 'player_world_props';
    this.ctx.scene.add(this.worldPropsGroup);
    this.resetForArena({ x: 0, y: 0, z: 6 });
  }

  resetForArena(spawnPos: Vec3Like = { x: 0, y: 0, z: 6 }): void {
    this.state.position = { x: spawnPos.x, y: spawnPos.y, z: spawnPos.z };
    this.state.velocity = { x: 0, y: 0, z: 0 };
    this.state.facingAngle = Math.PI;
    this.state.hp = this.state.maxHp;
    this.state.haqi = 30;
    this.state.stamina = this.state.maxStamina;
    this.state.gumCharges = this.state.maxGumCharges;
    this.state.action = 'idle';
    this.state.actionTimer = 0;
    this.state.comboStep = 0;
    this.state.invincibleTimer = 0;
    this.state.isUnderCover = false;
    this.state.isInBox = false;
    this.state.boxCooldown = 0;
    this.state.haqiCooldown = 0;
    this.state.scale = 1;
    this.state.poise = this.state.maxPoise;
    this.state.adhesionStrength = 0;
    this.state.truckPullStrength = 0;
    this.state.activeEffects = [];

    this.comboCount = 0;
    this.comboDecayTimer = 0;
    this.comboResetTimer = 0;
    this.heavyCooldown = 0;
    this.dodgeAdhesionImmunity = 0;
    this.dodgeElapsed = 0;
    this.gumElapsed = 0;
    this.gumTicksApplied = 0;
    this.boxRemaining = 0;
    this.boxParriedHit = false;
    this.coverEmpowered = false;
    this.hyperArmorTimer = 0;
    this.parkourTimer = 0;
    this.parkourCritReady = false;
    this.freshRageTimer = 0;
    this.oiiaShieldTimer = 0;
    this.finisherAirTimer = 0;
    this.pounceTimer = 0;
    this.pounceTarget = null;
    this.pounceImpactApplied = false;
    this.pendingHeavyWave = null;
    this.freshFoodSpawnTimer = FRESH_FOOD_INTERVAL;
    this.lastBossPhase = 1;
    this.truckWhipThrottle = 0;
    this.wangDanmakuThrottle = 0;

    this.clearWorldProps();
    this.rig.setAccessoryVisible('cardboard_box', false);
    this.gumBubble.visible = false;
    this.oiiaRing.visible = false;
    this.rig.bodyPivot.scale.set(1, 1, 1);
    this.setExpression('normal');
    this.syncRootsVisual();
    this.syncMesh();
  }

  update(dt: number, bossState: BossState | null): void {
    if (!this.ctx) return;
    if (this.state.action === 'dead') return;

    const safeDt = Math.max(0, Math.min(0.05, dt));
    const roots = this.ctx.getCollectedRoots();
    this.state.collectedRoots = roots;

    // Detect Boss Phase 2 transition -> refill +1 chewing gum charge
    if (bossState && bossState.phase === 2 && this.lastBossPhase === 1) {
      this.lastBossPhase = 2;
      if (this.state.gumCharges < this.state.maxGumCharges) {
        this.state.gumCharges += 1;
        this.ctx.events.emit('vfx:spawn', {
          type: 'floating_text',
          position: { ...this.state.position, y: this.state.position.y + 1.6 },
          text: '+1 口香糖',
          color: 0xff84b8,
        });
      }
    } else if (!bossState) {
      this.lastBossPhase = 1;
    }

    const bonuses = computeRootBonuses(roots, {
      comboCount: this.comboCount,
      coverEmpowered: this.coverEmpowered,
      freshRageActive: this.freshRageTimer > 0,
    });

    this.state.scale = bonuses.scaleMultiplier;
    this.syncRootsVisual();

    // Tick timers & cooldowns
    this.tickTimers(safeDt);

    // Process pending Ear-of-Laowu second heavy shockwave
    this.updatePendingHeavyWave(safeDt, bossState);

    // Update banana peels & fresh food pickups
    this.updateWorldProps(safeDt, bossState, bonuses);

    // Read input snapshot
    const input = this.ctx.input.getSnapshot();
    if (input.moveX < -0.1) this.orbitDirection = -1;
    else if (input.moveX > 0.1) this.orbitDirection = 1;

    // Handle action triggers
    this.handleActionInputs(input, bossState, bonuses);

    // Update active action state machines (gum, box, pounce, dodge, attacks, hitstun)
    this.updateActiveAction(safeDt, bossState, bonuses);

    // Compute movement + mandatory physics (polar lock movement, cat adhesion, truck magnet, arena clamp)
    this.updateMovementAndPhysics(safeDt, input, bossState, bonuses);

    // Sync active meme status effects for HUD & downstream observers
    this.refreshStatusEffects(bossState, bonuses);

    // Animate 3D procedural cat rig
    this.updateVisualRig(safeDt, bonuses);
    this.syncMesh();

    this.ctx.events.emit('player:state', this.getState());
  }

  applyDamage(packet: DamagePacket): boolean {
    if (!this.ctx || this.state.action === 'dead') return false;

    // 1. 幽闭纸箱 (R) absolute invincibility + PARRY SHOCKWAVE!
    if (this.state.isInBox && !packet.ignoreInvincibility) {
      this.handleClaustroBoxParry(packet);
      return false;
    }

    // 2. OIIA 360° spin shield (身本旋): reflects incoming damage for 150%!
    if (this.oiiaShieldTimer > 0 && !packet.ignoreInvincibility) {
      const reflected = Math.round(packet.amount * 1.5);
      const boss = this.ctx.getBossState();
      if (boss && boss.alive) {
        const dir = this.directionTo(this.state.position, boss.position);
        this.ctx.events.emit('combat:damage', {
          source: 'player',
          target: 'boss',
          amount: reflected,
          knockback: 4.5,
          direction: dir,
          attackName: 'OIIA超频反弹',
          isHeavy: true,
        });
      }
      this.ctx.events.emit('audio:play', { type: 'oiia_spin' });
      this.ctx.events.emit('vfx:spawn', {
        type: 'floating_text',
        position: { ...this.state.position, y: 1.7 },
        text: `OIIA反弹 ${reflected}!`,
        color: 0x7ef7ff,
      });
      return false;
    }

    // 3. Liquid dodge i-frames -> check Perfect Dodge (凌晨三点跑酷)!
    if (this.state.invincibleTimer > 0 && !packet.ignoreInvincibility) {
      if (this.state.action === 'dodge' && this.dodgeElapsed <= 0.2) {
        this.triggerPerfectDodge();
      }
      return false;
    }

    // 4. Apply damage (25% reduction while calmly chewing gum)
    const reduction = this.state.action === 'chew_gum' ? 0.75 : 1.0;
    const finalDamage = Math.max(1, Math.round(packet.amount * reduction));
    this.state.hp = Math.max(0, this.state.hp - finalDamage);
    this.comboCount = 0;

    // Knockback
    if (packet.knockback > 0 && this.hyperArmorTimer <= 0) {
      const dirLen = Math.hypot(packet.direction.x, packet.direction.z);
      if (dirLen > 1e-6) {
        const nx = packet.direction.x / dirLen;
        const nz = packet.direction.z / dirLen;
        this.state.position.x += nx * packet.knockback * 0.16;
        this.state.position.z += nz * packet.knockback * 0.16;
      }
      this.state.position = this.ctx.physics.clampToArena(
        this.state.position,
        this.state.radius,
        this.ctx.getActiveArena(),
      );
    }

    // Brief hitstun unless protected by 棘背龙 hyper-armor or chewing gum
    if (this.hyperArmorTimer <= 0 && this.state.action !== 'chew_gum') {
      this.state.action = 'hitstun';
      this.state.actionTimer = 0.22;
      this.setExpression('cry');
    }

    this.ctx.events.emit('combat:event', {
      kind: packet.source === 'truck' ? 'truck_hit' : 'hit',
      timestamp: Date.now(),
      position: { ...this.state.position },
      amount: finalDamage,
      label: packet.attackName,
      source: packet.source === 'hazard' ? 'system' : packet.source,
      target: 'player',
    });
    this.ctx.events.emit('audio:play', {
      type: packet.source === 'truck' ? 'truck_impact' : packet.isHeavy ? 'hit_heavy' : 'hit_light',
    });
    this.ctx.events.emit('vfx:spawn', {
      type: 'hit_spark',
      position: { ...this.state.position, y: 0.9 },
      color: packet.source === 'truck' ? 0xff3b30 : 0xffaa44,
      scale: packet.isHeavy ? 1.4 : 1.0,
    });
    this.ctx.events.emit('camera:shake', {
      intensity: packet.source === 'truck' ? 0.55 : packet.isHeavy ? 0.35 : 0.18,
      duration: packet.source === 'truck' ? 0.38 : 0.2,
    });

    if (packet.source === 'truck') {
      this.ctx.events.emit('danmaku:push', {
        text: '我以为是减速带！跟我的全险半挂说去吧！',
        color: '#ff4d4f',
        size: 'lg',
        emphasis: true,
      });
    } else if (finalDamage >= 15) {
      this.ctx.events.emit('danmaku:push', {
        text: '哈基米底层代码报错！快嚼口香糖！',
        color: '#ffd75e',
      });
    }

    if (this.state.hp <= 0) {
      this.state.action = 'dead';
      this.state.actionTimer = 0;
      this.ctx.events.emit('audio:play', { type: 'defeat_bell' });
    }

    return true;
  }

  getState(): PlayerState {
    return {
      ...this.state,
      position: { ...this.state.position },
      velocity: { ...this.state.velocity },
      activeEffects: this.state.activeEffects.map((e) => ({ ...e })),
      collectedRoots: [...this.state.collectedRoots],
    };
  }

  /** Exposed for unit tests & diagnostics */
  getComboCount(): number {
    return this.comboCount;
  }

  getActiveBananaPeelCount(): number {
    return this.bananaPeels.length;
  }

  getActiveFreshFoodCount(): number {
    return this.freshFoodPickups.length;
  }

  dispose(): void {
    this.clearWorldProps();
    if (this.worldPropsGroup && this.ctx) {
      this.ctx.scene.remove(this.worldPropsGroup);
    }
    this.worldPropsGroup = null;
    this.rig.dispose();
    for (const d of this.extraDisposables) {
      d.dispose();
    }
    this.extraDisposables.length = 0;
  }

  private tickTimers(dt: number): void {
    this.state.invincibleTimer = Math.max(0, this.state.invincibleTimer - dt);
    this.state.boxCooldown = Math.max(0, this.state.boxCooldown - dt);
    this.state.haqiCooldown = Math.max(0, this.state.haqiCooldown - dt);
    this.heavyCooldown = Math.max(0, this.heavyCooldown - dt);
    this.dodgeAdhesionImmunity = Math.max(0, this.dodgeAdhesionImmunity - dt);
    this.hyperArmorTimer = Math.max(0, this.hyperArmorTimer - dt);
    this.parkourTimer = Math.max(0, this.parkourTimer - dt);
    if (this.parkourTimer <= 0) {
      this.parkourCritReady = false;
    }
    this.freshRageTimer = Math.max(0, this.freshRageTimer - dt);
    this.oiiaShieldTimer = Math.max(0, this.oiiaShieldTimer - dt);
    this.finisherAirTimer = Math.max(0, this.finisherAirTimer - dt);
    this.truckWhipThrottle = Math.max(0, this.truckWhipThrottle - dt);
    this.wangDanmakuThrottle = Math.max(0, this.wangDanmakuThrottle - dt);

    if (this.comboResetTimer > 0) {
      this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
      if (this.comboResetTimer <= 0) {
        this.state.comboStep = 0;
      }
    }

    if (this.comboDecayTimer > 0) {
      this.comboDecayTimer = Math.max(0, this.comboDecayTimer - dt);
      if (this.comboDecayTimer <= 0) {
        this.comboCount = 0;
      }
    }

    // Regenerate stamina when not dodging or slamming
    if (this.state.action !== 'dodge' && this.state.action !== 'heavy_attack') {
      const regenRate = this.parkourTimer > 0 ? 34 : 24;
      this.state.stamina = Math.min(this.state.maxStamina, this.state.stamina + regenRate * dt);
    }

    // Decay paw swipe visual
    this.pawSwipeAnim *= Math.max(0, 1 - dt * 12);
  }

  private handleActionInputs(
    input: ReturnType<IGameContext['input']['getSnapshot']>,
    bossState: BossState | null,
    bonuses: PlayerRootBonuses,
  ): void {
    const canAct =
      this.state.action === 'idle' ||
      this.state.action === 'move';
    const canCancelWithDodge =
      canAct ||
      this.state.action === 'light_attack' ||
      this.state.action === 'chew_gum';

    // F: 天命奥义·南北绿豆曼波阵
    if (input.finisherPressed && canAct) {
      const isFinalBossP2 = bossState?.id === 'maodie_truck' && bossState.phase === 2;
      if (this.state.haqi >= FINISHER_COST && (bonuses.canUseFinisherAnywhere || isFinalBossP2)) {
        this.startMamboFinisher(bossState);
        return;
      }
    }

    // R: 幽闭纸箱 (can interrupt idle/move/light_attack)
    if (input.ultPressed && canCancelWithDodge && this.state.boxCooldown <= 0 && !this.state.isInBox) {
      this.startClaustroBox();
      return;
    }

    // Space: 液体滑步
    if (input.dodgePressed && canCancelWithDodge && this.state.stamina >= DODGE_STAMINA_COST) {
      this.startLiquidDodge(input.moveX, input.moveZ, bossState, bonuses);
      return;
    }

    if (!canAct) return;

    // E: 嚼口香糖回血
    if (input.gumPressed && this.state.gumCharges > 0 && this.state.hp < this.state.maxHp) {
      this.startChewGum(bonuses);
      return;
    }

    // Q: 哈气波 / 自动吸附飞扑
    if (input.haqiPressed && this.state.haqi >= HAQI_COST && this.state.haqiCooldown <= 0) {
      this.startHaqiAbility(bossState, bonuses);
      return;
    }

    // K / RMB: 老吴撼地掌
    if (
      input.heavyAttackPressed &&
      this.heavyCooldown <= 0 &&
      this.state.stamina >= HEAVY_STAMINA_COST
    ) {
      this.startHeavySlam(bossState, bonuses);
      return;
    }

    // J / LMB: 空气猫拳 (4-hit combo)
    if (input.lightAttackPressed) {
      this.startLightAttack(bossState, bonuses);
    }
  }

  private startLightAttack(bossState: BossState | null, bonuses: PlayerRootBonuses): void {
    if (!this.ctx) return;
    const step = (this.state.comboStep % 4) + 1;
    this.state.comboStep = step;
    this.state.action = 'light_attack';
    this.state.actionTimer = LIGHT_COMBO_DURATION / bonuses.attackSpeedMultiplier;
    this.comboResetTimer = COMBO_RESET_WINDOW;

    this.pawSwipeAnim = step % 2 === 1 ? 1.0 : -1.0;
    this.setExpression(step === 4 ? 'haqi' : 'angry');

    const forward = this.getAttackDirection(bossState);
    this.faceDirection(forward);

    this.ctx.events.emit('audio:play', { type: 'air_paw', pitch: 0.92 + step * 0.08 });
    this.ctx.events.emit('vfx:spawn', {
      type: 'slash_arc',
      position: {
        x: this.state.position.x + forward.x * 1.15,
        y: 0.85,
        z: this.state.position.z + forward.z * 1.15,
      },
      direction: forward,
      color: step === 4 && bonuses.happyFinisherBonusDamage > 0 ? 0xffd75e : 0xffe0a3,
      scale: (step === 4 ? 1.35 : 1.0) * bonuses.lightRangeMultiplier,
    });

    // Hit check against Boss
    if (bossState && bossState.alive) {
      const dist = this.distanceXZ(this.state.position, bossState.position);
      const reach = 3.4 * bonuses.lightRangeMultiplier + bossState.radius;
      if (dist <= reach) {
        const baseDmg = LIGHT_COMBO_DAMAGE[step - 1];
        const critMult = this.consumeParkourCrit();
        const coverMult = this.consumeCoverMultiplier(bonuses);
        const totalDmg = Math.round(baseDmg * critMult * coverMult);

        this.comboCount += 1;
        this.comboDecayTimer = 3.5;
        this.gainHaqi(8);

        this.ctx.events.emit('combat:damage', {
          source: 'player',
          target: 'boss',
          amount: totalDmg,
          knockback: step === 4 ? 5.5 : 1.4,
          direction: forward,
          attackName: `空气猫拳·第${step}段`,
          isHeavy: step === 4,
          hitstopSeconds: step === 4 ? 0.045 : 0.02,
        });
        this.ctx.events.emit('audio:play', { type: 'hit_light', pitch: 0.95 + step * 0.06 });
        this.ctx.events.emit('vfx:spawn', {
          type: 'hit_spark',
          position: { ...bossState.position, y: 1.0 },
          color: critMult > 1 ? 0xffe066 : 0xffffff,
          scale: step === 4 ? 1.3 : 0.95,
        });

        // 眼看哈 4th-hit rainbow Happy burst
        if (step === 4 && bonuses.happyFinisherBonusDamage > 0) {
          this.ctx.events.emit('combat:damage', {
            source: 'player',
            target: 'boss',
            amount: bonuses.happyFinisherBonusDamage,
            knockback: 3.0,
            direction: forward,
            attackName: '眼看哈·彩虹音符爆破',
          });
          this.ctx.events.emit('vfx:spawn', {
            type: 'happy_ring',
            position: { ...bossState.position, y: 0.2 },
            color: 0xffd75e,
            scale: 1.4,
          });
          this.ctx.events.emit('audio:play', { type: 'happy_jump' });
        }

        if (this.comboCount > 0 && this.comboCount % 10 === 0) {
          this.ctx.events.emit('audio:play', { type: 'pop_cat' });
        }
      }
    }
  }

  private startHeavySlam(bossState: BossState | null, bonuses: PlayerRootBonuses): void {
    if (!this.ctx) return;
    this.state.stamina = Math.max(0, this.state.stamina - HEAVY_STAMINA_COST);
    this.heavyCooldown = HEAVY_COOLDOWN;
    this.state.action = 'heavy_attack';
    this.state.actionTimer = 0.34 / bonuses.attackSpeedMultiplier;
    this.state.comboStep = 0;

    if (bonuses.heavyHyperArmorSeconds > 0) {
      this.hyperArmorTimer = Math.max(this.hyperArmorTimer, bonuses.heavyHyperArmorSeconds);
    }

    const forward = this.getAttackDirection(bossState);
    this.faceDirection(forward);

    // Short dash-stop forward step ("零帧感短前冲急刹")
    this.state.position.x += forward.x * 1.1;
    this.state.position.z += forward.z * 1.1;
    this.state.position = this.ctx.physics.clampToArena(
      this.state.position,
      this.state.radius,
      this.ctx.getActiveArena(),
    );

    this.pawSwipeAnim = 1.0;
    this.setExpression('haqi');

    const slamOrigin: Vec3Like = {
      x: this.state.position.x + forward.x * 1.6,
      y: 0.05,
      z: this.state.position.z + forward.z * 1.6,
    };

    this.ctx.events.emit('audio:play', { type: 'laowu_howl' });
    this.ctx.events.emit('audio:play', { type: 'laowu_slam' });
    this.ctx.events.emit('vfx:spawn', {
      type: 'ground_slam',
      position: slamOrigin,
      direction: forward,
      color: 0xff6b35,
      scale: 1.35,
    });
    this.ctx.events.emit('camera:shake', { intensity: 0.32, duration: 0.22 });
    this.ctx.events.emit('camera:hitzoom', { amount: 5.5, duration: 0.22 });

    const critMult = this.consumeParkourCrit();
    const coverMult = this.consumeCoverMultiplier(bonuses);
    const dmg = Math.round(HEAVY_DAMAGE * critMult * coverMult);

    if (bossState && bossState.alive) {
      const dist = this.distanceXZ(slamOrigin, bossState.position);
      if (dist <= 3.8 + bossState.radius) {
        this.comboCount += 1;
        this.comboDecayTimer = 3.5;
        this.gainHaqi(16);

        this.ctx.events.emit('combat:damage', {
          source: 'player',
          target: 'boss',
          amount: dmg,
          knockback: 7.5,
          direction: forward,
          attackName: '老吴撼地掌',
          isHeavy: true,
          hitstopSeconds: 0.065,
        });
        this.ctx.events.emit('audio:play', { type: 'hit_heavy' });
        this.ctx.events.emit('danmaku:push', {
          text: '零帧起手老吴撼地掌！气势拉满！',
          color: '#ff8a4c',
          emphasis: true,
        });
      }
    }

    // 耳听吴: schedule second follow-up shockwave!
    if (bonuses.heavyDoubleShockwave) {
      this.pendingHeavyWave = {
        timer: 0.18,
        origin: { ...slamOrigin },
        direction: { ...forward },
        damage: Math.round(20 * coverMult),
        radius: 5.0,
      };
    }
  }

  private startLiquidDodge(
    moveX: number,
    moveZ: number,
    bossState: BossState | null,
    bonuses: PlayerRootBonuses,
  ): void {
    if (!this.ctx) return;
    this.state.stamina = Math.max(0, this.state.stamina - DODGE_STAMINA_COST);
    this.state.action = 'dodge';
    this.state.actionTimer = DODGE_DURATION;
    this.state.invincibleTimer = Math.max(this.state.invincibleTimer, DODGE_DURATION);
    this.dodgeAdhesionImmunity = DODGE_ADHESION_IMMUNITY;
    this.dodgeElapsed = 0;

    // Drop banana peel at origin if 舌尝蕉 owned
    if (bonuses.dropsBananaPeelOnDodge) {
      this.spawnBananaPeel({ ...this.state.position });
    }

    // Compute dodge direction (polar relative to boss in combat, or sideways evade if neutral)
    const dir = this.computeMoveWorldVector(moveX, moveZ, bossState);
    if (Math.hypot(dir.x, dir.z) > 0.1) {
      const len = Math.hypot(dir.x, dir.z);
      this.dodgeDir = { x: dir.x / len, y: 0, z: dir.z / len };
    } else if (bossState && this.ctx.getPhase() === 'combat') {
      const toBoss = this.directionTo(this.state.position, bossState.position);
      this.dodgeDir = {
        x: -toBoss.z * this.orbitDirection,
        y: 0,
        z: toBoss.x * this.orbitDirection,
      };
    } else {
      this.dodgeDir = {
        x: Math.sin(this.state.facingAngle),
        y: 0,
        z: Math.cos(this.state.facingAngle),
      };
    }

    this.ctx.events.emit('combat:event', {
      kind: 'dodge',
      timestamp: Date.now(),
      position: { ...this.state.position },
      source: 'player',
    });
    this.ctx.events.emit('audio:play', { type: 'dodge_whoosh' });
    this.ctx.events.emit('vfx:spawn', {
      type: 'dust_puff',
      position: { ...this.state.position, y: 0.1 },
      scale: 1.15,
    });

    // Near-miss perfect dodge heuristic when dodging right next to an actively attacking boss
    if (
      bossState &&
      bossState.alive &&
      bossState.currentAttack !== 'idle' &&
      bossState.attackTimer > 0 &&
      this.distanceXZ(this.state.position, bossState.position) <= bossState.radius + 3.6
    ) {
      this.triggerPerfectDodge();
    }

    // 身本旋: dodge triggers homing 虚空索敌 counter-bolt
    if (bonuses.dodgeVoidCounterDamage > 0 && bossState && bossState.alive) {
      const dist = this.distanceXZ(this.state.position, bossState.position);
      if (dist <= 11.0) {
        const dirToBoss = this.directionTo(this.state.position, bossState.position);
        this.ctx.events.emit('combat:damage', {
          source: 'player',
          target: 'boss',
          amount: bonuses.dodgeVoidCounterDamage,
          knockback: 2.0,
          direction: dirToBoss,
          attackName: '身本旋·虚空索敌反击',
        });
        this.ctx.events.emit('vfx:spawn', {
          type: 'adhesion_tether',
          position: { ...this.state.position, y: 0.8 },
          targetPosition: { ...bossState.position, y: 0.9 },
          color: 0x7ef7ff,
          duration: 0.25,
        });
      }
    }
  }

  private triggerPerfectDodge(): void {
    if (!this.ctx || this.parkourTimer > 2.2) return;
    this.parkourTimer = 2.5;
    this.parkourCritReady = true;
    this.gainHaqi(12);
    this.ctx.triggerHitstop(0.045);

    this.ctx.events.emit('combat:event', {
      kind: 'perfect_dodge',
      timestamp: Date.now(),
      position: { ...this.state.position },
      label: '凌晨三点跑酷',
      source: 'player',
    });
    this.ctx.events.emit('vfx:spawn', {
      type: 'floating_text',
      position: { ...this.state.position, y: 1.7 },
      text: '凌晨三点跑酷!',
      color: 0x4cd9a0,
    });
    this.ctx.events.emit('danmaku:push', {
      text: '猫是液体实锤！凌晨三点跑酷启动！',
      color: '#4cd9a0',
      emphasis: true,
    });
  }

  private startChewGum(bonuses: PlayerRootBonuses): void {
    if (!this.ctx) return;
    this.state.gumCharges = Math.max(0, this.state.gumCharges - 1);
    this.state.action = 'chew_gum';
    this.gumDuration = GUM_BASE_DURATION * bonuses.gumDurationMultiplier;
    this.state.actionTimer = this.gumDuration;
    this.gumElapsed = 0;
    this.gumTicksApplied = 0;
    this.gumBubble.visible = true;
    this.gumBubble.scale.setScalar(0.15);
    this.setExpression('smug');

    this.ctx.events.emit('audio:play', { type: 'chew_gum' });
    this.ctx.events.emit('vfx:spawn', {
      type: 'gum_bubble',
      position: { ...this.state.position, y: 1.15 },
      color: 0xff84b8,
      duration: this.gumDuration,
    });
    this.ctx.events.emit('danmaku:push', {
      text: '淡定嚼口香糖，面对屎山依然松弛…',
      color: '#ff9ec8',
    });
  }

  private startHaqiAbility(bossState: BossState | null, bonuses: PlayerRootBonuses): void {
    if (!this.ctx) return;
    this.state.haqi = Math.max(0, this.state.haqi - HAQI_COST);
    this.state.haqiCooldown = HAQI_COOLDOWN;
    this.state.action = 'haqi_wave';
    this.setExpression('haqi');

    // 身本旋: activate 360° OIIA spin shield!
    if (bonuses.haqiOiiaShieldSeconds > 0) {
      this.oiiaShieldTimer = bonuses.haqiOiiaShieldSeconds;
      this.ctx.events.emit('audio:play', { type: 'oiia_spin' });
      this.ctx.events.emit('vfx:spawn', {
        type: 'oiia_vortex',
        position: { ...this.state.position, y: 0.7 },
        color: 0x7ef7ff,
        duration: bonuses.haqiOiiaShieldSeconds,
      });
    }

    const dist = bossState && bossState.alive ? this.distanceXZ(this.state.position, bossState.position) : 0;
    const shouldPounce = Boolean(bossState && bossState.alive && dist >= 5.0 && dist <= 12.0);

    if (shouldPounce && bossState) {
      // Mid-range: 自动吸附飞扑!
      this.state.actionTimer = 0.34;
      this.pounceTimer = 0.24;
      this.pounceTarget = { ...bossState.position };
      this.pounceImpactApplied = false;
      this.state.invincibleTimer = Math.max(this.state.invincibleTimer, 0.24);

      this.ctx.events.emit('audio:play', { type: 'adhesion_snap' });
      this.ctx.events.emit('combat:event', {
        kind: 'adhesion_engage',
        timestamp: Date.now(),
        position: { ...this.state.position },
        label: '自动吸附飞扑',
        source: 'player',
      });
      this.ctx.events.emit('vfx:spawn', {
        type: 'adhesion_tether',
        position: { ...this.state.position, y: 0.9 },
        targetPosition: { ...bossState.position, y: 0.9 },
        color: 0xff6b35,
        duration: 0.3,
      });
    } else {
      // Close-range: 哈气声波 (clears bullets & heavy knockback)
      this.state.actionTimer = 0.32;
      this.executeHaqiWaveBurst(bossState, bonuses, 45, 5.5, '哈气波');
    }
  }

  private executeHaqiWaveBurst(
    bossState: BossState | null,
    bonuses: PlayerRootBonuses,
    baseDamage: number,
    radius: number,
    attackName: string,
  ): void {
    if (!this.ctx) return;
    const forward = this.getAttackDirection(bossState);
    this.faceDirection(forward);

    this.ctx.events.emit('audio:play', { type: 'haqi_hiss' });
    this.ctx.events.emit('vfx:spawn', {
      type: 'haqi_wave',
      position: { ...this.state.position, y: 0.85 },
      direction: forward,
      color: 0xff7b38,
      scale: radius / 3.5,
    });
    this.ctx.events.emit('combat:event', {
      kind: 'haqi_burst',
      timestamp: Date.now(),
      position: { ...this.state.position },
      amount: radius,
      label: attackName,
      source: 'player',
      meta: { clearsProjectiles: true, radius },
    });
    this.ctx.events.emit('camera:shake', { intensity: 0.26, duration: 0.2 });

    if (bossState && bossState.alive) {
      const dist = this.distanceXZ(this.state.position, bossState.position);
      if (dist <= radius + bossState.radius) {
        const critMult = this.consumeParkourCrit();
        const coverMult = this.consumeCoverMultiplier(bonuses);
        this.comboCount += 1;
        this.comboDecayTimer = 3.5;

        this.ctx.events.emit('combat:damage', {
          source: 'player',
          target: 'boss',
          amount: Math.round(baseDamage * critMult * coverMult),
          knockback: 9.0,
          direction: forward,
          attackName,
          isHeavy: true,
          hitstopSeconds: 0.055,
        });
      }
    }
  }

  private startClaustroBox(): void {
    if (!this.ctx) return;
    this.state.action = 'box_ult';
    this.state.actionTimer = BOX_DURATION;
    this.state.boxCooldown = BOX_COOLDOWN;
    this.state.isInBox = true;
    this.state.isUnderCover = true;
    this.state.invincibleTimer = Math.max(this.state.invincibleTimer, BOX_DURATION);
    this.boxRemaining = BOX_DURATION;
    this.boxParriedHit = false;
    this.boxHissTick = 0.28;

    this.rig.setAccessoryVisible('cardboard_box', true);
    this.setExpression('haqi');

    this.ctx.events.emit('audio:play', { type: 'box_deploy' });
    this.ctx.events.emit('vfx:spawn', {
      type: 'box_aura',
      position: { ...this.state.position, y: 0.8 },
      color: 0x4cd9a0,
      duration: BOX_DURATION,
    });
  }

  private handleClaustroBoxParry(incoming: DamagePacket): void {
    if (!this.ctx) return;
    this.boxParriedHit = true;
    this.gainHaqi(40);
    this.ctx.triggerHitstop(0.07);

    const boss = this.ctx.getBossState();
    const dir =
      boss && boss.alive
        ? this.directionTo(this.state.position, boss.position)
        : { x: -incoming.direction.x, y: 0, z: -incoming.direction.z };

    if (boss && boss.alive) {
      this.ctx.events.emit('combat:damage', {
        source: 'player',
        target: 'boss',
        amount: 42,
        knockback: 10.0,
        direction: dir,
        attackName: '幽闭纸箱·无敌弹反',
        isHeavy: true,
        hitstopSeconds: 0.07,
      });
    }

    this.ctx.events.emit('combat:event', {
      kind: 'claustro_block',
      timestamp: Date.now(),
      position: { ...this.state.position },
      label: '幽闭牛逼症弹反成功',
      source: 'player',
    });
    this.ctx.events.emit('audio:play', { type: 'claustro_ding' });
    this.ctx.events.emit('audio:play', { type: 'haqi_hiss' });
    this.ctx.events.emit('vfx:spawn', {
      type: 'heavy_shockwave',
      position: { ...this.state.position, y: 0.5 },
      color: 0x4cd9a0,
      scale: 1.8,
    });
    this.ctx.events.emit('vfx:spawn', {
      type: 'floating_text',
      position: { ...this.state.position, y: 1.9 },
      text: '幽闭弹反! +40哈气',
      color: 0x4cd9a0,
    });
    this.ctx.events.emit('camera:shake', { intensity: 0.42, duration: 0.25 });
    this.ctx.events.emit('camera:hitzoom', { amount: 6.5, duration: 0.25 });
    this.ctx.events.emit('danmaku:push', {
      text: '幽闭牛逼症发作！头顶有盖，天王老子来了也不怕！',
      color: '#4cd9a0',
      emphasis: true,
    });
  }

  private startMamboFinisher(bossState: BossState | null): void {
    if (!this.ctx) return;
    this.state.haqi = 0;
    this.state.action = 'box_ult';
    this.state.actionTimer = 1.1;
    this.state.invincibleTimer = Math.max(this.state.invincibleTimer, 1.2);
    this.finisherAirTimer = 1.0;
    this.setExpression('maodie');

    const forward = this.getAttackDirection(bossState);
    this.faceDirection(forward);

    this.ctx.events.emit('audio:play', { type: 'mambo' });
    this.ctx.events.emit('audio:play', { type: 'haqi_hiss' });
    this.ctx.events.emit('vfx:spawn', {
      type: 'heavy_shockwave',
      position: { ...this.state.position, y: 0.3 },
      color: 0xffd75e,
      scale: 3.2,
    });
    this.ctx.events.emit('vfx:spawn', {
      type: 'haqi_wave',
      position: { ...this.state.position, y: 1.1 },
      direction: forward,
      color: 0xffd75e,
      scale: 2.5,
    });
    this.ctx.events.emit('vfx:spawn', {
      type: 'floating_text',
      position: { ...this.state.position, y: 2.4 },
      text: '天命奥义·南北绿豆曼波阵!',
      color: 0xffe08a,
    });
    this.ctx.events.emit('camera:shake', { intensity: 0.55, duration: 0.45 });
    this.ctx.events.emit('camera:hitzoom', { amount: 8.5, duration: 0.4 });
    this.ctx.events.emit('danmaku:push', {
      text: '曼波！南北绿豆！阿西噶哈呀库奶龙！',
      color: '#ffe08a',
      size: 'lg',
      emphasis: true,
    });

    if (bossState && bossState.alive) {
      this.comboCount += 3;
      this.comboDecayTimer = 4.0;
      this.ctx.events.emit('combat:damage', {
        source: 'player',
        target: 'boss',
        amount: 135,
        knockback: 12.0,
        direction: forward,
        attackName: '天命奥义·南北绿豆曼波阵',
        isHeavy: true,
        hitstopSeconds: 0.09,
        ignoreInvincibility: true,
      });
    }
  }

  private updateActiveAction(
    dt: number,
    bossState: BossState | null,
    bonuses: PlayerRootBonuses,
  ): void {
    if (!this.ctx) return;

    // Update 幽闭纸箱 duration
    if (this.state.isInBox) {
      this.boxRemaining = Math.max(0, this.boxRemaining - dt);
      this.boxHissTick -= dt;
      if (this.boxHissTick <= 0 && this.boxRemaining > 0.1) {
        this.boxHissTick = 0.42;
        this.ctx.events.emit('audio:play', { type: 'haqi_hiss', volume: 0.45, pitch: 1.15 });
      }
      if (this.boxRemaining <= 0) {
        this.state.isInBox = false;
        this.rig.setAccessoryVisible('cardboard_box', false);
        if (!this.boxParriedHit) {
          this.setExpression('blank');
          this.ctx.events.emit('vfx:spawn', {
            type: 'floating_text',
            position: { ...this.state.position, y: 1.75 },
            text: 'Huh?',
            color: 0xffffff,
          });
          this.ctx.events.emit('audio:play', { type: 'pop_cat' });
        }
      }
    }

    // Update chewing gum healing ticks (3 ticks totaling 38% / 48% maxHp)
    if (this.state.action === 'chew_gum') {
      this.gumElapsed += dt;
      const progress = Math.min(1, this.gumElapsed / Math.max(0.1, this.gumDuration));
      this.gumBubble.visible = true;
      this.gumBubble.scale.setScalar(0.18 + progress * 1.15);

      const targetTicks = Math.min(3, Math.floor(progress * 3 + 1e-4));
      while (this.gumTicksApplied < targetTicks) {
        this.gumTicksApplied += 1;
        const healPerTick = (this.state.maxHp * bonuses.gumHealFraction) / 3;
        const prevHp = this.state.hp;
        this.state.hp = Math.min(this.state.maxHp, this.state.hp + healPerTick);
        const healed = Math.round(this.state.hp - prevHp);

        if (this.gumTicksApplied === 3) {
          this.ctx.events.emit('combat:event', {
            kind: 'heal_gum',
            timestamp: Date.now(),
            position: { ...this.state.position },
            amount: Math.round(this.state.maxHp * bonuses.gumHealFraction),
            label: '嚼口香糖回血',
            source: 'player',
          });
          this.ctx.events.emit('audio:play', { type: 'pop_cat' });
          this.ctx.events.emit('vfx:spawn', {
            type: 'floating_text',
            position: { ...this.state.position, y: 1.75 },
            text: `+${Math.round(this.state.maxHp * bonuses.gumHealFraction)} HP`,
            color: 0xff84b8,
          });
        } else if (healed > 0) {
          this.ctx.events.emit('vfx:spawn', {
            type: 'gum_bubble',
            position: { ...this.state.position, y: 1.15 },
            color: 0xff84b8,
            scale: 0.7,
          });
        }
      }
    } else {
      this.gumBubble.visible = false;
    }

    // Update Haqi auto-adhesion pounce travel & impact
    if (this.pounceTimer > 0) {
      this.pounceTimer = Math.max(0, this.pounceTimer - dt);
      const targetPos = bossState && bossState.alive ? bossState.position : this.pounceTarget;
      if (targetPos) {
        const dx = targetPos.x - this.state.position.x;
        const dz = targetPos.z - this.state.position.z;
        const dist = Math.hypot(dx, dz);
        const stopDist = (bossState?.radius ?? 1.0) + this.state.radius + 0.5;
        if (dist > stopDist) {
          const step = Math.min(dist - stopDist, 48.0 * dt);
          this.state.position.x += (dx / dist) * step;
          this.state.position.z += (dz / dist) * step;
          this.state.facingAngle = Math.atan2(dx, dz);
        }
        if ((dist <= stopDist + 0.6 || this.pounceTimer <= 0) && !this.pounceImpactApplied) {
          this.pounceImpactApplied = true;
          this.pounceTimer = 0;
          this.executeHaqiWaveBurst(bossState, bonuses, 48, 4.6, '自动吸附飞扑·哈气炸裂');
        }
      }
    }

    if (this.state.action === 'dodge') {
      this.dodgeElapsed += dt;
    }

    // Advance action timer and return to idle when complete
    if (this.state.actionTimer > 0) {
      this.state.actionTimer = Math.max(0, this.state.actionTimer - dt);
      if (this.state.actionTimer <= 0 && !this.state.isInBox) {
        this.state.action = 'idle';
        this.gumBubble.visible = false;
        this.setExpression('normal');
      }
    }
  }

  private updateMovementAndPhysics(
    dt: number,
    input: ReturnType<IGameContext['input']['getSnapshot']>,
    bossState: BossState | null,
    bonuses: PlayerRootBonuses,
  ): void {
    if (!this.ctx) return;

    let vx = 0;
    let vz = 0;
    const isCombat = this.ctx.getPhase() === 'combat' && Boolean(bossState?.alive);

    if (this.state.action === 'dodge') {
      vx = this.dodgeDir.x * DODGE_SPEED;
      vz = this.dodgeDir.z * DODGE_SPEED;
    } else if (
      this.state.action === 'idle' ||
      this.state.action === 'move' ||
      this.state.action === 'chew_gum'
    ) {
      const moveVec = this.computeMoveWorldVector(input.moveX, input.moveZ, bossState);
      const parkourMult = this.parkourTimer > 0 ? 1.35 : 1.0;
      const chewMult = this.state.action === 'chew_gum' ? 0.5 : 1.0;
      // Slightly slower backpedal during locked combat to accentuate 王不见王 standoff
      const backpedalMult = isCombat && input.moveZ > 0.25 ? 0.84 : 1.0;
      const speed = BASE_MOVE_SPEED * parkourMult * chewMult * backpedalMult;

      vx = moveVec.x * speed;
      vz = moveVec.z * speed;

      if (this.state.action !== 'chew_gum') {
        this.state.action = Math.hypot(vx, vz) > 0.2 ? 'move' : 'idle';
      }
    }

    // Cat-to-Cat Auto-Adhesion & 王不见王 orbital tension
    if (isCombat && bossState && this.dodgeAdhesionImmunity <= 0 && !this.state.isInBox) {
      const adhesion = this.ctx.physics.computeCatAutoAdhesion(
        this.state.position,
        bossState.position,
        {
          isDashing: this.pounceTimer > 0,
          isAttacking: this.state.action === 'light_attack' || this.state.action === 'heavy_attack',
          orbitDirection: this.orbitDirection,
        },
      );
      this.state.adhesionStrength = adhesion.adhesionStrength;
      vx += adhesion.totalForce.x * 0.45;
      vz += adhesion.totalForce.z * 0.45;

      if (adhesion.wangBuJianWangActive && this.wangDanmakuThrottle <= 0 && adhesion.distance < 6.5) {
        this.wangDanmakuThrottle = 14.0;
        this.ctx.events.emit('combat:event', {
          kind: 'wang_faceoff',
          timestamp: Date.now(),
          position: { ...this.state.position },
          label: '王不见王',
          source: 'system',
        });
        this.ctx.events.emit('danmaku:push', {
          text: '王不见王，镜头已经歪了！自动吸附忘关了！',
          color: '#e8b85c',
        });
      }
    } else {
      this.state.adhesionStrength = 0;
    }

    // Big Truck Auto-Adhesion (ignored if 意吸运 root owned or during liquid dodge i-frames)
    const trucks = this.ctx.getActiveTrucks();
    if (!bonuses.immuneToTruckMagnet && this.dodgeAdhesionImmunity <= 0 && trucks.length > 0) {
      const truckMag = this.ctx.physics.computeTruckMagnetism(this.state.position, trucks);
      this.state.truckPullStrength = truckMag.strength;
      vx += truckMag.pullVector.x;
      vz += truckMag.pullVector.z;

      if (truckMag.strength > 0.12 && truckMag.closestTruck && this.truckWhipThrottle <= 0) {
        this.truckWhipThrottle = 1.6;
        this.ctx.events.emit('camera:truck_whip', {
          truckPosition: truckMag.closestTruck.position,
          duration: 0.55,
        });
        this.ctx.events.emit('combat:event', {
          kind: 'truck_magnet_pull',
          timestamp: Date.now(),
          position: { ...this.state.position },
          amount: truckMag.strength,
          label: '大卡车自动吸附',
          source: 'truck',
        });
        this.ctx.events.emit('vfx:spawn', {
          type: 'truck_magnet_lines',
          position: { ...this.state.position, y: 0.6 },
          targetPosition: { ...truckMag.closestTruck.position, y: 1.0 },
          color: 0xff3b30,
          duration: 0.45,
        });
      }
    } else {
      this.state.truckPullStrength = 0;
    }

    // Integrate position
    this.state.velocity = { x: vx, y: 0, z: vz };
    this.state.position.x += vx * dt;
    this.state.position.z += vz * dt;
    this.state.position.y = this.finisherAirTimer > 0 ? Math.sin(this.finisherAirTimer * Math.PI) * 1.4 : 0;

    // Resolve cat-to-boss solid cylinder separation
    if (bossState && bossState.alive) {
      const col = this.ctx.physics.resolveCircleCollision(
        this.state.position,
        this.state.radius * this.state.scale,
        bossState.position,
        bossState.radius,
      );
      if (col.collided) {
        this.state.position.x += col.normal.x * col.overlap;
        this.state.position.z += col.normal.z * col.overlap;
      }
    }

    // Clamp to Arena bounds
    const clamped = this.ctx.physics.clampToArena(
      this.state.position,
      this.state.radius,
      this.ctx.getActiveArena(),
    );
    this.state.position.x = clamped.x;
    this.state.position.z = clamped.z;

    // Overhead cover check (幽闭牛逼症)
    const cover = this.ctx.physics.isUnderOverheadCover(
      this.state.position,
      this.ctx.getActiveArena().overheadCovers,
      this.state.isInBox,
    );
    this.state.isUnderCover = cover.underCover;
    if (cover.underCover && bonuses.hasEarLaowu) {
      this.coverEmpowered = true;
    }

    // Update facing angle: always faces locked Boss in combat (except mid-dodge)
    if (isCombat && bossState && this.state.action !== 'dodge') {
      this.state.facingAngle = Math.atan2(
        bossState.position.x - this.state.position.x,
        bossState.position.z - this.state.position.z,
      );
    } else if (Math.hypot(vx, vz) > 0.25) {
      this.state.facingAngle = Math.atan2(vx, vz);
    }
  }

  private updatePendingHeavyWave(dt: number, bossState: BossState | null): void {
    if (!this.pendingHeavyWave || !this.ctx) return;
    this.pendingHeavyWave.timer -= dt;
    if (this.pendingHeavyWave.timer > 0) return;

    const wave = this.pendingHeavyWave;
    this.pendingHeavyWave = null;

    this.ctx.events.emit('audio:play', { type: 'laowu_slam', pitch: 0.82 });
    this.ctx.events.emit('vfx:spawn', {
      type: 'heavy_shockwave',
      position: wave.origin,
      color: 0xff8c42,
      scale: 1.75,
    });

    if (bossState && bossState.alive) {
      const dist = this.distanceXZ(wave.origin, bossState.position);
      if (dist <= wave.radius + bossState.radius) {
        this.ctx.events.emit('combat:damage', {
          source: 'player',
          target: 'boss',
          amount: wave.damage,
          knockback: 6.0,
          direction: wave.direction,
          attackName: '耳听吴·老吴二段震波',
          isHeavy: true,
        });
      }
    }
  }

  private updateWorldProps(
    dt: number,
    bossState: BossState | null,
    bonuses: PlayerRootBonuses,
  ): void {
    if (!this.ctx) return;

    // 1. Update Banana Peels (舌尝蕉)
    for (let i = this.bananaPeels.length - 1; i >= 0; i--) {
      const peel = this.bananaPeels[i];
      peel.remaining -= dt;
      peel.mesh.rotation.y += dt * 1.4;

      let triggered = false;
      if (bossState && bossState.alive) {
        const dist = this.distanceXZ(peel.position, bossState.position);
        if (dist <= bossState.radius + 1.15) {
          triggered = true;
          this.ctx.events.emit('combat:damage', {
            source: 'player',
            target: 'boss',
            amount: 24,
            knockback: 4.5,
            direction: this.directionTo(peel.position, bossState.position),
            attackName: '委屈香蕉皮·打滑破防',
            isHeavy: true,
            hitstopSeconds: 0.055,
          });
          this.ctx.events.emit('status:applied', {
            target: 'boss',
            effect: {
              effect: 'banana_slip',
              duration: 1.2,
              remaining: 1.2,
              intensity: 1,
              label: '香蕉皮打滑',
            },
          });
          this.ctx.events.emit('audio:play', { type: 'banana_slip' });
          this.ctx.events.emit('vfx:spawn', {
            type: 'floating_text',
            position: { ...bossState.position, y: 1.8 },
            text: '香蕉皮滑倒破防!',
            color: 0xf5d442,
          });
          this.ctx.events.emit('danmaku:push', {
            text: '呜呜呜！Boss 踩中委屈香蕉皮摔倒了！',
            color: '#f5d442',
            emphasis: true,
          });
        }
      }

      if (triggered || peel.remaining <= 0) {
        this.removeGroupMesh(peel.mesh);
        this.bananaPeels.splice(i, 1);
      }
    }

    // 2. Spawn & collect Fresh Cat Food (鼻嗅鲜) during combat
    if (bonuses.hasNoseFresh && this.ctx.getPhase() === 'combat') {
      this.freshFoodSpawnTimer -= dt;
      if (this.freshFoodSpawnTimer <= 0 && this.freshFoodPickups.length < 2) {
        this.freshFoodSpawnTimer = FRESH_FOOD_INTERVAL;
        const arena = this.ctx.getActiveArena();
        const angle = (this.propCounter * 2.39996) % (Math.PI * 2);
        const r = Math.min(8.5, arena.radius * 0.55);
        this.spawnFreshFoodBowl({
          x: Math.cos(angle) * r,
          y: 0,
          z: Math.sin(angle) * r,
        });
      }
    }

    for (let i = this.freshFoodPickups.length - 1; i >= 0; i--) {
      const bowl = this.freshFoodPickups[i];
      bowl.remaining -= dt;
      bowl.mesh.position.y = 0.06 + Math.sin(bowl.remaining * 4) * 0.04;

      const dist = this.distanceXZ(this.state.position, bowl.position);
      if (dist <= 1.55) {
        const healAmt = Math.round(this.state.maxHp * 0.15);
        this.state.hp = Math.min(this.state.maxHp, this.state.hp + healAmt);
        this.freshRageTimer = 6.0;
        this.ctx.events.emit('audio:play', { type: 'pop_cat' });
        this.ctx.events.emit('vfx:spawn', {
          type: 'floating_text',
          position: { ...this.state.position, y: 1.85 },
          text: `刚倒的新鲜猫粮! +${healAmt}HP 干饭狂暴`,
          color: 0x76e89b,
        });
        this.ctx.events.emit('danmaku:push', {
          text: '刚倒的新鲜猫粮！天命咪干饭狂暴！',
          color: '#76e89b',
        });
        this.removeGroupMesh(bowl.mesh);
        this.freshFoodPickups.splice(i, 1);
        continue;
      }

      if (bowl.remaining <= 0) {
        this.removeGroupMesh(bowl.mesh);
        this.freshFoodPickups.splice(i, 1);
      }
    }
  }

  private spawnBananaPeel(pos: Vec3Like): void {
    if (this.bananaPeels.length >= 3) {
      const oldest = this.bananaPeels.shift();
      if (oldest) this.removeGroupMesh(oldest.mesh);
    }

    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xf5d442,
      emissive: 0x3b2c00,
      roughness: 0.45,
    });
    const petalGeo = new THREE.ConeGeometry(0.16, 0.55, 5);
    for (let i = 0; i < 3; i++) {
      const petal = new THREE.Mesh(petalGeo, mat);
      const angle = (i * Math.PI * 2) / 3;
      petal.rotation.z = Math.PI * 0.36;
      petal.rotation.y = angle;
      petal.position.set(Math.cos(angle) * 0.2, 0.12, Math.sin(angle) * 0.2);
      group.add(petal);
    }
    group.position.set(pos.x, 0.04, pos.z);
    this.worldPropsGroup?.add(group);

    this.bananaPeels.push({
      id: `peel_${++this.propCounter}`,
      position: { ...pos },
      remaining: 8.0,
      mesh: group,
    });
  }

  private spawnFreshFoodBowl(pos: Vec3Like): void {
    const group = new THREE.Group();
    const bowl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.34, 0.2, 14),
      new THREE.MeshStandardMaterial({ color: 0x52c41a, roughness: 0.4 }),
    );
    bowl.position.y = 0.1;
    const kibble = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.22, 10),
      new THREE.MeshStandardMaterial({ color: 0x8c5228, roughness: 0.9 }),
    );
    kibble.position.y = 0.22;
    const glowRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.62, 20),
      new THREE.MeshBasicMaterial({
        color: 0x76e89b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
      }),
    );
    glowRing.rotation.x = -Math.PI * 0.5;
    glowRing.position.y = 0.02;

    group.add(bowl, kibble, glowRing);
    group.position.set(pos.x, 0.05, pos.z);
    this.worldPropsGroup?.add(group);

    this.freshFoodPickups.push({
      id: `food_${++this.propCounter}`,
      position: { ...pos },
      remaining: 16.0,
      mesh: group,
    });
  }

  private refreshStatusEffects(bossState: BossState | null, bonuses: PlayerRootBonuses): void {
    const effects: StatusEffectInstance[] = [];
    const push = (effect: MemeStatusEffect, remaining: number, duration: number, label: string, intensity = 1): void => {
      effects.push({ effect, remaining, duration, intensity, label });
    };

    if (this.state.adhesionStrength > 0.15) {
      push('auto_adhesion', 0.2, 0.2, '自动吸附', this.state.adhesionStrength);
    }
    if (this.ctx?.getPhase() === 'combat' && bossState?.alive) {
      push('wang_bu_jian_wang', 0.2, 0.2, '王不见王');
    }
    if (this.state.isInBox) {
      push('claustro_invincible', this.boxRemaining, BOX_DURATION, '幽闭牛逼症·无敌');
    }
    if (this.state.action === 'chew_gum') {
      push('chewing_gum', this.state.actionTimer, this.gumDuration, '嚼口香糖回血');
    }
    if (this.state.truckPullStrength > 0.08) {
      push('truck_magnet', 0.2, 0.2, '百吨王磁吸', this.state.truckPullStrength);
    }
    if (this.parkourTimer > 0) {
      push('parkour_3am', this.parkourTimer, 2.5, '凌晨三点跑酷');
    }
    if (this.state.action === 'dodge') {
      push('liquid_dodge', this.state.actionTimer, DODGE_DURATION, '液体猫滑步');
    }
    if (this.freshRageTimer > 0) {
      push('fresh_rage', this.freshRageTimer, 6.0, '干饭狂暴');
    }
    if (this.oiiaShieldTimer > 0) {
      push('oiia_spin', this.oiiaShieldTimer, bonuses.haqiOiiaShieldSeconds || 0.8, 'OIIA超频护盾');
    }
    if (this.hyperArmorTimer > 0) {
      push('spinosaurus_arch', this.hyperArmorTimer, 0.3, '棘背龙霸体');
    }
    if (bonuses.hasEyeHappy && this.comboCount >= 6) {
      push('happy_giant', this.comboDecayTimer, 3.5, '眼看哈·膨胀');
    }

    this.state.activeEffects = effects;
  }

  private updateVisualRig(dt: number, bonuses: PlayerRootBonuses): void {
    const speedMag = Math.hypot(this.state.velocity.x, this.state.velocity.z);
    const walkAmt = Math.min(1, speedMag / BASE_MOVE_SPEED);
    this.walkPhase += dt * (4 + walkAmt * 11);

    // Liquid squash-and-stretch during dodge
    const targetScaleX = this.state.action === 'dodge' ? 1.15 : 1.0;
    const targetScaleY = this.state.action === 'dodge' ? 0.45 : 1.0;
    const targetScaleZ = this.state.action === 'dodge' ? 1.45 : 1.0;
    const lerpAmt = Math.min(1, dt * 18);
    this.rig.bodyPivot.scale.lerp(new THREE.Vector3(targetScaleX, targetScaleY, targetScaleZ), lerpAmt);

    // OIIA spin shield rotation
    if (this.oiiaShieldTimer > 0) {
      this.spinAnimAngle += dt * 28;
      this.oiiaRing.visible = true;
      this.oiiaRing.rotation.z += dt * 14;
    } else {
      this.spinAnimAngle = 0;
      this.oiiaRing.visible = false;
    }

    // Scarf flutter
    this.scarfTail.rotation.x = Math.sin(this.walkPhase * 1.4) * 0.25 * (0.3 + walkAmt);

    const isAngryPose =
      this.state.action === 'heavy_attack' ||
      this.state.action === 'haqi_wave' ||
      this.state.isInBox;

    this.rig.applyPose({
      walkCycle: this.walkPhase,
      walkAmount: this.state.action === 'dodge' ? 0.15 : walkAmt,
      airplaneEars: isAngryPose ? 1.0 : this.state.adhesionStrength * 0.75,
      spinosaurusArch: this.hyperArmorTimer > 0 ? 0.95 : this.state.isUnderCover ? 0.35 : 0,
      jawOpen: this.state.action === 'haqi_wave' || this.state.isInBox ? 0.95 : 0,
      chewingPhase: this.state.action === 'chew_gum' ? this.gumElapsed * 16 : 0,
      puffScale: bonuses.scaleMultiplier,
      tailWagPhase: this.walkPhase * 0.7,
      tailPuff: isAngryPose || this.parkourTimer > 0 ? 0.85 : 0.2,
      pawSwipe: this.pawSwipeAnim,
      spinY: this.spinAnimAngle,
    });
  }

  private computeMoveWorldVector(moveX: number, moveZ: number, bossState: BossState | null): Vec3Like {
    if (Math.abs(moveX) < 1e-4 && Math.abs(moveZ) < 1e-4) {
      return { x: 0, y: 0, z: 0 };
    }

    // In combat with active boss: polar lock-relative movement around boss!
    // W (moveZ = -1) moves toward boss; S (moveZ = +1) moves away; A/D circles around boss
    if (this.ctx?.getPhase() === 'combat' && bossState && bossState.alive) {
      const fwd = this.directionTo(this.state.position, bossState.position);
      const rightX = -fwd.z;
      const rightZ = fwd.x;

      const x = fwd.x * -moveZ + rightX * moveX;
      const z = fwd.z * -moveZ + rightZ * moveX;
      const len = Math.hypot(x, z);
      return len > 1e-5 ? { x: x / len, y: 0, z: z / len } : { x: 0, y: 0, z: 0 };
    }

    // Free camera/world movement in Hub
    const len = Math.hypot(moveX, moveZ);
    return len > 1 ? { x: moveX / len, y: 0, z: moveZ / len } : { x: moveX, y: 0, z: moveZ };
  }

  private getAttackDirection(bossState: BossState | null): Vec3Like {
    if (bossState && bossState.alive && this.ctx?.getPhase() === 'combat') {
      return this.directionTo(this.state.position, bossState.position);
    }
    return {
      x: Math.sin(this.state.facingAngle),
      y: 0,
      z: Math.cos(this.state.facingAngle),
    };
  }

  private faceDirection(dir: Vec3Like): void {
    if (Math.hypot(dir.x, dir.z) > 1e-4) {
      this.state.facingAngle = Math.atan2(dir.x, dir.z);
    }
  }

  private gainHaqi(amount: number): void {
    this.state.haqi = Math.min(this.state.maxHaqi, this.state.haqi + amount);
  }

  private consumeParkourCrit(): number {
    if (!this.parkourCritReady) return 1.0;
    this.parkourCritReady = false;
    return 1.5;
  }

  private consumeCoverMultiplier(bonuses: PlayerRootBonuses): number {
    if (bonuses.coverDamageMultiplier > 1) {
      this.coverEmpowered = false;
      return bonuses.coverDamageMultiplier;
    }
    return 1.0;
  }

  private setExpression(expr: CatFaceExpression): void {
    if (this.currentExpression === expr) return;
    this.currentExpression = expr;
    this.rig.setExpression(expr);
  }

  private syncRootsVisual(): void {
    const roots = this.ctx ? this.ctx.getCollectedRoots() : this.state.collectedRoots;
    this.rig.setAccessoryVisible('halo', roots.includes('mind_truck'));
  }

  private syncMesh(): void {
    this.mesh.position.set(this.state.position.x, this.state.position.y, this.state.position.z);
    this.mesh.rotation.y = this.state.facingAngle;
  }

  private clearWorldProps(): void {
    for (const p of this.bananaPeels) this.removeGroupMesh(p.mesh);
    for (const f of this.freshFoodPickups) this.removeGroupMesh(f.mesh);
    this.bananaPeels = [];
    this.freshFoodPickups = [];
  }

  private removeGroupMesh(group: THREE.Group): void {
    this.worldPropsGroup?.remove(group);
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  }

  private distanceXZ(a: Vec3Like, b: Vec3Like): number {
    return Math.hypot(b.x - a.x, b.z - a.z);
  }

  private directionTo(from: Vec3Like, to: Vec3Like): Vec3Like {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-5) return { x: 0, y: 0, z: -1 };
    return { x: dx / len, y: 0, z: dz / len };
  }
}

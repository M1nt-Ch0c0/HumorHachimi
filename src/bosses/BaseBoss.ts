import * as THREE from 'three';
import type {
  AudioCueType,
  BossConfig,
  BossState,
  CombatEvent,
  DamagePacket,
  IBossInstance,
  IGameContext,
  MemeStatusEffect,
  PlayerState,
  StatusEffectInstance,
  TruckHazardState,
  Vec3Like,
  VfxCue,
  VfxCueType,
} from '@/types/game';

export interface BossTelegraph {
  id: string;
  kind: 'ring' | 'cone' | 'lane';
  mesh: THREE.Group;
  fillMesh: THREE.Mesh;
  elapsed: number;
  duration: number;
  completed: boolean;
  onComplete?: () => void;
}

export interface BossProjectile {
  id: string;
  mesh: THREE.Object3D;
  position: Vec3Like;
  velocity: Vec3Like;
  radius: number;
  damage: number;
  knockback: number;
  attackName: string;
  lifetime: number;
  maxLifetime: number;
  clearableByHaqi: boolean;
  gravity: number;
  spinSpeed?: number;
  onHitPlayer?: (playerState: PlayerState) => void;
  onExpire?: (position: Vec3Like) => void;
}

export interface SpawnProjectileOptions {
  position: Vec3Like;
  velocity: Vec3Like;
  radius?: number;
  damage: number;
  knockback?: number;
  attackName: string;
  maxLifetime?: number;
  clearableByHaqi?: boolean;
  gravity?: number;
  color?: number;
  shape?: 'sphere' | 'cone' | 'bowl' | 'disc' | 'note';
  customMesh?: THREE.Object3D;
  spinSpeed?: number;
  onHitPlayer?: (playerState: PlayerState) => void;
  onExpire?: (position: Vec3Like) => void;
}

export interface BeforeDamageResult {
  cancelled?: boolean;
  multiplier?: number;
  extraStagger?: number;
}

export interface DealDamageOptions {
  knockback?: number;
  direction?: Vec3Like;
  isHeavy?: boolean;
  hitstopSeconds?: number;
  source?: 'boss' | 'truck' | 'hazard';
  ignoreInvincibility?: boolean;
}

/**
 * Abstract reusable foundation for all 6 《哈神话·老悟》 Bosses.
 *
 * Provides:
 * - HP, Phase 1 -> Phase 2 transitions (`boss_phase_change` event, shake, audio, danmaku)
 * - Stagger / break meter & stunned state
 * - Ground telegraph helpers (glowing ring / cone / lane indicators)
 * - 3D projectile system (clearable by player `haqi_wave` / `haqi_burst`)
 * - Arena-decor group lifecycle & clean disposal
 * - Deduplicated damage reception via both `ctx.events.on('combat:damage')` and direct `applyDamage(packet)`
 */
export abstract class BaseBoss implements IBossInstance {
  readonly config: BossConfig;
  readonly mesh: THREE.Group;

  protected ctx: IGameContext | null = null;
  protected state: BossState;

  protected elapsed = 0;
  protected stunTimer = 0;
  protected damageMultiplier = 1.0;
  protected hitFlashTimer = 0;
  protected activeTrucks: TruckHazardState[] = [];

  protected readonly telegraphs: BossTelegraph[] = [];
  protected readonly projectiles: BossProjectile[] = [];
  protected readonly telegraphGroup: THREE.Group;
  protected readonly projectileGroup: THREE.Group;
  protected arenaDecorGroup: THREE.Group | null = null;

  protected readonly unsubscribers: Array<() => void> = [];
  protected readonly disposables: Array<{ dispose(): void }> = [];

  private nextId = 1;
  private danmakuCooldown = 6.5;
  private invincibleToastCooldown = 0;
  private inFlightPacket: DamagePacket | null = null;
  private inFlightFromEvent = false;
  private lastPlayerPos: Vec3Like = { x: 0, y: 0, z: 6 };

  constructor(config: BossConfig, maxStagger = 100) {
    this.config = config;
    this.mesh = new THREE.Group();
    this.mesh.name = `boss_${config.id}`;

    this.telegraphGroup = new THREE.Group();
    this.telegraphGroup.name = `boss_telegraphs_${config.id}`;

    this.projectileGroup = new THREE.Group();
    this.projectileGroup.name = `boss_projectiles_${config.id}`;

    this.state = {
      id: config.id,
      name: config.name,
      title: config.title,
      hp: config.maxHp,
      maxHp: config.maxHp,
      phase: 1,
      position: { x: 0, y: 0, z: -6 },
      velocity: { x: 0, y: 0, z: 0 },
      facingAngle: 0,
      radius: config.radius,
      scale: 1,
      currentAttack: 'idle',
      attackTimer: 0,
      isEnraged: false,
      isInvincible: false,
      isUnderCover: false,
      stagger: 0,
      maxStagger,
      activeEffects: [],
      alive: true,
    };
  }

  init(ctx: IGameContext): void {
    this.cleanupSubscriptions();
    this.ctx = ctx;

    if (!this.telegraphGroup.parent) {
      ctx.scene.add(this.telegraphGroup);
    }
    if (!this.projectileGroup.parent) {
      ctx.scene.add(this.projectileGroup);
    }

    // Receive damage via EventBus while deduplicating packets already forwarded by GameApp
    this.unsubscribers.push(
      ctx.events.on('combat:damage', (packet) => {
        if (packet.target !== 'boss') return;
        if (this.inFlightPacket === packet && !this.inFlightFromEvent) {
          this.inFlightPacket = null;
          return;
        }
        this.applyDamageInternal(packet, false);
      }),
      ctx.events.on('combat:event', (event) => {
        if (event.kind === 'haqi_burst' && event.source === 'player') {
          const origin = event.position ?? this.lastPlayerPos;
          const cleared = this.clearProjectiles(origin, 6.8, true);
          if (cleared > 0) {
            this.emitDanmaku(`哈气波吹散了 ${cleared} 发弹幕！`, '#7ef7ff');
          }
        }
        this.onPlayerCombatEvent(event);
      }),
    );

    this.onInit(ctx);
    this.reset();
  }

  reset(): void {
    this.elapsed = 0;
    this.stunTimer = 0;
    this.damageMultiplier = 1.0;
    this.hitFlashTimer = 0;
    this.danmakuCooldown = 6.5;
    this.invincibleToastCooldown = 0;
    this.activeTrucks = [];

    this.clearTelegraphs();
    this.clearProjectiles();

    this.state.hp = this.config.maxHp;
    this.state.maxHp = this.config.maxHp;
    this.state.phase = 1;
    this.state.position = { x: 0, y: 0, z: -6 };
    this.state.velocity = { x: 0, y: 0, z: 0 };
    this.state.facingAngle = 0;
    this.state.radius = this.config.radius;
    this.state.scale = 1;
    this.state.currentAttack = 'idle';
    this.state.attackTimer = 0;
    this.state.isEnraged = false;
    this.state.isInvincible = false;
    this.state.isUnderCover = false;
    this.state.stagger = 0;
    this.state.activeEffects = [];
    this.state.alive = true;

    this.onReset();
    this.syncMeshTransform();
    this.emitBossState();
  }

  update(dt: number, playerState: PlayerState): void {
    if (!this.state.alive) return;
    const clampedDt = Math.max(0, Math.min(0.1, dt));
    this.elapsed += clampedDt;
    this.lastPlayerPos = { ...playerState.position };

    if (this.invincibleToastCooldown > 0) {
      this.invincibleToastCooldown = Math.max(0, this.invincibleToastCooldown - clampedDt);
    }
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - clampedDt);
    }

    this.tickStatusEffects(clampedDt);
    this.updateTelegraphs(clampedDt);
    this.updateProjectiles(clampedDt, playerState);

    // Clear enemy projectiles automatically if player is actively executing haqi_wave nearby
    if (playerState.action === 'haqi_wave') {
      this.clearProjectiles(playerState.position, 6.2, true);
    }

    if (this.stunTimer > 0) {
      this.stunTimer = Math.max(0, this.stunTimer - clampedDt);
      this.state.position.x += this.state.velocity.x * clampedDt;
      this.state.position.z += this.state.velocity.z * clampedDt;
      const damp = Math.exp(-6 * clampedDt);
      this.state.velocity.x *= damp;
      this.state.velocity.z *= damp;
      this.applyArenaClamp();
      this.onUpdateStaggered(clampedDt, playerState);
      if (this.stunTimer <= 0) {
        this.damageMultiplier = 1.0;
        this.state.currentAttack = 'idle';
        this.onStaggerEnd();
      }
    } else {
      this.onUpdate(clampedDt, playerState);
    }

    // Periodic ambient meme danmaku
    this.danmakuCooldown -= clampedDt;
    if (this.danmakuCooldown <= 0 && this.config.danmakuPool.length > 0) {
      this.danmakuCooldown = 8.5 + Math.random() * 5.0;
      const line =
        this.config.danmakuPool[Math.floor(Math.random() * this.config.danmakuPool.length)];
      this.emitDanmaku(line);
    }

    this.syncMeshTransform();
    this.emitBossState();
  }

  applyDamage(packet: DamagePacket): boolean {
    return this.applyDamageInternal(packet, true);
  }

  getState(): BossState {
    return {
      ...this.state,
      position: { ...this.state.position },
      velocity: { ...this.state.velocity },
      activeEffects: this.state.activeEffects.map((e) => ({ ...e })),
    };
  }

  getActiveTrucks(): TruckHazardState[] {
    return this.activeTrucks;
  }

  dispose(): void {
    this.cleanupSubscriptions();
    this.clearTelegraphs();
    this.clearProjectiles();

    if (this.ctx) {
      this.ctx.scene.remove(this.telegraphGroup);
      this.ctx.scene.remove(this.projectileGroup);
      if (this.arenaDecorGroup) {
        this.ctx.scene.remove(this.arenaDecorGroup);
        this.disposeObject3D(this.arenaDecorGroup);
        this.arenaDecorGroup = null;
      }
    }

    this.onDispose();

    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.length = 0;
    this.ctx = null;
  }

  // ---------------------------------------------------------------------------
  // Subclass lifecycle hooks
  // ---------------------------------------------------------------------------

  protected onInit(_ctx: IGameContext): void {}
  protected onReset(): void {}
  protected abstract onUpdate(dt: number, playerState: PlayerState): void;
  protected onUpdateStaggered(_dt: number, _playerState: PlayerState): void {}
  protected onStaggered(_duration: number, _label: string): void {}
  protected onStaggerEnd(): void {}
  protected onPhase2Enter(): void {}
  protected onDefeated(): void {}
  protected onBeforeDamage(_packet: DamagePacket): BeforeDamageResult | void {}
  protected onAfterDamage(_packet: DamagePacket, _finalDamage: number): void {}
  protected onPlayerCombatEvent(_event: CombatEvent): void {}
  protected onDispose(): void {}

  // ---------------------------------------------------------------------------
  // Damage, Phase & Stagger core
  // ---------------------------------------------------------------------------

  private applyDamageInternal(packet: DamagePacket, isDirectCall: boolean): boolean {
    if (isDirectCall && this.inFlightPacket === packet && this.inFlightFromEvent) {
      this.inFlightPacket = null;
      this.inFlightFromEvent = false;
      return false;
    }

    this.inFlightPacket = packet;
    this.inFlightFromEvent = !isDirectCall;
    queueMicrotask(() => {
      if (this.inFlightPacket === packet) {
        this.inFlightPacket = null;
        this.inFlightFromEvent = false;
      }
    });

    if (!this.state.alive) return false;
    if (packet.target !== 'boss') return false;

    const hook = this.onBeforeDamage(packet) ?? {};
    if (hook.cancelled) {
      this.emitBossState();
      return false;
    }

    if (this.state.isInvincible && !packet.ignoreInvincibility) {
      if (this.invincibleToastCooldown <= 0) {
        this.invincibleToastCooldown = 0.65;
        this.emitAudio('claustro_ding', 1.15);
        this.emitVfx('floating_text', this.elevatedPos(2.0), {
          text: '无敌！',
          color: 0xffd75e,
        });
        this.ctx?.events.emit('combat:event', {
          kind: 'claustro_block',
          timestamp: this.now(),
          position: { ...this.state.position },
          source: 'boss',
          target: 'boss',
          label: '幽闭牛逼症无敌',
        });
      }
      return false;
    }

    const mult = Math.max(0, this.damageMultiplier * (hook.multiplier ?? 1));
    const finalDamage = Math.max(1, Math.round(packet.amount * mult));

    this.state.hp = Math.max(0, this.state.hp - finalDamage);
    this.hitFlashTimer = 0.14;

    const baseStagger = packet.isHeavy ? 32 : 12;
    this.state.stagger = Math.min(
      this.state.maxStagger,
      this.state.stagger + baseStagger + (hook.extraStagger ?? 0),
    );

    if (packet.knockback > 0 && this.stunTimer <= 0) {
      const len = Math.hypot(packet.direction.x, packet.direction.z) || 1;
      const kb = Math.min(7.5, packet.knockback * 0.45);
      this.state.velocity.x += (packet.direction.x / len) * kb;
      this.state.velocity.z += (packet.direction.z / len) * kb;
    }

    this.emitAudio(packet.isHeavy ? 'hit_heavy' : 'hit_light');
    this.emitVfx('hit_spark', this.elevatedPos(1.0 * this.state.scale), {
      color: packet.isHeavy ? 0xffaa33 : 0xffffff,
      scale: packet.isHeavy ? 1.35 : 0.9,
    });
    this.emitVfx('floating_text', this.elevatedPos(1.7 * this.state.scale), {
      text: `-${finalDamage}`,
      color: mult > 1.1 ? 0xff4455 : 0xffe066,
    });
    this.ctx?.events.emit('combat:event', {
      kind: 'hit',
      timestamp: this.now(),
      position: { ...this.state.position },
      amount: finalDamage,
      source: packet.source === 'player' ? 'player' : 'system',
      target: 'boss',
      label: packet.attackName,
    });

    this.onAfterDamage(packet, finalDamage);

    // Check stagger threshold
    if (this.state.hp > 0 && this.state.stagger >= this.state.maxStagger && this.stunTimer <= 0) {
      this.state.stagger = 0;
      this.triggerStagger(2.2, '破防硬直！');
    }

    // Check Phase 1 -> Phase 2 threshold
    if (
      this.state.phase === 1 &&
      this.state.hp > 0 &&
      this.state.hp <= this.state.maxHp * this.config.phase2Threshold
    ) {
      this.enterPhase2();
    }

    // Check defeat
    if (this.state.hp <= 0) {
      this.state.alive = false;
      this.state.currentAttack = 'defeated';
      this.clearTelegraphs();
      this.clearProjectiles();
      this.onDefeated();
    }

    this.emitBossState();
    return true;
  }

  protected enterPhase2(): void {
    if (this.state.phase === 2) return;
    this.state.phase = 2;
    this.state.isEnraged = true;
    this.clearTelegraphs();

    this.emitAudio('boss_phase2', 1.0, 0.95);
    this.emitShake(0.65, 0.55);
    this.ctx?.events.emit('combat:event', {
      kind: 'boss_phase_change',
      timestamp: this.now(),
      position: { ...this.state.position },
      source: 'boss',
      target: 'boss',
      label: `${this.config.name} · 二阶段`,
    });

    this.onPhase2Enter();
  }

  protected triggerStagger(
    duration: number,
    label = '破防硬直！',
    effect?: MemeStatusEffect,
    damageMultiplier = 1.25,
  ): void {
    this.stunTimer = Math.max(this.stunTimer, duration);
    this.damageMultiplier = Math.max(this.damageMultiplier, damageMultiplier);
    this.state.currentAttack = 'staggered';
    this.clearTelegraphs();

    if (effect) {
      this.applyStatus(effect, duration, 1, label);
    }

    this.emitShake(0.45, 0.3);
    this.emitVfx('floating_text', this.elevatedPos(2.2 * this.state.scale), {
      text: label,
      color: 0xffd75e,
    });
    this.emitDanmaku(`${this.config.name}：${label}`, '#ffd75e', true);
    this.ctx?.events.emit('combat:event', {
      kind: 'boss_stagger',
      timestamp: this.now(),
      position: { ...this.state.position },
      source: 'boss',
      target: 'boss',
      label,
    });

    this.onStaggered(duration, label);
  }

  protected heal(amount: number, showVfx = true): number {
    if (!this.state.alive || amount <= 0) return 0;
    const prev = this.state.hp;
    this.state.hp = Math.min(this.state.maxHp, this.state.hp + amount);
    const healed = this.state.hp - prev;
    if (healed > 0 && showVfx) {
      this.emitVfx('floating_text', this.elevatedPos(2.0 * this.state.scale), {
        text: `+${Math.round(healed)} HP`,
        color: 0x6dff9c,
      });
    }
    return healed;
  }

  // ---------------------------------------------------------------------------
  // Status Effect Helpers
  // ---------------------------------------------------------------------------

  protected applyStatus(
    effect: MemeStatusEffect,
    duration: number,
    intensity = 1,
    label?: string,
    stacks?: number,
  ): StatusEffectInstance {
    const existing = this.state.activeEffects.find((e) => e.effect === effect);
    if (existing) {
      existing.duration = Math.max(existing.duration, duration);
      existing.remaining = Math.max(existing.remaining, duration);
      existing.intensity = intensity;
      if (label !== undefined) existing.label = label;
      if (stacks !== undefined) existing.stacks = stacks;
      this.ctx?.events.emit('status:applied', { target: 'boss', effect: { ...existing } });
      return existing;
    }

    const inst: StatusEffectInstance = {
      effect,
      duration,
      remaining: duration,
      intensity,
      label,
      stacks,
    };
    this.state.activeEffects.push(inst);
    this.ctx?.events.emit('status:applied', { target: 'boss', effect: { ...inst } });
    return inst;
  }

  protected removeStatus(effect: MemeStatusEffect): void {
    const idx = this.state.activeEffects.findIndex((e) => e.effect === effect);
    if (idx >= 0) {
      this.state.activeEffects.splice(idx, 1);
    }
  }

  protected hasStatus(effect: MemeStatusEffect): boolean {
    return this.state.activeEffects.some((e) => e.effect === effect);
  }

  private tickStatusEffects(dt: number): void {
    for (let i = this.state.activeEffects.length - 1; i >= 0; i--) {
      const eff = this.state.activeEffects[i];
      eff.remaining -= dt;
      if (eff.remaining <= 0) {
        this.state.activeEffects.splice(i, 1);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Ground Telegraph Helpers
  // ---------------------------------------------------------------------------

  protected spawnRingTelegraph(
    center: Vec3Like,
    radius: number,
    duration: number,
    color = 0xff4455,
    onComplete?: () => void,
  ): BossTelegraph {
    const group = new THREE.Group();
    group.position.set(center.x, 0.05, center.z);

    const outerMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outerMesh = new THREE.Mesh(
      new THREE.RingGeometry(Math.max(0.1, radius - 0.18), radius, 40),
      outerMat,
    );
    outerMesh.rotation.x = -Math.PI / 2;

    const fillMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const fillMesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), fillMat);
    fillMesh.rotation.x = -Math.PI / 2;
    fillMesh.position.y = -0.005;
    fillMesh.scale.set(0.05, 0.05, 1);

    group.add(outerMesh, fillMesh);
    this.telegraphGroup.add(group);

    const telegraph: BossTelegraph = {
      id: `tg_${this.nextId++}`,
      kind: 'ring',
      mesh: group,
      fillMesh,
      elapsed: 0,
      duration: Math.max(0.05, duration),
      completed: false,
      onComplete,
    };
    this.telegraphs.push(telegraph);
    return telegraph;
  }

  protected spawnConeTelegraph(
    origin: Vec3Like,
    angle: number,
    range: number,
    arcRad: number,
    duration: number,
    color = 0xff8833,
    onComplete?: () => void,
  ): BossTelegraph {
    const group = new THREE.Group();
    group.position.set(origin.x, 0.055, origin.z);
    // Align CircleGeometry (+X = 0) with world heading (atan2(dx, dz), where 0 = +Z)
    group.rotation.y = angle;

    const thetaStart = Math.PI / 2 - arcRad / 2;

    const borderMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const borderMesh = new THREE.Mesh(
      new THREE.RingGeometry(Math.max(0.2, range - 0.2), range, 24, 1, thetaStart, arcRad),
      borderMat,
    );
    borderMesh.rotation.x = -Math.PI / 2;

    const fillMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const fillMesh = new THREE.Mesh(
      new THREE.CircleGeometry(range, 24, thetaStart, arcRad),
      fillMat,
    );
    fillMesh.rotation.x = -Math.PI / 2;
    fillMesh.position.y = -0.005;
    fillMesh.scale.set(0.05, 0.05, 1);

    group.add(borderMesh, fillMesh);
    this.telegraphGroup.add(group);

    const telegraph: BossTelegraph = {
      id: `tg_${this.nextId++}`,
      kind: 'cone',
      mesh: group,
      fillMesh,
      elapsed: 0,
      duration: Math.max(0.05, duration),
      completed: false,
      onComplete,
    };
    this.telegraphs.push(telegraph);
    return telegraph;
  }

  protected spawnLaneTelegraph(
    start: Vec3Like,
    directionAngle: number,
    length: number,
    width: number,
    duration: number,
    color = 0xff2b2b,
    onComplete?: () => void,
  ): BossTelegraph {
    const group = new THREE.Group();
    group.position.set(start.x, 0.06, start.z);
    group.rotation.y = directionAngle;

    const frameMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const frameMesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length), frameMat);
    frameMesh.rotation.x = -Math.PI / 2;
    frameMesh.position.z = length * 0.5;

    const fillMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const fillMesh = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.88, length), fillMat);
    fillMesh.rotation.x = -Math.PI / 2;
    fillMesh.position.set(0, 0.005, length * 0.5);
    fillMesh.scale.set(1, 0.05, 1);

    group.add(frameMesh, fillMesh);
    this.telegraphGroup.add(group);

    const telegraph: BossTelegraph = {
      id: `tg_${this.nextId++}`,
      kind: 'lane',
      mesh: group,
      fillMesh,
      elapsed: 0,
      duration: Math.max(0.05, duration),
      completed: false,
      onComplete,
    };
    this.telegraphs.push(telegraph);
    return telegraph;
  }

  protected clearTelegraphs(): void {
    for (const tg of this.telegraphs) {
      this.telegraphGroup.remove(tg.mesh);
      this.disposeObject3D(tg.mesh);
    }
    this.telegraphs.length = 0;
  }

  private updateTelegraphs(dt: number): void {
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const tg = this.telegraphs[i];
      tg.elapsed += dt;
      const t = Math.min(1, tg.elapsed / tg.duration);
      if (tg.kind === 'lane') {
        tg.fillMesh.scale.set(1, Math.max(0.05, t), 1);
      } else {
        const s = Math.max(0.05, t);
        tg.fillMesh.scale.set(s, s, 1);
      }

      if (tg.elapsed >= tg.duration && !tg.completed) {
        tg.completed = true;
        this.telegraphGroup.remove(tg.mesh);
        this.disposeObject3D(tg.mesh);
        this.telegraphs.splice(i, 1);
        tg.onComplete?.();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Projectile Helpers
  // ---------------------------------------------------------------------------

  protected spawnProjectile(options: SpawnProjectileOptions): BossProjectile {
    const radius = options.radius ?? 0.45;
    const color = options.color ?? this.config.accentColor;

    let projMesh: THREE.Object3D;
    if (options.customMesh) {
      projMesh = options.customMesh;
    } else {
      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.55,
        roughness: 0.35,
      });

      let geo: THREE.BufferGeometry;
      switch (options.shape) {
        case 'cone':
          geo = new THREE.ConeGeometry(radius * 0.85, radius * 2.0, 10);
          break;
        case 'bowl':
          geo = new THREE.CylinderGeometry(radius, radius * 0.65, radius * 0.55, 14);
          break;
        case 'disc':
          geo = new THREE.CylinderGeometry(radius, radius, radius * 0.22, 16);
          break;
        case 'note':
          geo = new THREE.OctahedronGeometry(radius, 0);
          break;
        default:
          geo = new THREE.SphereGeometry(radius, 12, 10);
          break;
      }
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      projMesh = m;
    }

    projMesh.position.set(options.position.x, options.position.y, options.position.z);
    this.projectileGroup.add(projMesh);

    const proj: BossProjectile = {
      id: `proj_${this.nextId++}`,
      mesh: projMesh,
      position: { ...options.position },
      velocity: { ...options.velocity },
      radius,
      damage: options.damage,
      knockback: options.knockback ?? 5,
      attackName: options.attackName,
      lifetime: 0,
      maxLifetime: options.maxLifetime ?? 4.5,
      clearableByHaqi: options.clearableByHaqi ?? true,
      gravity: options.gravity ?? 0,
      spinSpeed: options.spinSpeed,
      onHitPlayer: options.onHitPlayer,
      onExpire: options.onExpire,
    };

    this.projectiles.push(proj);
    return proj;
  }

  clearProjectiles(center?: Vec3Like, radius?: number, onlyClearable = false): number {
    let removed = 0;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      if (onlyClearable && !proj.clearableByHaqi) continue;
      if (center && radius !== undefined) {
        const dist = Math.hypot(proj.position.x - center.x, proj.position.z - center.z);
        if (dist > radius) continue;
      }
      this.projectileGroup.remove(proj.mesh);
      this.disposeObject3D(proj.mesh);
      this.projectiles.splice(i, 1);
      removed++;
    }
    return removed;
  }

  private updateProjectiles(dt: number, playerState: PlayerState): void {
    const arenaRadius = this.config.arena.radius + 6;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      proj.lifetime += dt;

      if (proj.gravity !== 0) {
        proj.velocity.y -= proj.gravity * dt;
      }

      proj.position.x += proj.velocity.x * dt;
      proj.position.y += proj.velocity.y * dt;
      proj.position.z += proj.velocity.z * dt;

      proj.mesh.position.set(proj.position.x, proj.position.y, proj.position.z);
      if (proj.spinSpeed) {
        proj.mesh.rotation.y += proj.spinSpeed * dt;
        proj.mesh.rotation.x += proj.spinSpeed * 0.4 * dt;
      }

      // Check collision with player
      const distXZ = Math.hypot(
        proj.position.x - playerState.position.x,
        proj.position.z - playerState.position.z,
      );
      const hitY = proj.position.y >= -0.5 && proj.position.y <= 2.2;
      if (hitY && distXZ <= proj.radius + playerState.radius) {
        const dirLen = Math.hypot(proj.velocity.x, proj.velocity.z) || 1;
        this.dealDamageToPlayer(proj.damage, proj.attackName, {
          knockback: proj.knockback,
          direction: { x: proj.velocity.x / dirLen, y: 0, z: proj.velocity.z / dirLen },
        });
        proj.onHitPlayer?.(playerState);
        this.projectileGroup.remove(proj.mesh);
        this.disposeObject3D(proj.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      // Expire on lifetime, floor impact (for lobbed projectiles), or out of bounds
      const hitFloor = proj.gravity > 0 && proj.position.y <= 0.1;
      const outOfBounds = Math.hypot(proj.position.x, proj.position.z) > arenaRadius;
      if (proj.lifetime >= proj.maxLifetime || hitFloor || outOfBounds) {
        proj.onExpire?.({ ...proj.position });
        this.projectileGroup.remove(proj.mesh);
        this.disposeObject3D(proj.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Combat, Decor & Utility Helpers
  // ---------------------------------------------------------------------------

  protected dealDamageToPlayer(
    amount: number,
    attackName: string,
    options: DealDamageOptions = {},
  ): void {
    if (!this.ctx) return;
    let dir = options.direction;
    if (!dir) {
      const dx = this.lastPlayerPos.x - this.state.position.x;
      const dz = this.lastPlayerPos.z - this.state.position.z;
      const len = Math.hypot(dx, dz) || 1;
      dir = { x: dx / len, y: 0, z: dz / len };
    }

    const packet: DamagePacket = {
      source: options.source ?? 'boss',
      target: 'player',
      amount,
      knockback: options.knockback ?? 6,
      direction: dir,
      attackName,
      isHeavy: options.isHeavy,
      hitstopSeconds: options.hitstopSeconds,
      ignoreInvincibility: options.ignoreInvincibility,
    };
    this.ctx.events.emit('combat:damage', packet);
  }

  protected setArenaDecor(group: THREE.Group): void {
    if (this.arenaDecorGroup && this.ctx) {
      this.ctx.scene.remove(this.arenaDecorGroup);
      this.disposeObject3D(this.arenaDecorGroup);
    }
    this.arenaDecorGroup = group;
    if (this.ctx) {
      this.ctx.scene.add(group);
    }
  }

  protected angleTo(target: Vec3Like): number {
    return Math.atan2(target.x - this.state.position.x, target.z - this.state.position.z);
  }

  protected distanceTo(target: Vec3Like): number {
    return Math.hypot(target.x - this.state.position.x, target.z - this.state.position.z);
  }

  protected moveToward(target: Vec3Like, speed: number, dt: number): void {
    const dx = target.x - this.state.position.x;
    const dz = target.z - this.state.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-4) return;
    const step = Math.min(dist, speed * dt);
    this.state.velocity.x = (dx / dist) * speed;
    this.state.velocity.z = (dz / dist) * speed;
    this.state.position.x += (dx / dist) * step;
    this.state.position.z += (dz / dist) * step;
    this.state.facingAngle = Math.atan2(dx, dz);
    this.applyArenaClamp();
  }

  protected applyArenaClamp(): void {
    const arena = this.ctx ? this.ctx.getActiveArena() : this.config.arena;
    if (this.ctx) {
      const clamped = this.ctx.physics.clampToArena(this.state.position, this.state.radius, arena);
      this.state.position.x = clamped.x;
      this.state.position.z = clamped.z;
    } else {
      const maxR = Math.max(0.5, arena.radius - this.state.radius);
      const d = Math.hypot(this.state.position.x, this.state.position.z);
      if (d > maxR) {
        this.state.position.x = (this.state.position.x / d) * maxR;
        this.state.position.z = (this.state.position.z / d) * maxR;
      }
    }
  }

  protected syncMeshTransform(): void {
    this.mesh.position.set(this.state.position.x, this.state.position.y, this.state.position.z);
    this.mesh.rotation.y = this.state.facingAngle;
  }

  protected elevatedPos(heightOffset: number): Vec3Like {
    return {
      x: this.state.position.x,
      y: this.state.position.y + heightOffset,
      z: this.state.position.z,
    };
  }

  protected emitDanmaku(text: string, color?: string, emphasis = false): void {
    this.ctx?.events.emit('danmaku:push', {
      text,
      color,
      emphasis,
      size: emphasis ? 'lg' : 'md',
    });
  }

  protected emitAudio(type: AudioCueType, pitch = 1, volume = 0.85): void {
    this.ctx?.events.emit('audio:play', {
      type,
      pitch,
      volume,
      position: { ...this.state.position },
    });
  }

  protected emitVfx(type: VfxCueType, position: Vec3Like, extra: Partial<VfxCue> = {}): void {
    this.ctx?.events.emit('vfx:spawn', {
      type,
      position: { ...position },
      ...extra,
    });
  }

  protected emitShake(intensity: number, duration: number, frequency = 24): void {
    this.ctx?.events.emit('camera:shake', { intensity, duration, frequency });
  }

  protected emitBossState(): void {
    this.ctx?.events.emit('boss:state', this.getState());
  }

  protected trackDisposable<T extends { dispose(): void }>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  protected disposeObject3D(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m.dispose());
        } else {
          child.material.dispose();
        }
      }
    });
  }

  private cleanupSubscriptions(): void {
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers.length = 0;
  }

  private now(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }
}

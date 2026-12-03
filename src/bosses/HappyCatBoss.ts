import { buildHappyCatArenaDecor, type HappyArenaDecorHandle } from '@/bosses/ArenaDecor';
import { BaseBoss, type BeforeDamageResult } from '@/bosses/BaseBoss';
import { BOSS_CONFIGS } from '@/bosses/BossData';
import { buildProceduralCat, type ProceduralCatRig } from '@/core/ProceduralCatBuilder';
import type { DamagePacket, IGameContext, PlayerState, Vec3Like } from '@/types/game';

type HappyAttackPhase =
  | 'idle'
  | 'jump_charge'
  | 'jump_combo'
  | 'clap_windup'
  | 'clap_strike'
  | 'note_rain'
  | 'giant_slam_charge'
  | 'giant_slam_air'
  | 'dash_windup'
  | 'dash_charge';

/**
 * Boss 1 — 无极乐 · Happy巨化咪 (Happy Cat)
 *
 * Signature meme mechanic:
 * - Bipedal standing white-grey cat with ecstatic grin (`happy` face).
 * - Completing `Happy 连环跳` ("Happy! Happy! Happy!") permanently grows `happyScale`
 *   through tiers `1.0 -> 1.35 -> 1.75 -> 2.2 -> 2.8`, scaling 3D mesh, collision radius,
 *   and shockwave AoE radius (3.5m -> 11.0m) with bouncy squash-and-stretch!
 * - Counterplay: Hitting him with a heavy attack (`isHeavy`) or Haqi wave during his
 *   standing jump-charge deflates him like a balloon back to `1.0x`, switches face to `cry`,
 *   and triggers a 2.5s stagger!
 * - Phase 2: Instant 2.2x giant leap slam (泰山压顶) + rhythmic dash charges + rainbow note bombs!
 */
export class HappyCatBoss extends BaseBoss {
  static readonly SCALE_TIERS = [1.0, 1.35, 1.75, 2.2, 2.8] as const;

  private readonly rig: ProceduralCatRig;
  private decor: HappyArenaDecorHandle | null = null;

  private scaleTierIndex = 0;
  private happyScale = 1.0;
  private squashY = 1.0;
  private squashXZ = 1.0;

  private attackState: HappyAttackPhase = 'idle';
  private stateTimer = 0.8;
  private attackCounter = 0;

  // Jump combo sub-state
  private hopIndex = 0;
  private hopProgress = 0;
  private hopStartPos: Vec3Like = { x: 0, y: 0, z: -6 };
  private hopTargetPos: Vec3Like = { x: 0, y: 0, z: 0 };

  // Giant slam sub-state
  private slamTargetPos: Vec3Like = { x: 0, y: 0, z: 0 };
  private slamDuration = 1.15;

  // Rhythmic dash sub-state
  private dashCount = 0;
  private dashDir: Vec3Like = { x: 0, y: 0, z: 1 };

  // Visual expression tracking
  private currentExpression: 'happy' | 'cry' | 'haqi' = 'happy';

  constructor() {
    super(BOSS_CONFIGS.happy_cat, 100);
    this.rig = buildProceduralCat({
      furColor: 0xd8d4cf,
      bellyColor: 0xffffff,
      pawColor: 0xf7f5f2,
      earInnerColor: 0xffa6c1,
      expression: 'happy',
      roundHead: true,
      scale: 1.0,
    });
    this.mesh.add(this.rig.root);
  }

  getHappyScale(): number {
    return this.happyScale;
  }

  getScaleTier(): number {
    return this.scaleTierIndex;
  }

  isJumpCharging(): boolean {
    return this.attackState === 'jump_charge' || this.attackState === 'giant_slam_charge';
  }

  getShockwaveRadius(): number {
    const t = Math.max(0, Math.min(1, (this.happyScale - 1.0) / (2.8 - 1.0)));
    return 3.5 + t * 7.5;
  }

  protected override onInit(_ctx: IGameContext): void {
    this.decor = buildHappyCatArenaDecor(this.config.arena.radius);
    this.setArenaDecor(this.decor.group);
  }

  protected override onReset(): void {
    this.scaleTierIndex = 0;
    this.happyScale = 1.0;
    this.squashY = 1.0;
    this.squashXZ = 1.0;
    this.attackState = 'idle';
    this.stateTimer = 0.7;
    this.attackCounter = 0;
    this.hopIndex = 0;
    this.hopProgress = 0;
    this.dashCount = 0;
    this.state.scale = 1.0;
    this.state.radius = this.config.radius;
    this.state.position = { x: 0, y: 0, z: -6 };
    this.setFace('happy');
    this.applyRigVisuals(0);
  }

  protected override onBeforeDamage(packet: DamagePacket): BeforeDamageResult | void {
    const isHaqiHit =
      packet.attackName.includes('哈气') ||
      packet.attackName.toLowerCase().includes('haqi');

    // Counterplay: Heavy attack or Haqi wave during jump-charge deflates Happy Cat back to 1.0x!
    if (this.isJumpCharging() && (packet.isHeavy || isHaqiHit)) {
      this.deflateLikeBalloon();
      return { multiplier: 1.35, extraStagger: 0 };
    }
    return undefined;
  }

  protected override onPhase2Enter(): void {
    // Phase 2: Instant 2.2x growth + giant leap slam!
    this.setScaleTier(Math.max(this.scaleTierIndex, 3), true);
    this.emitDanmaku('哈哈哈哈！开心到膨胀啦！！！', '#ff5ea8', true);
    this.startGiantLeapSlam({ x: 0, y: 0, z: 2 });
  }

  protected override onStaggered(_duration: number, _label: string): void {
    this.attackState = 'idle';
    this.stateTimer = 0.6;
    this.state.position.y = 0;
    this.setFace('cry');
  }

  protected override onStaggerEnd(): void {
    this.setFace('happy');
    this.attackState = 'idle';
    this.stateTimer = 0.55;
  }

  protected override onUpdateStaggered(dt: number, _playerState: PlayerState): void {
    this.recoverSquash(dt);
    this.state.position.y = 0;
    this.rig.applyPose({
      walkCycle: this.elapsed * 2,
      walkAmount: 0,
      standUp: 0.25,
      airplaneEars: 0.9,
      jawOpen: 0.55,
      tailWagPhase: this.elapsed * 3,
      puffScale: this.happyScale,
    });
    // Dizzy wobble
    this.rig.bodyPivot.rotation.z = Math.sin(this.elapsed * 14) * 0.24;
    this.decor?.update(this.elapsed, this.happyScale);
  }

  protected override onUpdate(dt: number, playerState: PlayerState): void {
    this.recoverSquash(dt);

    // Smoothly track target scale tier
    const targetScale = HappyCatBoss.SCALE_TIERS[this.scaleTierIndex];
    this.happyScale += (targetScale - this.happyScale) * Math.min(1, dt * 8);
    this.state.scale = this.happyScale;
    this.state.radius = this.config.radius * this.happyScale;

    this.state.attackTimer = Math.max(0, this.stateTimer);

    switch (this.attackState) {
      case 'idle':
        this.updateIdle(dt, playerState);
        break;
      case 'jump_charge':
        this.updateJumpCharge(dt, playerState);
        break;
      case 'jump_combo':
        this.updateJumpCombo(dt, playerState);
        break;
      case 'clap_windup':
        this.updateClapWindup(dt, playerState);
        break;
      case 'clap_strike':
        this.updateClapStrike(dt, playerState);
        break;
      case 'note_rain':
        this.updateNoteRain(dt, playerState);
        break;
      case 'giant_slam_charge':
        this.updateGiantSlamCharge(dt, playerState);
        break;
      case 'giant_slam_air':
        this.updateGiantSlamAir(dt, playerState);
        break;
      case 'dash_windup':
        this.updateDashWindup(dt, playerState);
        break;
      case 'dash_charge':
        this.updateDashCharge(dt, playerState);
        break;
    }

    this.applyRigVisuals(dt);
    this.decor?.update(this.elapsed, this.happyScale);
  }

  protected override onDispose(): void {
    this.rig.dispose();
    this.decor = null;
  }

  // ---------------------------------------------------------------------------
  // State Machine Steps
  // ---------------------------------------------------------------------------

  private updateIdle(dt: number, playerState: PlayerState): void {
    this.state.currentAttack = 'idle';
    this.state.facingAngle = this.angleTo(playerState.position);
    this.state.position.y = 0;

    // Bouncy bipedal hop-approach toward player
    const dist = this.distanceTo(playerState.position);
    if (dist > 4.2 * Math.sqrt(this.happyScale)) {
      this.moveToward(playerState.position, this.config.baseSpeed * 0.65, dt);
    }

    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.chooseNextAttack(playerState);
    }
  }

  private chooseNextAttack(playerState: PlayerState): void {
    this.attackCounter++;
    const inP2 = this.state.phase === 2;

    if (inP2) {
      const slot = this.attackCounter % 4;
      if (slot === 1) {
        this.startJumpCombo(playerState);
      } else if (slot === 2) {
        this.startGiantLeapSlam(playerState.position);
      } else if (slot === 3) {
        this.startRhythmicDash(playerState);
      } else {
        this.startNoteRain(playerState);
      }
      return;
    }

    // Phase 1 rotation: lead with signature Happy 连环跳!
    const slot = this.attackCounter % 3;
    if (slot === 1) {
      this.startJumpCombo(playerState);
    } else if (slot === 2) {
      this.startCheerDoubleClap(playerState);
    } else {
      this.startNoteRain(playerState);
    }
  }

  // --- Attack 1: Happy 连环跳 (3 hops + scale tier growth!) ---

  private startJumpCombo(playerState: PlayerState): void {
    this.attackState = 'jump_charge';
    this.state.currentAttack = 'happy_jump_charge';
    this.stateTimer = 0.78;
    this.hopIndex = 0;
    this.hopProgress = 0;
    this.state.facingAngle = this.angleTo(playerState.position);

    this.emitDanmaku('Happy猫高举双手开始蓄力蹦跳！重击可放气！', '#ffd75e');
    this.spawnRingTelegraph(
      this.state.position,
      this.getShockwaveRadius(),
      this.stateTimer,
      0xffd75e,
    );
  }

  private updateJumpCharge(dt: number, playerState: PlayerState): void {
    this.state.facingAngle = this.angleTo(playerState.position);
    this.squashY = 0.8 + Math.sin(this.elapsed * 22) * 0.08;
    this.squashXZ = 1.16 - Math.sin(this.elapsed * 22) * 0.06;

    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.attackState = 'jump_combo';
      this.state.currentAttack = 'happy_jump_combo';
      this.beginNextHop(playerState);
    }
  }

  private beginNextHop(playerState: PlayerState): void {
    this.hopProgress = 0;
    this.hopStartPos = { ...this.state.position };

    // Jump toward the player, stepping up to 4.5m per hop
    const dx = playerState.position.x - this.state.position.x;
    const dz = playerState.position.z - this.state.position.z;
    const dist = Math.hypot(dx, dz) || 1;
    const step = Math.min(dist, 4.4);
    this.hopTargetPos = {
      x: this.state.position.x + (dx / dist) * step,
      y: 0,
      z: this.state.position.z + (dz / dist) * step,
    };
    this.state.facingAngle = Math.atan2(dx, dz);

    // Takeoff stretch
    this.squashY = 1.32;
    this.squashXZ = 0.78;
    const pitch = Math.max(0.58, 1.15 - this.scaleTierIndex * 0.13);
    this.emitAudio('happy_jump', pitch);
    this.emitVfx('floating_text', this.elevatedPos(2.1 * this.happyScale), {
      text: 'Happy!',
      color: 0xffd75e,
    });
  }

  private updateJumpCombo(dt: number, playerState: PlayerState): void {
    const hopDuration = 0.46;
    this.hopProgress += dt / hopDuration;
    const t = Math.min(1, this.hopProgress);

    this.state.position.x =
      this.hopStartPos.x + (this.hopTargetPos.x - this.hopStartPos.x) * t;
    this.state.position.z =
      this.hopStartPos.z + (this.hopTargetPos.z - this.hopStartPos.z) * t;
    this.state.position.y = Math.sin(t * Math.PI) * (2.2 + this.happyScale * 0.7);
    this.applyArenaClamp();

    if (t >= 1) {
      this.state.position.y = 0;
      this.triggerJumpLandingShockwave(playerState, 16 + this.scaleTierIndex * 4);
      this.hopIndex++;

      if (this.hopIndex < 3) {
        this.beginNextHop(playerState);
      } else {
        // Completed Happy 连环跳! Grow by +1 tier!
        this.growOneTier();
        this.attackState = 'idle';
        this.stateTimer = this.state.phase === 2 ? 0.8 : 1.15;
      }
    }
  }

  private triggerJumpLandingShockwave(playerState: PlayerState, damage: number): void {
    const shockRadius = this.getShockwaveRadius();
    this.squashY = 0.64;
    this.squashXZ = 1.38;

    this.emitShake(0.28 + this.scaleTierIndex * 0.1, 0.22);
    this.emitVfx('happy_ring', this.state.position, {
      color: 0xffd75e,
      scale: shockRadius / 3.5,
      duration: 0.45,
    });

    const dist = this.distanceTo(playerState.position);
    if (dist <= shockRadius + playerState.radius) {
      this.dealDamageToPlayer(damage, 'Happy连环跳冲击波', {
        knockback: 7 + this.scaleTierIndex * 1.5,
        isHeavy: this.scaleTierIndex >= 3,
      });
    }
  }

  // --- Attack 2: 欢呼双掌拍 ---

  private startCheerDoubleClap(playerState: PlayerState): void {
    this.attackState = 'clap_windup';
    this.state.currentAttack = 'cheer_double_clap';
    this.stateTimer = 0.55;
    this.state.facingAngle = this.angleTo(playerState.position);

    const range = 3.4 + this.happyScale * 1.25;
    this.spawnConeTelegraph(
      this.state.position,
      this.state.facingAngle,
      range,
      Math.PI * 0.52,
      this.stateTimer,
      0xff5ea8,
    );
  }

  private updateClapWindup(dt: number, playerState: PlayerState): void {
    this.state.facingAngle = this.angleTo(playerState.position);
    this.moveToward(playerState.position, this.config.baseSpeed * 0.55, dt);
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.attackState = 'clap_strike';
      this.stateTimer = 0.35;
      this.emitAudio('air_paw', Math.max(0.7, 1.1 - this.scaleTierIndex * 0.08));

      const range = 3.4 + this.happyScale * 1.25;
      const dist = this.distanceTo(playerState.position);
      const angleDiff = this.shortestAngleDiff(
        this.state.facingAngle,
        this.angleTo(playerState.position),
      );
      if (dist <= range + playerState.radius && Math.abs(angleDiff) <= Math.PI * 0.35) {
        this.dealDamageToPlayer(18 + this.scaleTierIndex * 3, '欢呼双掌拍', {
          knockback: 8,
        });
      }
      this.emitVfx('slash_arc', this.elevatedPos(0.9 * this.happyScale), {
        color: 0xff5ea8,
        scale: this.happyScale,
      });
    }
  }

  private updateClapStrike(dt: number, _playerState: PlayerState): void {
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.attackState = 'idle';
      this.stateTimer = 0.9;
    }
  }

  // --- Attack 3: 快乐音符雨 (5 ground telegraph rainbow note bombs) ---

  private startNoteRain(playerState: PlayerState): void {
    this.attackState = 'note_rain';
    this.state.currentAttack = 'happy_note_rain';
    this.stateTimer = 1.2;
    this.state.facingAngle = this.angleTo(playerState.position);

    const bombCount = this.state.phase === 2 ? 7 : 5;
    const colors = [0xff5ea8, 0xffd75e, 0x45f3ff, 0x6dff9c, 0xb875ff];

    for (let i = 0; i < bombCount; i++) {
      const target: Vec3Like =
        i === 0
          ? { x: playerState.position.x, y: 0, z: playerState.position.z }
          : {
              x: playerState.position.x + Math.cos((i / bombCount) * Math.PI * 2) * (3.2 + (i % 2) * 2.4),
              y: 0,
              z: playerState.position.z + Math.sin((i / bombCount) * Math.PI * 2) * (3.2 + (i % 2) * 2.4),
            };
      const color = colors[i % colors.length];

      // Spawn falling rainbow note projectile that can also be blown away by Haqi wave!
      this.spawnProjectile({
        position: { x: target.x, y: 7.5 + i * 0.4, z: target.z },
        velocity: { x: 0, y: -7.2, z: 0 },
        radius: 0.65,
        damage: 16,
        knockback: 5,
        attackName: '快乐音符炸弹',
        maxLifetime: 1.6,
        gravity: 2.2,
        color,
        shape: 'note',
        spinSpeed: 6,
        clearableByHaqi: true,
        onExpire: (pos) => {
          this.emitVfx('happy_ring', { x: pos.x, y: 0.05, z: pos.z }, { color, scale: 0.7 });
        },
      });

      this.spawnRingTelegraph(target, 2.0, 0.95, color, () => {
        const dist = Math.hypot(
          target.x - playerState.position.x,
          target.z - playerState.position.z,
        );
        if (dist <= 2.0 + playerState.radius) {
          this.dealDamageToPlayer(16, '快乐音符雨', { knockback: 6 });
        }
      });
    }

    this.emitAudio('happy_jump', 1.35);
    this.emitDanmaku('快乐音符雨！快用液体滑步或哈气波清弹！', '#45f3ff');
  }

  private updateNoteRain(dt: number, playerState: PlayerState): void {
    this.state.facingAngle = this.angleTo(playerState.position);
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.attackState = 'idle';
      this.stateTimer = 0.85;
    }
  }

  // --- Attack 4 (Phase 2): 巨像泰山压顶 ---

  private startGiantLeapSlam(targetPos: Vec3Like): void {
    this.attackState = 'giant_slam_charge';
    this.state.currentAttack = 'giant_leap_slam_charge';
    this.stateTimer = 0.82;
    this.slamTargetPos = { x: targetPos.x, y: 0, z: targetPos.z };

    this.emitDanmaku('⚠️ 巨像泰山压顶蓄力中！重击打断可放气！', '#ff5ea8', true);
    this.spawnRingTelegraph(
      this.state.position,
      this.getShockwaveRadius() * 0.75,
      this.stateTimer,
      0xff5ea8,
    );
  }

  private updateGiantSlamCharge(dt: number, playerState: PlayerState): void {
    this.state.facingAngle = this.angleTo(playerState.position);
    this.squashY = 0.72;
    this.squashXZ = 1.28;
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.attackState = 'giant_slam_air';
      this.state.currentAttack = 'giant_leap_slam';
      this.slamDuration = 1.1;
      this.stateTimer = this.slamDuration;
      this.slamTargetPos = { x: playerState.position.x, y: 0, z: playerState.position.z };
      this.hopStartPos = { ...this.state.position };

      this.emitAudio('happy_jump', 0.62);
      this.spawnRingTelegraph(
        this.slamTargetPos,
        this.getShockwaveRadius(),
        this.slamDuration,
        0xff4499,
      );
    }
  }

  private updateGiantSlamAir(dt: number, playerState: PlayerState): void {
    this.stateTimer -= dt;
    const progress = 1 - Math.max(0, this.stateTimer / this.slamDuration);

    this.state.position.x =
      this.hopStartPos.x + (this.slamTargetPos.x - this.hopStartPos.x) * progress;
    this.state.position.z =
      this.hopStartPos.z + (this.slamTargetPos.z - this.hopStartPos.z) * progress;
    this.state.position.y = Math.sin(progress * Math.PI) * 9.0;
    this.applyArenaClamp();

    if (this.stateTimer <= 0) {
      this.state.position.y = 0;
      this.emitAudio('laowu_slam', 0.85);
      this.emitVfx('heavy_shockwave', this.state.position, {
        color: 0xff5ea8,
        scale: this.happyScale,
      });
      this.triggerJumpLandingShockwave(playerState, 30);
      this.growOneTier();
      this.attackState = 'idle';
      this.stateTimer = 1.05;
    }
  }

  // --- Attack 5 (Phase 2): 魔性节拍冲撞 (3 rhythmic lane dashes) ---

  private startRhythmicDash(playerState: PlayerState): void {
    this.dashCount = 0;
    this.beginSingleDashWindup(playerState);
  }

  private beginSingleDashWindup(playerState: PlayerState): void {
    this.attackState = 'dash_windup';
    this.state.currentAttack = 'beat_dash_charge';
    this.stateTimer = 0.45;
    this.state.facingAngle = this.angleTo(playerState.position);
    this.dashDir = {
      x: Math.sin(this.state.facingAngle),
      y: 0,
      z: Math.cos(this.state.facingAngle),
    };

    this.spawnLaneTelegraph(
      this.state.position,
      this.state.facingAngle,
      12,
      Math.max(2.2, this.state.radius * 1.8),
      this.stateTimer,
      0x45f3ff,
    );
  }

  private updateDashWindup(dt: number, _playerState: PlayerState): void {
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.attackState = 'dash_charge';
      this.stateTimer = 0.48;
      this.emitAudio('happy_jump', 0.95 + this.dashCount * 0.12);
    }
  }

  private updateDashCharge(dt: number, playerState: PlayerState): void {
    const dashSpeed = 19.5;
    this.state.position.x += this.dashDir.x * dashSpeed * dt;
    this.state.position.z += this.dashDir.z * dashSpeed * dt;
    this.applyArenaClamp();

    // Hit check during dash
    if (this.distanceTo(playerState.position) <= this.state.radius + playerState.radius + 0.35) {
      this.dealDamageToPlayer(20, '魔性节拍冲撞', {
        knockback: 11,
        direction: this.dashDir,
        isHeavy: true,
      });
      this.stateTimer = 0; // avoid multi-hit same dash
    }

    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      // Leave a rainbow note bomb behind
      this.spawnProjectile({
        position: this.elevatedPos(0.8),
        velocity: { x: -this.dashDir.x * 5, y: 0, z: -this.dashDir.z * 5 },
        radius: 0.55,
        damage: 14,
        attackName: '彩虹音符余波',
        color: 0xffd75e,
        shape: 'note',
        spinSpeed: 8,
        maxLifetime: 2.4,
      });

      this.dashCount++;
      if (this.dashCount < 3) {
        this.beginSingleDashWindup(playerState);
      } else {
        this.attackState = 'idle';
        this.stateTimer = 0.9;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Growth & Deflation Meme Helpers
  // ---------------------------------------------------------------------------

  /** Advances happyScale by one tier (1.0 -> 1.35 -> 1.75 -> 2.2 -> 2.8) */
  growOneTier(): void {
    if (this.scaleTierIndex < HappyCatBoss.SCALE_TIERS.length - 1) {
      this.setScaleTier(this.scaleTierIndex + 1, false);
    }
  }

  private setScaleTier(tierIndex: number, immediate: boolean): void {
    this.scaleTierIndex = Math.max(0, Math.min(HappyCatBoss.SCALE_TIERS.length - 1, tierIndex));
    const nextScale = HappyCatBoss.SCALE_TIERS[this.scaleTierIndex];
    if (immediate) {
      this.happyScale = nextScale;
      this.state.scale = nextScale;
      this.state.radius = this.config.radius * nextScale;
    }

    if (this.scaleTierIndex > 0) {
      this.applyStatus(
        'happy_giant',
        999,
        nextScale,
        `Happy巨化 ${nextScale.toFixed(2)}x`,
        this.scaleTierIndex,
      );
      this.emitVfx('floating_text', this.elevatedPos(2.3 * nextScale), {
        text: `Happy巨化 ${nextScale.toFixed(2)}x!`,
        color: 0xffd75e,
      });
      this.emitDanmaku(`Happy! Happy! 体型膨胀至 ${nextScale.toFixed(2)}x！`, '#ffd75e', true);
    }
  }

  /** Counterplay deflation: pops Happy Cat back to 1.0x with cry face and 2.5s stagger! */
  deflateLikeBalloon(): void {
    this.scaleTierIndex = 0;
    this.happyScale = 1.0;
    this.state.scale = 1.0;
    this.state.radius = this.config.radius;
    this.squashY = 0.55;
    this.squashXZ = 1.45;
    this.state.position.y = 0;

    this.removeStatus('happy_giant');
    this.setFace('cry');
    this.emitAudio('pop_cat', 0.85);
    this.emitVfx('dust_puff', this.elevatedPos(0.8), { color: 0xffffff, scale: 2.0 });
    this.emitDanmaku('噗嗤——放气成功！Happy巨化咪缩回 1.0x 原型！', '#7ef7ff', true);
    this.triggerStagger(2.5, '噗嗤！放气缩回原形！', undefined, 1.35);
  }

  // ---------------------------------------------------------------------------
  // Visual Rig & Squash-and-Stretch Helpers
  // ---------------------------------------------------------------------------

  private recoverSquash(dt: number): void {
    const k = Math.min(1, dt * 10);
    this.squashY += (1.0 - this.squashY) * k;
    this.squashXZ += (1.0 - this.squashXZ) * k;
  }

  private setFace(expr: 'happy' | 'cry' | 'haqi'): void {
    if (this.currentExpression === expr) return;
    this.currentExpression = expr;
    this.rig.setExpression(expr);
  }

  private applyRigVisuals(_dt: number): void {
    const charging = this.isJumpCharging();
    const sway = charging ? Math.sin(this.elapsed * 18) * 0.22 : Math.sin(this.elapsed * 7) * 0.08;
    const pawWave = Math.sin(this.elapsed * (charging ? 18 : 10));

    this.rig.applyPose({
      walkCycle: this.elapsed * 9,
      walkAmount: this.attackState === 'idle' ? 0.5 : 0.25,
      standUp: 0.92,
      airplaneEars: charging ? 0.35 : 0.08,
      jawOpen: this.attackState === 'jump_combo' ? 0.6 : 0.25,
      puffScale: this.happyScale,
      pawSwipe: pawWave * 0.55,
      tailWagPhase: this.elapsed * 9,
    });

    // Apply bouncy jelly squash-and-stretch on top of happyScale!
    this.rig.root.scale.set(
      this.happyScale * this.squashXZ,
      this.happyScale * this.squashY,
      this.happyScale * this.squashXZ,
    );
    this.rig.bodyPivot.rotation.z = sway;
  }

  private shortestAngleDiff(a: number, b: number): number {
    let diff = b - a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return diff;
  }
}

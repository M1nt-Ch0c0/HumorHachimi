import * as THREE from 'three';
import { buildFreshBroArenaDecor, type FreshBroArenaDecorHandle } from '@/bosses/ArenaDecor';
import { BaseBoss } from '@/bosses/BaseBoss';
import { BOSS_CONFIGS } from '@/bosses/BossData';
import { buildProceduralCat, type ProceduralCatRig } from '@/core/ProceduralCatBuilder';
import type { IGameContext, PlayerState, Vec3Like } from '@/types/game';

export type FoodBowlKind = 'fresh' | 'stale';

export interface FoodBowlEntity {
  id: string;
  kind: FoodBowlKind;
  position: Vec3Like;
  velocity: Vec3Like;
  radius: number;
  mesh: THREE.Group;
  kicked: boolean;
  lifetime: number;
}

type FreshAttackPhase =
  | 'idle'
  | 'rush_fresh'
  | 'paw_flurry_windup'
  | 'paw_flurry'
  | 'gaze_windup'
  | 'gaze_sweep'
  | 'boomerang_throw'
  | 'litter_storm_windup'
  | 'litter_storm'
  | 'void_blink';

/**
 * Helper to paint the iconic wooden "鲜" neck plaque for 新鲜哥.
 */
function createXianPlaqueTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#c88c48';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#5a3214';
  ctx.lineWidth = 10;
  ctx.strokeRect(6, 6, 116, 116);

  ctx.fillStyle = '#241206';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 74px "Noto Serif SC", "PingFang SC", serif';
  ctx.fillText('鲜', 64, 68);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Boss 2 — 挑食判官 · 新鲜哥 (Fresh Bro)
 *
 * Signature meme mechanics:
 * - Round orange-white tabby with disdainful `smug` face & wooden "鲜" neck plaque.
 * - Periodically spawns glowing golden **新鲜猫粮碗** (Fresh Food) and green-smoking
 *   **过期陈粮碗** (Stale Food).
 * - Fresh Bro rushes fresh food to heal (+8% HP) and gain `fresh_rage` (+40% speed for 8s).
 * - Counterplay: Player hitting/kicking a stale bowl toward Fresh Bro (or Fresh Bro touching
 *   stale food) triggers `disgust_stun` ("东西是老的，开门！" — 3.0s stun & +50% damage taken!).
 * - Attacks: 空气猫拳百裂掌, 嫌弃视线扫描, 飞碗回旋镖; Phase 2 adds 埋屎扬尘猫砂弹幕 & 虚空索敌 zig-zag blink ambush!
 */
export class FreshBroBoss extends BaseBoss {
  private readonly rig: ProceduralCatRig;
  private decor: FreshBroArenaDecorHandle | null = null;
  private plaqueTex: THREE.CanvasTexture | null = null;

  private readonly bowlsGroup: THREE.Group;
  private readonly bowls: FoodBowlEntity[] = [];
  private bowlSeq = 1;
  private bowlSpawnTimer = 3.5;

  private attackState: FreshAttackPhase = 'idle';
  private stateTimer = 0.85;
  private attackCounter = 0;

  // Sub-state for multi-hit / sweep / blink attacks
  private flurryHitsLeft = 0;
  private flurryTickTimer = 0;
  private gazeAngle = 0;
  private gazeHitApplied = false;
  private blinkStep = 0;
  private targetFreshBowlId: string | null = null;

  // Boomerang bowl tracking
  private boomerangActive = false;
  private boomerangPos: Vec3Like = { x: 0, y: 0.7, z: 0 };
  private boomerangDir: Vec3Like = { x: 0, y: 0, z: 1 };
  private boomerangTime = 0;
  private boomerangMesh: THREE.Group | null = null;
  private boomerangHitCooldown = 0;

  constructor() {
    super(BOSS_CONFIGS.fresh_bro, 100);
    this.rig = buildProceduralCat({
      furColor: 0xe5963e,
      bellyColor: 0xfbf4e4,
      pawColor: 0xffffff,
      earInnerColor: 0xf5a6b5,
      expression: 'smug',
      roundHead: true,
      scale: 1.15,
    });
    // Make 新鲜哥 adorably round & chunky!
    this.rig.bodyPivot.scale.set(1.16, 1.06, 1.04);

    // Attach wooden "鲜" plaque dangling below his neck
    this.plaqueTex = createXianPlaqueTexture();
    const plaqueMat = new THREE.MeshStandardMaterial({
      ...(this.plaqueTex ? { map: this.plaqueTex } : {}),
      color: this.plaqueTex ? 0xffffff : 0xd49b54,
      roughness: 0.7,
    });
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.06), plaqueMat);
    plaque.position.set(0, -0.32, 0.34);
    this.rig.headGroup.add(plaque);
    this.trackDisposable(plaque.geometry);
    this.trackDisposable(plaqueMat);

    this.mesh.add(this.rig.root);

    this.bowlsGroup = new THREE.Group();
    this.bowlsGroup.name = 'fresh_bro_bowls';
  }

  getFoodBowls(): readonly FoodBowlEntity[] {
    return this.bowls;
  }

  /**
   * Kicks a stale (or specified) bowl rapidly toward Fresh Bro so it triggers disgust_stun.
   */
  kickBowlTowardBoss(bowlId?: string): boolean {
    const bowl = bowlId
      ? this.bowls.find((b) => b.id === bowlId)
      : this.bowls.find((b) => b.kind === 'stale');
    if (!bowl) return false;

    const dx = this.state.position.x - bowl.position.x;
    const dz = this.state.position.z - bowl.position.z;
    const dist = Math.hypot(dx, dz) || 1;
    const kickSpeed = 18.5;
    bowl.velocity.x = (dx / dist) * kickSpeed;
    bowl.velocity.z = (dz / dist) * kickSpeed;
    bowl.kicked = true;
    this.emitAudio('hit_light', 1.2);
    this.emitDanmaku('把过期陈粮碗一脚踢向新鲜哥！', '#76e89b');
    return true;
  }

  /**
   * Spawns 1 golden Fresh Food bowl and 1 green-smoking Stale Food bowl into the arena.
   */
  spawnFoodPair(freshPos?: Vec3Like, stalePos?: Vec3Like): {
    fresh: FoodBowlEntity;
    stale: FoodBowlEntity;
  } {
    // Cap active bowls so the arena never clutters
    while (this.bowls.length >= 4) {
      this.removeBowlAt(0);
    }

    const fPos: Vec3Like = freshPos ?? {
      x: -6.5 + (Math.random() - 0.5) * 3.0,
      y: 0,
      z: -2.0 + (Math.random() - 0.5) * 4.0,
    };
    const sPos: Vec3Like = stalePos ?? {
      x: 6.5 + (Math.random() - 0.5) * 3.0,
      y: 0,
      z: 2.5 + (Math.random() - 0.5) * 4.0,
    };

    const fresh = this.createBowl('fresh', fPos);
    const stale = this.createBowl('stale', sPos);

    this.emitAudio('pop_cat', 1.15);
    this.emitDanmaku('自动喂食器出粮了！快抢走新鲜粮、把过期陈粮踢给它！', '#ffd75e');
    return { fresh, stale };
  }

  protected override onInit(ctx: IGameContext): void {
    this.decor = buildFreshBroArenaDecor(this.config.arena.radius);
    this.setArenaDecor(this.decor.group);
    if (!this.bowlsGroup.parent) {
      ctx.scene.add(this.bowlsGroup);
    }
  }

  protected override onReset(): void {
    this.clearAllBowls();
    this.clearBoomerang();
    this.bowlSpawnTimer = 3.2;
    this.attackState = 'idle';
    this.stateTimer = 0.8;
    this.attackCounter = 0;
    this.targetFreshBowlId = null;
    this.state.scale = 1.15;
    this.state.position = { x: 0, y: 0, z: -6 };
    this.rig.setExpression('smug');
  }

  protected override onPhase2Enter(): void {
    this.emitDanmaku('这些粮都不新鲜！代码冲突，开始虚空索敌！', '#ff9b3d', true);
    this.applyStatus('void_lockon', 5.0, 1, '虚空索敌启动');
    this.startLitterBuryStorm();
  }

  protected override onStaggered(_duration: number, _label: string): void {
    this.attackState = 'idle';
    this.stateTimer = 0.7;
    this.targetFreshBowlId = null;
    this.rig.setExpression('blank');
  }

  protected override onStaggerEnd(): void {
    this.rig.setExpression(this.hasStatus('fresh_rage') ? 'haqi' : 'smug');
  }

  protected override onUpdateStaggered(dt: number, playerState: PlayerState): void {
    this.updateBowls(dt, playerState);
    this.updateBoomerang(dt, playerState);
    // Disgusted head-shaking ("东西是老的，开门！")
    this.rig.headGroup.rotation.y = Math.sin(this.elapsed * 18) * 0.45;
    this.rig.applyPose({
      airplaneEars: 0.85,
      jawOpen: 0.4,
      tailWagPhase: this.elapsed * 2,
    });
    this.decor?.update(this.elapsed);
  }

  protected override onUpdate(dt: number, playerState: PlayerState): void {
    this.rig.headGroup.rotation.y = 0;
    this.state.attackTimer = Math.max(0, this.stateTimer);

    // Periodic Fresh + Stale food bowl spawning
    this.bowlSpawnTimer -= dt;
    if (this.bowlSpawnTimer <= 0) {
      this.bowlSpawnTimer = 13.5;
      this.spawnFoodPair();
    }

    this.updateBowls(dt, playerState);
    this.updateBoomerang(dt, playerState);

    // If disgust stun was triggered by touching stale food during updateBowls, stop attacking immediately
    if (this.stunTimer > 0) {
      this.decor?.update(this.elapsed);
      return;
    }

    const speedMult = this.hasStatus('fresh_rage') ? 1.4 : 1.0;

    switch (this.attackState) {
      case 'idle':
        this.updateIdle(dt, playerState, speedMult);
        break;
      case 'rush_fresh':
        this.updateRushFresh(dt, speedMult);
        break;
      case 'paw_flurry_windup':
        this.updatePawFlurryWindup(dt, playerState, speedMult);
        break;
      case 'paw_flurry':
        this.updatePawFlurry(dt, playerState);
        break;
      case 'gaze_windup':
        this.updateGazeWindup(dt, playerState);
        break;
      case 'gaze_sweep':
        this.updateGazeSweep(dt, playerState);
        break;
      case 'boomerang_throw':
        this.updateBoomerangThrow(dt, playerState);
        break;
      case 'litter_storm_windup':
        this.updateLitterStormWindup(dt);
        break;
      case 'litter_storm':
        this.updateLitterStorm(dt);
        break;
      case 'void_blink':
        this.updateVoidBlink(dt, playerState);
        break;
    }

    this.applyRigPose(speedMult);
    this.decor?.update(this.elapsed);
  }

  protected override onDispose(): void {
    this.clearAllBowls();
    this.clearBoomerang();
    if (this.ctx && this.bowlsGroup.parent) {
      this.ctx.scene.remove(this.bowlsGroup);
    }
    this.decor?.disposeExtra();
    this.decor = null;
    if (this.plaqueTex) {
      this.plaqueTex.dispose();
      this.plaqueTex = null;
    }
    this.rig.dispose();
  }

  // ---------------------------------------------------------------------------
  // Food Bowl Mechanics (Fresh Heal/Rage vs. Stale Disgust Stun)
  // ---------------------------------------------------------------------------

  private createBowl(kind: FoodBowlKind, pos: Vec3Like): FoodBowlEntity {
    const group = new THREE.Group();
    group.position.set(pos.x, 0, pos.z);

    const isFresh = kind === 'fresh';
    const dishMat = new THREE.MeshStandardMaterial({
      color: isFresh ? 0xffc83d : 0x5c6855,
      emissive: isFresh ? 0xff9900 : 0x2f5e24,
      emissiveIntensity: 0.45,
      roughness: 0.4,
    });
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.48, 0.34, 16), dishMat);
    dish.position.y = 0.17;
    dish.castShadow = true;
    group.add(dish);

    const kibbleMat = new THREE.MeshStandardMaterial({
      color: isFresh ? 0xd9822b : 0x4b5c34,
      emissive: isFresh ? 0xffaa22 : 0x3fa832,
      emissiveIntensity: 0.35,
      roughness: 0.8,
    });
    const kibble = new THREE.Mesh(new THREE.SphereGeometry(0.54, 12, 8), kibbleMat);
    kibble.scale.set(1, 0.48, 1);
    kibble.position.y = 0.32;
    group.add(kibble);

    // Visual aura ring: golden glow for fresh, eerie green smoke rings for stale
    const auraColor = isFresh ? 0xffdf59 : 0x58e65a;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.76, 0.98, 24),
      new THREE.MeshBasicMaterial({
        color: auraColor,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    ring.name = 'bowl_ring';
    group.add(ring);

    if (!isFresh) {
      // Rising green stink cloud puffs above expired stale bowl
      const stinkMat = new THREE.MeshBasicMaterial({
        color: 0x67f25c,
        transparent: true,
        opacity: 0.55,
      });
      for (let i = 0; i < 3; i++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), stinkMat);
        puff.position.set((i - 1) * 0.25, 0.75 + i * 0.24, 0);
        puff.name = `stink_${i}`;
        group.add(puff);
      }
    }

    this.bowlsGroup.add(group);
    const entity: FoodBowlEntity = {
      id: `bowl_${this.bowlSeq++}`,
      kind,
      position: { x: pos.x, y: 0, z: pos.z },
      velocity: { x: 0, y: 0, z: 0 },
      radius: 0.72,
      mesh: group,
      kicked: false,
      lifetime: 0,
    };
    this.bowls.push(entity);
    return entity;
  }

  private updateBowls(dt: number, playerState: PlayerState): void {
    const playerAttacking =
      playerState.action === 'light_attack' ||
      playerState.action === 'heavy_attack' ||
      playerState.action === 'haqi_wave';

    for (let i = this.bowls.length - 1; i >= 0; i--) {
      const bowl = this.bowls[i];
      bowl.lifetime += dt;

      // Advance kicked bowl motion
      if (bowl.kicked) {
        bowl.position.x += bowl.velocity.x * dt;
        bowl.position.z += bowl.velocity.z * dt;
        const damp = Math.exp(-2.2 * dt);
        bowl.velocity.x *= damp;
        bowl.velocity.z *= damp;
      }

      bowl.mesh.position.set(bowl.position.x, 0, bowl.position.z);
      const ring = bowl.mesh.getObjectByName('bowl_ring');
      if (ring) {
        const s = 0.94 + Math.sin(this.elapsed * 6 + i) * 0.1;
        ring.scale.set(s, s, 1);
      }

      if (bowl.kind === 'stale') {
        for (let k = 0; k < 3; k++) {
          const puff = bowl.mesh.getObjectByName(`stink_${k}`);
          if (puff) {
            puff.position.y = 0.65 + ((this.elapsed * 0.9 + k * 0.33) % 1.0) * 1.1;
          }
        }
      }

      // Check player kicking/knocking bowls
      const distPlayer = Math.hypot(
        bowl.position.x - playerState.position.x,
        bowl.position.z - playerState.position.z,
      );
      if (bowl.kind === 'stale' && !bowl.kicked && playerAttacking && distPlayer <= 2.8) {
        this.kickBowlTowardBoss(bowl.id);
      } else if (bowl.kind === 'fresh' && distPlayer <= bowl.radius + playerState.radius + 0.35) {
        // Player snatches/knocks over fresh food before Fresh Bro eats it!
        this.emitDanmaku('天命咪抢先打翻了新鲜猫粮！新鲜哥气急败坏！', '#ffd75e');
        this.emitVfx('dust_puff', bowl.position, { color: 0xffd75e, scale: 1.2 });
        this.removeBowlAt(i);
        continue;
      }

      // Check Boss touching the bowl!
      const distBoss = Math.hypot(
        bowl.position.x - this.state.position.x,
        bowl.position.z - this.state.position.z,
      );
      if (distBoss <= this.state.radius + bowl.radius + 0.35) {
        if (bowl.kind === 'fresh') {
          this.consumeFreshFood(bowl);
        } else {
          this.triggerStaleFoodDisgust(bowl);
        }
        this.removeBowlAt(i);
        continue;
      }

      if (bowl.lifetime > 22) {
        this.removeBowlAt(i);
      }
    }
  }

  private consumeFreshFood(bowl: FoodBowlEntity): void {
    const healAmt = Math.round(this.state.maxHp * 0.08);
    this.heal(healAmt, true);
    this.applyStatus('fresh_rage', 8.0, 1.4, '干饭狂暴 +40%速度');
    this.rig.setExpression('haqi');
    this.emitAudio('chew_gum', 1.2);
    this.emitVfx('happy_ring', bowl.position, { color: 0xffd75e, scale: 1.0 });
    this.emitDanmaku('新鲜哥吃到了刚倒的新鲜粮！回血+移速暴涨40%！', '#ff9b3d', true);
    if (this.attackState === 'rush_fresh') {
      this.attackState = 'idle';
      this.stateTimer = 0.55;
    }
  }

  private triggerStaleFoodDisgust(bowl: FoodBowlEntity): void {
    this.removeStatus('fresh_rage');
    this.emitAudio('haqi_hiss', 0.85);
    this.emitVfx('dust_puff', bowl.position, { color: 0x58e65a, scale: 1.6 });
    this.emitDanmaku('新鲜哥：「东西是老的，开门！」（极度嫌弃硬直 3s，受伤+50%！）', '#76e89b', true);
    // 3.0s disgust_stun + 1.5x damage taken (+50%!)
    this.triggerStagger(3.0, '东西是老的，开门！', 'disgust_stun', 1.5);
  }

  private removeBowlAt(index: number): void {
    const [removed] = this.bowls.splice(index, 1);
    if (!removed) return;
    if (this.targetFreshBowlId === removed.id) {
      this.targetFreshBowlId = null;
    }
    this.bowlsGroup.remove(removed.mesh);
    this.disposeObject3D(removed.mesh);
  }

  private clearAllBowls(): void {
    while (this.bowls.length > 0) {
      this.removeBowlAt(0);
    }
  }

  // ---------------------------------------------------------------------------
  // Boss Attack State Machine
  // ---------------------------------------------------------------------------

  private updateIdle(dt: number, playerState: PlayerState, speedMult: number): void {
    this.state.currentAttack = 'idle';
    this.state.facingAngle = this.angleTo(playerState.position);

    // If a fresh bowl exists on the field, Fresh Bro prioritizes rushing to eat it!
    const freshBowl = this.bowls.find((b) => b.kind === 'fresh');
    if (freshBowl) {
      this.targetFreshBowlId = freshBowl.id;
      this.attackState = 'rush_fresh';
      this.state.currentAttack = 'rush_fresh_food';
      this.emitDanmaku('新鲜哥闻到了刚倒的猫粮味，冲过去了！', '#ffd75e');
      return;
    }

    const dist = this.distanceTo(playerState.position);
    if (dist > 4.6) {
      this.moveToward(playerState.position, this.config.baseSpeed * 0.72 * speedMult, dt);
    }

    this.stateTimer -= dt * speedMult;
    if (this.stateTimer <= 0) {
      this.chooseNextAttack(playerState);
    }
  }

  private updateRushFresh(dt: number, speedMult: number): void {
    const bowl = this.bowls.find((b) => b.id === this.targetFreshBowlId);
    if (!bowl) {
      this.targetFreshBowlId = null;
      this.attackState = 'idle';
      this.stateTimer = 0.5;
      return;
    }
    this.moveToward(bowl.position, this.config.baseSpeed * 1.25 * speedMult, dt);
  }

  private chooseNextAttack(playerState: PlayerState): void {
    this.attackCounter++;
    if (this.state.phase === 2) {
      const slot = this.attackCounter % 5;
      if (slot === 1) {
        this.startLitterBuryStorm();
      } else if (slot === 2) {
        this.startVoidBlinkAmbush(playerState);
      } else if (slot === 3) {
        this.startAirPawFlurry(playerState);
      } else if (slot === 4) {
        this.startDisgustGazeScan(playerState);
      } else {
        this.startBoomerangBowl(playerState);
      }
      return;
    }

    const slot = this.attackCounter % 3;
    if (slot === 1) {
      this.startAirPawFlurry(playerState);
    } else if (slot === 2) {
      this.startDisgustGazeScan(playerState);
    } else {
      this.startBoomerangBowl(playerState);
    }
  }

  // --- Attack 1: 空气猫拳百裂掌 ---

  private startAirPawFlurry(playerState: PlayerState): void {
    this.attackState = 'paw_flurry_windup';
    this.state.currentAttack = 'air_paw_flurry';
    this.stateTimer = 0.48;
    this.flurryHitsLeft = 6;
    this.flurryTickTimer = 0;
    this.state.facingAngle = this.angleTo(playerState.position);
    this.spawnConeTelegraph(
      this.state.position,
      this.state.facingAngle,
      3.8,
      Math.PI * 0.55,
      this.stateTimer,
      0xff9b3d,
    );
  }

  private updatePawFlurryWindup(dt: number, playerState: PlayerState, speedMult: number): void {
    this.moveToward(playerState.position, this.config.baseSpeed * 1.25 * speedMult, dt);
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.attackState = 'paw_flurry';
      this.flurryTickTimer = 0;
    }
  }

  private updatePawFlurry(dt: number, playerState: PlayerState): void {
    this.state.facingAngle = this.angleTo(playerState.position);
    this.flurryTickTimer -= dt;
    if (this.flurryTickTimer <= 0 && this.flurryHitsLeft > 0) {
      this.flurryHitsLeft--;
      this.flurryTickTimer = 0.14;
      this.emitAudio('air_paw', 1.0 + (6 - this.flurryHitsLeft) * 0.06);
      this.emitVfx('slash_arc', this.elevatedPos(0.85), { color: 0xffc857, scale: 0.9 });

      if (this.distanceTo(playerState.position) <= 3.8 + playerState.radius) {
        this.dealDamageToPlayer(6, '空气猫拳百裂掌', { knockback: 3.5 });
      }
    }

    if (this.flurryHitsLeft <= 0 && this.flurryTickTimer <= 0) {
      this.attackState = 'idle';
      this.stateTimer = 1.05; // Recovery opening after final slap
    }
  }

  // --- Attack 2: 嫌弃视线扫描 ---

  private startDisgustGazeScan(playerState: PlayerState): void {
    this.attackState = 'gaze_windup';
    this.state.currentAttack = 'disgust_gaze_scan';
    this.stateTimer = 0.6;
    this.gazeAngle = this.angleTo(playerState.position) - 0.55;
    this.gazeHitApplied = false;
    this.state.facingAngle = this.gazeAngle;
    this.emitDanmaku('新鲜哥投来了世界级嫌弃眼神！', '#76e89b');
    this.spawnConeTelegraph(
      this.state.position,
      this.angleTo(playerState.position),
      8.5,
      1.1,
      this.stateTimer,
      0x76e89b,
    );
  }

  private updateGazeWindup(dt: number, _playerState: PlayerState): void {
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.attackState = 'gaze_sweep';
      this.stateTimer = 0.75;
      this.emitAudio('haqi_hiss', 1.25);
    }
  }

  private updateGazeSweep(dt: number, playerState: PlayerState): void {
    this.gazeAngle += 1.55 * dt;
    this.state.facingAngle = this.gazeAngle;

    if (!this.gazeHitApplied) {
      const dist = this.distanceTo(playerState.position);
      const targetAngle = this.angleTo(playerState.position);
      let diff = targetAngle - this.gazeAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;

      if (dist <= 8.5 + playerState.radius && Math.abs(diff) <= 0.28) {
        this.gazeHitApplied = true;
        this.dealDamageToPlayer(18, '嫌弃视线扫描', { knockback: 6 });
        this.emitDanmaku('被嫌弃眼神扫中，心理破防！', '#76e89b');
      }
    }

    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.attackState = 'idle';
      this.stateTimer = 0.85;
    }
  }

  // --- Attack 3: 飞碗回旋镖 ---

  private startBoomerangBowl(playerState: PlayerState): void {
    this.attackState = 'boomerang_throw';
    this.state.currentAttack = 'flying_bowl_boomerang';
    this.stateTimer = 0.65;
    this.state.facingAngle = this.angleTo(playerState.position);

    const dx = playerState.position.x - this.state.position.x;
    const dz = playerState.position.z - this.state.position.z;
    const len = Math.hypot(dx, dz) || 1;
    this.boomerangDir = { x: dx / len, y: 0, z: dz / len };
    this.boomerangPos = { x: this.state.position.x, y: 0.75, z: this.state.position.z };
    this.boomerangTime = 0;
    this.boomerangHitCooldown = 0;
    this.boomerangActive = true;

    this.clearBoomerangMesh();
    const g = new THREE.Group();
    const bowl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.45, 0.3, 14),
      new THREE.MeshStandardMaterial({
        color: 0xffa833,
        emissive: 0xff6a1a,
        emissiveIntensity: 0.5,
      }),
    );
    g.add(bowl);
    g.position.set(this.boomerangPos.x, this.boomerangPos.y, this.boomerangPos.z);
    this.projectileGroup.add(g);
    this.boomerangMesh = g;

    this.emitAudio('air_paw', 0.85);
    this.spawnLaneTelegraph(
      this.state.position,
      this.state.facingAngle,
      11.5,
      1.6,
      0.45,
      0xffa833,
    );
  }

  private updateBoomerangThrow(dt: number, _playerState: PlayerState): void {
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.attackState = 'idle';
      this.stateTimer = 0.8;
    }
  }

  private updateBoomerang(dt: number, playerState: PlayerState): void {
    if (!this.boomerangActive) return;
    this.boomerangTime += dt;
    if (this.boomerangHitCooldown > 0) {
      this.boomerangHitCooldown -= dt;
    }

    // Haqi wave clears the boomerang bowl!
    if (playerState.action === 'haqi_wave') {
      const dist = Math.hypot(
        this.boomerangPos.x - playerState.position.x,
        this.boomerangPos.z - playerState.position.z,
      );
      if (dist <= 6.2) {
        this.clearBoomerang();
        return;
      }
    }

    if (this.boomerangTime < 0.85) {
      // Outbound flight
      this.boomerangPos.x += this.boomerangDir.x * 14.5 * dt;
      this.boomerangPos.z += this.boomerangDir.z * 14.5 * dt;
    } else {
      // Return smoothly back to Fresh Bro!
      const dx = this.state.position.x - this.boomerangPos.x;
      const dz = this.state.position.z - this.boomerangPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 1.2 || this.boomerangTime > 2.4) {
        this.clearBoomerang();
        return;
      }
      this.boomerangPos.x += (dx / dist) * 16.5 * dt;
      this.boomerangPos.z += (dz / dist) * 16.5 * dt;
    }

    if (this.boomerangMesh) {
      this.boomerangMesh.position.set(
        this.boomerangPos.x,
        this.boomerangPos.y,
        this.boomerangPos.z,
      );
      this.boomerangMesh.rotation.y += 14 * dt;
    }

    if (this.boomerangHitCooldown <= 0) {
      const distP = Math.hypot(
        this.boomerangPos.x - playerState.position.x,
        this.boomerangPos.z - playerState.position.z,
      );
      if (distP <= 0.8 + playerState.radius) {
        this.boomerangHitCooldown = 0.55;
        this.dealDamageToPlayer(16, '飞碗回旋镖', { knockback: 7 });
      }
    }
  }

  private clearBoomerang(): void {
    this.boomerangActive = false;
    this.clearBoomerangMesh();
  }

  private clearBoomerangMesh(): void {
    if (this.boomerangMesh) {
      this.projectileGroup.remove(this.boomerangMesh);
      this.disposeObject3D(this.boomerangMesh);
      this.boomerangMesh = null;
    }
  }

  // --- Attack 4 (Phase 2): 埋屎扬尘猫砂弹幕 ---

  private startLitterBuryStorm(): void {
    this.attackState = 'litter_storm_windup';
    this.state.currentAttack = 'litter_bury_storm';
    this.stateTimer = 0.55;
    this.emitDanmaku('埋屎代码触发！猫砂刨得到处都是就是没埋上！', '#d9a45b', true);
    this.spawnRingTelegraph(this.state.position, 5.5, this.stateTimer, 0xd9a45b);
  }

  private updateLitterStormWindup(dt: number): void {
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.attackState = 'litter_storm';
      this.stateTimer = 0.7;
      this.emitAudio('air_paw', 0.75);
      this.emitVfx('dust_puff', this.state.position, { color: 0xd9b37c, scale: 2.5 });

      const count = 10;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + this.elapsed * 0.4;
        const speed = 9.5 + (i % 2) * 2.5;
        this.spawnProjectile({
          position: this.elevatedPos(0.6),
          velocity: {
            x: Math.cos(angle) * speed,
            y: 0,
            z: Math.sin(angle) * speed,
          },
          radius: 0.45,
          damage: 14,
          knockback: 5,
          attackName: '埋屎扬尘猫砂',
          color: 0xc9a875,
          shape: 'sphere',
          clearableByHaqi: true,
          maxLifetime: 2.8,
        });
      }
    }
  }

  private updateLitterStorm(dt: number): void {
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.attackState = 'idle';
      this.stateTimer = 0.85;
    }
  }

  // --- Attack 5 (Phase 2): 虚空索敌折线瞬闪 ---

  private startVoidBlinkAmbush(playerState: PlayerState): void {
    this.attackState = 'void_blink';
    this.state.currentAttack = 'void_lockon_ambush';
    this.blinkStep = 0;
    this.stateTimer = 0.42;
    this.applyStatus('void_lockon', 2.4, 1, '虚空索敌中');
    this.emitDanmaku('新鲜哥开始对着墙角虚空索敌！注意背后！', '#a86bff', true);
    this.state.facingAngle = this.angleTo(playerState.position) + 1.4;
  }

  private updateVoidBlink(dt: number, playerState: PlayerState): void {
    this.stateTimer -= dt;
    if (this.stateTimer > 0) return;

    this.emitVfx('dust_puff', this.state.position, { color: 0xa86bff, scale: 1.2 });
    this.emitAudio('dodge_whoosh', 1.3);
    this.blinkStep++;

    if (this.blinkStep < 3) {
      // Zig-zag blink to bizarre empty corners around the arena
      const side = this.blinkStep % 2 === 1 ? 1 : -1;
      const angle = this.angleTo(playerState.position) + side * 1.15;
      const radius = Math.min(this.config.arena.radius - 2.5, 6.8);
      this.state.position.x = playerState.position.x + Math.sin(angle) * radius;
      this.state.position.z = playerState.position.z + Math.cos(angle) * radius;
      this.applyArenaClamp();
      this.state.facingAngle = this.angleTo(playerState.position);
      this.stateTimer = 0.36;
    } else {
      // 3rd blink: snap right behind 天命咪 and strike!
      const behindX = playerState.position.x - Math.sin(playerState.facingAngle) * 2.1;
      const behindZ = playerState.position.z - Math.cos(playerState.facingAngle) * 2.1;
      this.state.position.x = behindX;
      this.state.position.z = behindZ;
      this.applyArenaClamp();
      this.state.facingAngle = this.angleTo(playerState.position);

      this.emitAudio('air_paw', 1.15);
      this.emitVfx('slash_arc', this.elevatedPos(0.9), { color: 0xff9b3d, scale: 1.25 });
      if (this.distanceTo(playerState.position) <= 3.1 + playerState.radius) {
        this.dealDamageToPlayer(22, '虚空索敌背刺', { knockback: 9, isHeavy: true });
      }
      this.attackState = 'idle';
      this.stateTimer = 1.0;
    }
  }

  // ---------------------------------------------------------------------------
  // Visual Pose Sync
  // ---------------------------------------------------------------------------

  private applyRigPose(speedMult: number): void {
    const moving =
      this.attackState === 'idle' ||
      this.attackState === 'rush_fresh' ||
      this.attackState === 'paw_flurry_windup';
    const flurrySwipe =
      this.attackState === 'paw_flurry' || this.attackState === 'litter_storm'
        ? Math.sin(this.elapsed * 32)
        : 0;

    this.rig.applyPose({
      walkCycle: this.elapsed * (moving ? 9 * speedMult : 3),
      walkAmount: moving ? 0.8 : 0.1,
      airplaneEars: this.hasStatus('fresh_rage') ? 0.85 : 0.28,
      spinosaurusArch: this.hasStatus('fresh_rage') ? 0.45 : 0.1,
      pawSwipe: flurrySwipe,
      jawOpen: this.attackState === 'gaze_sweep' ? 0.55 : 0.1,
      tailWagPhase: this.elapsed * 5.5,
      tailPuff: this.hasStatus('fresh_rage') ? 0.85 : 0.25,
    });
  }
}

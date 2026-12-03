import * as THREE from 'three';
import { BaseBoss } from '@/bosses/BaseBoss';
import { BOSS_CONFIGS } from '@/bosses/BossData';
import { buildProceduralCat, type ProceduralCatRig } from '@/core/ProceduralCatBuilder';
import type {
  BossConfig,
  CombatEvent,
  IGameContext,
  PlayerState,
  Vec3Like,
} from '@/types/game';

export interface NeonSpeakerPillar {
  id: string;
  position: Vec3Like;
  radius: number;
  coneMeshes: THREE.Mesh[];
  sparkTimer: number;
  mesh: THREE.Group;
}

interface BassDropRing {
  origin: Vec3Like;
  currentRadius: number;
  maxRadius: number;
  speed: number;
  hitPlayer: boolean;
  mesh: THREE.Mesh;
}

type OiiaAttack =
  | 'wake_up_idle'
  | 'spiral_bullet_hell'
  | 'sound_dash_telegraph'
  | 'sound_dash'
  | 'laser_sweep'
  | 'clone_spin_triangle'
  | 'bass_drop_rings';

/**
 * Boss 5: 超频陀螺 · OIIA旋转猫 (OIIA Cat / Ethel)
 *
 * - Deadpan grey-brown tabby (`blank` face) alternating between motionless "I wake up..."
 *   statue state and hyper-speed Y-axis 18–36 rad/s OIIA spin (`oiia_spin`) with neon rainbow vortex!
 * - Arena props: 4 glowing neon subwoofer speaker pillars + 2 overhead spinning holographic Maxwell cats.
 * - Attacks: Spiral O-I-I-A bullet hell, blind sound-tracking high-speed dash, 360° spinning neon laser sweep,
 *   and Phase 2 hologram spin clones + central bass-drop neon rings.
 * - Counterplay: Bait its blind sound-tracking dash into any of the 4 neon speaker pillars
 *   -> electric sparks & 3.0s dizzy stagger!
 */
export class OiiaCatBoss extends BaseBoss {
  private readonly catRig: ProceduralCatRig;
  private readonly vortexGroup: THREE.Group;
  private readonly goldenTrueRing: THREE.Mesh;
  private readonly laserGroup: THREE.Group;
  private readonly worldGroup: THREE.Group;
  private readonly cloneMeshes: THREE.Group[] = [];
  private readonly maxwellCats: THREE.Group[] = [];
  private readonly speakerPillars: NeonSpeakerPillar[] = [];
  private readonly bassRings: BassDropRing[] = [];

  private attack: OiiaAttack = 'wake_up_idle';
  private attackTimer = 1.3;
  private attackCycleIndex = 0;

  private spinAngle = 0;
  private spinSpeed = 0;
  private lastSoundPos: Vec3Like = { x: 0, y: 0, z: 6 };
  private dashDir: Vec3Like = { x: 0, y: 0, z: 1 };
  private dashHitPlayer = false;

  private spiralWaveTimer = 0;
  private spiralWaveCount = 0;
  private laserAngle = 0;
  private laserHitCooldown = 0;
  private bassWaveTimer = 0;
  private bassWavesFired = 0;
  private cloneOrbitAngle = 0;
  private cloneHitCooldown = 0;
  private spinAudioCooldown = 0;

  constructor(config: BossConfig = BOSS_CONFIGS.oiia_cat) {
    super(config, 100);

    this.worldGroup = new THREE.Group();
    this.worldGroup.name = 'oiia_world_entities';

    // 1. Grey-brown tabby with deadpan `blank` face
    this.catRig = buildProceduralCat({
      furColor: 0x8c847c,
      bellyColor: 0xd6cfc5,
      earInnerColor: 0xc29fa0,
      pawColor: 0xd9d2c9,
      roundHead: true,
      expression: 'blank',
      scale: 1.24,
    });
    this.mesh.add(this.catRig.root);

    // 2. Neon Rainbow Vortex Rings around OIIA Cat (visible while spinning!)
    this.vortexGroup = new THREE.Group();
    this.vortexGroup.position.y = 0.85;
    this.vortexGroup.visible = false;
    const vortexColors = [0x38f9ff, 0xff3df0, 0xffe640, 0x55ff77];
    for (let i = 0; i < vortexColors.length; i++) {
      const ring = new THREE.Mesh(
        this.trackDisposable(new THREE.TorusGeometry(1.15 + i * 0.28, 0.055, 8, 32)),
        this.trackDisposable(
          new THREE.MeshBasicMaterial({
            color: vortexColors[i],
            transparent: true,
            opacity: 0.82,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        ),
      );
      ring.rotation.x = Math.PI / 2 + (i % 2 === 0 ? 0.22 : -0.22);
      ring.position.y = -0.3 + i * 0.22;
      this.vortexGroup.add(ring);
    }
    this.mesh.add(this.vortexGroup);

    // Golden floor ring identifying the real OIIA Cat during Phase 2 clone formation
    this.goldenTrueRing = new THREE.Mesh(
      this.trackDisposable(new THREE.RingGeometry(1.15, 1.48, 32)),
      this.trackDisposable(
        new THREE.MeshBasicMaterial({
          color: 0xffd740,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      ),
    );
    this.goldenTrueRing.rotation.x = -Math.PI / 2;
    this.goldenTrueRing.position.y = 0.08;
    this.goldenTrueRing.visible = false;
    this.mesh.add(this.goldenTrueRing);

    // 3. Twin 360° Neon Laser Sweep Beams (world-aligned on worldGroup)
    this.laserGroup = new THREE.Group();
    this.laserGroup.visible = false;
    const beamMat = this.trackDisposable(
      new THREE.MeshBasicMaterial({
        color: 0xff2ef5,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const coreMat = this.trackDisposable(
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 }),
    );
    const beamOuter = new THREE.Mesh(this.trackDisposable(new THREE.CylinderGeometry(0.22, 0.22, 26, 10)), beamMat);
    beamOuter.rotation.x = Math.PI / 2;
    const beamCore = new THREE.Mesh(this.trackDisposable(new THREE.CylinderGeometry(0.08, 0.08, 26, 8)), coreMat);
    beamCore.rotation.x = Math.PI / 2;
    this.laserGroup.add(beamOuter, beamCore);
    this.worldGroup.add(this.laserGroup);

    // 4. Phase 2 Hologram Spin Clones (2 translucent neon cat silhouettes)
    const cloneMat = this.trackDisposable(
      new THREE.MeshStandardMaterial({
        color: 0x45f5ff,
        emissive: 0x22aaff,
        emissiveIntensity: 0.95,
        transparent: true,
        opacity: 0.55,
      }),
    );
    for (let i = 0; i < 2; i++) {
      const clone = new THREE.Group();
      const body = new THREE.Mesh(this.trackDisposable(new THREE.SphereGeometry(0.65, 14, 12)), cloneMat);
      body.position.y = 0.78;
      const head = new THREE.Mesh(this.trackDisposable(new THREE.SphereGeometry(0.45, 14, 12)), cloneMat);
      head.position.set(0, 1.15, 0.45);
      const ring = new THREE.Mesh(
        this.trackDisposable(new THREE.TorusGeometry(1.1, 0.06, 8, 24)),
        this.trackDisposable(
          new THREE.MeshBasicMaterial({
            color: i === 0 ? 0xff44ee : 0x38f9ff,
            transparent: true,
            opacity: 0.75,
          }),
        ),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.8;
      clone.add(body, head, ring);
      clone.visible = false;
      this.worldGroup.add(clone);
      this.cloneMeshes.push(clone);
    }
  }

  protected override onInit(ctx: IGameContext): void {
    if (!this.worldGroup.parent) {
      ctx.scene.add(this.worldGroup);
    }
    this.setArenaDecor(this.buildCyberDiscoDecor());
  }

  protected override onReset(): void {
    this.clearBassRings();
    this.state.scale = 1.24;
    this.state.position = { x: 0, y: 0, z: -6.0 };
    this.attack = 'wake_up_idle';
    this.attackTimer = 1.2;
    this.attackCycleIndex = 0;
    this.spinAngle = 0;
    this.spinSpeed = 0;
    this.lastSoundPos = { x: 0, y: 0, z: 6 };
    this.laserGroup.visible = false;
    this.vortexGroup.visible = false;
    this.goldenTrueRing.visible = false;
    this.hideClones();
    this.catRig.setExpression('blank');
    this.catRig.applyPose({ spinY: 0, walkAmount: 0, airplaneEars: 0 });
  }

  protected override onPlayerCombatEvent(event: CombatEvent): void {
    // Blind cat Ethel tracks sound sources! Attacks, Haqi bursts, and dodges update sound lock!
    if (
      event.position &&
      (event.kind === 'haqi_burst' || event.kind === 'hit' || event.kind === 'dodge')
    ) {
      this.lastSoundPos = { ...event.position };
    }
  }

  protected override onPhase2Enter(): void {
    this.emitAudio('oiia_spin', 1.25, 0.95);
    this.emitDanmaku(
      'O-I-I-A-O-I-I-A!! 哈基米南北绿豆——阿西噶！！',
      '#ff44ee',
      true,
    );
  }

  protected override onStaggerEnd(): void {
    this.catRig.setExpression('blank');
    this.attack = 'wake_up_idle';
    this.attackTimer = 1.0;
  }

  protected override onDefeated(): void {
    this.spinSpeed = 0;
    this.vortexGroup.visible = false;
    this.laserGroup.visible = false;
    this.hideClones();
    this.emitDanmaku('转速归零！身本旋根器收入囊中！', '#38f9ff', true);
  }

  protected override onUpdateStaggered(dt: number, playerState: PlayerState): void {
    this.updateStageAnimations(dt);
    this.updateBassRings(dt, playerState);
    this.spinSpeed = Math.max(0, this.spinSpeed - dt * 40);
    this.spinAngle += this.spinSpeed * dt;
    this.vortexGroup.visible = false;
    this.laserGroup.visible = false;
    this.goldenTrueRing.visible = false;
    this.hideClones();

    // Dizzy wobbling head pose
    this.catRig.applyPose({
      spinY: Math.sin(this.elapsed * 9) * 0.35,
      airplaneEars: 0.95,
      walkAmount: 0,
      tailWagPhase: this.elapsed * 3,
    });
  }

  protected override onUpdate(dt: number, playerState: PlayerState): void {
    this.updateStageAnimations(dt);
    this.updateBassRings(dt, playerState);

    // Track player loud actions continuously for blind sound-tracking
    if (
      playerState.action === 'light_attack' ||
      playerState.action === 'heavy_attack' ||
      playerState.action === 'haqi_wave' ||
      Math.hypot(playerState.velocity.x, playerState.velocity.z) > 3.0
    ) {
      this.lastSoundPos = { ...playerState.position };
    }

    this.attackTimer -= dt;
    this.state.attackTimer = Math.max(0, this.attackTimer);
    this.state.currentAttack = this.attack;
    this.spinAudioCooldown = Math.max(0, this.spinAudioCooldown - dt);

    switch (this.attack) {
      case 'wake_up_idle':
        // Motionless deadpan "I wake up..." statue state!
        this.spinSpeed = Math.max(0, this.spinSpeed - dt * 32);
        this.state.velocity = { x: 0, y: 0, z: 0 };
        this.state.position.y = Math.max(0, this.state.position.y - dt * 4);
        this.state.facingAngle = this.angleTo(playerState.position);
        this.removeStatus('oiia_spin');

        if (this.attackTimer <= 0) {
          this.chooseNextAttack(playerState);
        }
        break;

      case 'spiral_bullet_hell':
        this.updateSpiralBulletHell(dt);
        break;

      case 'sound_dash_telegraph':
        this.spinSpeed = Math.min(26, this.spinSpeed + dt * 40);
        this.state.velocity = { x: 0, y: 0, z: 0 };
        if (this.attackTimer <= 0) {
          this.launchBlindDash();
        }
        break;

      case 'sound_dash':
        this.updateSoundDash(dt, playerState);
        break;

      case 'laser_sweep':
        this.updateLaserSweep(dt, playerState);
        break;

      case 'clone_spin_triangle':
        this.updateCloneSpinTriangle(dt, playerState);
        break;

      case 'bass_drop_rings':
        this.updateBassDropRings(dt);
        break;
    }

    // Spin visuals & Psytrance vortex
    this.spinAngle += this.spinSpeed * dt;
    const isHyperSpin = this.spinSpeed >= 15;
    this.vortexGroup.visible = isHyperSpin;
    if (isHyperSpin) {
      this.vortexGroup.rotation.y -= dt * (this.spinSpeed * 0.6);
      if (this.spinAudioCooldown <= 0) {
        this.spinAudioCooldown = 0.85;
        this.emitAudio('oiia_spin', 0.95 + (this.spinSpeed / 36) * 0.4, 0.72);
      }
    }

    // Contact spin damage if player walks straight into hyper-spinning cat during spin attacks
    if (
      isHyperSpin &&
      this.attack !== 'sound_dash' &&
      this.distanceTo(playerState.position) <= this.state.radius + playerState.radius + 0.15 &&
      this.laserHitCooldown <= 0
    ) {
      this.laserHitCooldown = 0.75;
      this.dealDamageToPlayer(12, 'OIIA超频陀螺擦伤', { knockback: 7 });
    }
    this.laserHitCooldown = Math.max(0, this.laserHitCooldown - dt);

    // Apply procedural pose (deadpan motionless when idle, hyper Y-spin when active!)
    this.catRig.applyPose({
      spinY: isHyperSpin ? this.spinAngle : 0,
      walkAmount: 0,
      airplaneEars: isHyperSpin ? 0.85 : 0.0,
      tailWagPhase: isHyperSpin ? this.elapsed * 20 : 0,
    });
  }

  protected override onDispose(): void {
    this.clearBassRings();
    if (this.ctx) {
      this.ctx.scene.remove(this.worldGroup);
    }
    this.catRig.dispose();
    this.speakerPillars.length = 0;
    this.maxwellCats.length = 0;
  }

  // ---------------------------------------------------------------------------
  // Public Inspection & Counterplay Helpers (Gameplay + Unit Tests)
  // ---------------------------------------------------------------------------

  getSpeakerPillars(): ReadonlyArray<NeonSpeakerPillar> {
    return this.speakerPillars;
  }

  getSpinSpeed(): number {
    return this.spinSpeed;
  }

  isSpinning(): boolean {
    return this.spinSpeed >= 15;
  }

  /**
   * Starts OIIA Cat's blind sound-tracking high-speed dash toward a target position.
   * If its path hits any of the 4 neon speaker pillars, it crashes into a 3.0s dizzy stagger!
   */
  startBlindDash(targetPos: Vec3Like, skipTelegraph = false): void {
    this.lastSoundPos = { ...targetPos };
    const dx = targetPos.x - this.state.position.x;
    const dz = targetPos.z - this.state.position.z;
    const len = Math.hypot(dx, dz) || 1;
    this.dashDir = { x: dx / len, y: 0, z: dz / len };
    this.state.facingAngle = Math.atan2(dx, dz);
    this.dashHitPlayer = false;
    this.applyStatus('oiia_spin', 3.0, 1.0, 'OIIA超频旋转');

    if (skipTelegraph) {
      this.launchBlindDash();
    } else {
      this.attack = 'sound_dash_telegraph';
      this.attackTimer = 0.72;
      this.spinSpeed = 20;
      this.spawnLaneTelegraph(
        this.state.position,
        this.state.facingAngle,
        20,
        2.3,
        0.72,
        0x38f9ff,
      );
      this.emitAudio('oiia_spin', 1.1, 0.85);
      this.emitDanmaku('听声盲冲锁定！快闪开让它撞霓虹音响柱！', '#38f9ff');
    }
  }

  // ---------------------------------------------------------------------------
  // Attack Implementations
  // ---------------------------------------------------------------------------

  private chooseNextAttack(playerState: PlayerState): void {
    const p2 = this.state.phase === 2;
    const sequence: OiiaAttack[] = p2
      ? ['spiral_bullet_hell', 'sound_dash_telegraph', 'clone_spin_triangle', 'laser_sweep', 'bass_drop_rings']
      : ['spiral_bullet_hell', 'sound_dash_telegraph', 'laser_sweep'];

    const next = sequence[this.attackCycleIndex % sequence.length];
    this.attackCycleIndex++;

    switch (next) {
      case 'spiral_bullet_hell':
        this.attack = 'spiral_bullet_hell';
        this.attackTimer = 2.4;
        this.spiralWaveTimer = 0.2;
        this.spiralWaveCount = 0;
        this.spinSpeed = this.state.phase === 2 ? 32 : 24;
        this.applyStatus('oiia_spin', 2.6, 1.0, 'OIIA超频旋转');
        this.emitVfx('oiia_vortex', this.elevatedPos(0.9), { color: 0x38f9ff, scale: 1.5 });
        this.emitDanmaku('O-I-I-A-O-I-I-A!! 螺旋电音弹幕！', '#7ef7ff');
        break;

      case 'sound_dash_telegraph':
        this.startBlindDash(this.lastSoundPos ?? playerState.position, false);
        break;

      case 'laser_sweep':
        this.attack = 'laser_sweep';
        this.attackTimer = 2.85;
        this.spinSpeed = 28;
        this.laserAngle = this.angleTo(playerState.position) + Math.PI * 0.45;
        this.laserGroup.position.set(this.state.position.x, 0.85, this.state.position.z);
        this.laserGroup.rotation.y = this.laserAngle;
        this.laserGroup.visible = true;
        this.applyStatus('oiia_spin', 2.9, 1.0, '曼波激光陀螺');
        this.emitAudio('oiia_spin', 1.2, 0.9);
        this.emitDanmaku('360° 曼波激光扫射！快跟着激光跑或滑步穿过去！', '#ff44ee', true);
        break;

      case 'clone_spin_triangle':
        this.attack = 'clone_spin_triangle';
        this.attackTimer = 3.2;
        this.spinSpeed = 30;
        this.cloneOrbitAngle = 0;
        this.cloneHitCooldown = 0;
        this.goldenTrueRing.visible = true;
        for (const c of this.cloneMeshes) c.visible = true;
        this.applyStatus('oiia_spin', 3.2, 1.0, '幻影三角陀螺');
        this.emitAudio('oiia_spin', 1.3, 0.9);
        this.emitDanmaku('分身幻影转盘！脚下带金圈的是真身！', '#ffe640', true);
        break;

      case 'bass_drop_rings':
        this.attack = 'bass_drop_rings';
        this.attackTimer = 3.2;
        this.spinSpeed = 36;
        this.bassWaveTimer = 0.55;
        this.bassWavesFired = 0;
        this.applyStatus('oiia_spin', 3.2, 1.0, '36 rad/s 超频低音震荡');
        this.emitAudio('oiia_spin', 1.4, 0.95);
        this.emitDanmaku('DJ 放歌！超频全屏低音震荡！', '#ff3df0', true);
        break;

      default:
        this.attack = 'wake_up_idle';
        this.attackTimer = 1.1;
        break;
    }
  }

  private launchBlindDash(): void {
    this.attack = 'sound_dash';
    this.attackTimer = 1.45;
    this.spinSpeed = 34;
    const speed = this.state.phase === 2 ? 20.5 : 18.2;
    this.state.velocity = {
      x: this.dashDir.x * speed,
      y: 0,
      z: this.dashDir.z * speed,
    };
    this.emitVfx('oiia_vortex', this.elevatedPos(0.9), { color: 0xff3df0, scale: 1.6 });
  }

  private updateSpiralBulletHell(dt: number): void {
    this.state.velocity = { x: 0, y: 0, z: 0 };
    this.spiralWaveTimer -= dt;
    if (this.spiralWaveTimer <= 0 && this.spiralWaveCount < 4) {
      this.spiralWaveTimer = 0.52;
      this.spiralWaveCount++;
      const bulletsPerWave = this.state.phase === 2 ? 10 : 8;
      const baseAngle = this.spiralWaveCount * 0.42;
      for (let i = 0; i < bulletsPerWave; i++) {
        const angle = baseAngle + (i / bulletsPerWave) * Math.PI * 2;
        const speed = 8.4;
        this.spawnProjectile({
          position: {
            x: this.state.position.x + Math.sin(angle) * 0.9,
            y: 0.95,
            z: this.state.position.z + Math.cos(angle) * 0.9,
          },
          velocity: { x: Math.sin(angle) * speed, y: 0, z: Math.cos(angle) * speed },
          radius: 0.4,
          damage: 11,
          knockback: 4.5,
          attackName: 'OIIA螺旋电音弹',
          maxLifetime: 2.3,
          color: i % 2 === 0 ? 0x38f9ff : 0xff3df0,
          shape: 'note',
          spinSpeed: 10,
        });
      }
      this.emitAudio('oiia_spin', 1.0 + this.spiralWaveCount * 0.1, 0.78);
    }

    if (this.attackTimer <= 0) {
      this.enterWakeUpIdle();
    }
  }

  private updateSoundDash(dt: number, playerState: PlayerState): void {
    this.state.position.x += this.state.velocity.x * dt;
    this.state.position.z += this.state.velocity.z * dt;

    // COUNTERPLAY CHECK: Did OIIA Cat crash into any of the 4 neon speaker pillars?
    for (const pillar of this.speakerPillars) {
      const distPillar = Math.hypot(
        this.state.position.x - pillar.position.x,
        this.state.position.z - pillar.position.z,
      );
      if (distPillar <= pillar.radius + this.state.radius + 0.35) {
        this.triggerSpeakerPillarCrash(pillar);
        return;
      }
    }

    // Bounce gently off arena edge if it misses all pillars
    const arenaRadius = this.ctx ? this.ctx.getActiveArena().radius : this.config.arena.radius;
    const distOrigin = Math.hypot(this.state.position.x, this.state.position.z);
    if (distOrigin >= arenaRadius - this.state.radius - 0.1) {
      this.applyArenaClamp();
      this.state.velocity.x *= -0.5;
      this.state.velocity.z *= -0.5;
    }

    // Hit check vs player
    if (!this.dashHitPlayer) {
      if (this.distanceTo(playerState.position) <= this.state.radius + playerState.radius + 0.35) {
        this.dashHitPlayer = true;
        this.dealDamageToPlayer(20, 'OIIA听声盲冲', {
          knockback: 9.5,
          direction: this.dashDir,
        });
      }
    }

    if (this.attackTimer <= 0) {
      this.enterWakeUpIdle();
    }
  }

  private triggerSpeakerPillarCrash(pillar: NeonSpeakerPillar): void {
    pillar.sparkTimer = 1.6;
    this.spinSpeed = 0;
    this.state.velocity = {
      x: -this.dashDir.x * 4.5,
      y: 0,
      z: -this.dashDir.z * 4.5,
    };
    this.removeStatus('oiia_spin');
    this.catRig.setExpression('cry');

    this.emitAudio('hit_heavy', 0.85, 1.0);
    this.emitVfx('hit_spark', { ...pillar.position, y: 1.8 }, { color: 0x38f9ff, scale: 2.2 });
    this.emitVfx('heavy_shockwave', { ...pillar.position, y: 0.4 }, { color: 0xffe640, scale: 1.8 });
    this.triggerStagger(
      3.0,
      '撞上霓虹低音炮音响柱！电火花短路眩晕 3 秒！',
      'disgust_stun',
      1.5,
    );
  }

  private updateLaserSweep(dt: number, playerState: PlayerState): void {
    this.state.position.y += (0.7 - this.state.position.y) * Math.min(1, dt * 6);
    const sweepSpeed = this.state.phase === 2 ? 1.85 : 1.45;
    this.laserAngle += sweepSpeed * dt;
    this.laserGroup.position.set(this.state.position.x, 0.85, this.state.position.z);
    this.laserGroup.rotation.y = this.laserAngle;

    // Distance from player to infinite laser line (length 13m each side)
    if (this.laserHitCooldown <= 0) {
      const lx = Math.sin(this.laserAngle);
      const lz = Math.cos(this.laserAngle);
      const rx = playerState.position.x - this.state.position.x;
      const rz = playerState.position.z - this.state.position.z;
      const along = rx * lx + rz * lz;
      const perp = Math.abs(rx * lz - rz * lx);
      if (Math.abs(along) <= 13.0 && perp <= playerState.radius + 0.35) {
        this.laserHitCooldown = 0.65;
        this.dealDamageToPlayer(16, '曼波360°霓虹激光', { knockback: 6.5 });
      }
    }

    if (this.attackTimer <= 0) {
      this.laserGroup.visible = false;
      this.state.position.y = 0;
      this.enterWakeUpIdle();
    }
  }

  private updateCloneSpinTriangle(dt: number, playerState: PlayerState): void {
    // Move real OIIA Cat toward player while 2 hologram clones spin in a tight triangle around it
    this.moveToward(playerState.position, 7.6, dt);
    this.cloneOrbitAngle += dt * 3.4;
    this.cloneHitCooldown = Math.max(0, this.cloneHitCooldown - dt);

    for (let i = 0; i < this.cloneMeshes.length; i++) {
      const clone = this.cloneMeshes[i];
      const ang = this.cloneOrbitAngle + ((i + 1) * Math.PI * 2) / 3;
      const cx = this.state.position.x + Math.cos(ang) * 4.4;
      const cz = this.state.position.z + Math.sin(ang) * 4.4;
      clone.position.set(cx, 0, cz);
      clone.rotation.y += dt * 28;

      if (this.cloneHitCooldown <= 0) {
        const distClone = Math.hypot(playerState.position.x - cx, playerState.position.z - cz);
        if (distClone <= playerState.radius + 0.95) {
          this.cloneHitCooldown = 0.65;
          this.dealDamageToPlayer(14, 'OIIA全息分身撞击', { knockback: 6 });
        }
      }
    }

    if (this.attackTimer <= 0) {
      this.goldenTrueRing.visible = false;
      this.hideClones();
      this.enterWakeUpIdle();
    }
  }

  private updateBassDropRings(dt: number): void {
    // Pull smoothly toward arena center (0, 0, 0)
    this.moveToward({ x: 0, y: 0, z: 0 }, 11.0, dt);
    this.state.position.y += (0.85 - this.state.position.y) * Math.min(1, dt * 6);

    this.bassWaveTimer -= dt;
    if (this.bassWaveTimer <= 0 && this.bassWavesFired < 4) {
      this.bassWaveTimer = 0.62;
      this.bassWavesFired++;
      this.spawnBassDropRing(this.bassWavesFired % 2 === 0 ? 0xff3df0 : 0x38f9ff);
      this.emitShake(0.32, 0.2);
      this.emitAudio('oiia_spin', 1.05 + this.bassWavesFired * 0.12, 0.9);
    }

    if (this.attackTimer <= 0) {
      this.state.position.y = 0;
      this.enterWakeUpIdle();
    }
  }

  private enterWakeUpIdle(): void {
    this.attack = 'wake_up_idle';
    this.attackTimer = this.state.phase === 2 ? 0.95 : 1.25;
    this.state.velocity = { x: 0, y: 0, z: 0 };
    this.laserGroup.visible = false;
    this.goldenTrueRing.visible = false;
    this.hideClones();
    this.emitDanmaku('I wake up...', '#c8f8ff');
  }

  private spawnBassDropRing(color: number): void {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(1.0, 0.18, 10, 42),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(this.state.position.x, 0.45, this.state.position.z);
    this.worldGroup.add(mesh);

    this.bassRings.push({
      origin: { ...this.state.position },
      currentRadius: 1.0,
      maxRadius: 16.5,
      speed: 10.5,
      hitPlayer: false,
      mesh,
    });
  }

  private updateBassRings(dt: number, playerState: PlayerState): void {
    for (let i = this.bassRings.length - 1; i >= 0; i--) {
      const ring = this.bassRings[i];
      ring.currentRadius += ring.speed * dt;
      ring.mesh.scale.set(ring.currentRadius, ring.currentRadius, 1);

      if (!ring.hitPlayer) {
        const dist = Math.hypot(
          playerState.position.x - ring.origin.x,
          playerState.position.z - ring.origin.z,
        );
        if (Math.abs(dist - ring.currentRadius) <= 0.85) {
          ring.hitPlayer = true;
          this.dealDamageToPlayer(17, '超频低音震荡环', {
            knockback: 7.5,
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
        this.bassRings.splice(i, 1);
      }
    }
  }

  private updateStageAnimations(dt: number): void {
    // Pulse the 4 subwoofer cones & spark when hit
    const bassBeat = 1 + Math.abs(Math.sin(this.elapsed * 14)) * 0.14;
    for (const pillar of this.speakerPillars) {
      if (pillar.sparkTimer > 0) {
        pillar.sparkTimer = Math.max(0, pillar.sparkTimer - dt);
        pillar.mesh.position.x = pillar.position.x + Math.sin(this.elapsed * 60) * 0.12;
      } else {
        pillar.mesh.position.x = pillar.position.x;
      }
      for (const cone of pillar.coneMeshes) {
        cone.scale.setScalar(bassBeat);
      }
    }

    // Spin the 2 floating holographic Maxwell cats overhead!
    for (let i = 0; i < this.maxwellCats.length; i++) {
      const m = this.maxwellCats[i];
      m.rotation.y += dt * (i === 0 ? 2.4 : -2.1);
      m.position.y = 5.4 + Math.sin(this.elapsed * 2.2 + i * Math.PI) * 0.45;
    }
  }

  private buildCyberDiscoDecor(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'oiia_cyber_disco_decor';
    this.speakerPillars.length = 0;
    this.maxwellCats.length = 0;

    // 1. 4 Glowing Neon Subwoofer Speaker Pillars around the stage
    const cabinetMat = new THREE.MeshStandardMaterial({
      color: 0x18182a,
      roughness: 0.4,
      metalness: 0.65,
    });
    const neonCyanMat = new THREE.MeshStandardMaterial({
      color: 0x38f9ff,
      emissive: 0x1ee8ff,
      emissiveIntensity: 1.4,
    });
    const neonPinkMat = new THREE.MeshStandardMaterial({
      color: 0xff3df0,
      emissive: 0xee11dd,
      emissiveIntensity: 1.4,
    });
    const speakerConeMat = new THREE.MeshStandardMaterial({
      color: 0x262638,
      emissive: 0x2244aa,
      emissiveIntensity: 0.6,
      roughness: 0.5,
    });

    const pillarSpots: Array<[number, number]> = [
      [-7.4, -7.4],
      [7.4, -7.4],
      [-7.4, 7.4],
      [7.4, 7.4],
    ];

    pillarSpots.forEach(([px, pz], idx) => {
      const pillarGroup = new THREE.Group();
      pillarGroup.position.set(px, 0, pz);
      pillarGroup.rotation.y = Math.atan2(-px, -pz);

      const cabinet = new THREE.Mesh(new THREE.BoxGeometry(2.0, 4.6, 1.8), cabinetMat);
      cabinet.position.y = 2.3;
      cabinet.castShadow = true;
      cabinet.receiveShadow = true;
      pillarGroup.add(cabinet);

      // Neon vertical trim strips
      const trimMat = idx % 2 === 0 ? neonCyanMat : neonPinkMat;
      for (const side of [-1, 1]) {
        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.5, 0.14), trimMat);
        trim.position.set(side * 1.0, 2.3, 0.88);
        pillarGroup.add(trim);
      }

      // Twin pulsing subwoofer cones on front face
      const coneMeshes: THREE.Mesh[] = [];
      for (const cy of [1.4, 3.25]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.08, 8, 22), trimMat);
        ring.position.set(0, cy, 0.92);
        const cone = new THREE.Mesh(new THREE.CircleGeometry(0.62, 18), speakerConeMat);
        cone.position.set(0, cy, 0.91);
        pillarGroup.add(ring, cone);
        coneMeshes.push(cone);
      }

      group.add(pillarGroup);
      this.speakerPillars.push({
        id: `speaker_pillar_${idx + 1}`,
        position: { x: px, y: 0, z: pz },
        radius: 1.35,
        coneMeshes,
        sparkTimer: 0,
        mesh: pillarGroup,
      });
    });

    // 2. Two Floating Holographic Spinning Maxwell Cats Overhead!
    const blackHoloMat = new THREE.MeshStandardMaterial({
      color: 0x222638,
      emissive: 0x2266ff,
      emissiveIntensity: 0.75,
      transparent: true,
      opacity: 0.72,
    });
    const whiteHoloMat = new THREE.MeshStandardMaterial({
      color: 0xeaf8ff,
      emissive: 0x66e8ff,
      emissiveIntensity: 0.85,
      transparent: true,
      opacity: 0.78,
    });

    const maxwellSpots: Array<[number, number]> = [
      [-5.5, -5.5],
      [5.5, 5.5],
    ];
    for (const [mx, mz] of maxwellSpots) {
      const mGroup = new THREE.Group();
      mGroup.position.set(mx, 5.4, mz);

      const loaf = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.72, 1.65), blackHoloMat);
      const bib = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.46, 0.55), whiteHoloMat);
      bib.position.set(0, -0.1, 0.62);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), blackHoloMat);
      head.position.set(0, 0.36, 0.78);
      const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), whiteHoloMat);
      muzzle.position.set(0, 0.25, 1.12);
      const earL = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.28, 4), blackHoloMat);
      earL.position.set(-0.24, 0.78, 0.76);
      const earR = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.28, 4), blackHoloMat);
      earR.position.set(0.24, 0.78, 0.76);
      const holoHalo = new THREE.Mesh(
        new THREE.TorusGeometry(1.35, 0.04, 8, 28),
        new THREE.MeshBasicMaterial({ color: 0x38f9ff, transparent: true, opacity: 0.65 }),
      );
      holoHalo.rotation.x = Math.PI / 2;
      holoHalo.position.y = -0.5;

      mGroup.add(loaf, bib, head, muzzle, earL, earR, holoHalo);
      group.add(mGroup);
      this.maxwellCats.push(mGroup);
    }

    // 3. Concentric Neon Sonic Rings on the Cyber Dancefloor
    for (const [r, col] of [
      [4.5, 0x38f9ff],
      [9.0, 0xff3df0],
      [13.5, 0x38f9ff],
    ] as const) {
      const sonicRing = new THREE.Mesh(
        new THREE.RingGeometry(r - 0.08, r + 0.08, 48),
        new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.35,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      sonicRing.rotation.x = -Math.PI / 2;
      sonicRing.position.y = 0.025;
      group.add(sonicRing);
    }

    return group;
  }

  private hideClones(): void {
    for (const c of this.cloneMeshes) c.visible = false;
  }

  private clearBassRings(): void {
    for (const ring of this.bassRings) {
      this.worldGroup.remove(ring.mesh);
      ring.mesh.geometry.dispose();
      (ring.mesh.material as THREE.Material).dispose();
    }
    this.bassRings.length = 0;
  }
}

import * as THREE from 'three';
import { BaseBoss, type BeforeDamageResult } from '@/bosses/BaseBoss';
import { BOSS_CONFIGS } from '@/bosses/BossData';
import { buildProceduralCat, type ProceduralCatRig } from '@/core/ProceduralCatBuilder';
import type {
  BossConfig,
  DamagePacket,
  IGameContext,
  PlayerState,
  Vec3Like,
} from '@/types/game';

export interface FloorBananaPeel {
  id: string;
  position: Vec3Like;
  radius: number;
  remaining: number;
  mesh: THREE.Group;
  triggered: boolean;
}

export interface TearPuddle {
  id: string;
  position: Vec3Like;
  radius: number;
  remaining: number;
  mesh: THREE.Mesh;
  tickCooldown: number;
}

interface TearWaveRing {
  origin: Vec3Like;
  currentRadius: number;
  maxRadius: number;
  speed: number;
  hitPlayer: boolean;
  mesh: THREE.Mesh;
}

type BananaSilverAttack =
  | 'idle'
  | 'tear_barrage'
  | 'banana_peel_toss'
  | 'silver_darts'
  | 'silver_swoop_telegraph'
  | 'silver_swoop'
  | 'tear_tsunami_charge'
  | 'tear_tsunami'
  | 'dual_cross_charge';

/**
 * Boss 4: 破防泪海 · 香蕉哭泣魔 & 邪恶银渐层 (Banana Cat & Evil Silver Shorthair)
 *
 * Dual-entity boss:
 * - Banana Cat on the ground (`banana_suit` + 3D streaming blue tear jets + `cry` face)
 * - Hovering Evil Silver Shorthair on a dark-purple cushion with purple evil halo (`smug` face)
 * - Bongo Cat drummer prop rhythmically slapping bongo drums on a fruit crate!
 *
 * Counterplay:
 * - Bait Evil Silver's swoop onto Banana Cat's own banana peel -> Evil Silver slips (`banana_slip`),
 *   shattering the "画大饼" shield and staggering BOTH cats for 3.2s!
 */
export class BananaSilverBoss extends BaseBoss {
  private readonly bananaRig: ProceduralCatRig;
  private readonly silverRig: ProceduralCatRig;
  private readonly silverGroup: THREE.Group;
  private readonly worldGroup: THREE.Group;
  private readonly tearStreamLeft: THREE.Mesh;
  private readonly tearStreamRight: THREE.Mesh;
  private readonly shieldMesh: THREE.Mesh;
  private bongoLeftPaw: THREE.Mesh | null = null;
  private bongoRightPaw: THREE.Mesh | null = null;

  private silverPos: Vec3Like = { x: 2.8, y: 2.5, z: -8.0 };
  private silverVel: Vec3Like = { x: 0, y: 0, z: 0 };
  private silverTarget: Vec3Like = { x: 0, y: 0.35, z: 4 };
  private silverSpin = 0;
  private silverSlippedTimer = 0;

  private shieldActive = false;
  private shieldHp = 0;
  private attack: BananaSilverAttack = 'idle';
  private attackTimer = 1.25;
  private attackCycleIndex = 0;
  private swoopHitPlayer = false;
  private bananaChargeDir: Vec3Like = { x: 0, y: 0, z: 1 };
  private bananaChargeHitPlayer = false;
  private peelCounter = 0;
  private puddleCounter = 0;

  private readonly bananaPeels: FloorBananaPeel[] = [];
  private readonly tearPuddles: TearPuddle[] = [];
  private readonly waveRings: TearWaveRing[] = [];

  private readonly peelMat: THREE.MeshStandardMaterial;
  private readonly puddleMat: THREE.MeshBasicMaterial;

  constructor(config: BossConfig = BOSS_CONFIGS.banana_silver) {
    super(config, 100);

    this.worldGroup = new THREE.Group();
    this.worldGroup.name = 'banana_silver_world_entities';

    // 1. Banana Cat on `this.mesh`
    this.bananaRig = buildProceduralCat({
      furColor: 0xf7f2e8,
      bellyColor: 0xffffff,
      pawColor: 0xfefefe,
      expression: 'cry',
      accessories: ['banana_suit'],
      scale: 1.32,
    });
    this.mesh.add(this.bananaRig.root);

    // 3D Streaming Blue Tear Jets on Banana Cat's eyes
    const tearJetGeo = this.trackDisposable(new THREE.CylinderGeometry(0.055, 0.13, 1.05, 8));
    const tearJetMat = this.trackDisposable(
      new THREE.MeshStandardMaterial({
        color: 0x4cc9ff,
        emissive: 0x1ea8ff,
        emissiveIntensity: 0.65,
        transparent: true,
        opacity: 0.78,
        roughness: 0.15,
      }),
    );
    this.tearStreamLeft = new THREE.Mesh(tearJetGeo, tearJetMat);
    this.tearStreamLeft.position.set(-0.18, -0.45, 0.42);
    this.tearStreamLeft.rotation.x = 0.25;
    this.tearStreamRight = new THREE.Mesh(tearJetGeo, tearJetMat);
    this.tearStreamRight.position.set(0.18, -0.45, 0.42);
    this.tearStreamRight.rotation.x = 0.25;
    this.bananaRig.headGroup.add(this.tearStreamLeft, this.tearStreamRight);

    // "画大饼" Purple Shield Dome around Banana Cat
    this.shieldMesh = new THREE.Mesh(
      this.trackDisposable(new THREE.SphereGeometry(1.65, 22, 16)),
      this.trackDisposable(
        new THREE.MeshBasicMaterial({
          color: 0xb25cff,
          transparent: true,
          opacity: 0.34,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      ),
    );
    this.shieldMesh.position.y = 1.05;
    this.shieldMesh.visible = false;
    this.mesh.add(this.shieldMesh);

    // 2. Hovering Evil Silver Shorthair (in worldGroup so it moves independently!)
    this.silverGroup = new THREE.Group();
    this.silverRig = buildProceduralCat({
      furColor: 0xd6dce6,
      bellyColor: 0xf4f7fb,
      earInnerColor: 0xc295b2,
      pawColor: 0xeaf0f8,
      expression: 'smug',
      accessories: ['halo'],
      scale: 1.12,
    });
    const silverHalo = this.silverRig.accessories.get('halo');
    if (silverHalo instanceof THREE.Mesh && silverHalo.material instanceof THREE.MeshStandardMaterial) {
      silverHalo.material.color.setHex(0xc966ff);
      silverHalo.material.emissive.setHex(0x8811dd);
      silverHalo.material.emissiveIntensity = 1.3;
    }
    this.silverGroup.add(this.silverRig.root);

    // Floating dark-purple velvet cushion with gold trim under Evil Silver
    const cushionMat = this.trackDisposable(
      new THREE.MeshStandardMaterial({
        color: 0x3f185e,
        emissive: 0x1b072e,
        emissiveIntensity: 0.45,
        roughness: 0.72,
      }),
    );
    const goldTrimMat = this.trackDisposable(
      new THREE.MeshStandardMaterial({ color: 0xf4c44e, metalness: 0.7, roughness: 0.3 }),
    );
    const cushion = new THREE.Mesh(
      this.trackDisposable(new THREE.CylinderGeometry(0.95, 1.05, 0.28, 18)),
      cushionMat,
    );
    cushion.position.y = -0.1;
    const cushionRing = new THREE.Mesh(
      this.trackDisposable(new THREE.TorusGeometry(0.98, 0.06, 8, 24)),
      goldTrimMat,
    );
    cushionRing.rotation.x = Math.PI / 2;
    cushionRing.position.y = -0.05;
    this.silverGroup.add(cushion, cushionRing);
    this.worldGroup.add(this.silverGroup);

    // Shared materials for floor hazards
    this.peelMat = this.trackDisposable(
      new THREE.MeshStandardMaterial({
        color: 0xffe033,
        emissive: 0x664e00,
        emissiveIntensity: 0.35,
        roughness: 0.42,
      }),
    );
    this.puddleMat = this.trackDisposable(
      new THREE.MeshBasicMaterial({
        color: 0x4cc9ff,
        transparent: true,
        opacity: 0.44,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
  }

  protected override onInit(ctx: IGameContext): void {
    if (!this.worldGroup.parent) {
      ctx.scene.add(this.worldGroup);
    }
    this.setArenaDecor(this.buildFruitStandArenaDecor());
  }

  protected override onReset(): void {
    this.clearDynamicHazards();
    this.state.scale = 1.32;
    this.state.position = { x: 0, y: 0, z: -5.5 };
    this.shieldActive = false;
    this.shieldHp = 0;
    this.shieldMesh.visible = false;
    this.attack = 'idle';
    this.attackTimer = 1.2;
    this.attackCycleIndex = 0;
    this.silverPos = { x: 2.8, y: 2.5, z: -7.8 };
    this.silverVel = { x: 0, y: 0, z: 0 };
    this.silverSlippedTimer = 0;
    this.silverSpin = 0;
    this.silverGroup.rotation.z = 0;
    this.bananaRig.setExpression('cry');
    this.silverRig.setExpression('smug');
    this.syncSilverMesh();
  }

  protected override onBeforeDamage(packet: DamagePacket): BeforeDamageResult | void {
    if (this.shieldActive && !packet.ignoreInvincibility) {
      const shieldBreakDmg = packet.isHeavy ? packet.amount * 1.45 : packet.amount;
      this.shieldHp -= shieldBreakDmg;
      if (this.shieldHp <= 0) {
        this.breakShield('大饼护盾被强行砸碎！');
      }
      return { multiplier: 0.3 };
    }
  }

  protected override onPhase2Enter(): void {
    this.emitDanmaku(
      '香蕉猫：「呜呜呜工资发不下来啦！！」 × 邪恶银渐层：「桀桀桀再加会儿班嘛～」',
      '#66d9ff',
      true,
    );
  }

  protected override onStaggerEnd(): void {
    this.silverGroup.rotation.z = 0;
    this.silverRig.setExpression('smug');
    this.attack = 'idle';
    this.attackTimer = 1.0;
  }

  protected override onDefeated(): void {
    this.shieldActive = false;
    this.shieldMesh.visible = false;
    this.emitDanmaku('呜呜呜不哭了！舌尝蕉根器归位！', '#ffe066', true);
  }

  protected override onUpdateStaggered(dt: number, playerState: PlayerState): void {
    this.updateAmbientVisuals(dt);
    this.updateDynamicHazards(dt, playerState);

    if (this.silverSlippedTimer > 0) {
      this.silverSlippedTimer = Math.max(0, this.silverSlippedTimer - dt);
      this.silverSpin += dt * 15;
      this.silverPos.x += this.silverVel.x * dt * 0.45;
      this.silverPos.z += this.silverVel.z * dt * 0.45;
      this.silverVel.x *= Math.max(0, 1 - dt * 2.5);
      this.silverVel.z *= Math.max(0, 1 - dt * 2.5);
      this.silverPos.y = 0.25;
      this.silverGroup.rotation.z = Math.PI; // Hilariously upside-down!
    }

    this.bananaRig.applyPose({
      walkCycle: this.elapsed * 12,
      walkAmount: 0.1,
      airplaneEars: 0.9,
      jawOpen: 0.95,
      tailWagPhase: this.elapsed * 8,
      puffScale: 1 + Math.sin(this.elapsed * 32) * 0.08,
    });
    this.silverRig.applyPose({
      spinY: this.silverSpin,
      airplaneEars: 1.0,
    });
    this.syncSilverMesh();
  }

  protected override onUpdate(dt: number, playerState: PlayerState): void {
    this.updateAmbientVisuals(dt);
    this.updateDynamicHazards(dt, playerState);

    const dx = playerState.position.x - this.state.position.x;
    const dz = playerState.position.z - this.state.position.z;
    const dist = Math.hypot(dx, dz) || 1;
    if (this.attack !== 'dual_cross_charge') {
      this.state.facingAngle = Math.atan2(dx, dz);
    }

    this.attackTimer -= dt;
    this.state.attackTimer = Math.max(0, this.attackTimer);
    this.state.currentAttack = this.attack;

    switch (this.attack) {
      case 'idle': {
        const desiredDist = 6.2;
        const radial = dist > desiredDist + 1.0 ? 1 : dist < desiredDist - 1.5 ? -0.8 : 0;
        const strafeDir = Math.sin(this.elapsed * 0.9) >= 0 ? 1 : -1;
        const speed = this.config.baseSpeed * (this.state.phase === 2 ? 0.72 : 0.55);
        this.state.velocity.x = ((dx / dist) * radial - (dz / dist) * strafeDir * 0.65) * speed;
        this.state.velocity.z = ((dz / dist) * radial + (dx / dist) * strafeDir * 0.65) * speed;
        this.state.position.x += this.state.velocity.x * dt;
        this.state.position.z += this.state.velocity.z * dt;
        this.applyArenaClamp();
        this.hoverSilverBehindBanana(dt);

        if (this.attackTimer <= 0) {
          this.chooseNextAttack(playerState);
        }
        break;
      }

      case 'tear_barrage':
      case 'banana_peel_toss':
      case 'silver_darts':
      case 'tear_tsunami':
        this.hoverSilverBehindBanana(dt);
        if (this.attackTimer <= 0) {
          this.attack = 'idle';
          this.attackTimer = this.state.phase === 2 ? 1.05 : 1.35;
        }
        break;

      case 'silver_swoop_telegraph':
        this.silverPos.y += (1.25 - this.silverPos.y) * Math.min(1, dt * 6);
        if (this.attackTimer <= 0) {
          this.startSilverSwoop(this.silverTarget, true);
        }
        break;

      case 'silver_swoop':
        this.updateSilverSwoop(dt, playerState);
        break;

      case 'tear_tsunami_charge':
        this.hoverSilverBehindBanana(dt);
        if (this.attackTimer <= 0) {
          this.attack = 'tear_tsunami';
          this.attackTimer = 1.3;
          this.spawnTearWaveRing(1.4, 9.6);
          this.spawnTearWaveRing(0.4, 7.2);
          this.emitShake(0.45, 0.35);
          this.emitVfx('banana_tears', this.elevatedPos(1.0), { color: 0x3ec6ff, scale: 2.2 });
        }
        break;

      case 'dual_cross_charge':
        this.updateDualCrossCharge(dt, playerState);
        break;
    }

    const speedMag = Math.hypot(this.state.velocity.x, this.state.velocity.z);
    const tremble = this.hitFlashTimer > 0 ? 0.065 : 0.025;
    this.bananaRig.applyPose({
      walkCycle: this.elapsed * 9,
      walkAmount: Math.min(1, speedMag / 4.5),
      airplaneEars: this.attack === 'tear_tsunami_charge' ? 0.95 : 0.35,
      jawOpen: this.attack === 'tear_barrage' || this.attack === 'tear_tsunami' ? 0.85 : 0.45,
      tailWagPhase: this.elapsed * 6,
      puffScale: 1 + Math.sin(this.elapsed * 30) * tremble,
    });
    this.silverRig.applyPose({
      walkCycle: this.elapsed * 5,
      walkAmount: this.attack === 'silver_swoop' ? 0.9 : 0.15,
      airplaneEars: this.attack === 'silver_swoop' ? 1.0 : 0.25,
      tailWagPhase: this.elapsed * 4,
    });
    this.syncSilverMesh();
  }

  protected override onDispose(): void {
    this.clearDynamicHazards();
    if (this.ctx) {
      this.ctx.scene.remove(this.worldGroup);
    }
    this.bananaRig.dispose();
    this.silverRig.dispose();
    this.bongoLeftPaw = null;
    this.bongoRightPaw = null;
  }

  // ---------------------------------------------------------------------------
  // Public Inspection & Counterplay Helpers (Gameplay + Unit Tests)
  // ---------------------------------------------------------------------------

  getBananaPeels(): ReadonlyArray<FloorBananaPeel> {
    return this.bananaPeels;
  }

  getTearPuddles(): ReadonlyArray<TearPuddle> {
    return this.tearPuddles;
  }

  isShieldActive(): boolean {
    return this.shieldActive;
  }

  getEvilSilverPosition(): Vec3Like {
    return { ...this.silverPos };
  }

  spawnBananaPeel(pos: Vec3Like): FloorBananaPeel {
    const peelGroup = new THREE.Group();
    const petalGeo = new THREE.ConeGeometry(0.18, 0.56, 5);
    for (let i = 0; i < 3; i++) {
      const petal = new THREE.Mesh(petalGeo, this.peelMat);
      const ang = (i / 3) * Math.PI * 2;
      petal.position.set(Math.cos(ang) * 0.2, 0.14, Math.sin(ang) * 0.2);
      petal.rotation.z = -Math.cos(ang) * 1.15;
      petal.rotation.x = Math.sin(ang) * 1.15;
      peelGroup.add(petal);
    }
    const clamped = this.ctx
      ? this.ctx.physics.clampToArena(pos, 1.0, this.ctx.getActiveArena())
      : { x: pos.x, y: 0, z: pos.z };
    peelGroup.position.set(clamped.x, 0.04, clamped.z);
    this.worldGroup.add(peelGroup);

    const peel: FloorBananaPeel = {
      id: `peel_${++this.peelCounter}`,
      position: { x: clamped.x, y: 0, z: clamped.z },
      radius: 1.35,
      remaining: 15.0,
      mesh: peelGroup,
      triggered: false,
    };
    this.bananaPeels.push(peel);
    return peel;
  }

  activatePieShield(hp = 100): void {
    this.shieldActive = true;
    this.shieldHp = hp;
    this.shieldMesh.visible = true;
  }

  startSilverSwoop(targetPos: Vec3Like, skipTelegraph = false): void {
    this.silverTarget = { x: targetPos.x, y: 0.35, z: targetPos.z };
    this.swoopHitPlayer = false;
    const dx = this.silverTarget.x - this.silverPos.x;
    const dz = this.silverTarget.z - this.silverPos.z;
    const len = Math.hypot(dx, dz) || 1;
    const angle = Math.atan2(dx, dz);

    if (skipTelegraph) {
      this.attack = 'silver_swoop';
      this.attackTimer = 1.35;
      this.silverPos.y = 0.35;
      this.silverVel = { x: (dx / len) * 15.5, y: 0, z: (dz / len) * 15.5 };
    } else {
      this.attack = 'silver_swoop_telegraph';
      this.attackTimer = 0.85;
      this.spawnLaneTelegraph(
        { x: this.silverPos.x, y: 0, z: this.silverPos.z },
        angle,
        15,
        2.4,
        0.85,
        0xc84bff,
      );
      this.emitDanmaku('邪恶银渐层俯冲偷袭！快引它踩香蕉皮！', '#d98aff');
    }
  }

  // ---------------------------------------------------------------------------
  // Attacks & Counterplay Internals
  // ---------------------------------------------------------------------------

  private chooseNextAttack(playerState: PlayerState): void {
    const p2 = this.state.phase === 2;
    const sequence: BananaSilverAttack[] = p2
      ? ['banana_peel_toss', 'tear_tsunami_charge', 'silver_darts', 'silver_swoop_telegraph', 'dual_cross_charge']
      : ['banana_peel_toss', 'tear_barrage', 'silver_darts', 'silver_swoop_telegraph'];

    const next = sequence[this.attackCycleIndex % sequence.length];
    this.attackCycleIndex++;

    switch (next) {
      case 'tear_barrage':
        this.attack = 'tear_barrage';
        this.attackTimer = 1.1;
        this.state.velocity = { x: 0, y: 0, z: 0 };
        this.fireTearBarrage(playerState);
        break;

      case 'banana_peel_toss':
        this.attack = 'banana_peel_toss';
        this.attackTimer = 0.95;
        this.state.velocity = { x: 0, y: 0, z: 0 };
        this.tossBananaPeels(playerState);
        break;

      case 'silver_darts':
        this.attack = 'silver_darts';
        this.attackTimer = 1.25;
        this.castPieShieldAndDarts(playerState);
        break;

      case 'silver_swoop_telegraph':
        this.startSilverSwoop(playerState.position, false);
        break;

      case 'tear_tsunami_charge':
        this.attack = 'tear_tsunami_charge';
        this.attackTimer = 1.15;
        this.state.velocity = { x: 0, y: 0, z: 0 };
        this.spawnRingTelegraph(this.state.position, 5.2, 1.15, 0x3ec6ff);
        this.emitAudio('banana_cry', 0.85, 0.95);
        this.emitDanmaku('呜呜呜——破防泪海啸来了！快液体滑步穿浪！', '#59d2ff', true);
        break;

      case 'dual_cross_charge': {
        this.attack = 'dual_cross_charge';
        this.attackTimer = 1.5;
        this.bananaChargeHitPlayer = false;
        this.swoopHitPlayer = false;
        const cdx = playerState.position.x - this.state.position.x;
        const cdz = playerState.position.z - this.state.position.z;
        const clen = Math.hypot(cdx, cdz) || 1;
        this.bananaChargeDir = { x: cdx / clen, y: 0, z: cdz / clen };
        this.state.facingAngle = Math.atan2(cdx, cdz);

        const sdx = playerState.position.x - this.silverPos.x;
        const sdz = playerState.position.z - this.silverPos.z;
        const slen = Math.hypot(sdx, sdz) || 1;
        this.silverPos.y = 0.4;
        this.silverVel = { x: (sdx / slen) * 14.5, y: 0, z: (sdz / slen) * 14.5 };

        this.emitAudio('banana_cry', 1.15, 0.85);
        this.emitDanmaku('左右脑互搏双人夹击！香蕉导弹 × 邪恶银渐层！', '#ffaa44', true);
        break;
      }

      default:
        this.attack = 'idle';
        this.attackTimer = 1.1;
        break;
    }
  }

  private fireTearBarrage(playerState: PlayerState): void {
    this.emitAudio('banana_cry', 1.0, 0.85);
    this.emitVfx('banana_tears', this.elevatedPos(1.2), { color: 0x4cc9ff, scale: 1.4 });
    this.emitDanmaku('呜呜呜呜呜～委屈泪弹连射！', '#66d9ff');

    const count = this.state.phase === 2 ? 8 : 6;
    const baseAngle = this.angleTo(playerState.position);
    for (let i = 0; i < count; i++) {
      const spread = ((i - (count - 1) / 2) / Math.max(1, count - 1)) * Math.PI * 0.95;
      const angle = baseAngle + spread;
      const speed = 7.4 + (i % 2) * 1.3;
      this.spawnProjectile({
        position: {
          x: this.state.position.x + Math.sin(angle) * 0.9,
          y: 1.05,
          z: this.state.position.z + Math.cos(angle) * 0.9,
        },
        velocity: { x: Math.sin(angle) * speed, y: 0, z: Math.cos(angle) * speed },
        radius: 0.44,
        damage: 11,
        knockback: 4.5,
        attackName: '委屈泪弹',
        maxLifetime: 1.65,
        color: 0x5cc8ff,
        shape: 'sphere',
        onHitPlayer: () => this.spawnTearPuddle(playerState.position),
        onExpire: (pos) => this.spawnTearPuddle(pos),
      });
    }
  }

  private tossBananaPeels(playerState: PlayerState): void {
    this.emitAudio('banana_cry', 1.25, 0.75);
    this.emitDanmaku('香蕉皮乱甩！注意脚下（也可以引邪恶银渐层踩！）', '#ffe84d');

    const midX = (this.state.position.x + playerState.position.x) * 0.5;
    const midZ = (this.state.position.z + playerState.position.z) * 0.5;
    const offsets: Array<[number, number]> = [
      [0, 0],
      [-2.8, 1.6],
      [2.8, -1.2],
    ];
    for (const [ox, oz] of offsets) {
      if (this.bananaPeels.length >= 7) {
        const oldest = this.bananaPeels.shift();
        if (oldest) this.removePeelMesh(oldest);
      }
      this.spawnBananaPeel({ x: midX + ox, y: 0, z: midZ + oz });
    }
  }

  private castPieShieldAndDarts(playerState: PlayerState): void {
    this.activatePieShield(this.state.phase === 2 ? 120 : 90);
    this.emitDanmaku('邪恶银渐层：「桀桀桀，给你画个大饼护盾，再加会儿班！」', '#cc77ff');

    const baseAngle = Math.atan2(
      playerState.position.x - this.silverPos.x,
      playerState.position.z - this.silverPos.z,
    );
    for (let i = -1; i <= 1; i++) {
      const ang = baseAngle + i * 0.34;
      this.spawnProjectile({
        position: { x: this.silverPos.x, y: 1.2, z: this.silverPos.z },
        velocity: { x: Math.sin(ang) * 9.6, y: 0, z: Math.cos(ang) * 9.6 },
        radius: 0.42,
        damage: 13,
        knockback: 5,
        attackName: '邪恶银渐层暗箭',
        maxLifetime: 2.5,
        color: 0xc95cff,
        shape: 'cone',
        spinSpeed: 8,
      });
    }
  }

  private updateSilverSwoop(dt: number, playerState: PlayerState): void {
    this.silverPos.x += this.silverVel.x * dt;
    this.silverPos.z += this.silverVel.z * dt;
    this.silverPos.y = 0.35;

    // Counterplay check: Did Evil Silver swoop onto any active banana peel?
    if (this.checkEvilSilverPeelSlip()) return;

    if (!this.swoopHitPlayer) {
      const distPlayer = Math.hypot(
        this.silverPos.x - playerState.position.x,
        this.silverPos.z - playerState.position.z,
      );
      if (distPlayer <= playerState.radius + 1.05) {
        this.swoopHitPlayer = true;
        this.dealDamageToPlayer(18, '邪恶银渐层阴险俯冲', {
          knockback: 8,
          direction: this.silverVel,
        });
      }
    }

    if (this.attackTimer <= 0) {
      this.attack = 'idle';
      this.attackTimer = 1.3;
    }
  }

  private updateDualCrossCharge(dt: number, playerState: PlayerState): void {
    const rollSpeed = 12.2;
    this.state.velocity.x = this.bananaChargeDir.x * rollSpeed;
    this.state.velocity.z = this.bananaChargeDir.z * rollSpeed;
    this.state.position.x += this.state.velocity.x * dt;
    this.state.position.z += this.state.velocity.z * dt;
    this.applyArenaClamp();

    this.silverPos.x += this.silverVel.x * dt;
    this.silverPos.z += this.silverVel.z * dt;
    this.silverPos.y = 0.4;

    if (this.checkEvilSilverPeelSlip()) return;

    // Mutual crash counterplay!
    const distBetween = Math.hypot(
      this.silverPos.x - this.state.position.x,
      this.silverPos.z - this.state.position.z,
    );
    if (distBetween < 1.35 && this.attackTimer < 1.2) {
      this.state.hp = Math.max(1, this.state.hp - 48);
      this.breakShield('左右脑互搏撞成一团！大饼碎了！');
      this.triggerStagger(2.8, '香蕉猫与邪恶银渐层相撞破防！', 'banana_slip', 1.5);
      return;
    }

    if (!this.bananaChargeHitPlayer) {
      if (this.distanceTo(playerState.position) <= playerState.radius + this.state.radius + 0.35) {
        this.bananaChargeHitPlayer = true;
        this.dealDamageToPlayer(20, '破防香蕉导弹翻滚', {
          knockback: 9,
          direction: this.bananaChargeDir,
        });
      }
    }

    if (!this.swoopHitPlayer) {
      const distS = Math.hypot(
        this.silverPos.x - playerState.position.x,
        this.silverPos.z - playerState.position.z,
      );
      if (distS <= playerState.radius + 1.0) {
        this.swoopHitPlayer = true;
        this.dealDamageToPlayer(16, '邪恶银渐层侧翼夹击', {
          knockback: 7.5,
          direction: this.silverVel,
        });
      }
    }

    if (this.attackTimer <= 0) {
      this.state.velocity = { x: 0, y: 0, z: 0 };
      this.attack = 'idle';
      this.attackTimer = 1.35;
    }
  }

  private checkEvilSilverPeelSlip(): boolean {
    for (const peel of this.bananaPeels) {
      if (peel.triggered) continue;
      const distPeel = Math.hypot(
        this.silverPos.x - peel.position.x,
        this.silverPos.z - peel.position.z,
      );
      if (distPeel <= peel.radius + 0.75) {
        peel.triggered = true;
        peel.remaining = 0;
        this.triggerEvilSilverBananaSlip();
        return true;
      }
    }
    return false;
  }

  private triggerEvilSilverBananaSlip(): void {
    this.silverSlippedTimer = 3.2;
    this.silverRig.setExpression('cry');
    this.breakShield('画大饼护盾当场滑碎！');
    this.emitAudio('banana_slip', 1.0, 1.0);
    this.emitVfx('floating_text', { ...this.silverPos, y: 1.5 }, {
      color: 0xffe033,
      text: '香蕉皮反杀！',
    });
    this.triggerStagger(
      3.2,
      '邪恶银渐层踩到自家香蕉皮滑飞破防！',
      'banana_slip',
      1.5,
    );
  }

  private breakShield(message: string): void {
    if (!this.shieldActive) return;
    this.shieldActive = false;
    this.shieldHp = 0;
    this.shieldMesh.visible = false;
    this.emitVfx('hit_spark', this.elevatedPos(1.2), { color: 0xcc66ff, scale: 1.6 });
    this.emitDanmaku(message, '#e199ff', true);
  }

  private hoverSilverBehindBanana(dt: number): void {
    const orbitAng = this.state.facingAngle + Math.PI + Math.sin(this.elapsed * 1.4) * 0.7;
    const desiredX = this.state.position.x + Math.sin(orbitAng) * 3.4;
    const desiredZ = this.state.position.z + Math.cos(orbitAng) * 3.4;
    const desiredY = 2.45 + Math.sin(this.elapsed * 3.2) * 0.25;
    this.silverPos.x += (desiredX - this.silverPos.x) * Math.min(1, dt * 3.5);
    this.silverPos.y += (desiredY - this.silverPos.y) * Math.min(1, dt * 3.5);
    this.silverPos.z += (desiredZ - this.silverPos.z) * Math.min(1, dt * 3.5);
    this.silverGroup.rotation.z *= Math.max(0, 1 - dt * 6);
  }

  private updateAmbientVisuals(dt: number): void {
    // Bongo Cat slaps drums rhythmically
    if (this.bongoLeftPaw && this.bongoRightPaw) {
      const beat = Math.sin(this.elapsed * 16);
      this.bongoLeftPaw.position.y = 0.28 + Math.max(0, beat) * 0.16;
      this.bongoRightPaw.position.y = 0.28 + Math.max(0, -beat) * 0.16;
    }

    // 3D streaming tear jets pulse
    const tearPulse = 0.9 + Math.sin(this.elapsed * 22) * 0.16;
    this.tearStreamLeft.scale.set(tearPulse, 1 + Math.sin(this.elapsed * 14) * 0.12, tearPulse);
    this.tearStreamRight.scale.set(tearPulse, 1 + Math.cos(this.elapsed * 14) * 0.12, tearPulse);

    // Shield shimmer
    this.shieldMesh.visible = this.shieldActive;
    if (this.shieldActive) {
      this.shieldMesh.rotation.y += dt * 1.4;
      this.shieldMesh.scale.setScalar(1.0 + Math.sin(this.elapsed * 7) * 0.04);
    }
  }

  private updateDynamicHazards(dt: number, playerState: PlayerState): void {
    // 1. Floor banana peels
    for (let i = this.bananaPeels.length - 1; i >= 0; i--) {
      const peel = this.bananaPeels[i];
      peel.remaining -= dt;
      peel.mesh.rotation.y += dt * 0.9;

      if (!peel.triggered && playerState.action !== 'dodge' && playerState.invincibleTimer <= 0) {
        const dist = Math.hypot(
          playerState.position.x - peel.position.x,
          playerState.position.z - peel.position.z,
        );
        if (dist <= peel.radius * 0.72 + playerState.radius * 0.5) {
          peel.triggered = true;
          peel.remaining = 0;
          this.emitAudio('banana_slip', 1.15, 0.85);
          this.dealDamageToPlayer(8, '委屈香蕉皮滑倒', {
            knockback: 6.5,
            source: 'hazard',
          });
          this.emitDanmaku('天命咪踩到香蕉皮滑了一跤！', '#ffe066');
        }
      }

      if (peel.remaining <= 0) {
        this.removePeelMesh(peel);
        this.bananaPeels.splice(i, 1);
      }
    }

    // 2. Slowing tear puddles
    for (let i = this.tearPuddles.length - 1; i >= 0; i--) {
      const puddle = this.tearPuddles[i];
      puddle.remaining -= dt;
      puddle.tickCooldown = Math.max(0, puddle.tickCooldown - dt);

      const dist = Math.hypot(
        playerState.position.x - puddle.position.x,
        playerState.position.z - puddle.position.z,
      );
      if (dist <= puddle.radius && puddle.tickCooldown <= 0) {
        puddle.tickCooldown = 1.15;
        this.dealDamageToPlayer(5, '破防泪水池浸湿', { knockback: 0.5, source: 'hazard' });
      }

      if (puddle.remaining <= 0) {
        this.worldGroup.remove(puddle.mesh);
        puddle.mesh.geometry.dispose();
        this.tearPuddles.splice(i, 1);
      }
    }

    // 3. Expanding tsunami tear wave rings
    for (let i = this.waveRings.length - 1; i >= 0; i--) {
      const wave = this.waveRings[i];
      wave.currentRadius += wave.speed * dt;
      wave.mesh.scale.set(wave.currentRadius, wave.currentRadius, 1);

      if (!wave.hitPlayer) {
        const dist = Math.hypot(
          playerState.position.x - wave.origin.x,
          playerState.position.z - wave.origin.z,
        );
        if (Math.abs(dist - wave.currentRadius) <= 0.85) {
          wave.hitPlayer = true;
          this.dealDamageToPlayer(19, '破防泪海啸', {
            knockback: 8.5,
            direction: {
              x: playerState.position.x - wave.origin.x,
              y: 0,
              z: playerState.position.z - wave.origin.z,
            },
          });
        }
      }

      if (wave.currentRadius >= wave.maxRadius) {
        this.worldGroup.remove(wave.mesh);
        wave.mesh.geometry.dispose();
        (wave.mesh.material as THREE.Material).dispose();
        this.waveRings.splice(i, 1);
      }
    }
  }

  private spawnTearPuddle(pos: Vec3Like): void {
    if (this.tearPuddles.length >= 8) {
      const old = this.tearPuddles.shift();
      if (old) {
        this.worldGroup.remove(old.mesh);
        old.mesh.geometry.dispose();
      }
    }
    const radius = 1.9;
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 20), this.puddleMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, 0.03, pos.z);
    this.worldGroup.add(mesh);
    this.tearPuddles.push({
      id: `puddle_${++this.puddleCounter}`,
      position: { x: pos.x, y: 0, z: pos.z },
      radius,
      remaining: 8.5,
      mesh,
      tickCooldown: 0.35,
    });
  }

  private spawnTearWaveRing(startRadius: number, speed: number): void {
    const geo = new THREE.TorusGeometry(1.0, 0.22, 10, 40);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x4cc9ff,
      emissive: 0x1e9eff,
      emissiveIntensity: 0.9,
      transparent: true,
      opacity: 0.78,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(this.state.position.x, 0.65, this.state.position.z);
    mesh.scale.set(startRadius, startRadius, 1);
    this.worldGroup.add(mesh);

    this.waveRings.push({
      origin: { ...this.state.position },
      currentRadius: startRadius,
      maxRadius: 15.5,
      speed,
      hitPlayer: false,
      mesh,
    });
  }

  private buildFruitStandArenaDecor(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'banana_fruit_stand_decor';

    const crateMat = new THREE.MeshStandardMaterial({ color: 0x8a5b32, roughness: 0.88 });
    const crateGeo = new THREE.BoxGeometry(1.8, 1.3, 1.8);
    const crateSpots: Array<[number, number]> = [
      [-11.2, -5.5],
      [11.2, -5.5],
      [-10.5, 6.8],
      [10.8, 6.2],
      [0, -12.6],
    ];
    for (const [cx, cz] of crateSpots) {
      const crate = new THREE.Mesh(crateGeo, crateMat);
      crate.position.set(cx, 0.65, cz);
      crate.castShadow = true;
      crate.receiveShadow = true;
      group.add(crate);
    }

    // Bongo Cat drummer prop sitting proudly on the back-center crate (0, 1.3, -12.6)!
    const bongoGroup = new THREE.Group();
    bongoGroup.position.set(0, 1.3, -12.6);
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
    const drumMat = new THREE.MeshStandardMaterial({ color: 0xc97336, roughness: 0.7 });
    const drumTopMat = new THREE.MeshStandardMaterial({ color: 0xf7e4c0, roughness: 0.5 });

    const bongoBody = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 12), whiteMat);
    bongoBody.scale.set(1.15, 0.9, 0.95);
    bongoBody.position.set(0, 0.55, -0.2);

    const earGeo = new THREE.ConeGeometry(0.18, 0.32, 4);
    const earL = new THREE.Mesh(earGeo, whiteMat);
    earL.position.set(-0.35, 1.12, -0.2);
    const earR = new THREE.Mesh(earGeo, whiteMat);
    earR.position.set(0.35, 1.12, -0.2);

    const drumGeo = new THREE.CylinderGeometry(0.28, 0.22, 0.34, 12);
    const drumL = new THREE.Mesh(drumGeo, drumMat);
    drumL.position.set(-0.34, 0.17, 0.5);
    const drumR = new THREE.Mesh(drumGeo, drumMat);
    drumR.position.set(0.34, 0.17, 0.5);

    const headGeo = new THREE.CircleGeometry(0.26, 12);
    const headL = new THREE.Mesh(headGeo, drumTopMat);
    headL.rotation.x = -Math.PI / 2;
    headL.position.set(-0.34, 0.35, 0.5);
    const headR = new THREE.Mesh(headGeo, drumTopMat);
    headR.rotation.x = -Math.PI / 2;
    headR.position.set(0.34, 0.35, 0.5);

    const pawGeo = new THREE.SphereGeometry(0.16, 10, 8);
    this.bongoLeftPaw = new THREE.Mesh(pawGeo, whiteMat);
    this.bongoLeftPaw.position.set(-0.34, 0.44, 0.46);
    this.bongoRightPaw = new THREE.Mesh(pawGeo, whiteMat);
    this.bongoRightPaw.position.set(0.34, 0.44, 0.46);

    bongoGroup.add(
      bongoBody,
      earL,
      earR,
      drumL,
      drumR,
      headL,
      headR,
      this.bongoLeftPaw,
      this.bongoRightPaw,
    );
    group.add(bongoGroup);

    // Shallow reflective tear-water sheen on the floor
    const sheen = new THREE.Mesh(
      new THREE.CircleGeometry(14.0, 48),
      new THREE.MeshBasicMaterial({
        color: 0x3596d4,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    sheen.rotation.x = -Math.PI / 2;
    sheen.position.y = 0.015;
    group.add(sheen);

    return group;
  }

  private syncSilverMesh(): void {
    this.silverGroup.position.set(this.silverPos.x, this.silverPos.y, this.silverPos.z);
    if (this.silverSlippedTimer <= 0) {
      this.silverGroup.rotation.y = this.state.facingAngle;
    }
  }

  private removePeelMesh(peel: FloorBananaPeel): void {
    this.worldGroup.remove(peel.mesh);
    peel.mesh.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
      }
    });
  }

  private clearDynamicHazards(): void {
    for (const peel of this.bananaPeels) this.removePeelMesh(peel);
    this.bananaPeels.length = 0;

    for (const puddle of this.tearPuddles) {
      this.worldGroup.remove(puddle.mesh);
      puddle.mesh.geometry.dispose();
    }
    this.tearPuddles.length = 0;

    for (const ring of this.waveRings) {
      this.worldGroup.remove(ring.mesh);
      ring.mesh.geometry.dispose();
      (ring.mesh.material as THREE.Material).dispose();
    }
    this.waveRings.length = 0;
  }
}

import * as THREE from 'three';
import { buildProceduralCat, type ProceduralCatRig } from '@/core/ProceduralCatBuilder';
import type {
  ArenaConfig,
  AudioCue,
  AudioCueType,
  BossConfig,
  BossId,
  BossState,
  DamagePacket,
  IAudioEngine,
  IBossInstance,
  IBossRegistry,
  IEventBus,
  IGameContext,
  IPlayerController,
  IUIManager,
  IVfxManager,
  PlayerState,
  RootId,
  Vec3Like,
  VfxCue,
} from '@/types/game';

export const DEFAULT_ARENA: ArenaConfig = {
  id: 'yuanha_courtyard',
  name: '圆哈镇 · 演武荒院',
  subtitle: '王不见王 · 哈气结界',
  radius: 18,
  shape: 'circle',
  floorColor: 0x26201b,
  accentColor: 0xe8b85c,
  fogColor: 0x120e0b,
  fogDensity: 0.018,
  ambientColor: 0xffe4c4,
  skyColor: 0x120e0b,
  overheadCovers: [
    {
      id: 'courtyard_table',
      center: { x: -6.5, y: 0, z: -4.5 },
      radius: 2.3,
      ceilingHeight: 2.1,
      label: '老吴凉亭顶棚',
    },
    {
      id: 'cardboard_shelter',
      center: { x: 6.5, y: 0, z: 4.5 },
      radius: 2.1,
      ceilingHeight: 1.9,
      label: '快递纸箱遮挡',
    },
  ],
  truckLanes: [],
};

/**
 * Fallback PlayerController used until the dedicated Player module is plugged in.
 */
export class StubPlayerController implements IPlayerController {
  readonly mesh: THREE.Group;
  private readonly rig: ProceduralCatRig;
  private ctx: IGameContext | null = null;
  private walkPhase = 0;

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
    gumCharges: 3,
    maxGumCharges: 3,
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

  constructor() {
    this.rig = buildProceduralCat({
      furColor: 0xd98a3b,
      bellyColor: 0xf7ecd8,
      pawColor: 0xffffff,
      expression: 'angry',
      accessories: [],
    });
    this.mesh = this.rig.root;
  }

  init(ctx: IGameContext): void {
    this.ctx = ctx;
    this.resetForArena({ x: 0, y: 0, z: 6 });
  }

  resetForArena(spawnPos: Vec3Like = { x: 0, y: 0, z: 6 }): void {
    this.state.position = { ...spawnPos };
    this.state.velocity = { x: 0, y: 0, z: 0 };
    this.state.hp = this.state.maxHp;
    this.state.stamina = this.state.maxStamina;
    this.state.action = 'idle';
    this.state.actionTimer = 0;
    this.state.invincibleTimer = 0;
    this.state.isInBox = false;
    this.rig.setAccessoryVisible('cardboard_box', false);
    this.syncMesh();
  }

  update(dt: number, bossState: BossState | null): void {
    if (!this.ctx) return;
    const input = this.ctx.input.getSnapshot();
    const speed = 7.2;

    if (input.ultPressed) {
      this.state.isInBox = !this.state.isInBox;
      this.rig.setAccessoryVisible('cardboard_box', this.state.isInBox);
    }

    let vx = input.moveX * speed;
    let vz = input.moveZ * speed;

    if (bossState && bossState.alive && this.ctx.getPhase() === 'combat') {
      const adhesion = this.ctx.physics.computeCatAutoAdhesion(
        this.state.position,
        bossState.position,
        {
          isDashing: input.dodgePressed,
          isAttacking: input.lightAttackPressed || input.heavyAttackPressed,
        },
      );
      this.state.adhesionStrength = adhesion.adhesionStrength;
      vx += adhesion.totalForce.x * 0.45;
      vz += adhesion.totalForce.z * 0.45;
    } else {
      this.state.adhesionStrength = 0;
    }

    const truckPull = this.ctx.physics.computeTruckMagnetism(
      this.state.position,
      this.ctx.getActiveTrucks(),
    );
    this.state.truckPullStrength = truckPull.strength;
    vx += truckPull.pullVector.x;
    vz += truckPull.pullVector.z;

    this.state.velocity = { x: vx, y: 0, z: vz };
    this.state.position.x += vx * dt;
    this.state.position.z += vz * dt;
    this.state.position = this.ctx.physics.clampToArena(
      this.state.position,
      this.state.radius,
      this.ctx.getActiveArena(),
    );

    const cover = this.ctx.physics.isUnderOverheadCover(
      this.state.position,
      this.ctx.getActiveArena().overheadCovers,
      this.state.isInBox,
    );
    this.state.isUnderCover = cover.underCover;

    if (bossState && this.ctx.getPhase() === 'combat') {
      this.state.facingAngle = Math.atan2(
        bossState.position.x - this.state.position.x,
        bossState.position.z - this.state.position.z,
      );
    } else if (Math.hypot(vx, vz) > 0.25) {
      this.state.facingAngle = Math.atan2(vx, vz);
    }

    const moveMag = Math.min(1, Math.hypot(vx, vz) / speed);
    this.walkPhase += dt * (4 + moveMag * 10);
    this.rig.applyPose({
      walkCycle: this.walkPhase,
      walkAmount: moveMag,
      airplaneEars: this.state.adhesionStrength * 0.85,
      tailWagPhase: this.walkPhase * 0.6,
    });
    this.syncMesh();
  }

  applyDamage(packet: DamagePacket): boolean {
    if (!packet.ignoreInvincibility && (this.state.invincibleTimer > 0 || this.state.isInBox)) {
      return false;
    }
    this.state.hp = Math.max(0, this.state.hp - packet.amount);
    if (this.state.hp <= 0) {
      this.state.action = 'dead';
    }
    return true;
  }

  getState(): PlayerState {
    return {
      ...this.state,
      position: { ...this.state.position },
      velocity: { ...this.state.velocity },
      collectedRoots: this.ctx ? [...this.ctx.getCollectedRoots()] : [...this.state.collectedRoots],
    };
  }

  dispose(): void {
    this.rig.dispose();
  }

  private syncMesh(): void {
    this.mesh.position.set(this.state.position.x, this.state.position.y, this.state.position.z);
    this.mesh.rotation.y = this.state.facingAngle;
  }
}

class StubBossInstance implements IBossInstance {
  readonly config: BossConfig;
  readonly mesh: THREE.Group;
  private readonly rig: ProceduralCatRig;
  private elapsed = 0;
  private state: BossState;

  constructor(config: BossConfig) {
    this.config = config;
    this.rig = buildProceduralCat({
      furColor: config.primaryColor,
      expression: 'maodie',
      roundHead: true,
      scale: 1.35,
      accessories: ['halo'],
    });
    this.mesh = this.rig.root;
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
      scale: 1.35,
      currentAttack: 'idle',
      attackTimer: 0,
      isEnraged: false,
      isInvincible: false,
      isUnderCover: false,
      stagger: 0,
      maxStagger: 100,
      activeEffects: [],
      alive: true,
    };
  }

  init(_ctx: IGameContext): void {
    this.reset();
  }

  reset(): void {
    this.elapsed = 0;
    this.state.hp = this.config.maxHp;
    this.state.phase = 1;
    this.state.position = { x: 0, y: 0, z: -6 };
    this.state.alive = true;
    this.mesh.position.set(0, 0, -6);
  }

  update(dt: number, playerState: PlayerState): void {
    this.elapsed += dt;
    const dx = playerState.position.x - this.state.position.x;
    const dz = playerState.position.z - this.state.position.z;
    this.state.facingAngle = Math.atan2(dx, dz);

    // Subtle circling standoff ("王不见王")
    const orbitX = Math.cos(this.elapsed * 0.7) * 5.5;
    const orbitZ = -4 + Math.sin(this.elapsed * 0.7) * 3.0;
    this.state.position.x += (orbitX - this.state.position.x) * Math.min(1, dt * 1.5);
    this.state.position.z += (orbitZ - this.state.position.z) * Math.min(1, dt * 1.5);

    this.rig.applyPose({
      walkCycle: this.elapsed * 6,
      walkAmount: 0.45,
      airplaneEars: 0.75,
      spinosaurusArch: 0.25 + Math.sin(this.elapsed * 2) * 0.15,
      tailWagPhase: this.elapsed * 4,
      tailPuff: 0.6,
    });

    this.mesh.position.set(this.state.position.x, this.state.position.y, this.state.position.z);
    this.mesh.rotation.y = this.state.facingAngle;
  }

  applyDamage(packet: DamagePacket): boolean {
    if (this.state.isInvincible && !packet.ignoreInvincibility) return false;
    this.state.hp = Math.max(0, this.state.hp - packet.amount);
    if (this.state.hp <= this.state.maxHp * this.config.phase2Threshold) {
      this.state.phase = 2;
      this.state.isEnraged = true;
    }
    if (this.state.hp <= 0) {
      this.state.alive = false;
    }
    return true;
  }

  getState(): BossState {
    return {
      ...this.state,
      position: { ...this.state.position },
      velocity: { ...this.state.velocity },
    };
  }

  dispose(): void {
    this.rig.dispose();
  }
}

const STUB_BOSS_CONFIGS: BossConfig[] = [
  {
    id: 'happy_cat',
    name: '无极乐·Happy巨化咪',
    title: '第一回 欢乐猫爬架',
    subtitle: '直立跳跃，越跳越大',
    rootReward: 'eye_happy' as RootId,
    maxHp: 600,
    phase2Threshold: 0.5,
    baseSpeed: 5.5,
    radius: 1.1,
    arena: DEFAULT_ARENA,
    introLines: ['Happy Happy Happy——！'],
    danmakuPool: ['Happy猫站起来了！', '别跳了再跳屏幕装不下了！'],
    lore: '因吞噬眼看哈之根而陷入永恒跳跃巨化的传奇哈基米。',
    memeTags: ['Happy猫', '直立巨化'],
    primaryColor: 0xc2b8aa,
    accentColor: 0xffd75e,
  },
  {
    id: 'fresh_bro',
    name: '挑食判官·新鲜哥',
    title: '第二回 深夜自助猫粮摊',
    subtitle: '只吃新鲜粮，听泉嫌弃凝视',
    rootReward: 'nose_fresh' as RootId,
    maxHp: 640,
    phase2Threshold: 0.5,
    baseSpeed: 5.6,
    radius: 1.05,
    arena: DEFAULT_ARENA,
    introLines: ['这猫粮放了三分钟了，我不吃！'],
    danmakuPool: ['新鲜哥开始挑食了！', '埋屎风暴预警！'],
    lore: '执掌鼻嗅鲜之根的极品挑食判官。',
    memeTags: ['新鲜哥', '埋屎代码', '虚空索敌'],
    primaryColor: 0xe39b48,
    accentColor: 0x76e89b,
  },
  {
    id: 'lao_wu',
    name: '棘背道祖·老吴',
    title: '第三回 老吴家浴室客厅',
    subtitle: '幽闭无敌，嚼口香糖回血，棘背龙形态',
    rootReward: 'ear_laowu' as RootId,
    maxHp: 780,
    phase2Threshold: 0.5,
    baseSpeed: 5.8,
    radius: 1.15,
    arena: DEFAULT_ARENA,
    introLines: ['老吴——！头顶有盖，老子无敌！'],
    danmakuPool: ['棘背龙形态启动！', '快打断它嚼口香糖！', '救命啊老吴它要给我洗澡！'],
    lore: '悟透哈气第一公式与老吴撼地掌的耳听吴守根宗师。',
    memeTags: ['老吴', '棘背龙', '幽闭牛逼症', '嚼口香糖'],
    primaryColor: 0xd07d34,
    accentColor: 0xff6b35,
  },
  {
    id: 'banana_silver',
    name: '破防泪海·香蕉哭泣魔 & 邪恶银渐层',
    title: '第四回 深夜水果摊',
    subtitle: '委屈泪海，香蕉皮滑倒反转',
    rootReward: 'tongue_banana' as RootId,
    maxHp: 680,
    phase2Threshold: 0.5,
    baseSpeed: 5.2,
    radius: 1.05,
    arena: DEFAULT_ARENA,
    introLines: ['呜呜呜呜呜——！（背后银渐层：桀桀桀）'],
    danmakuPool: ['打工人破防现场', '引邪恶银渐层踩香蕉皮！'],
    lore: '执掌舌尝蕉之根的悲伤水果哈基米与幕后黑手邪恶银渐层。',
    memeTags: ['香蕉猫', '哭泣猫', '邪恶银渐层'],
    primaryColor: 0xf4d33c,
    accentColor: 0x5cc8ff,
  },
  {
    id: 'oiia_cat',
    name: '超频陀螺·OIIA旋转猫',
    title: '第五回 赛博迪厅',
    subtitle: 'U-I-I-A 光速自转 · 听声辨位',
    rootReward: 'body_oiia' as RootId,
    maxHp: 720,
    phase2Threshold: 0.5,
    baseSpeed: 6.4,
    radius: 1.0,
    arena: DEFAULT_ARENA,
    introLines: ['O-I-I-A-O-I-I-A!!'],
    danmakuPool: ['转速突破音障了！', '引它去撞霓虹音响柱！'],
    lore: '掌握身本旋之根的赛博盲猫旋转奇点。',
    memeTags: ['OIIA', '旋转猫'],
    primaryColor: 0x8d8882,
    accentColor: 0x7ef7ff,
  },
  {
    id: 'maodie_truck',
    name: '圆头耄耋残影 × 百吨王大运重卡',
    title: '第六回 白手套院子 × 绝命国道',
    subtitle: '自动吸附大卡车 · 天命终局',
    rootReward: 'mind_truck' as RootId,
    maxHp: 960,
    phase2Threshold: 0.5,
    baseSpeed: 6.6,
    radius: 1.25,
    arena: DEFAULT_ARENA,
    introLines: ['按理来说你无权哈我——但我以为是减速带！'],
    danmakuPool: ['百吨王来了快跑！', '跟我的全险半挂说去吧！', '快放香蕉皮让百吨王打滑！'],
    lore: '白手套院子博古架上的圆头耄耋残影与百吨王大运重卡的终极之劫。',
    memeTags: ['圆头耄耋', '大运重卡', '自动吸附大卡车'],
    primaryColor: 0xc2986b,
    accentColor: 0xff3b30,
  },
];

export class StubBossRegistry implements IBossRegistry {
  listConfigs(): BossConfig[] {
    return STUB_BOSS_CONFIGS;
  }

  getConfig(id: BossId): BossConfig | undefined {
    return STUB_BOSS_CONFIGS.find((c) => c.id === id);
  }

  createBoss(id: BossId, ctx: IGameContext): IBossInstance {
    const cfg = this.getConfig(id) ?? STUB_BOSS_CONFIGS[0];
    const boss = new StubBossInstance(cfg);
    boss.init(ctx);
    return boss;
  }
}

export class StubAudioEngine implements IAudioEngine {
  private muted = false;
  init(_events: IEventBus): void {}
  unlock(): void {}
  play(_cue: AudioCue): void {}
  stop(_type?: AudioCueType, _allBgm?: boolean): void {}
  setMuted(muted: boolean): void {
    this.muted = muted;
  }
  isMuted(): boolean {
    return this.muted;
  }
  dispose(): void {}
}

export class StubVfxManager implements IVfxManager {
  init(_scene: THREE.Scene, _events: IEventBus): void {}
  spawn(_cue: VfxCue): void {}
  update(_dt: number): void {}
  clear(): void {}
  dispose(): void {}
}

export class StubUIManager implements IUIManager {
  private root: HTMLElement | null = null;
  private ctx: IGameContext | null = null;
  private badgeEl: HTMLDivElement | null = null;

  init(root: HTMLElement, _danmakuLayer: HTMLElement, ctx: IGameContext): void {
    this.root = root;
    this.ctx = ctx;

    const badge = document.createElement('div');
    badge.className = 'ink-frame';
    badge.style.cssText =
      'position:absolute;top:18px;left:18px;padding:12px 16px;border-radius:8px;max-width:340px;font-size:13px;line-height:1.5;';
    badge.innerHTML =
      '<div class="meme-title-serif" style="color:var(--color-gold);font-size:16px;font-weight:700;">哈神话·老悟</div>' +
      '<div style="color:var(--color-muted);margin-top:4px;">Core Architecture Ready · Press Enter or click to test combat lock-on.</div>';

    const btn = document.createElement('button');
    btn.textContent = '进入演武试炼 (Combat Lock-On)';
    btn.dataset.interactive = 'true';
    btn.style.cssText =
      'margin-top:10px;padding:6px 12px;border-radius:6px;border:1px solid var(--color-gold);background:rgba(232,184,92,0.16);color:var(--color-parchment);cursor:pointer;font-family:inherit;';
    btn.addEventListener('click', () => {
      this.ctx?.setPhase('combat', 'lao_wu');
    });
    badge.appendChild(btn);

    this.root.appendChild(badge);
    this.badgeEl = badge;
  }

  update(_dt: number): void {}

  dispose(): void {
    if (this.badgeEl && this.badgeEl.parentElement) {
      this.badgeEl.parentElement.removeChild(this.badgeEl);
    }
    this.badgeEl = null;
  }
}

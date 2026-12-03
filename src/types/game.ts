import type * as THREE from 'three';

/** High-level game state machine phases */
export type GamePhase =
  | 'title'
  | 'intro'
  | 'hub'
  | 'boss_intro'
  | 'combat'
  | 'victory'
  | 'defeat'
  | 'ending';

/** The Six Roots (六根) scattered across the six realms after 圆头耄耋 fell to the Great Truck */
export type RootId =
  | 'eye_happy'     // 眼看哈 · Happy巨化根 (Boss 1: happy_cat)
  | 'nose_fresh'    // 鼻嗅鲜 · 新鲜挑食根 (Boss 2: fresh_bro)
  | 'ear_laowu'     // 耳听吴 · 棘背老吴根 (Boss 3: lao_wu)
  | 'tongue_banana' // 舌尝蕉 · 泪海香蕉根 (Boss 4: banana_silver)
  | 'body_oiia'     // 身本旋 · 陀螺旋转根 (Boss 5: oiia_cat)
  | 'mind_truck';   // 意吸运 · 百吨大运真意根 (Boss 6: maodie_truck)

/** The Six Bosses guarding the Six Roots */
export type BossId =
  | 'happy_cat'     // 无极乐 · Happy巨化咪
  | 'fresh_bro'     // 挑食判官 · 新鲜哥
  | 'lao_wu'        // 棘背道祖 · 老吴
  | 'banana_silver' // 破防泪海 · 香蕉哭泣魔 & 邪恶银渐层
  | 'oiia_cat'      // 超频陀螺 · OIIA旋转猫
  | 'maodie_truck'; // 哈气祖师 · 圆头耄耋残影 × 百吨王大运重卡

/** Signature meme status effects ("幽默哈基米屎山代码" traits) */
export type MemeStatusEffect =
  | 'auto_adhesion'       // 自动吸附（两只猫之间）
  | 'wang_bu_jian_wang'   // 王不见王（强制锁视角斜角对峙）
  | 'claustro_invincible' // 幽闭牛逼症（头顶遮挡物触发无敌哈气）
  | 'chewing_gum'         // 嚼口香糖回血
  | 'truck_magnet'        // 自动吸附大卡车（百吨王磁力牵引）
  | 'airplane_ears'       // 飞机耳
  | 'spinosaurus_arch'    // 棘背龙弓背
  | 'happy_giant'         // Happy直立跳跃巨化
  | 'oiia_spin'           // OIIA高速旋转
  | 'liquid_dodge'        // 液体猫滑步
  | 'parkour_3am'         // 凌晨三点跑酷（完美闪避增幅）
  | 'fresh_rage'          // 新鲜哥挑食暴怒
  | 'disgust_stun'        // 听泉嫌弃凝视硬直
  | 'banana_slip'         // 香蕉皮滑倒破防
  | 'haqi_overdrive'      // 哈气过载
  | 'void_lockon';        // 虚空索敌

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface StatusEffectInstance {
  effect: MemeStatusEffect;
  duration: number;
  remaining: number;
  intensity: number;
  stacks?: number;
  label?: string;
}

export interface RootConfig {
  id: RootId;
  name: string;
  senseTitle: string;
  bossId: BossId;
  description: string;
  passiveSummary: string;
  color: string;
}

export type PlayerActionState =
  | 'idle'
  | 'move'
  | 'light_attack'
  | 'heavy_attack'
  | 'dodge'
  | 'haqi_wave'
  | 'chew_gum'
  | 'box_ult'
  | 'hitstun'
  | 'dead';

export interface PlayerState {
  position: Vec3Like;
  velocity: Vec3Like;
  facingAngle: number;
  radius: number;
  hp: number;
  maxHp: number;
  haqi: number;
  maxHaqi: number;
  stamina: number;
  maxStamina: number;
  gumCharges: number;
  maxGumCharges: number;
  action: PlayerActionState;
  actionTimer: number;
  comboStep: number;
  invincibleTimer: number;
  isUnderCover: boolean;
  isInBox: boolean;
  boxCooldown: number;
  haqiCooldown: number;
  scale: number;
  poise: number;
  maxPoise: number;
  activeEffects: StatusEffectInstance[];
  collectedRoots: RootId[];
  /** Current cat-to-cat auto-adhesion intensity (0..1) */
  adhesionStrength: number;
  /** Current big-truck magnetic pull intensity (0..1) */
  truckPullStrength: number;
}

export interface OverheadCoverZone {
  id: string;
  center: Vec3Like;
  radius: number;
  ceilingHeight: number;
  label?: string;
}

export interface TruckLaneConfig {
  id: string;
  start: Vec3Like;
  end: Vec3Like;
  speed: number;
  width: number;
  magnetRadius: number;
  magnetStrength: number;
  intervalSeconds: number;
}

export interface TruckHazardState {
  id: string;
  position: Vec3Like;
  velocity: Vec3Like;
  direction: Vec3Like;
  radius: number;
  length: number;
  width: number;
  magnetRadius: number;
  magnetStrength: number;
  damage: number;
  active: boolean;
  label?: string;
}

export interface ArenaConfig {
  id: string;
  name: string;
  subtitle?: string;
  radius: number;
  shape: 'circle' | 'rect';
  halfWidth?: number;
  halfDepth?: number;
  floorColor: number;
  accentColor: number;
  fogColor: number;
  fogDensity: number;
  ambientColor: number;
  skyColor: number;
  overheadCovers: OverheadCoverZone[];
  truckLanes: TruckLaneConfig[];
  themeProps?: string[];
}

export interface BossConfig {
  id: BossId;
  name: string;
  title: string;
  subtitle: string;
  rootReward: RootId;
  maxHp: number;
  phase2Threshold: number;
  baseSpeed: number;
  radius: number;
  arena: ArenaConfig;
  introLines: string[];
  danmakuPool: string[];
  lore: string;
  memeTags: string[];
  primaryColor: number;
  accentColor: number;
}

export interface BossState {
  id: BossId;
  name: string;
  title: string;
  hp: number;
  maxHp: number;
  phase: 1 | 2;
  position: Vec3Like;
  velocity: Vec3Like;
  facingAngle: number;
  radius: number;
  scale: number;
  currentAttack: string;
  attackTimer: number;
  isEnraged: boolean;
  isInvincible: boolean;
  isUnderCover: boolean;
  stagger: number;
  maxStagger: number;
  activeEffects: StatusEffectInstance[];
  alive: boolean;
}

export interface DamagePacket {
  source: 'player' | 'boss' | 'truck' | 'hazard';
  target: 'player' | 'boss';
  amount: number;
  knockback: number;
  direction: Vec3Like;
  attackName: string;
  isHeavy?: boolean;
  hitstopSeconds?: number;
  ignoreInvincibility?: boolean;
}

export type CombatEventKind =
  | 'hit'
  | 'dodge'
  | 'perfect_dodge'
  | 'claustro_block'
  | 'heal_gum'
  | 'haqi_burst'
  | 'adhesion_engage'
  | 'wang_faceoff'
  | 'truck_warning'
  | 'truck_magnet_pull'
  | 'truck_hit'
  | 'boss_phase_change'
  | 'boss_stagger'
  | 'boss_defeated'
  | 'player_defeated';

export interface CombatEvent {
  kind: CombatEventKind;
  timestamp: number;
  position?: Vec3Like;
  amount?: number;
  label?: string;
  source?: 'player' | 'boss' | 'truck' | 'system';
  target?: 'player' | 'boss';
  meta?: Record<string, unknown>;
}

export interface DanmakuItem {
  id?: string;
  text: string;
  color?: string;
  size?: 'sm' | 'md' | 'lg';
  speed?: number;
  lane?: number;
  emphasis?: boolean;
}

export type AudioCueType =
  | 'haqi_hiss'
  | 'laowu_howl'
  | 'laowu_slam'
  | 'air_paw'
  | 'chew_gum'
  | 'box_deploy'
  | 'truck_horn'
  | 'truck_impact'
  | 'happy_jump'
  | 'oiia_spin'
  | 'banana_cry'
  | 'banana_slip'
  | 'pop_cat'
  | 'mambo'
  | 'wang_lock'
  | 'adhesion_snap'
  | 'hit_light'
  | 'hit_heavy'
  | 'dodge_whoosh'
  | 'claustro_ding'
  | 'boss_intro_gong'
  | 'boss_phase2'
  | 'root_unlock'
  | 'victory_gong'
  | 'defeat_bell'
  | 'ui_click'
  | 'bgm_title'
  | 'bgm_hub'
  | 'bgm_combat'
  | 'bgm_boss_final';

export interface AudioCue {
  type: AudioCueType;
  volume?: number;
  pitch?: number;
  loop?: boolean;
  position?: Vec3Like;
}

export type VfxCueType =
  | 'slash_arc'
  | 'ground_slam'
  | 'haqi_wave'
  | 'gum_bubble'
  | 'box_aura'
  | 'adhesion_tether'
  | 'truck_magnet_lines'
  | 'hit_spark'
  | 'heavy_shockwave'
  | 'happy_ring'
  | 'oiia_vortex'
  | 'banana_tears'
  | 'spinosaurus_flare'
  | 'floating_text'
  | 'dust_puff';

export interface VfxCue {
  type: VfxCueType;
  position: Vec3Like;
  direction?: Vec3Like;
  targetPosition?: Vec3Like;
  color?: number;
  scale?: number;
  duration?: number;
  text?: string;
}

export interface CameraShakeCue {
  intensity: number;
  duration: number;
  frequency?: number;
}

export interface InputSnapshot {
  moveX: number;
  moveZ: number;
  dodgePressed: boolean;
  lightAttackPressed: boolean;
  heavyAttackPressed: boolean;
  haqiPressed: boolean;
  gumPressed: boolean;
  ultPressed: boolean;
  finisherPressed: boolean;
  menuPressed: boolean;
  confirmPressed: boolean;
  lightAttackHeld: boolean;
  heavyAttackHeld: boolean;
}

/** Strongly-typed event map for EventBus */
export interface GameEventMap {
  'phase:change': { from: GamePhase; to: GamePhase; bossId?: BossId };
  'combat:event': CombatEvent;
  'combat:damage': DamagePacket;
  'player:state': PlayerState;
  'boss:state': BossState;
  'boss:select': { bossId: BossId };
  'root:collected': { rootId: RootId; bossId: BossId; totalCollected: number };
  'status:applied': { target: 'player' | 'boss'; effect: StatusEffectInstance };
  'danmaku:push': DanmakuItem;
  'audio:play': AudioCue;
  'audio:stop': { type?: AudioCueType; allBgm?: boolean };
  'vfx:spawn': VfxCue;
  'camera:shake': CameraShakeCue;
  'camera:hitzoom': { amount: number; duration: number };
  'camera:truck_whip': { truckPosition: Vec3Like; duration?: number };
  'ui:pause': { paused: boolean };
  'ui:toast': { title: string; subtitle?: string; duration?: number };
  'game:restart_boss': { bossId?: BossId };
  'game:return_hub': Record<string, never>;
  'game:start_story': Record<string, never>;
}

/** Shared context passed into pluggable subsystems */
export interface IGameContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  events: IEventBus;
  input: IInputManager;
  physics: ICombatPhysics;
  cameraController: ICameraController;
  getPhase(): GamePhase;
  setPhase(next: GamePhase, bossId?: BossId): void;
  getActiveTrucks(): TruckHazardState[];
  setActiveTrucks(trucks: TruckHazardState[]): void;
  getActiveArena(): ArenaConfig;
  getPlayerState(): PlayerState;
  getBossState(): BossState | null;
  getCollectedRoots(): RootId[];
  grantRoot(rootId: RootId, bossId: BossId): void;
  triggerHitstop(seconds: number): void;
}

export interface IEventBus {
  on<K extends keyof GameEventMap>(
    event: K,
    handler: (payload: GameEventMap[K]) => void,
  ): () => void;
  once<K extends keyof GameEventMap>(
    event: K,
    handler: (payload: GameEventMap[K]) => void,
  ): () => void;
  off<K extends keyof GameEventMap>(
    event: K,
    handler: (payload: GameEventMap[K]) => void,
  ): void;
  emit<K extends keyof GameEventMap>(event: K, payload: GameEventMap[K]): void;
  clear(): void;
}

export interface IInputManager {
  attach(target?: HTMLElement): void;
  detach(): void;
  getSnapshot(): InputSnapshot;
  endFrame(): void;
  setVirtualAxis(x: number, z: number): void;
  triggerVirtualAction(
    action: 'dodge' | 'light' | 'heavy' | 'haqi' | 'gum' | 'ult' | 'finisher' | 'menu' | 'confirm',
  ): void;
  setEnabled(enabled: boolean): void;
}

export interface AdhesionStepResult {
  pullVector: Vec3Like;
  orbitVector: Vec3Like;
  totalForce: Vec3Like;
  adhesionStrength: number;
  wangBuJianWangActive: boolean;
  distance: number;
}

export interface TruckMagnetResult {
  pullVector: Vec3Like;
  strength: number;
  closestTruck: TruckHazardState | null;
  distance: number;
}

export interface ICombatPhysics {
  readonly hitstopRemaining: number;
  triggerHitstop(seconds: number): void;
  stepHitstop(dt: number): number;
  clampToArena(position: Vec3Like, radius: number, arena: ArenaConfig): Vec3Like;
  resolveCircleCollision(
    posA: Vec3Like,
    radiusA: number,
    posB: Vec3Like,
    radiusB: number,
  ): { collided: boolean; overlap: number; normal: Vec3Like };
  computeCatAutoAdhesion(
    playerPos: Vec3Like,
    bossPos: Vec3Like,
    options?: {
      isDashing?: boolean;
      isAttacking?: boolean;
      orbitDirection?: 1 | -1;
      engagementRange?: number;
      minDistance?: number;
    },
  ): AdhesionStepResult;
  computeTruckMagnetism(
    entityPos: Vec3Like,
    trucks: readonly TruckHazardState[],
  ): TruckMagnetResult;
  isUnderOverheadCover(
    position: Vec3Like,
    covers: readonly OverheadCoverZone[],
    isInCardboardBox?: boolean,
  ): { underCover: boolean; coverZone: OverheadCoverZone | null };
}

export interface ICameraController {
  readonly isLockedOn: boolean;
  readonly currentRollRad: number;
  readonly currentRollDeg: number;
  setCombatLock(locked: boolean): void;
  triggerShake(intensity: number, duration: number, frequency?: number): void;
  triggerHitZoom(amount: number, duration: number): void;
  triggerTruckWhipPan(truckPos: Vec3Like, duration?: number): void;
  startBossIntro(bossPos: Vec3Like, duration?: number): void;
  update(
    dt: number,
    phase: GamePhase,
    playerPos: Vec3Like,
    bossPos: Vec3Like | null,
    context?: {
      adhesionStrength?: number;
      wangBuJianWangActive?: boolean;
      truckPullStrength?: number;
      bossScale?: number;
      playerFacingAngle?: number;
    },
  ): void;
}

/** Pluggable Player controller contract (implemented by Player worker) */
export interface IPlayerController {
  readonly mesh: THREE.Group;
  init(ctx: IGameContext): void;
  resetForArena(spawnPos?: Vec3Like): void;
  update(dt: number, bossState: BossState | null): void;
  applyDamage(packet: DamagePacket): boolean;
  getState(): PlayerState;
  dispose(): void;
}

/** Pluggable Boss instance contract (implemented by Bosses worker) */
export interface IBossInstance {
  readonly config: BossConfig;
  readonly mesh: THREE.Group;
  init(ctx: IGameContext): void;
  reset(): void;
  update(dt: number, playerState: PlayerState): void;
  applyDamage(packet: DamagePacket): boolean;
  getState(): BossState;
  getActiveTrucks?(): TruckHazardState[];
  dispose(): void;
}

/** Pluggable Boss registry contract (implemented by Bosses worker) */
export interface IBossRegistry {
  listConfigs(): BossConfig[];
  getConfig(id: BossId): BossConfig | undefined;
  createBoss(id: BossId, ctx: IGameContext): IBossInstance;
}

/** Pluggable Audio engine contract (implemented by Audio/VFX worker) */
export interface IAudioEngine {
  init(events: IEventBus): void;
  unlock(): void;
  play(cue: AudioCue): void;
  stop(type?: AudioCueType, allBgm?: boolean): void;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  dispose(): void;
}

/** Pluggable VFX manager contract (implemented by Audio/VFX worker) */
export interface IVfxManager {
  init(scene: THREE.Scene, events: IEventBus): void;
  spawn(cue: VfxCue): void;
  update(dt: number): void;
  clear(): void;
  dispose(): void;
}

/** Pluggable UI manager contract (implemented by UI worker) */
export interface IUIManager {
  init(root: HTMLElement, danmakuLayer: HTMLElement, ctx: IGameContext): void;
  update(dt: number): void;
  dispose(): void;
}

export interface GameAppModules {
  player?: IPlayerController;
  bossRegistry?: IBossRegistry;
  audio?: IAudioEngine;
  vfx?: IVfxManager;
  ui?: IUIManager;
}

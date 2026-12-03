import * as THREE from 'three';
import { CameraController } from '@/core/CameraController';
import { CombatPhysics } from '@/core/CombatPhysics';
import {
  DEFAULT_ARENA,
  StubAudioEngine,
  StubBossRegistry,
  StubPlayerController,
  StubUIManager,
  StubVfxManager,
} from '@/core/DefaultStubs';
import { EventBus } from '@/core/EventBus';
import { InputManager } from '@/core/InputManager';
import type {
  ArenaConfig,
  BossId,
  BossState,
  GameAppModules,
  GamePhase,
  IAudioEngine,
  IBossInstance,
  IBossRegistry,
  IGameContext,
  IPlayerController,
  IUIManager,
  IVfxManager,
  OverheadCoverZone,
  PlayerState,
  RootId,
  TruckHazardState,
} from '@/types/game';

export interface GameAppOptions {
  /** Optional renderer override (e.g., lightweight stub for headless Node tests) */
  renderer?: THREE.WebGLRenderer;
}

interface BossWithDynamicShelters extends IBossInstance {
  getShelters(): ReadonlyArray<{ id: string; zone: OverheadCoverZone; intact: boolean }>;
}

function hasDynamicShelters(boss: IBossInstance | null): boss is BossWithDynamicShelters {
  return Boolean(boss && typeof (boss as Partial<BossWithDynamicShelters>).getShelters === 'function');
}

const ALL_SIX_ROOTS: readonly RootId[] = [
  'eye_happy',
  'nose_fresh',
  'ear_laowu',
  'tongue_banana',
  'body_oiia',
  'mind_truck',
] as const;

/**
 * Main 《哈神话·老悟》 (HumorHachimi) 3D Application orchestrator.
 * Owns Three.js renderer, scene, lighting, arena geometry, resize handler,
 * clamped-dt game loop, phase state machine, and clean dependency-injection
 * hooks for Player, Bosses, Audio, VFX, and UI modules.
 */
export class GameApp implements IGameContext {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly events: EventBus;
  readonly input: InputManager;
  readonly physics: CombatPhysics;
  readonly cameraController: CameraController;
  readonly audio: IAudioEngine;

  private readonly container: HTMLElement;
  private readonly uiRoot: HTMLElement;
  private readonly danmakuLayer: HTMLElement;

  private readonly player: IPlayerController;
  private readonly bossRegistry: IBossRegistry;
  private readonly vfx: IVfxManager;
  private readonly ui: IUIManager;

  private activeBoss: IBossInstance | null = null;
  private activeBossId: BossId = 'happy_cat';
  private activeArena: ArenaConfig = DEFAULT_ARENA;
  private activeTrucks: TruckHazardState[] = [];
  private readonly collectedRoots = new Set<RootId>();

  private arenaGroup: THREE.Group | null = null;
  private phase: GamePhase = 'title';
  private paused = false;
  private running = false;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private bossIntroTimer = 0;

  private readonly unsubscribers: Array<() => void> = [];

  constructor(
    container: HTMLElement,
    uiRoot: HTMLElement,
    danmakuLayer: HTMLElement,
    modules: GameAppModules = {},
    options: GameAppOptions = {},
  ) {
    this.container = container;
    this.uiRoot = uiRoot;
    this.danmakuLayer = danmakuLayer;

    this.events = new EventBus();
    this.input = new InputManager();
    this.physics = new CombatPhysics();

    // Scene & Renderer
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(DEFAULT_ARENA.skyColor);
    this.scene.fog = new THREE.FogExp2(DEFAULT_ARENA.fogColor, DEFAULT_ARENA.fogDensity);

    const winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const winH = typeof window !== 'undefined' ? window.innerHeight : 720;
    const width = Math.max(1, container.clientWidth || winW);
    const height = Math.max(1, container.clientHeight || winH);

    this.camera = new THREE.PerspectiveCamera(54, width / height, 0.1, 220);
    this.camera.position.set(0, 6, 13);
    this.cameraController = new CameraController(this.camera);

    if (options.renderer) {
      this.renderer = options.renderer;
    } else {
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(width, height);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.12;
      if (this.renderer.domElement && typeof this.container.appendChild === 'function') {
        this.container.appendChild(this.renderer.domElement);
      }
    }

    // Plugged or default subsystems
    this.player = modules.player ?? new StubPlayerController();
    this.bossRegistry = modules.bossRegistry ?? new StubBossRegistry();
    this.audio = modules.audio ?? new StubAudioEngine();
    this.vfx = modules.vfx ?? new StubVfxManager();
    this.ui = modules.ui ?? new StubUIManager();

    this.setupLighting();
    this.buildArenaVisuals(this.activeArena, true);
    this.wireCoreEvents();

    // Initialize subsystems
    this.input.attach(this.container);
    this.audio.init(this.events);
    this.vfx.init(this.scene, this.events);
    this.player.init(this);
    this.scene.add(this.player.mesh);
    this.ui.init(this.uiRoot, this.danmakuLayer, this);

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.handleResize);
      window.addEventListener('pointerdown', this.handleAudioUnlock, { once: true });
      window.addEventListener('keydown', this.handleAudioUnlock, { once: true });
    }
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTimestamp = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  getPhase(): GamePhase {
    return this.phase;
  }

  setPhase(next: GamePhase, bossId?: BossId): void {
    const prev = this.phase;
    if (bossId) {
      this.activeBossId = bossId;
    }
    this.phase = next;
    this.paused = false;
    this.physics.resetHitstop();

    // Stop previous BGM before non-looping dramatic stings / cutscenes
    if (
      next === 'intro' ||
      next === 'boss_intro' ||
      next === 'victory' ||
      next === 'defeat' ||
      next === 'ending'
    ) {
      this.events.emit('audio:stop', { allBgm: true });
    }

    if (next === 'boss_intro' || next === 'combat') {
      const targetBossId = bossId ?? this.activeBossId;
      const shouldSpawn =
        !this.activeBoss ||
        this.activeBoss.config.id !== targetBossId ||
        prev !== 'boss_intro';
      if (shouldSpawn) {
        this.spawnBoss(targetBossId);
      }
      if (next === 'boss_intro') {
        this.bossIntroTimer = 3.0;
        const bossPos = this.activeBoss?.getState().position ?? { x: 0, y: 0, z: -6 };
        this.cameraController.startBossIntro(bossPos, this.bossIntroTimer);
      } else {
        this.cameraController.setCombatLock(true);
      }
    } else if (next === 'hub' || next === 'title' || next === 'intro' || next === 'ending') {
      this.clearActiveBoss();
      this.activeTrucks = [];
      this.vfx.clear();
      this.buildArenaVisuals(DEFAULT_ARENA, true);
      this.player.resetForArena({ x: 0, y: 0, z: 4 });
      this.cameraController.setCombatLock(false);
    }

    this.events.emit('phase:change', {
      from: prev,
      to: next,
      bossId: bossId ?? this.activeBossId,
    });
  }

  getActiveTrucks(): TruckHazardState[] {
    if (this.activeBoss?.getActiveTrucks) {
      const bossTrucks = this.activeBoss.getActiveTrucks();
      if (bossTrucks.length > 0) {
        return [...this.activeTrucks, ...bossTrucks];
      }
    }
    return this.activeTrucks;
  }

  setActiveTrucks(trucks: TruckHazardState[]): void {
    this.activeTrucks = trucks;
  }

  getActiveArena(): ArenaConfig {
    // Dynamically filter overhead covers when active boss manages destructible shelters (e.g. LaoWuBoss)
    if (hasDynamicShelters(this.activeBoss)) {
      const intactCovers = this.activeBoss
        .getShelters()
        .filter((s) => s.intact)
        .map((s) => s.zone);
      return {
        ...this.activeArena,
        overheadCovers: intactCovers,
      };
    }
    return this.activeArena;
  }

  getPlayerState(): PlayerState {
    return this.player.getState();
  }

  getBossState(): BossState | null {
    return this.activeBoss ? this.activeBoss.getState() : null;
  }

  getActiveBossInstance(): IBossInstance | null {
    return this.activeBoss;
  }

  getBossRegistry(): IBossRegistry {
    return this.bossRegistry;
  }

  getCollectedRoots(): RootId[] {
    return Array.from(this.collectedRoots);
  }

  grantRoot(rootId: RootId, bossId: BossId): void {
    const isNew = !this.collectedRoots.has(rootId);
    this.collectedRoots.add(rootId);
    if (isNew) {
      this.events.emit('root:collected', {
        rootId,
        bossId,
        totalCollected: this.collectedRoots.size,
      });
      this.events.emit('audio:play', { type: 'root_unlock' });
    }
  }

  grantAllRoots(): void {
    const configs = this.bossRegistry.listConfigs();
    for (const rootId of ALL_SIX_ROOTS) {
      const bossId = configs.find((c) => c.rootReward === rootId)?.id ?? 'maodie_truck';
      this.grantRoot(rootId, bossId);
    }
  }

  /**
   * Pushes the currently active boss across its Phase 2 threshold for deterministic
   * verification & showcase testing.
   */
  triggerActiveBossPhase2(): boolean {
    if (!this.activeBoss) return false;
    const state = this.activeBoss.getState();
    if (!state.alive || state.phase === 2) return false;

    const targetHp = Math.floor(state.maxHp * this.activeBoss.config.phase2Threshold) - 1;
    const delta = Math.max(1, state.hp - targetHp);
    this.events.emit('combat:damage', {
      source: 'player',
      target: 'boss',
      amount: delta,
      knockback: 0,
      direction: { x: 0, y: 0, z: -1 },
      attackName: '天命试炼·破阶一击',
      isHeavy: true,
      ignoreInvincibility: true,
    });
    return this.activeBoss.getState().phase === 2;
  }

  triggerHitstop(seconds: number): void {
    this.physics.triggerHitstop(seconds);
  }

  /**
   * Advances one simulation & render step. Called by `requestAnimationFrame`
   * and exposed publicly for deterministic headless integration testing.
   */
  step(rawDt: number): void {
    const clampedDt = Math.max(0, Math.min(0.05, rawDt));

    const inputSnap = this.input.getSnapshot();
    if (inputSnap.menuPressed && (this.phase === 'combat' || this.phase === 'hub')) {
      this.paused = !this.paused;
      this.events.emit('ui:pause', { paused: this.paused });
    }

    if (!this.paused) {
      const simDt = this.physics.stepHitstop(clampedDt);

      if (this.phase === 'boss_intro') {
        this.bossIntroTimer -= clampedDt;
        if (this.bossIntroTimer <= 0 || inputSnap.confirmPressed || inputSnap.dodgePressed) {
          this.setPhase('combat', this.activeBossId);
        }
      }

      if (simDt > 0) {
        const bossState = this.activeBoss ? this.activeBoss.getState() : null;
        if (this.phase === 'combat' || this.phase === 'hub') {
          this.player.update(simDt, bossState);
        }

        const updatedPlayer = this.player.getState();

        if (this.phase === 'combat' && this.activeBoss) {
          this.activeBoss.update(simDt, updatedPlayer);

          const postBoss = this.activeBoss.getState();
          if (!postBoss.alive) {
            this.grantRoot(this.activeBoss.config.rootReward, this.activeBoss.config.id);
            this.events.emit('combat:event', {
              kind: 'boss_defeated',
              timestamp: Date.now(),
              label: postBoss.name,
            });
            const nextPhase = this.collectedRoots.size >= 6 ? 'ending' : 'victory';
            this.setPhase(nextPhase, this.activeBoss.config.id);
          } else if (updatedPlayer.hp <= 0 || updatedPlayer.action === 'dead') {
            this.events.emit('combat:event', {
              kind: 'player_defeated',
              timestamp: Date.now(),
            });
            this.setPhase('defeat', this.activeBoss.config.id);
          }
        }

        this.vfx.update(simDt);
      }

      const playerState = this.player.getState();
      const bossState = this.activeBoss ? this.activeBoss.getState() : null;

      this.cameraController.update(
        clampedDt,
        this.phase,
        playerState.position,
        bossState ? bossState.position : null,
        {
          adhesionStrength: playerState.adhesionStrength,
          wangBuJianWangActive: this.phase === 'combat' && Boolean(bossState?.alive),
          truckPullStrength: playerState.truckPullStrength,
          bossScale: bossState?.scale ?? 1,
          playerFacingAngle: playerState.facingAngle,
        },
      );
    }

    this.ui.update(clampedDt);
    this.renderer.render(this.scene, this.camera);
    this.input.endFrame();
  }

  dispose(): void {
    this.stop();
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.handleResize);
      window.removeEventListener('pointerdown', this.handleAudioUnlock);
      window.removeEventListener('keydown', this.handleAudioUnlock);
    }

    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers.length = 0;

    this.clearActiveBoss();
    this.clearArenaVisuals();
    this.input.detach();
    this.player.dispose();
    this.audio.dispose();
    this.vfx.dispose();
    this.ui.dispose();
    this.events.clear();

    this.renderer.dispose();
    if (this.renderer.domElement?.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
  }

  private readonly handleAudioUnlock = (): void => {
    this.audio.unlock();
  };

  private readonly handleResize = (): void => {
    if (typeof window === 'undefined') return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private readonly tick = (timestamp: number): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.tick);

    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    this.step(rawDt);
  };

  private spawnBoss(bossId: BossId): void {
    this.clearActiveBoss();
    this.vfx.clear();
    const boss = this.bossRegistry.createBoss(bossId, this);
    this.activeBoss = boss;
    this.activeBossId = bossId;
    this.activeTrucks = [];

    // Avoid duplicate generic canopies if boss manages its own custom shelters or 博古架
    const renderGenericCovers = !hasDynamicShelters(boss) && bossId !== 'maodie_truck';
    this.buildArenaVisuals(boss.config.arena, renderGenericCovers);
    this.player.resetForArena({ x: 0, y: 0, z: Math.min(8, boss.config.arena.radius * 0.45) });
    this.scene.add(boss.mesh);
  }

  private clearActiveBoss(): void {
    if (!this.activeBoss) return;
    this.scene.remove(this.activeBoss.mesh);
    this.activeBoss.dispose();
    this.activeBoss = null;
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xffe6c7, 0x261d18, 1.05);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffdfaa, 1.55);
    keyLight.position.set(14, 24, 12);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 70;
    const d = 24;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xfff1dc, 0.45);
    fillLight.position.set(-6, 12, 18);
    this.scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xff7744, 0.65);
    rimLight.position.set(-16, 10, -14);
    this.scene.add(rimLight);
  }

  private buildArenaVisuals(arena: ArenaConfig, renderGenericCovers: boolean): void {
    this.clearArenaVisuals();
    this.activeArena = arena;

    this.scene.background = new THREE.Color(arena.skyColor);
    this.scene.fog = new THREE.FogExp2(arena.fogColor, arena.fogDensity);

    const group = new THREE.Group();

    // Ground plane
    const floorGeo =
      arena.shape === 'rect'
        ? new THREE.PlaneGeometry(
            (arena.halfWidth ?? arena.radius) * 2,
            (arena.halfDepth ?? arena.radius) * 2,
          )
        : new THREE.CircleGeometry(arena.radius, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: arena.floorColor,
      roughness: 0.88,
      metalness: 0.08,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    group.add(floor);

    // Arena ring boundary glow
    const ringGeo = new THREE.RingGeometry(arena.radius - 0.35, arena.radius + 0.15, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: arena.accentColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.55,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    group.add(ring);

    // Subtle concentric arena runes
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(arena.radius * 0.45, arena.radius * 0.465, 48),
      new THREE.MeshBasicMaterial({
        color: arena.accentColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.2,
      }),
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.015;
    group.add(innerRing);

    // Visual canopies for 幽闭牛逼症 overhead cover zones (skipped when Boss renders its own)
    if (renderGenericCovers) {
      for (const zone of arena.overheadCovers) {
        const canopyGroup = new THREE.Group();
        canopyGroup.position.set(zone.center.x, 0, zone.center.z);

        const roof = new THREE.Mesh(
          new THREE.CylinderGeometry(zone.radius, zone.radius * 1.05, 0.18, 18),
          new THREE.MeshStandardMaterial({
            color: 0x8f6b43,
            roughness: 0.85,
            transparent: true,
            opacity: 0.86,
          }),
        );
        roof.position.y = zone.ceilingHeight;
        roof.castShadow = true;
        canopyGroup.add(roof);

        const postGeo = new THREE.CylinderGeometry(0.06, 0.08, zone.ceilingHeight, 8);
        const postMat = new THREE.MeshStandardMaterial({ color: 0x4b3828, roughness: 0.9 });
        for (let i = 0; i < 4; i++) {
          const angle = (i * Math.PI) / 2 + Math.PI / 4;
          const post = new THREE.Mesh(postGeo, postMat);
          post.position.set(
            Math.cos(angle) * (zone.radius * 0.78),
            zone.ceilingHeight * 0.5,
            Math.sin(angle) * (zone.radius * 0.78),
          );
          post.castShadow = true;
          canopyGroup.add(post);
        }

        const safeRing = new THREE.Mesh(
          new THREE.RingGeometry(zone.radius - 0.12, zone.radius, 32),
          new THREE.MeshBasicMaterial({
            color: 0x4cd9a0,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.4,
          }),
        );
        safeRing.rotation.x = -Math.PI / 2;
        safeRing.position.y = 0.03;
        canopyGroup.add(safeRing);

        group.add(canopyGroup);
      }
    }

    this.arenaGroup = group;
    this.scene.add(group);
  }

  private clearArenaVisuals(): void {
    if (!this.arenaGroup) return;
    this.scene.remove(this.arenaGroup);
    this.arenaGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
    this.arenaGroup = null;
  }

  private wireCoreEvents(): void {
    this.unsubscribers.push(
      this.events.on('combat:damage', (packet) => {
        const applied =
          packet.target === 'player'
            ? this.player.applyDamage(packet)
            : this.activeBoss
              ? this.activeBoss.applyDamage(packet)
              : false;

        if (applied && packet.hitstopSeconds) {
          this.triggerHitstop(packet.hitstopSeconds);
        }
      }),
      this.events.on('camera:shake', ({ intensity, duration, frequency }) => {
        this.cameraController.triggerShake(intensity, duration, frequency);
      }),
      this.events.on('camera:hitzoom', ({ amount, duration }) => {
        this.cameraController.triggerHitZoom(amount, duration);
      }),
      this.events.on('camera:truck_whip', ({ truckPosition, duration }) => {
        this.cameraController.triggerTruckWhipPan(truckPosition, duration);
      }),
      this.events.on('boss:select', ({ bossId }) => {
        this.setPhase('boss_intro', bossId);
      }),
      this.events.on('game:restart_boss', ({ bossId }) => {
        this.setPhase('combat', bossId ?? this.activeBossId);
      }),
      this.events.on('game:return_hub', () => {
        this.setPhase('hub');
      }),
      this.events.on('game:start_story', () => {
        this.setPhase('intro');
      }),
      this.events.on('ui:pause', ({ paused }) => {
        this.paused = paused;
      }),
    );
  }
}

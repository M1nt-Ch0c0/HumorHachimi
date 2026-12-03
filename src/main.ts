import './style.css';
import { AudioEngine } from '@/audio';
import { BossRegistry } from '@/bosses';
import { GameApp } from '@/core/GameApp';
import { PlayerController } from '@/player';
import type { BossId, GameAppModules, GamePhase } from '@/types/game';
import { UIManager } from '@/ui';
import { VfxManager } from '@/vfx';

export interface HumorHachimiDebugHandle {
  app: GameApp;
  setPhase(phase: GamePhase, bossId?: BossId): void;
  spawnBoss(bossId: BossId): void;
  triggerPhase2(): boolean;
  grantAllRoots(): void;
  getState(): {
    phase: GamePhase;
    player: ReturnType<GameApp['getPlayerState']>;
    boss: ReturnType<GameApp['getBossState']>;
    roots: ReturnType<GameApp['getCollectedRoots']>;
    cameraRollDeg: number;
    cameraLocked: boolean;
    activeTruckCount: number;
  };
}

declare global {
  interface Window {
    __HUMOR_HACHIMI__?: HumorHachimiDebugHandle;
  }
}

export function createProductionModules(): GameAppModules {
  const audio = new AudioEngine();
  const vfx = new VfxManager();
  const player = new PlayerController();
  const bossRegistry = new BossRegistry();
  const ui = new UIManager({ audio });

  return {
    player,
    bossRegistry,
    audio,
    vfx,
    ui,
  };
}

export function bootstrapGame(overrides: Partial<GameAppModules> = {}): GameApp {
  const canvasContainer = document.getElementById('canvas-container');
  const uiRoot = document.getElementById('ui-root');
  const danmakuLayer = document.getElementById('danmaku-layer');

  if (!canvasContainer || !uiRoot || !danmakuLayer) {
    throw new Error(
      'HumorHachimi mount elements (#canvas-container, #ui-root, #danmaku-layer) not found.',
    );
  }

  const modules: GameAppModules = {
    ...createProductionModules(),
    ...overrides,
  };

  const app = new GameApp(canvasContainer, uiRoot, danmakuLayer, modules);
  app.start();

  window.__HUMOR_HACHIMI__ = {
    app,
    setPhase: (phase, bossId) => app.setPhase(phase, bossId),
    spawnBoss: (bossId) => app.setPhase('combat', bossId),
    triggerPhase2: () => app.triggerActiveBossPhase2(),
    grantAllRoots: () => app.grantAllRoots(),
    getState: () => ({
      phase: app.getPhase(),
      player: app.getPlayerState(),
      boss: app.getBossState(),
      roots: app.getCollectedRoots(),
      cameraRollDeg: app.cameraController.currentRollDeg,
      cameraLocked: app.cameraController.isLockedOn,
      activeTruckCount: app.getActiveTrucks().length,
    }),
  };

  return app;
}

if (typeof document !== 'undefined') {
  bootstrapGame();
}

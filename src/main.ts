import './style.css';
import { GameApp } from '@/core/GameApp';
import type { GameAppModules } from '@/types/game';

declare global {
  interface Window {
    __HUMOR_HACHIMI__?: GameApp;
  }
}

export function bootstrapGame(modules: GameAppModules = {}): GameApp {
  const canvasContainer = document.getElementById('canvas-container');
  const uiRoot = document.getElementById('ui-root');
  const danmakuLayer = document.getElementById('danmaku-layer');

  if (!canvasContainer || !uiRoot || !danmakuLayer) {
    throw new Error('HumorHachimi mount elements (#canvas-container, #ui-root, #danmaku-layer) not found.');
  }

  const app = new GameApp(canvasContainer, uiRoot, danmakuLayer, modules);
  app.start();
  window.__HUMOR_HACHIMI__ = app;
  return app;
}

if (typeof document !== 'undefined') {
  bootstrapGame();
}

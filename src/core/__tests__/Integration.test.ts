import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AudioEngine } from '@/audio';
import { BOSS_ORDER, BossRegistry } from '@/bosses';
import { CameraController } from '@/core/CameraController';
import { GameApp } from '@/core/GameApp';
import { PlayerController } from '@/player';
import type { BossId, DamagePacket } from '@/types/game';
import { UIManager } from '@/ui';
import { VfxManager } from '@/vfx';

function createMockRenderer(): THREE.WebGLRenderer {
  return {
    domElement: {} as HTMLCanvasElement,
    setPixelRatio: () => {},
    setSize: () => {},
    render: () => {},
    dispose: () => {},
    shadowMap: { enabled: false, type: THREE.PCFSoftShadowMap },
    toneMapping: THREE.ACESFilmicToneMapping,
    toneMappingExposure: 1,
  } as unknown as THREE.WebGLRenderer;
}

class FakeClassList {
  private readonly classes = new Set<string>();
  add(...tokens: string[]): void {
    tokens.forEach((t) => this.classes.add(t));
  }
  remove(...tokens: string[]): void {
    tokens.forEach((t) => this.classes.delete(t));
  }
  toggle(token: string, force?: boolean): boolean {
    if (force === true) {
      this.classes.add(token);
      return true;
    }
    if (force === false) {
      this.classes.delete(token);
      return false;
    }
    if (this.classes.has(token)) {
      this.classes.delete(token);
      return false;
    }
    this.classes.add(token);
    return true;
  }
  contains(token: string): boolean {
    return this.classes.has(token);
  }
}

function createFakeElement(tag = 'div'): HTMLElement {
  const children: HTMLElement[] = [];
  const attrs = new Map<string, string>();
  const styleObj: Record<string, string> = {};
  const styleProxy = new Proxy(styleObj, {
    get(target, prop: string) {
      if (prop === 'setProperty') {
        return (k: string, v: string) => {
          target[k] = v;
        };
      }
      return target[prop] ?? '';
    },
    set(target, prop: string, value: string) {
      target[prop] = value;
      return true;
    },
  });

  const el: Record<string, unknown> = {
    tagName: tag.toUpperCase(),
    clientWidth: 1280,
    clientHeight: 720,
    offsetWidth: 1280,
    offsetHeight: 720,
    parentElement: null as HTMLElement | null,
    children,
    childNodes: children,
    className: '',
    classList: new FakeClassList(),
    style: styleProxy,
    dataset: {} as Record<string, string>,
    innerHTML: '',
    textContent: '',
    value: '',
    appendChild(child: HTMLElement) {
      (child as unknown as { parentElement: HTMLElement | null }).parentElement = el as unknown as HTMLElement;
      children.push(child);
      return child;
    },
    removeChild(child: HTMLElement) {
      const idx = children.indexOf(child);
      if (idx >= 0) children.splice(idx, 1);
      (child as unknown as { parentElement: HTMLElement | null }).parentElement = null;
      return child;
    },
    remove() {
      const parent = el.parentElement as HTMLElement | null;
      if (parent && typeof parent.removeChild === 'function') {
        parent.removeChild(el as unknown as HTMLElement);
      }
    },
    setAttribute(k: string, v: string) {
      attrs.set(k, v);
    },
    getAttribute(k: string) {
      return attrs.get(k) ?? null;
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    querySelector: () => null,
    querySelectorAll: () => [],
    closest: () => null,
    getContext: () => null,
    getBoundingClientRect: () => ({ width: 1280, height: 720, top: 0, left: 0, right: 1280, bottom: 720 }),
  };

  return el as unknown as HTMLElement;
}

const originalDocument = (globalThis as { document?: unknown }).document;

beforeAll(() => {
  if (typeof globalThis.document === 'undefined') {
    const head = createFakeElement('head');
    const body = createFakeElement('body');
    (globalThis as unknown as { document: unknown }).document = {
      head,
      body,
      hidden: false,
      createElement: (tag: string) => createFakeElement(tag),
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  }
});

afterAll(() => {
  if (originalDocument === undefined) {
    delete (globalThis as { document?: unknown }).document;
  } else {
    (globalThis as { document?: unknown }).document = originalDocument;
  }
});

function createFullGameApp(): { app: GameApp; audio: AudioEngine; vfx: VfxManager; ui: UIManager } {
  const audio = new AudioEngine({ createContext: () => null });
  const vfx = new VfxManager();
  const player = new PlayerController();
  const bossRegistry = new BossRegistry();
  const ui = new UIManager({ audio });

  const app = new GameApp(
    createFakeElement('div'),
    createFakeElement('div'),
    createFakeElement('div'),
    { player, bossRegistry, audio, vfx, ui },
    { renderer: createMockRenderer() },
  );

  return { app, audio, vfx, ui };
}

describe('End-to-End Integration — All 5 Real Subsystems Wired into GameApp', () => {
  it('cycles cleanly through title -> intro -> hub -> boss_intro -> combat for all 6 bosses with mandatory tilted camera lock-on', () => {
    const { app } = createFullGameApp();

    expect(app.getPhase()).toBe('title');
    app.step(0.02);

    app.setPhase('intro');
    expect(app.getPhase()).toBe('intro');
    app.step(0.05);

    app.setPhase('hub');
    expect(app.getPhase()).toBe('hub');
    expect(app.getBossState()).toBeNull();
    app.step(0.05);

    for (const bossId of BOSS_ORDER) {
      app.setPhase('boss_intro', bossId);
      expect(app.getPhase()).toBe('boss_intro');
      expect(app.getBossState()?.id).toBe(bossId);
      app.step(0.05);

      app.setPhase('combat', bossId);
      expect(app.getPhase()).toBe('combat');

      // Step simulation & verify mandatory camera lock-on + Dutch-angle roll invariant
      for (let i = 0; i < 20; i++) {
        app.step(0.02);
      }

      expect(app.cameraController.isLockedOn).toBe(true);
      // Unlock attempt MUST be ignored during combat
      app.cameraController.setCombatLock(false);
      expect(app.cameraController.isLockedOn).toBe(true);

      const rollDeg = Math.abs(app.cameraController.currentRollDeg);
      expect(rollDeg).toBeGreaterThanOrEqual(CameraController.MIN_COMBAT_ROLL_DEG - 1e-3);
      expect(rollDeg).toBeLessThanOrEqual(CameraController.MAX_COMBAT_ROLL_DEG + 1e-3);

      // Cat-to-cat auto-adhesion active in combat
      expect(app.getPlayerState().adhesionStrength).toBeGreaterThan(0);
    }

    app.dispose();
  });

  it('routes combat:damage EXACTLY ONCE in both directions (player -> boss and boss -> player)', () => {
    const { app } = createFullGameApp();
    app.setPhase('combat', 'happy_cat');
    app.step(0.02);

    const bossBefore = app.getBossState()!;
    const playerToBoss: DamagePacket = {
      source: 'player',
      target: 'boss',
      amount: 50,
      knockback: 2,
      direction: { x: 0, y: 0, z: -1 },
      attackName: '集成测试·猫拳',
    };
    app.events.emit('combat:damage', playerToBoss);

    const bossAfter = app.getBossState()!;
    // Applied strictly once (never 0x, never 2x!)
    expect(bossBefore.hp - bossAfter.hp).toBe(50);

    const playerBefore = app.getPlayerState();
    const bossToPlayer: DamagePacket = {
      source: 'boss',
      target: 'player',
      amount: 25,
      knockback: 2,
      direction: { x: 0, y: 0, z: 1 },
      attackName: '集成测试·拍击',
    };
    app.events.emit('combat:damage', bossToPlayer);

    const playerAfter = app.getPlayerState();
    expect(playerBefore.hp - playerAfter.hp).toBe(25);

    app.dispose();
  });

  it('activates Big Truck magnetism in MaodieTruckBoss Phase 2 and negates it with mind_truck root', () => {
    const { app } = createFullGameApp();
    app.setPhase('combat', 'maodie_truck');
    app.step(0.02);

    // Push Maodie into Phase 2 -> 百吨王·大运重卡 smashes the brick wall!
    const enteredP2 = app.triggerActiveBossPhase2();
    expect(enteredP2).toBe(true);

    // Advance past brief wall-smash intro so truck magnetism activates
    for (let i = 0; i < 60; i++) {
      app.step(0.05);
    }

    const trucks = app.getActiveTrucks();
    expect(trucks.length).toBeGreaterThan(0);
    expect(app.getPlayerState().truckPullStrength).toBeGreaterThan(0);

    // Grant mind_truck root -> complete immunity to Big Truck auto-adhesion!
    app.grantRoot('mind_truck', 'maodie_truck');
    app.step(0.04);
    expect(app.getPlayerState().truckPullStrength).toBe(0);

    app.dispose();
  });

  it('syncs dynamic intact overhead shelters from LaoWuBoss into app.getActiveArena()', () => {
    const { app } = createFullGameApp();
    app.setPhase('combat', 'lao_wu');
    app.step(0.02);

    const initialCovers = app.getActiveArena().overheadCovers;
    expect(initialCovers.length).toBe(3);

    // Smash one shelter via LaoWuBoss method
    const boss = app.getActiveBossInstance() as unknown as { smashShelter(id?: string): boolean };
    expect(boss.smashShelter(initialCovers[0].id)).toBe(true);
    expect(app.getActiveArena().overheadCovers.length).toBe(2);

    app.dispose();
  });

  it('collects Roots on boss defeat, transitions to victory for roots 1–5, ending on root 6, and defeat on player death', () => {
    const { app } = createFullGameApp();

    // Defeat first 5 bosses -> victory + 5 roots collected
    const firstFive: BossId[] = ['happy_cat', 'fresh_bro', 'lao_wu', 'banana_silver', 'oiia_cat'];
    for (let i = 0; i < firstFive.length; i++) {
      const id = firstFive[i];
      app.setPhase('combat', id);
      app.step(0.02);

      app.events.emit('combat:damage', {
        source: 'player',
        target: 'boss',
        amount: 9999,
        knockback: 0,
        direction: { x: 0, y: 0, z: -1 },
        attackName: '天命一击',
        isHeavy: true,
        ignoreInvincibility: true,
      });
      app.step(0.02);

      expect(app.getPhase()).toBe('victory');
      expect(app.getCollectedRoots().length).toBe(i + 1);
    }

    // Defeat 6th boss -> ending + all 6 roots!
    app.setPhase('combat', 'maodie_truck');
    app.step(0.02);
    app.events.emit('combat:damage', {
      source: 'player',
      target: 'boss',
      amount: 9999,
      knockback: 0,
      direction: { x: 0, y: 0, z: -1 },
      attackName: '天命终结',
      isHeavy: true,
      ignoreInvincibility: true,
    });
    app.step(0.02);
    expect(app.getCollectedRoots().length).toBe(6);
    expect(app.getPhase()).toBe('ending');

    // Verify defeat transition on lethal truck hit
    app.setPhase('combat', 'maodie_truck');
    app.step(0.02);
    app.events.emit('combat:damage', {
      source: 'truck',
      target: 'player',
      amount: 999,
      knockback: 10,
      direction: { x: 0, y: 0, z: 1 },
      attackName: '百吨王全险半挂',
      ignoreInvincibility: true,
    });
    app.step(0.02);
    expect(app.getPhase()).toBe('defeat');

    app.dispose();
  });
});

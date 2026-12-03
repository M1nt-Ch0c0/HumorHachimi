import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EventBus } from '@/core/EventBus';
import { ALL_VFX_CUE_TYPES, VfxManager, createFloatingTextSprite } from '@/vfx';

describe('VfxManager', () => {
  it('subscribes to vfx:spawn on EventBus and manages spawn -> update -> expiry lifecycle', () => {
    const scene = new THREE.Scene();
    const events = new EventBus();
    const vfx = new VfxManager();
    vfx.init(scene, events);

    expect(events.listenerCount('vfx:spawn')).toBe(1);
    expect(vfx.getActiveCount()).toBe(0);

    events.emit('vfx:spawn', {
      type: 'ground_slam',
      position: { x: 1, y: 0, z: -2 },
      scale: 1.2,
      duration: 0.5,
    });

    expect(vfx.getActiveCount()).toBe(1);
    expect(scene.children.length).toBe(1);

    // Mid-lifetime update keeps effect alive
    vfx.update(0.25);
    expect(vfx.getActiveCount()).toBe(1);
    expect(scene.children.length).toBe(1);

    // Crossing duration removes effect from scene cleanly
    vfx.update(0.3);
    expect(vfx.getActiveCount()).toBe(0);
    expect(scene.children.length).toBe(0);

    vfx.dispose();
  });

  it('spawns, animates, and expires every VfxCueType cleanly with zero leaks', () => {
    const scene = new THREE.Scene();
    const events = new EventBus();
    const vfx = new VfxManager();
    vfx.init(scene, events);

    for (const type of ALL_VFX_CUE_TYPES) {
      events.emit('vfx:spawn', {
        type,
        position: { x: 0, y: 0.8, z: 2 },
        direction: { x: 0, y: 0, z: -1 },
        targetPosition: { x: 3, y: 1.0, z: -4 },
        color: 0xffaa33,
        scale: 1.1,
        duration: 0.4,
        text: type === 'floating_text' ? '幽闭无敌!' : undefined,
      });
    }

    expect(vfx.getActiveCount()).toBe(ALL_VFX_CUE_TYPES.length);
    expect(scene.children.length).toBe(ALL_VFX_CUE_TYPES.length);

    // Advance across multiple frames (including past gum_bubble pop threshold at 76%)
    for (let step = 0; step < 5; step++) {
      expect(() => vfx.update(0.07)).not.toThrow();
    }
    expect(vfx.getActiveCount()).toBe(ALL_VFX_CUE_TYPES.length);

    // Expire all effects
    vfx.update(0.2);
    expect(vfx.getActiveCount()).toBe(0);
    expect(scene.children.length).toBe(0);

    vfx.dispose();
  });

  it('pops gum_bubble into sparkles near the end of its lifetime', () => {
    const scene = new THREE.Scene();
    const events = new EventBus();
    const vfx = new VfxManager();
    vfx.init(scene, events);

    vfx.spawn({
      type: 'gum_bubble',
      position: { x: 0, y: 1, z: 0 },
      duration: 1.0,
    });

    const root = scene.children[0] as THREE.Group;
    const bubbleMesh = root.children[0] as THREE.Mesh;
    const firstSparkle = root.children[1] as THREE.Mesh;

    vfx.update(0.5);
    expect(bubbleMesh.visible).toBe(true);
    expect(firstSparkle.visible).toBe(false);

    vfx.update(0.35); // age = 0.85 > 0.76 pop threshold
    expect(bubbleMesh.visible).toBe(false);
    expect(firstSparkle.visible).toBe(true);

    vfx.dispose();
  });

  it('creates floating_text billboard sprite that rises and fades out cleanly', () => {
    const handle = createFloatingTextSprite({
      text: '老吴!',
      color: 0xffd24d,
      scale: 1.25,
    });
    expect(handle.sprite).toBeInstanceOf(THREE.Sprite);
    expect(handle.sprite.userData.floatingText).toBe('老吴!');
    expect(() => handle.dispose()).not.toThrow();

    const scene = new THREE.Scene();
    const events = new EventBus();
    const vfx = new VfxManager();
    vfx.init(scene, events);

    vfx.spawn({
      type: 'floating_text',
      position: { x: 0, y: 1, z: 0 },
      text: '暴击 -48',
      duration: 1.0,
    });

    const root = scene.children[0] as THREE.Group;
    const yStart = root.position.y;
    vfx.update(0.5);
    expect(root.position.y).toBeGreaterThan(yStart);

    vfx.update(0.35); // fade-out phase (progress = 0.85)
    const sprite = root.children[0] as THREE.Sprite;
    expect(sprite.material.opacity).toBeLessThan(1);

    vfx.update(0.25);
    expect(vfx.getActiveCount()).toBe(0);
    vfx.dispose();
  });

  it('clears all active VFX on clear() and unsubscribes on dispose()', () => {
    const scene = new THREE.Scene();
    const events = new EventBus();
    const vfx = new VfxManager();
    vfx.init(scene, events);

    vfx.spawn({ type: 'adhesion_tether', position: { x: 0, y: 1, z: 0 }, targetPosition: { x: 0, y: 1, z: -5 } });
    vfx.spawn({ type: 'truck_magnet_lines', position: { x: 0, y: 1, z: 0 }, targetPosition: { x: 6, y: 1, z: -8 } });
    expect(vfx.getActiveCount()).toBe(2);
    expect(scene.children.length).toBe(2);

    vfx.clear();
    expect(vfx.getActiveCount()).toBe(0);
    expect(scene.children.length).toBe(0);

    vfx.dispose();
    expect(events.listenerCount('vfx:spawn')).toBe(0);

    // Subsequent events after dispose should not add to scene
    events.emit('vfx:spawn', { type: 'hit_spark', position: { x: 0, y: 1, z: 0 } });
    expect(vfx.getActiveCount()).toBe(0);
    expect(scene.children.length).toBe(0);
  });

  it('caps maximum active VFX cleanly under heavy spam', () => {
    const scene = new THREE.Scene();
    const events = new EventBus();
    const vfx = new VfxManager();
    vfx.init(scene, events);

    for (let i = 0; i < 200; i++) {
      vfx.spawn({ type: 'hit_spark', position: { x: i * 0.1, y: 1, z: 0 }, duration: 2.0 });
    }

    expect(vfx.getActiveCount()).toBeLessThanOrEqual(140);
    expect(scene.children.length).toBe(vfx.getActiveCount());

    vfx.dispose();
  });
});

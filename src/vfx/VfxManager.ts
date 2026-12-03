import * as THREE from 'three';
import type { IEventBus, IVfxManager, Vec3Like, VfxCue, VfxCueType } from '@/types/game';
import { createFloatingTextSprite } from '@/vfx/FloatingTextSprite';

export const ALL_VFX_CUE_TYPES: readonly VfxCueType[] = [
  'slash_arc',
  'ground_slam',
  'haqi_wave',
  'gum_bubble',
  'box_aura',
  'adhesion_tether',
  'truck_magnet_lines',
  'hit_spark',
  'heavy_shockwave',
  'happy_ring',
  'oiia_vortex',
  'banana_tears',
  'spinosaurus_flare',
  'floating_text',
  'dust_puff',
] as const;

interface ActiveVfxEffect {
  type: VfxCueType;
  root: THREE.Object3D;
  age: number;
  duration: number;
  update: (dt: number, progress: number) => void;
  dispose: () => void;
}

interface SharedGeometries {
  unitBox: THREE.BoxGeometry;
  unitSphere: THREE.SphereGeometry;
  unitCone: THREE.ConeGeometry;
  unitCylinder: THREE.CylinderGeometry;
  unitTorus: THREE.TorusGeometry;
  unitRing: THREE.RingGeometry;
  unitOcta: THREE.OctahedronGeometry;
}

const MAX_ACTIVE_EFFECTS = 140;
const FORWARD_Z = new THREE.Vector3(0, 0, 1);
const UP_Y = new THREE.Vector3(0, 1, 0);

function toVec3(v?: Vec3Like, fallbackX = 0, fallbackY = 0, fallbackZ = 0): THREE.Vector3 {
  if (!v) return new THREE.Vector3(fallbackX, fallbackY, fallbackZ);
  return new THREE.Vector3(v.x, v.y, v.z);
}

function normalizedDir(v?: Vec3Like, fallbackZ = -1): THREE.Vector3 {
  const dir = toVec3(v, 0, 0, fallbackZ);
  if (dir.lengthSq() < 1e-6) {
    return new THREE.Vector3(0, 0, fallbackZ).normalize();
  }
  return dir.normalize();
}

function yawFromDir(dir: THREE.Vector3): number {
  return Math.atan2(dir.x, dir.z);
}

function easeOutCubic(t: number): number {
  const inv = 1 - Math.min(1, Math.max(0, t));
  return 1 - inv * inv * inv;
}

function easeOutBack(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/**
 * 3D Particle & Meme VFX Manager for 《哈神话·老悟》 (HumorHachimi).
 * Manages shared unit geometries, per-effect lifecycle updates, and leak-free disposal.
 */
export class VfxManager implements IVfxManager {
  private scene: THREE.Scene | null = null;
  private readonly effects: ActiveVfxEffect[] = [];
  private readonly unsubscribers: Array<() => void> = [];
  private sharedGeo: SharedGeometries | null = null;
  private disposed = false;

  init(scene: THREE.Scene, events: IEventBus): void {
    this.clearSubscriptions();
    this.clear();

    this.scene = scene;
    this.disposed = false;
    this.ensureSharedGeometries();

    this.unsubscribers.push(
      events.on('vfx:spawn', (cue) => {
        this.spawn(cue);
      }),
    );
  }

  getActiveCount(): number {
    return this.effects.length;
  }

  spawn(cue: VfxCue): void {
    if (this.disposed || !this.scene) return;
    const geo = this.ensureSharedGeometries();

    // Keep active pool bounded under extreme spam
    while (this.effects.length >= MAX_ACTIVE_EFFECTS) {
      const oldest = this.effects.shift();
      if (oldest) {
        this.retireEffect(oldest);
      }
    }

    const effect = this.createEffect(cue, geo);
    if (!effect) return;

    this.scene.add(effect.root);
    this.effects.push(effect);
  }

  update(dt: number): void {
    if (this.disposed || dt <= 0) return;

    for (let i = this.effects.length - 1; i >= 0; i--) {
      const fx = this.effects[i];
      fx.age += dt;
      if (fx.age >= fx.duration) {
        this.effects.splice(i, 1);
        this.retireEffect(fx);
      } else {
        const progress = Math.min(1, Math.max(0, fx.age / fx.duration));
        fx.update(dt, progress);
      }
    }
  }

  clear(): void {
    while (this.effects.length > 0) {
      const fx = this.effects.pop();
      if (fx) {
        this.retireEffect(fx);
      }
    }
  }

  dispose(): void {
    this.disposed = true;
    this.clearSubscriptions();
    this.clear();

    if (this.sharedGeo) {
      this.sharedGeo.unitBox.dispose();
      this.sharedGeo.unitSphere.dispose();
      this.sharedGeo.unitCone.dispose();
      this.sharedGeo.unitCylinder.dispose();
      this.sharedGeo.unitTorus.dispose();
      this.sharedGeo.unitRing.dispose();
      this.sharedGeo.unitOcta.dispose();
      this.sharedGeo = null;
    }

    this.scene = null;
  }

  private clearSubscriptions(): void {
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers.length = 0;
  }

  private retireEffect(fx: ActiveVfxEffect): void {
    if (this.scene) {
      this.scene.remove(fx.root);
    } else if (fx.root.parent) {
      fx.root.parent.remove(fx.root);
    }
    fx.dispose();
  }

  private ensureSharedGeometries(): SharedGeometries {
    if (this.sharedGeo) return this.sharedGeo;
    this.sharedGeo = {
      unitBox: new THREE.BoxGeometry(1, 1, 1),
      unitSphere: new THREE.SphereGeometry(0.5, 16, 12),
      unitCone: new THREE.ConeGeometry(0.5, 1, 16, 1, true),
      unitCylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1, true),
      unitTorus: new THREE.TorusGeometry(1, 0.09, 10, 32),
      unitRing: new THREE.RingGeometry(0.68, 1.0, 28),
      unitOcta: new THREE.OctahedronGeometry(0.5, 0),
    };
    return this.sharedGeo;
  }

  private createEffect(cue: VfxCue, geo: SharedGeometries): ActiveVfxEffect | null {
    switch (cue.type) {
      case 'slash_arc':
        return this.buildSlashArc(cue);
      case 'ground_slam':
        return this.buildGroundSlam(cue, geo);
      case 'haqi_wave':
        return this.buildHaqiWave(cue, geo);
      case 'gum_bubble':
        return this.buildGumBubble(cue, geo);
      case 'box_aura':
        return this.buildBoxAura(cue, geo);
      case 'adhesion_tether':
        return this.buildAdhesionTether(cue, geo);
      case 'truck_magnet_lines':
        return this.buildTruckMagnetLines(cue, geo);
      case 'hit_spark':
        return this.buildHitSpark(cue, geo);
      case 'heavy_shockwave':
        return this.buildHeavyShockwave(cue, geo);
      case 'happy_ring':
        return this.buildHappyRing(cue, geo);
      case 'oiia_vortex':
        return this.buildOiiaVortex(cue, geo);
      case 'banana_tears':
        return this.buildBananaTears(cue, geo);
      case 'spinosaurus_flare':
        return this.buildSpinosaurusFlare(cue, geo);
      case 'floating_text':
        return this.buildFloatingText(cue);
      case 'dust_puff':
        return this.buildDustPuff(cue, geo);
      default: {
        const _exhaustive: never = cue.type;
        void _exhaustive;
        return null;
      }
    }
  }

  // =========================================================================
  // 1. slash_arc: Bright glowing crescent claw arc mesh (3 parallel claws)
  // =========================================================================
  private buildSlashArc(cue: VfxCue): ActiveVfxEffect {
    const scale = cue.scale ?? 1;
    const duration = Math.max(0.08, cue.duration ?? 0.28);
    const color = cue.color ?? 0xfff0a8;
    const dir = normalizedDir(cue.direction);

    const root = new THREE.Group();
    root.position.copy(toVec3(cue.position));
    root.rotation.y = yawFromDir(dir);

    const ownedGeos: THREE.BufferGeometry[] = [];
    const ownedMats: THREE.Material[] = [];

    const pivot = new THREE.Group();
    pivot.rotation.z = (Math.random() - 0.5) * 0.75;
    root.add(pivot);

    // 3 glowing claw crescent ribbons
    for (let i = 0; i < 3; i++) {
      const innerR = (0.75 + i * 0.14) * scale;
      const outerR = innerR + (i === 1 ? 0.34 : 0.2) * scale;
      const arcGeo = new THREE.RingGeometry(innerR, outerR, 24, 1, -Math.PI * 0.38, Math.PI * 0.76);
      const mat = new THREE.MeshBasicMaterial({
        color: i === 1 ? 0xffffff : color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: i === 1 ? 0.95 : 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(arcGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = (i - 1) * 0.12 * scale;
      pivot.add(mesh);
      ownedGeos.push(arcGeo);
      ownedMats.push(mat);
    }

    return {
      type: 'slash_arc',
      root,
      age: 0,
      duration,
      update: (_dt, p) => {
        const ease = easeOutCubic(p);
        pivot.rotation.y = -0.85 + ease * 1.75;
        const s = 0.75 + ease * 0.55;
        pivot.scale.set(s, 1, s);
        const alpha = 1 - Math.pow(p, 1.5);
        for (const m of ownedMats) {
          (m as THREE.MeshBasicMaterial).opacity = alpha * 0.92;
        }
      },
      dispose: () => {
        ownedGeos.forEach((g) => g.dispose());
        ownedMats.forEach((m) => m.dispose());
      },
    };
  }

  // =========================================================================
  // 2. ground_slam: Expanding jagged golden shockwave ring + upward stone cubes
  // =========================================================================
  private buildGroundSlam(cue: VfxCue, geo: SharedGeometries): ActiveVfxEffect {
    const scale = cue.scale ?? 1;
    const duration = Math.max(0.15, cue.duration ?? 0.65);
    const color = cue.color ?? 0xffb733;

    const root = new THREE.Group();
    root.position.copy(toVec3(cue.position));

    const ownedGeos: THREE.BufferGeometry[] = [];
    const ownedMats: THREE.Material[] = [];

    // Jagged shockwave ring (low segment count + alternating radius for jagged feel)
    const jaggedGeo = new THREE.RingGeometry(0.55, 1.0, 14);
    const posAttr = jaggedGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const r = Math.hypot(vx, vy);
      if (r > 0.78 && i % 2 === 0) {
        posAttr.setXY(i, vx * 1.24, vy * 1.24);
      }
    }
    jaggedGeo.computeVertexNormals();
    ownedGeos.push(jaggedGeo);

    const ringMat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMats.push(ringMat);

    const ring = new THREE.Mesh(jaggedGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    root.add(ring);

    // Secondary torus blast rim
    const torusMat = new THREE.MeshBasicMaterial({
      color: 0xfff3c4,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMats.push(torusMat);
    const torus = new THREE.Mesh(geo.unitTorus, torusMat);
    torus.rotation.x = Math.PI / 2;
    torus.position.y = 0.14;
    root.add(torus);

    // Upward flying stone/dust cubes
    interface DebrisPiece {
      mesh: THREE.Mesh;
      vx: number;
      vy: number;
      vz: number;
      rx: number;
      ry: number;
    }
    const debris: DebrisPiece[] = [];
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xb8966a,
      roughness: 0.9,
      transparent: true,
      opacity: 0.95,
    });
    ownedMats.push(stoneMat);

    const count = 10;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const speed = (2.2 + Math.random() * 2.4) * scale;
      const mesh = new THREE.Mesh(geo.unitBox, stoneMat);
      const sz = (0.16 + Math.random() * 0.18) * scale;
      mesh.scale.set(sz, sz * 0.8, sz);
      mesh.position.set(Math.cos(angle) * 0.4 * scale, 0.15, Math.sin(angle) * 0.4 * scale);
      root.add(mesh);
      debris.push({
        mesh,
        vx: Math.cos(angle) * speed,
        vy: (3.2 + Math.random() * 2.6) * scale,
        vz: Math.sin(angle) * speed,
        rx: (Math.random() - 0.5) * 12,
        ry: (Math.random() - 0.5) * 12,
      });
    }

    return {
      type: 'ground_slam',
      root,
      age: 0,
      duration,
      update: (dt, p) => {
        const ease = easeOutCubic(p);
        const radius = (0.6 + ease * 3.8) * scale;
        ring.scale.set(radius, radius, 1);
        ringMat.opacity = (1 - p) * 0.9;

        const tRadius = (0.4 + ease * 3.1) * scale;
        torus.scale.set(tRadius, tRadius, 0.6 + (1 - p) * 0.8);
        torusMat.opacity = (1 - p) * 0.85;

        stoneMat.opacity = p > 0.6 ? Math.max(0, (1 - p) / 0.4) : 0.95;
        for (const d of debris) {
          d.vy -= 14.5 * dt;
          d.mesh.position.x += d.vx * dt;
          d.mesh.position.y = Math.max(0.05, d.mesh.position.y + d.vy * dt);
          d.mesh.position.z += d.vz * dt;
          d.mesh.rotation.x += d.rx * dt;
          d.mesh.rotation.y += d.ry * dt;
        }
      },
      dispose: () => {
        ownedGeos.forEach((g) => g.dispose());
        ownedMats.forEach((m) => m.dispose());
      },
    };
  }

  // =========================================================================
  // 3. haqi_wave: Forward translucent cone + sonic rings + spiky hiss burst
  // =========================================================================
  private buildHaqiWave(cue: VfxCue, geo: SharedGeometries): ActiveVfxEffect {
    const scale = cue.scale ?? 1;
    const duration = Math.max(0.15, cue.duration ?? 0.52);
    const color = cue.color ?? 0x9ef6ff;
    const dir = normalizedDir(cue.direction);

    const root = new THREE.Group();
    root.position.copy(toVec3(cue.position));
    root.quaternion.setFromUnitVectors(FORWARD_Z, dir);

    const ownedMats: THREE.Material[] = [];

    // Forward translucent hiss cone (tip near mouth, expanding along +Z)
    const coneMat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.46,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMats.push(coneMat);

    const cone = new THREE.Mesh(geo.unitCone, coneMat);
    cone.rotation.x = -Math.PI / 2;
    cone.position.z = 1.4 * scale;
    root.add(cone);

    // 3 expanding sonic pressure rings traveling forward
    const sonicRings: THREE.Mesh[] = [];
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMats.push(ringMat);

    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(geo.unitTorus, ringMat);
      r.position.z = (0.4 + i * 0.45) * scale;
      root.add(r);
      sonicRings.push(r);
    }

    // 14 spiky hiss particles bursting forward in cone
    interface Spike {
      mesh: THREE.Mesh;
      vx: number;
      vy: number;
      vz: number;
    }
    const spikes: Spike[] = [];
    const spikeMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMats.push(spikeMat);

    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
      const spread = (0.6 + Math.random() * 2.2) * scale;
      const speedZ = (5.5 + Math.random() * 5.0) * scale;
      const spike = new THREE.Mesh(geo.unitCone, spikeMat);
      spike.scale.set(0.12 * scale, 0.65 * scale, 0.12 * scale);
      spike.rotation.x = Math.PI / 2;
      root.add(spike);
      spikes.push({
        mesh: spike,
        vx: Math.cos(angle) * spread,
        vy: Math.sin(angle) * spread,
        vz: speedZ,
      });
    }

    return {
      type: 'haqi_wave',
      root,
      age: 0,
      duration,
      update: (dt, p) => {
        const ease = easeOutCubic(p);
        const coneR = (0.7 + ease * 2.2) * scale;
        const coneLen = (1.6 + ease * 3.4) * scale;
        cone.scale.set(coneR, coneLen, coneR);
        cone.position.z = coneLen * 0.5;
        coneMat.opacity = (1 - p) * 0.45;

        ringMat.opacity = (1 - p) * 0.85;
        sonicRings.forEach((r, idx) => {
          const phase = Math.min(1, p * 1.2 + idx * 0.15);
          const s = (0.35 + phase * 1.85) * scale;
          r.scale.set(s, s, 0.5);
          r.position.z = (0.4 + phase * 4.2) * scale;
        });

        spikeMat.opacity = (1 - p) * 0.95;
        for (const sp of spikes) {
          sp.mesh.position.x += sp.vx * dt;
          sp.mesh.position.y += sp.vy * dt;
          sp.mesh.position.z += sp.vz * dt;
        }
      },
      dispose: () => {
        ownedMats.forEach((m) => m.dispose());
      },
    };
  }

  // =========================================================================
  // 4. gum_bubble: Growing glossy pink translucent bubble popping into sparkles
  // =========================================================================
  private buildGumBubble(cue: VfxCue, geo: SharedGeometries): ActiveVfxEffect {
    const scale = cue.scale ?? 1;
    const duration = Math.max(0.25, cue.duration ?? 1.05);
    const color = cue.color ?? 0xff77c8;
    const popAt = 0.76;

    const root = new THREE.Group();
    root.position.copy(toVec3(cue.position));

    const ownedMats: THREE.Material[] = [];

    // Glossy translucent bubblegum sphere
    const bubbleMat = new THREE.MeshPhongMaterial({
      color,
      emissive: 0x661144,
      emissiveIntensity: 0.45,
      specular: 0xffffff,
      shininess: 110,
      transparent: true,
      opacity: 0.72,
    });
    ownedMats.push(bubbleMat);
    const bubble = new THREE.Mesh(geo.unitSphere, bubbleMat);
    bubble.scale.setScalar(0.15 * scale);
    root.add(bubble);

    // Pop sparkles (hidden until popAt)
    interface Sparkle {
      mesh: THREE.Mesh;
      dir: THREE.Vector3;
      speed: number;
    }
    const sparkles: Sparkle[] = [];
    const sparkleMat = new THREE.MeshBasicMaterial({
      color: 0xffb3e6,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMats.push(sparkleMat);

    for (let i = 0; i < 12; i++) {
      const theta = (i / 12) * Math.PI * 2;
      const phi = (Math.random() - 0.35) * Math.PI * 0.7;
      const d = new THREE.Vector3(
        Math.cos(theta) * Math.cos(phi),
        Math.sin(phi) + 0.3,
        Math.sin(theta) * Math.cos(phi),
      ).normalize();
      const m = new THREE.Mesh(geo.unitOcta, sparkleMat);
      m.visible = false;
      m.scale.setScalar(0.14 * scale);
      root.add(m);
      sparkles.push({ mesh: m, dir: d, speed: (2.2 + Math.random() * 2.0) * scale });
    }

    let popped = false;

    return {
      type: 'gum_bubble',
      root,
      age: 0,
      duration,
      update: (dt, p) => {
        if (p < popAt) {
          const growP = p / popAt;
          // Slight chewing pulse while inflating
          const chewPulse = 1 + Math.sin(growP * Math.PI * 6) * 0.08;
          const r = (0.18 + easeOutCubic(growP) * 0.95) * scale * chewPulse;
          bubble.scale.set(r, r * 0.96, r);
          bubble.position.y = r * 0.35;
          bubbleMat.opacity = 0.58 + growP * 0.25;
        } else {
          if (!popped) {
            popped = true;
            bubble.visible = false;
            for (const sp of sparkles) {
              sp.mesh.visible = true;
              sp.mesh.position.copy(bubble.position);
            }
          }
          const popP = (p - popAt) / (1 - popAt);
          sparkleMat.opacity = (1 - popP) * 0.95;
          for (const sp of sparkles) {
            sp.mesh.position.addScaledVector(sp.dir, sp.speed * dt);
            sp.mesh.rotation.y += 10 * dt;
            const s = (0.16 * (1 - popP * 0.7)) * scale;
            sp.mesh.scale.setScalar(Math.max(0.01, s));
          }
        }
      },
      dispose: () => {
        ownedMats.forEach((m) => m.dispose());
      },
    };
  }

  // =========================================================================
  // 5. box_aura: Golden sacred barrier rings pulsing around the cardboard box
  // =========================================================================
  private buildBoxAura(cue: VfxCue, geo: SharedGeometries): ActiveVfxEffect {
    const scale = cue.scale ?? 1;
    const duration = Math.max(0.25, cue.duration ?? 1.4);
    const color = cue.color ?? 0xffd24d;

    const root = new THREE.Group();
    root.position.copy(toVec3(cue.position));

    const ownedMats: THREE.Material[] = [];

    // Translucent sacred golden dome/cylinder barrier
    const shieldMat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMats.push(shieldMat);
    const shield = new THREE.Mesh(geo.unitCylinder, shieldMat);
    shield.scale.set(2.3 * scale, 1.7 * scale, 2.3 * scale);
    shield.position.y = 0.85 * scale;
    root.add(shield);

    // 2 orbiting golden halo rings
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffe985,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMats.push(ringMat);

    const ringA = new THREE.Mesh(geo.unitTorus, ringMat);
    ringA.rotation.x = Math.PI / 2;
    ringA.position.y = 0.6 * scale;
    ringA.scale.setScalar(1.35 * scale);
    root.add(ringA);

    const ringB = new THREE.Mesh(geo.unitTorus, ringMat);
    ringB.rotation.x = Math.PI / 2.6;
    ringB.position.y = 1.05 * scale;
    ringB.scale.setScalar(1.22 * scale);
    root.add(ringB);

    // Ground sacred seal ring
    const floorMat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMats.push(floorMat);
    const floorRing = new THREE.Mesh(geo.unitRing, floorMat);
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = 0.05;
    floorRing.scale.setScalar(1.55 * scale);
    root.add(floorRing);

    return {
      type: 'box_aura',
      root,
      age: 0,
      duration,
      update: (dt, p) => {
        const fade = p > 0.78 ? Math.max(0, (1 - p) / 0.22) : Math.min(1, p * 6);
        const pulse = 1 + Math.sin(p * Math.PI * 10) * 0.09;

        shield.rotation.y += 1.6 * dt;
        shieldMat.opacity = 0.22 * fade * pulse;

        ringA.rotation.z += 3.2 * dt;
        ringA.scale.setScalar(1.32 * scale * pulse);
        ringB.rotation.z -= 4.0 * dt;
        ringB.rotation.y += 2.2 * dt;
        ringMat.opacity = 0.88 * fade;

        floorRing.rotation.z -= 1.8 * dt;
        floorRing.scale.setScalar(1.55 * scale * (0.95 + pulse * 0.08));
        floorMat.opacity = 0.7 * fade;
      },
      dispose: () => {
        ownedMats.forEach((m) => m.dispose());
      },
    };
  }

  // =========================================================================
  // 6. adhesion_tether: Electric magenta/purple magnetic beam & orbiting sparks
  // =========================================================================
  private buildAdhesionTether(cue: VfxCue, geo: SharedGeometries): ActiveVfxEffect {
    const scale = cue.scale ?? 1;
    const duration = Math.max(0.12, cue.duration ?? 0.45);
    const color = cue.color ?? 0xd946ff;

    const start = toVec3(cue.position);
    const fallbackTarget = start.clone().add(normalizedDir(cue.direction).multiplyScalar(4 * scale));
    const end = cue.targetPosition ? toVec3(cue.targetPosition) : fallbackTarget;
    const delta = end.clone().sub(start);
    const dist = Math.max(0.3, delta.length());
    const dir = delta.clone().divideScalar(dist);

    const root = new THREE.Group();
    root.position.copy(start);
    root.quaternion.setFromUnitVectors(FORWARD_Z, dir);

    const ownedMats: THREE.Material[] = [];

    // Core glowing magnetic beam
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMats.push(coreMat, outerMat);

    const coreBeam = new THREE.Mesh(geo.unitCylinder, coreMat);
    coreBeam.rotation.x = Math.PI / 2;
    coreBeam.scale.set(0.08 * scale, dist, 0.08 * scale);
    coreBeam.position.z = dist * 0.5;
    root.add(coreBeam);

    const outerBeam = new THREE.Mesh(geo.unitCylinder, outerMat);
    outerBeam.rotation.x = Math.PI / 2;
    outerBeam.scale.set(0.24 * scale, dist, 0.24 * scale);
    outerBeam.position.z = dist * 0.5;
    root.add(outerBeam);

    // 8 orbiting electric sparks spiraling along the tether
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xff80ff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMats.push(sparkMat);

    const sparks: Array<{ mesh: THREE.Mesh; offset: number; angle: number; radius: number }> = [];
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(geo.unitOcta, sparkMat);
      m.scale.setScalar(0.16 * scale);
      root.add(m);
      sparks.push({
        mesh: m,
        offset: i / 8,
        angle: (i / 8) * Math.PI * 4,
        radius: (0.24 + (i % 2) * 0.14) * scale,
      });
    }

    return {
      type: 'adhesion_tether',
      root,
      age: 0,
      duration,
      update: (_dt, p) => {
        const fade = 1 - Math.pow(p, 1.8);
        const pulse = 0.8 + Math.sin(p * Math.PI * 12) * 0.35;
        coreMat.opacity = 0.85 * fade;
        outerMat.opacity = 0.52 * fade;
        outerBeam.scale.set(0.24 * scale * pulse, dist, 0.24 * scale * pulse);

        sparkMat.opacity = 0.95 * fade;
        for (const sp of sparks) {
          const t = (sp.offset + p * 1.4) % 1;
          const ang = sp.angle + p * Math.PI * 6;
          sp.mesh.position.set(
            Math.cos(ang) * sp.radius,
            Math.sin(ang) * sp.radius,
            t * dist,
          );
          sp.mesh.rotation.z = ang;
        }
      },
      dispose: () => {
        ownedMats.forEach((m) => m.dispose());
      },
    };
  }

  // =========================================================================
  // 7. truck_magnet_lines: Urgent pulsing red chevron suction lines -> Big Truck!
  // =========================================================================
  private buildTruckMagnetLines(cue: VfxCue, geo: SharedGeometries): ActiveVfxEffect {
    const scale = cue.scale ?? 1;
    const duration = Math.max(0.12, cue.duration ?? 0.55);
    const color = cue.color ?? 0xff2233;

    const start = toVec3(cue.position);
    const fallbackTarget = start.clone().add(normalizedDir(cue.direction).multiplyScalar(8 * scale));
    const end = cue.targetPosition ? toVec3(cue.targetPosition) : fallbackTarget;
    const delta = end.clone().sub(start);
    const dist = Math.max(0.5, delta.length());
    const dir = delta.clone().divideScalar(dist);

    const root = new THREE.Group();
    root.position.copy(start);
    root.quaternion.setFromUnitVectors(FORWARD_Z, dir);

    const ownedMats: THREE.Material[] = [];

    // Crimson warning rail
    const railMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMats.push(railMat);

    const rail = new THREE.Mesh(geo.unitCylinder, railMat);
    rail.rotation.x = Math.PI / 2;
    rail.scale.set(0.14 * scale, dist, 0.14 * scale);
    rail.position.z = dist * 0.5;
    root.add(rail);

    // 6 bright chevron arrows streaming from player toward the Big Truck (+Z)
    const chevMat = new THREE.MeshBasicMaterial({
      color: 0xff5544,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMats.push(chevMat);

    const chevrons: Array<{ group: THREE.Group; phase: number }> = [];
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      const leftBar = new THREE.Mesh(geo.unitBox, chevMat);
      leftBar.scale.set(0.12 * scale, 0.08 * scale, 0.62 * scale);
      leftBar.position.set(-0.22 * scale, 0, -0.12 * scale);
      leftBar.rotation.y = Math.PI * 0.24;

      const rightBar = new THREE.Mesh(geo.unitBox, chevMat);
      rightBar.scale.set(0.12 * scale, 0.08 * scale, 0.62 * scale);
      rightBar.position.set(0.22 * scale, 0, -0.12 * scale);
      rightBar.rotation.y = -Math.PI * 0.24;

      g.add(leftBar, rightBar);
      root.add(g);
      chevrons.push({ group: g, phase: i / 6 });
    }

    return {
      type: 'truck_magnet_lines',
      root,
      age: 0,
      duration,
      update: (_dt, p) => {
        const urgency = 0.65 + 0.35 * Math.sin(p * Math.PI * 14);
        const fade = p > 0.8 ? (1 - p) / 0.2 : 1;
        railMat.opacity = 0.42 * urgency * fade;
        chevMat.opacity = 0.95 * urgency * fade;

        for (const ch of chevrons) {
          const t = (ch.phase + p * 2.2) % 1;
          ch.group.position.z = t * dist;
          const s = 0.75 + Math.sin(t * Math.PI) * 0.55;
          ch.group.scale.setScalar(s);
        }
      },
      dispose: () => {
        ownedMats.forEach((m) => m.dispose());
      },
    };
  }

  // =========================================================================
  // 8. hit_spark: Bright starburst sparks + central impact flash diamond
  // =========================================================================
  private buildHitSpark(cue: VfxCue, geo: SharedGeometries): ActiveVfxEffect {
    const scale = cue.scale ?? 1;
    const duration = Math.max(0.08, cue.duration ?? 0.26);
    const color = cue.color ?? 0xffe066;

    const root = new THREE.Group();
    root.position.copy(toVec3(cue.position));

    const ownedMats: THREE.Material[] = [];

    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sparkMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMats.push(flashMat, sparkMat);

    const flash = new THREE.Mesh(geo.unitOcta, flashMat);
    flash.scale.setScalar(0.5 * scale);
    root.add(flash);

    const sparks: Array<{ mesh: THREE.Mesh; dir: THREE.Vector3; speed: number }> = [];
    for (let i = 0; i < 10; i++) {
      const dir = new THREE.Vector3(
        Math.random() * 2 - 1,
        Math.random() * 1.4 - 0.3,
        Math.random() * 2 - 1,
      ).normalize();
      const m = new THREE.Mesh(geo.unitBox, sparkMat);
      m.scale.set(0.07 * scale, 0.07 * scale, 0.42 * scale);
      m.quaternion.setFromUnitVectors(FORWARD_Z, dir);
      root.add(m);
      sparks.push({ mesh: m, dir, speed: (3.2 + Math.random() * 3.8) * scale });
    }

    return {
      type: 'hit_spark',
      root,
      age: 0,
      duration,
      update: (dt, p) => {
        const fade = 1 - p;
        flashMat.opacity = Math.max(0, 1 - p * 2.2);
        flash.scale.setScalar((0.5 + p * 0.9) * scale);
        sparkMat.opacity = fade;
        for (const s of sparks) {
          s.mesh.position.addScaledVector(s.dir, s.speed * dt * (1 - p * 0.45));
        }
      },
      dispose: () => {
        ownedMats.forEach((m) => m.dispose());
      },
    };
  }

  // =========================================================================
  // 9. heavy_shockwave: Double golden-crimson shockwave ring + vertical flash
  // =========================================================================
  private buildHeavyShockwave(cue: VfxCue, geo: SharedGeometries): ActiveVfxEffect {
    const scale = cue.scale ?? 1;
    const duration = Math.max(0.15, cue.duration ?? 0.55);
    const color = cue.color ?? 0xff5522;

    const root = new THREE.Group();
    root.position.copy(toVec3(cue.position));

    const ownedMats: THREE.Material[] = [];

    const outerMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xffe680,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xffcc66,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMats.push(outerMat, innerMat, pillarMat);

    const outerTorus = new THREE.Mesh(geo.unitTorus, outerMat);
    outerTorus.rotation.x = Math.PI / 2;
    outerTorus.position.y = 0.16;
    root.add(outerTorus);

    const innerRing = new THREE.Mesh(geo.unitRing, innerMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.08;
    root.add(innerRing);

    const pillar = new THREE.Mesh(geo.unitCylinder, pillarMat);
    pillar.position.y = 1.1 * scale;
    root.add(pillar);

    return {
      type: 'heavy_shockwave',
      root,
      age: 0,
      duration,
      update: (_dt, p) => {
        const ease = easeOutCubic(p);
        const fade = 1 - p;

        const r1 = (0.5 + ease * 4.4) * scale;
        outerTorus.scale.set(r1, r1, 1.3 * fade + 0.2);
        outerMat.opacity = fade * 0.95;

        const r2 = (0.3 + ease * 3.2) * scale;
        innerRing.scale.set(r2, r2, 1);
        innerMat.opacity = fade * 0.85;

        const pillarR = Math.max(0.05, (0.9 - ease * 0.6) * scale);
        pillar.scale.set(pillarR, (2.2 + ease * 1.4) * scale, pillarR);
        pillarMat.opacity = Math.max(0, (1 - p * 1.6) * 0.6);
      },
      dispose: () => {
        ownedMats.forEach((m) => m.dispose());
      },
    };
  }

  // =========================================================================
  // 10. happy_ring: Vibrant rainbow expanding disco torus rings + confetti
  // =========================================================================
  private buildHappyRing(cue: VfxCue, geo: SharedGeometries): ActiveVfxEffect {
    const scale = cue.scale ?? 1;
    const duration = Math.max(0.2, cue.duration ?? 0.72);

    const root = new THREE.Group();
    root.position.copy(toVec3(cue.position));

    const ownedMats: THREE.Material[] = [];
    const rainbow = [0xff3b7f, 0xffd93d, 0x3bf0ff, 0x7cff4d];
    const rings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; delay: number }> = [];

    rainbow.forEach((hex, idx) => {
      const mat = new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      ownedMats.push(mat);
      const mesh = new THREE.Mesh(geo.unitTorus, mat);
      mesh.rotation.x = Math.PI / 2;
      mesh.position.y = (0.1 + idx * 0.14) * scale;
      root.add(mesh);
      rings.push({ mesh, mat, delay: idx * 0.08 });
    });

    // Bouncing disco confetti cubes
    const confetti: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number }> = [];
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: rainbow[i % rainbow.length],
        transparent: true,
        opacity: 0.95,
      });
      ownedMats.push(mat);
      const m = new THREE.Mesh(geo.unitBox, mat);
      m.scale.set(0.18 * scale, 0.18 * scale, 0.05 * scale);
      const ang = (i / 8) * Math.PI * 2;
      root.add(m);
      confetti.push({
        mesh: m,
        vx: Math.cos(ang) * 3.0 * scale,
        vy: (2.8 + (i % 3) * 0.8) * scale,
        vz: Math.sin(ang) * 3.0 * scale,
      });
    }

    return {
      type: 'happy_ring',
      root,
      age: 0,
      duration,
      update: (dt, p) => {
        for (const r of rings) {
          const lp = Math.max(0, Math.min(1, (p - r.delay) / (1 - r.delay)));
          const ease = easeOutCubic(lp);
          const rad = (0.5 + ease * 4.5) * scale;
          r.mesh.scale.set(rad, rad, 1);
          r.mat.opacity = (1 - lp) * 0.9;
        }
        for (const c of confetti) {
          c.vy -= 9.8 * dt;
          c.mesh.position.x += c.vx * dt;
          c.mesh.position.y = Math.max(0.05, c.mesh.position.y + c.vy * dt);
          c.mesh.position.z += c.vz * dt;
          c.mesh.rotation.x += 9 * dt;
          c.mesh.rotation.y += 11 * dt;
          (c.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - p;
        }
      },
      dispose: () => {
        ownedMats.forEach((m) => m.dispose());
      },
    };
  }

  // =========================================================================
  // 11. oiia_vortex: Multi-ring spinning cyan/magenta neon vortex spirals
  // =========================================================================
  private buildOiiaVortex(cue: VfxCue, geo: SharedGeometries): ActiveVfxEffect {
    const scale = cue.scale ?? 1;
    const duration = Math.max(0.2, cue.duration ?? 0.78);

    const root = new THREE.Group();
    root.position.copy(toVec3(cue.position));

    const ownedMats: THREE.Material[] = [];
    const neonColors = [0x00f5ff, 0xff00dd, 0xffe600, 0x00ff99];

    const vortexRings: Array<{ mesh: THREE.Mesh; speed: number; mat: THREE.MeshBasicMaterial }> = [];
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: neonColors[i % neonColors.length],
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      ownedMats.push(mat);

      const ring = new THREE.Mesh(geo.unitTorus, mat);
      ring.rotation.x = Math.PI / 2 + (i % 2 === 0 ? 0.28 : -0.28);
      ring.position.y = (0.25 + i * 0.42) * scale;
      ring.scale.setScalar((0.9 + i * 0.35) * scale);
      root.add(ring);
      vortexRings.push({ mesh: ring, speed: (i % 2 === 0 ? 1 : -1) * (14 + i * 4), mat });
    }

    // 14 orbiting neon spiral cubes
    const orbiters: Array<{
      mesh: THREE.Mesh;
      baseAngle: number;
      baseY: number;
      radius: number;
      mat: THREE.MeshBasicMaterial;
    }> = [];
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: neonColors[i % neonColors.length],
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      ownedMats.push(mat);
      const m = new THREE.Mesh(geo.unitBox, mat);
      m.scale.setScalar(0.16 * scale);
      root.add(m);
      orbiters.push({
        mesh: m,
        baseAngle: (i / 14) * Math.PI * 2,
        baseY: (i / 14) * 1.6 * scale,
        radius: (0.85 + (i % 3) * 0.45) * scale,
        mat,
      });
    }

    return {
      type: 'oiia_vortex',
      root,
      age: 0,
      duration,
      update: (dt, p) => {
        const fade = p > 0.72 ? (1 - p) / 0.28 : 1;
        for (const vr of vortexRings) {
          vr.mesh.rotation.z += vr.speed * dt;
          vr.mesh.rotation.y += vr.speed * 0.45 * dt;
          vr.mat.opacity = 0.88 * fade;
        }
        for (const o of orbiters) {
          const ang = o.baseAngle + p * Math.PI * 7;
          const r = o.radius * (0.9 + p * 0.5);
          o.mesh.position.set(Math.cos(ang) * r, o.baseY + p * 1.1 * scale, Math.sin(ang) * r);
          o.mesh.rotation.x += 12 * dt;
          o.mesh.rotation.y += 16 * dt;
          o.mat.opacity = 0.92 * fade;
        }
      },
      dispose: () => {
        ownedMats.forEach((m) => m.dispose());
      },
    };
  }

  // =========================================================================
  // 12. banana_tears: Streaming blue glossy tear droplets splashing outward
  // =========================================================================
  private buildBananaTears(cue: VfxCue, geo: SharedGeometries): ActiveVfxEffect {
    const scale = cue.scale ?? 1;
    const duration = Math.max(0.2, cue.duration ?? 0.85);
    const color = cue.color ?? 0x38bdf8;

    const root = new THREE.Group();
    root.position.copy(toVec3(cue.position));

    const ownedMats: THREE.Material[] = [];

    const tearMat = new THREE.MeshPhongMaterial({
      color,
      emissive: 0x0b4f8a,
      emissiveIntensity: 0.4,
      specular: 0xffffff,
      shininess: 120,
      transparent: true,
      opacity: 0.88,
    });
    const splashMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMats.push(tearMat, splashMat);

    // Expanding blue tear puddle ring at floor
    const puddle = new THREE.Mesh(geo.unitRing, splashMat);
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.y = 0.04;
    root.add(puddle);

    interface TearDrop {
      mesh: THREE.Mesh;
      vx: number;
      vy: number;
      vz: number;
    }
    const drops: TearDrop[] = [];
    for (let i = 0; i < 14; i++) {
      // Twin waterfalls gushing left & right like Banana Cat meme!
      const side = i % 2 === 0 ? 1 : -1;
      const spreadAngle = (Math.random() - 0.5) * 1.1;
      const speed = (1.8 + Math.random() * 2.2) * scale;
      const m = new THREE.Mesh(geo.unitSphere, tearMat);
      m.scale.set(0.14 * scale, 0.24 * scale, 0.14 * scale);
      m.position.set(side * 0.22 * scale, 0.9 * scale, 0);
      root.add(m);
      drops.push({
        mesh: m,
        vx: side * Math.cos(spreadAngle) * speed,
        vy: (2.0 + Math.random() * 2.4) * scale,
        vz: Math.sin(spreadAngle) * speed,
      });
    }

    return {
      type: 'banana_tears',
      root,
      age: 0,
      duration,
      update: (dt, p) => {
        const fade = p > 0.7 ? (1 - p) / 0.3 : 1;
        tearMat.opacity = 0.88 * fade;

        const pr = (0.4 + easeOutCubic(p) * 2.6) * scale;
        puddle.scale.set(pr, pr, 1);
        splashMat.opacity = 0.65 * (1 - p);

        for (const d of drops) {
          d.vy -= 11.5 * dt;
          d.mesh.position.x += d.vx * dt;
          d.mesh.position.y = Math.max(0.06, d.mesh.position.y + d.vy * dt);
          d.mesh.position.z += d.vz * dt;
        }
      },
      dispose: () => {
        ownedMats.forEach((m) => m.dispose());
      },
    };
  }

  // =========================================================================
  // 13. spinosaurus_flare: Jagged crimson-gold dorsal flame spikes
  // =========================================================================
  private buildSpinosaurusFlare(cue: VfxCue, geo: SharedGeometries): ActiveVfxEffect {
    const scale = cue.scale ?? 1;
    const duration = Math.max(0.18, cue.duration ?? 0.65);
    const color = cue.color ?? 0xff3311;
    const dir = normalizedDir(cue.direction);

    const root = new THREE.Group();
    root.position.copy(toVec3(cue.position));
    root.rotation.y = yawFromDir(dir);

    const ownedMats: THREE.Material[] = [];

    const crimsonMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const goldMat = new THREE.MeshBasicMaterial({
      color: 0xffcc33,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedMats.push(crimsonMat, goldMat);

    // 7 arched dorsal flame spikes forming a fierce Spinosaurus sail crest
    const spikes: Array<{ mesh: THREE.Mesh; baseHeight: number; phase: number }> = [];
    const count = 7;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1); // 0..1 along spine
      const arch = Math.sin(t * Math.PI); // tallest at center of back
      const baseHeight = (0.65 + arch * 1.25) * scale;
      const zPos = (t - 0.5) * 1.9 * scale;
      const yPos = (0.35 + arch * 0.45) * scale;

      const spike = new THREE.Mesh(geo.unitCone, i % 2 === 0 ? crimsonMat : goldMat);
      spike.position.set(0, yPos, zPos);
      spike.rotation.x = (t - 0.5) * 0.55;
      spike.scale.set(0.22 * scale, baseHeight, 0.22 * scale);
      root.add(spike);
      spikes.push({ mesh: spike, baseHeight, phase: i * 0.7 });
    }

    return {
      type: 'spinosaurus_flare',
      root,
      age: 0,
      duration,
      update: (_dt, p) => {
        const popIn = Math.min(1, p * 5);
        const fade = p > 0.65 ? (1 - p) / 0.35 : 1;
        crimsonMat.opacity = 0.92 * fade;
        goldMat.opacity = 0.9 * fade;

        for (const s of spikes) {
          const flicker = 0.85 + Math.sin(p * 26 + s.phase) * 0.22;
          const h = s.baseHeight * popIn * flicker;
          s.mesh.scale.set(0.22 * scale * fade + 0.05, Math.max(0.05, h), 0.22 * scale);
        }
      },
      dispose: () => {
        ownedMats.forEach((m) => m.dispose());
      },
    };
  }

  // =========================================================================
  // 14. floating_text: Crisp high-DPI CJK billboard sprite rising & fading
  // =========================================================================
  private buildFloatingText(cue: VfxCue): ActiveVfxEffect {
    const duration = Math.max(0.25, cue.duration ?? 1.05);
    const handle = createFloatingTextSprite({
      text: cue.text ?? '哈气!',
      color: cue.color ?? 0xffd24d,
      scale: cue.scale ?? 1,
    });

    const root = new THREE.Group();
    root.position.copy(toVec3(cue.position));
    root.position.y += 0.35;
    root.add(handle.sprite);

    const startY = root.position.y;
    const riseHeight = 1.65 * (cue.scale ?? 1);

    return {
      type: 'floating_text',
      root,
      age: 0,
      duration,
      update: (_dt, p) => {
        // Elastic pop-in during first 22%, smooth rise, crisp fade during last 32%
        const popFactor = p < 0.22 ? easeOutBack(p / 0.22) : 1;
        handle.sprite.scale.set(
          handle.baseScaleX * popFactor,
          handle.baseScaleY * popFactor,
          1,
        );
        root.position.y = startY + easeOutCubic(p) * riseHeight;

        const alpha = p > 0.68 ? Math.max(0, (1 - p) / 0.32) : 1;
        handle.material.opacity = alpha;
      },
      dispose: () => {
        handle.dispose();
      },
    };
  }

  // =========================================================================
  // 15. dust_puff: Soft expanding puff spheres drifting upward/outward
  // =========================================================================
  private buildDustPuff(cue: VfxCue, geo: SharedGeometries): ActiveVfxEffect {
    const scale = cue.scale ?? 1;
    const duration = Math.max(0.15, cue.duration ?? 0.55);
    const color = cue.color ?? 0xd8cbb8;

    const root = new THREE.Group();
    root.position.copy(toVec3(cue.position));

    const ownedMats: THREE.Material[] = [];
    const puffs: Array<{
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      vel: THREE.Vector3;
      baseScale: number;
    }> = [];

    for (let i = 0; i < 7; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      });
      ownedMats.push(mat);

      const angle = (i / 7) * Math.PI * 2 + Math.random() * 0.5;
      const spd = (0.7 + Math.random() * 1.4) * scale;
      const mesh = new THREE.Mesh(geo.unitSphere, mat);
      const baseScale = (0.28 + Math.random() * 0.26) * scale;
      mesh.scale.setScalar(baseScale);
      mesh.position.set(Math.cos(angle) * 0.2 * scale, 0.1 * scale, Math.sin(angle) * 0.2 * scale);
      root.add(mesh);

      puffs.push({
        mesh,
        mat,
        vel: new THREE.Vector3(Math.cos(angle) * spd, (0.9 + Math.random() * 0.9) * scale, Math.sin(angle) * spd),
        baseScale,
      });
    }

    return {
      type: 'dust_puff',
      root,
      age: 0,
      duration,
      update: (dt, p) => {
        const drag = Math.max(0.2, 1 - p * 0.75);
        for (const pf of puffs) {
          pf.mesh.position.addScaledVector(pf.vel, dt * drag);
          pf.mesh.position.addScaledVector(UP_Y, 0.25 * dt * scale);
          const s = pf.baseScale * (1 + p * 1.85);
          pf.mesh.scale.setScalar(s);
          pf.mat.opacity = 0.62 * (1 - p);
        }
      },
      dispose: () => {
        ownedMats.forEach((m) => m.dispose());
      },
    };
  }
}

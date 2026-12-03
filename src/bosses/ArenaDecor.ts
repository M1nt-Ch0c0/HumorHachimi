import * as THREE from 'three';
import { buildProceduralCat, type ProceduralCatRig } from '@/core/ProceduralCatBuilder';
import type { OverheadCoverZone, Vec3Like } from '@/types/game';

/**
 * Helper to create a glowing Chinese meme sign CanvasTexture.
 * Safely returns null in Node/headless environments.
 */
export function createNeonSignTexture(
  line1: string,
  line2: string,
  bgColor = '#2a0f18',
  textColor = '#ffd75e',
  borderColor = '#ff5e7e',
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 58px "Noto Serif SC", "PingFang SC", sans-serif';
  ctx.fillText(line1, canvas.width / 2, 72);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px "Noto Sans SC", "PingFang SC", sans-serif';
  ctx.fillText(line2, canvas.width / 2, 140);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// Boss 1: Happy Cat — 欢喜迪斯科广场 (Disco Tiles, Note Pillars, Pop Cat Balloons)
// ============================================================================

export interface HappyArenaDecorHandle {
  group: THREE.Group;
  tiles: THREE.Mesh[];
  balloons: THREE.Group[];
  noteToppers: THREE.Group[];
  update(elapsed: number, happyScale: number): void;
}

export function buildHappyCatArenaDecor(radius: number): HappyArenaDecorHandle {
  const group = new THREE.Group();
  group.name = 'arena_decor_happy_cat';

  const tiles: THREE.Mesh[] = [];
  const palette = [0xff5ea8, 0xffd75e, 0x45f3ff, 0xa86bff, 0x6dff9c];

  // Radial disco dance floor tiles
  const tileGeo = new THREE.PlaneGeometry(2.15, 2.15);
  const gridRange = Math.floor((radius - 2.2) / 2.4);
  for (let gx = -gridRange; gx <= gridRange; gx++) {
    for (let gz = -gridRange; gz <= gridRange; gz++) {
      const wx = gx * 2.4;
      const wz = gz * 2.4;
      if (Math.hypot(wx, wz) > radius - 2.1) continue;

      const colorIdx = Math.abs(gx * 3 + gz * 5) % palette.length;
      const mat = new THREE.MeshBasicMaterial({
        color: palette[colorIdx],
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const tile = new THREE.Mesh(tileGeo.clone(), mat);
      tile.rotation.x = -Math.PI / 2;
      tile.position.set(wx, 0.025, wz);
      tile.userData.phase = (gx + gz) * 0.65;
      group.add(tile);
      tiles.push(tile);
    }
  }
  tileGeo.dispose();

  // 6 bouncing musical note pillars around the perimeter
  const noteToppers: THREE.Group[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const px = Math.cos(angle) * (radius - 0.55);
    const pz = Math.sin(angle) * (radius - 0.55);
    const color = palette[i % palette.length];

    const pillar = new THREE.Group();
    pillar.position.set(px, 0, pz);

    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.58, 3.8, 12),
      new THREE.MeshStandardMaterial({
        color: 0x2d1e48,
        emissive: color,
        emissiveIntensity: 0.28,
        roughness: 0.4,
      }),
    );
    shaft.position.y = 1.9;
    shaft.castShadow = true;
    pillar.add(shaft);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.09, 8, 20),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.75,
        roughness: 0.2,
      }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 3.7;
    pillar.add(ring);

    // Floating musical note emblem
    const noteGroup = new THREE.Group();
    noteGroup.position.y = 4.65;
    const noteMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.8,
      roughness: 0.2,
    });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), noteMat);
    head.scale.set(1.25, 0.9, 0.9);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 8), noteMat);
    stem.position.set(0.24, 0.52, 0);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.1), noteMat);
    flag.position.set(0.42, 0.95, 0);
    flag.rotation.z = -0.35;
    noteGroup.add(head, stem, flag);
    pillar.add(noteGroup);
    noteToppers.push(noteGroup);

    group.add(pillar);
  }

  // 4 floating Pop Cat balloons drifting around the upper sky!
  const balloons: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + 0.4;
    const bx = Math.cos(angle) * (radius + 2.8);
    const bz = Math.sin(angle) * (radius + 2.8);

    const balloon = new THREE.Group();
    balloon.position.set(bx, 6.8 + (i % 2) * 1.4, bz);
    balloon.lookAt(0, 5.5, 0);
    balloon.userData.baseY = balloon.position.y;
    balloon.userData.phase = i * 1.6;

    const headMat = new THREE.MeshStandardMaterial({
      color: 0xf4ece2,
      roughness: 0.45,
    });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 14), headMat);
    sphere.scale.set(1.06, 0.96, 1.0);
    balloon.add(sphere);

    // Cat ears
    const earGeo = new THREE.ConeGeometry(0.32, 0.65, 4);
    const leftEar = new THREE.Mesh(earGeo, headMat);
    leftEar.position.set(-0.62, 1.0, 0);
    leftEar.rotation.z = 0.25;
    const rightEar = new THREE.Mesh(earGeo.clone(), headMat);
    rightEar.position.set(0.62, 1.0, 0);
    rightEar.rotation.z = -0.25;
    balloon.add(leftEar, rightEar);

    // Eyes + iconic wide Pop Cat "O" mouth
    const darkMat = new THREE.MeshBasicMaterial({ color: 0x161210 });
    const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), darkMat);
    leftEye.position.set(-0.4, 0.22, 1.05);
    const rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), darkMat);
    rightEye.position.set(0.4, 0.22, 1.05);

    const popMouth = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xd94366 }),
    );
    popMouth.scale.set(0.85, 1.15, 0.55);
    popMouth.position.set(0, -0.28, 1.02);
    popMouth.name = 'pop_mouth';

    const stringMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 3.2, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }),
    );
    stringMesh.position.y = -2.6;

    balloon.add(leftEye, rightEye, popMouth, stringMesh);
    group.add(balloon);
    balloons.push(balloon);
  }

  return {
    group,
    tiles,
    balloons,
    noteToppers,
    update(elapsed: number, happyScale: number): void {
      const beatSpeed = 4.2 + (happyScale - 1) * 1.5;
      for (const tile of tiles) {
        const mat = tile.material as THREE.MeshBasicMaterial;
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * beatSpeed + (tile.userData.phase as number));
        mat.opacity = 0.12 + pulse * 0.32;
      }
      for (let i = 0; i < noteToppers.length; i++) {
        const topper = noteToppers[i];
        topper.position.y = 4.65 + Math.sin(elapsed * 4.5 + i) * 0.35;
        topper.rotation.y = elapsed * 1.8 + i;
      }
      for (const balloon of balloons) {
        const phase = balloon.userData.phase as number;
        const baseY = balloon.userData.baseY as number;
        balloon.position.y = baseY + Math.sin(elapsed * 1.8 + phase) * 0.6;
        const mouth = balloon.getObjectByName('pop_mouth');
        if (mouth) {
          const pop = 0.75 + 0.5 * Math.max(0, Math.sin(elapsed * 5.2 + phase));
          mouth.scale.set(0.85, pop * 1.25, 0.55);
        }
      }
    },
  };
}

// ============================================================================
// Boss 2: Fresh Bro — 深夜猫粮大排档 (Lanterns, Food Stall, Huh Cat Shopkeeper)
// ============================================================================

export interface FreshBroArenaDecorHandle {
  group: THREE.Group;
  huhCatRig: ProceduralCatRig;
  feederPositions: Vec3Like[];
  update(elapsed: number): void;
  disposeExtra(): void;
}

export function buildFreshBroArenaDecor(radius: number): FreshBroArenaDecorHandle {
  const group = new THREE.Group();
  group.name = 'arena_decor_fresh_bro';

  const lanterns: THREE.Group[] = [];
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3720, roughness: 0.88 });
  const awningMat = new THREE.MeshStandardMaterial({ color: 0xb83227, roughness: 0.75 });

  // Night-market Cat Food Stall positioned at north edge
  const stallGroup = new THREE.Group();
  stallGroup.position.set(0, 0, -(radius - 1.6));

  const counter = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.35, 1.8), woodMat);
  counter.position.set(0, 0.675, 0);
  counter.castShadow = true;
  counter.receiveShadow = true;
  stallGroup.add(counter);

  // Corner pillars supporting stall roof
  for (const sx of [-3.1, 3.1]) {
    for (const sz of [-0.75, 0.75]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.6, 8), woodMat);
      post.position.set(sx, 1.8, sz);
      post.castShadow = true;
      stallGroup.add(post);
    }
  }

  const roof = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.24, 2.7), awningMat);
  roof.position.set(0, 3.7, 0.1);
  roof.rotation.x = 0.14;
  roof.castShadow = true;
  stallGroup.add(roof);

  // Neon shop sign "新鲜猫粮铺 · 只吃刚倒的"
  const signTex = createNeonSignTexture(
    '新鲜猫粮铺',
    '只吃刚倒的 · 陈粮免谈',
    '#2a1014',
    '#ffd75e',
    '#ff7a2f',
  );
  const signMat = new THREE.MeshStandardMaterial({
    ...(signTex ? { map: signTex } : {}),
    color: signTex ? 0xffffff : 0xff9b3d,
    emissive: 0xff6a1f,
    emissiveIntensity: signTex ? 0.35 : 0.65,
    roughness: 0.35,
  });
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.45, 0.16), signMat);
  signBoard.position.set(0, 4.6, 0.45);
  stallGroup.add(signBoard);

  // Huh Cat Shopkeeper sitting behind the counter!
  const huhCatRig = buildProceduralCat({
    furColor: 0x8d8781,
    bellyColor: 0xf4f0ea,
    expression: 'blank',
    roundHead: true,
    scale: 1.05,
  });
  huhCatRig.root.position.set(0, 1.35, -0.1);
  stallGroup.add(huhCatRig.root);

  group.add(stallGroup);

  // Warm glowing night-market lanterns ringing the courtyard
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 + 0.25;
    const lx = Math.cos(angle) * (radius - 0.8);
    const lz = Math.sin(angle) * (radius - 0.8);

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.1, 4.4, 8),
      new THREE.MeshStandardMaterial({ color: 0x3b261a, roughness: 0.9 }),
    );
    pole.position.set(lx, 2.2, lz);
    group.add(pole);

    const lantern = new THREE.Group();
    lantern.position.set(lx, 4.15, lz);
    lantern.userData.phase = i * 0.9;

    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 12, 10),
      new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? 0xff5a36 : 0xffb833,
        emissive: i % 2 === 0 ? 0xff3b1f : 0xff9911,
        emissiveIntensity: 0.9,
        roughness: 0.3,
      }),
    );
    bulb.scale.set(1.0, 1.28, 1.0);
    lantern.add(bulb);
    group.add(lantern);
    lanterns.push(lantern);
  }

  // Two automatic cat-food dispenser stations on the east & west sides
  const feederPositions: Vec3Like[] = [
    { x: -(radius - 3.2), y: 0, z: -2.2 },
    { x: radius - 3.2, y: 0, z: -2.2 },
  ];

  for (const fp of feederPositions) {
    const feeder = new THREE.Group();
    feeder.position.set(fp.x, 0, fp.z);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 1.6, 1.1),
      new THREE.MeshStandardMaterial({ color: 0xeae4dc, roughness: 0.45, metalness: 0.15 }),
    );
    body.position.y = 0.8;
    body.castShadow = true;
    feeder.add(body);

    const hopper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.48, 0.95, 14),
      new THREE.MeshStandardMaterial({
        color: 0xd99b42,
        transparent: true,
        opacity: 0.82,
        roughness: 0.35,
      }),
    );
    hopper.position.y = 2.05;
    feeder.add(hopper);

    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 0.58, 0.14, 14),
      new THREE.MeshStandardMaterial({ color: 0xff8c2b, roughness: 0.5 }),
    );
    cap.position.y = 2.55;
    feeder.add(cap);

    group.add(feeder);
  }

  return {
    group,
    huhCatRig,
    feederPositions,
    update(elapsed: number): void {
      // Huh Cat tilts head left and right in perpetual "Huh?" confusion
      huhCatRig.headGroup.rotation.z = Math.sin(elapsed * 2.1) * 0.24;
      huhCatRig.headGroup.rotation.y = Math.sin(elapsed * 1.1) * 0.22;
      huhCatRig.applyPose({
        tailWagPhase: elapsed * 1.8,
        airplaneEars: 0.15,
      });

      for (const lantern of lanterns) {
        const phase = lantern.userData.phase as number;
        lantern.rotation.z = Math.sin(elapsed * 1.9 + phase) * 0.1;
      }
    },
    disposeExtra(): void {
      huhCatRig.dispose();
      if (signTex) {
        signTex.dispose();
      }
    },
  };
}

// ============================================================================
// Boss 3: Lao Wu — 古宅廊道 · 幽闭纱窗观 (Screen Door, 3 Destructible Shelters, Showerheads)
// ============================================================================

export interface ShelterVisual {
  id: string;
  zone: OverheadCoverZone;
  intactGroup: THREE.Group;
  rubbleGroup: THREE.Group;
}

export interface ShowerJetVisual {
  id: string;
  center: Vec3Like;
  radius: number;
  headGroup: THREE.Group;
  jetMesh: THREE.Mesh;
  splashRing: THREE.Mesh;
  active: boolean;
}

export interface LaoWuArenaDecorHandle {
  group: THREE.Group;
  shelters: Map<string, ShelterVisual>;
  showerJets: ShowerJetVisual[];
  setShelterIntact(id: string, intact: boolean): void;
  setShowerJetsActive(active: boolean, activeIds?: string[]): void;
  update(elapsed: number): void;
}

export function buildLaoWuArenaDecor(
  radius: number,
  covers: readonly OverheadCoverZone[],
): LaoWuArenaDecorHandle {
  const group = new THREE.Group();
  group.name = 'arena_decor_lao_wu';

  // Iconic Chinese courtyard wooden screen door (防盗纱窗) at north rim
  const screenDoor = new THREE.Group();
  screenDoor.position.set(0, 0, -(radius - 1.2));

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x4b2f1d, roughness: 0.85 });
  const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.32, 5.2, 0.32), frameMat);
  leftPost.position.set(-4.2, 2.6, 0);
  const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.32, 5.2, 0.32), frameMat);
  rightPost.position.set(4.2, 2.6, 0);
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.42, 0.42), frameMat);
  topBeam.position.set(0, 5.2, 0);
  const midBar = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.18, 0.18), frameMat);
  midBar.position.set(0, 2.4, 0);

  const meshPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(8.0, 4.9),
    new THREE.MeshBasicMaterial({
      color: 0x8ea3b0,
      transparent: true,
      opacity: 0.25,
      wireframe: true,
      side: THREE.DoubleSide,
    }),
  );
  meshPanel.position.set(0, 2.55, 0);
  screenDoor.add(leftPost, rightPost, topBeam, midBar, meshPanel);

  // Courtyard roof tiles overhang above screen door
  const eave = new THREE.Mesh(
    new THREE.BoxGeometry(9.8, 0.26, 1.8),
    new THREE.MeshStandardMaterial({ color: 0x2c343d, roughness: 0.8 }),
  );
  eave.position.set(0, 5.55, 0.45);
  eave.rotation.x = 0.22;
  screenDoor.add(eave);

  group.add(screenDoor);

  // Build 3 destructible themed shelters matching arena.overheadCovers
  const shelters = new Map<string, ShelterVisual>();
  for (const zone of covers) {
    const shelterRoot = new THREE.Group();
    shelterRoot.position.set(zone.center.x, 0, zone.center.z);

    const intactGroup = new THREE.Group();
    const rubbleGroup = new THREE.Group();
    rubbleGroup.visible = false;

    const r = zone.radius;
    const h = zone.ceilingHeight;

    if (zone.id.includes('cardboard')) {
      // Giant corrugated cardboard box pavilion
      const cardMat = new THREE.MeshStandardMaterial({
        color: 0xc29159,
        roughness: 0.92,
        side: THREE.DoubleSide,
      });
      const roof = new THREE.Mesh(new THREE.BoxGeometry(r * 1.9, 0.16, r * 1.9), cardMat);
      roof.position.y = h;
      roof.castShadow = true;
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(r * 1.9, h, 0.14), cardMat);
      backWall.position.set(0, h * 0.5, -r * 0.9);
      const sideWallL = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, r * 1.8), cardMat);
      sideWallL.position.set(-r * 0.9, h * 0.5, 0);
      const sideWallR = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, r * 1.8), cardMat);
      sideWallR.position.set(r * 0.9, h * 0.5, 0);
      intactGroup.add(roof, backWall, sideWallL, sideWallR);
    } else if (zone.id.includes('table')) {
      // Low Chinese mahogany tea table
      const tableMat = new THREE.MeshStandardMaterial({ color: 0x6e2b1d, roughness: 0.55 });
      const top = new THREE.Mesh(new THREE.BoxGeometry(r * 1.9, 0.24, r * 1.7), tableMat);
      top.position.y = h;
      top.castShadow = true;
      intactGroup.add(top);

      for (const lx of [-r * 0.78, r * 0.78]) {
        for (const lz of [-r * 0.68, r * 0.68]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.22, h, 0.22), tableMat);
          leg.position.set(lx, h * 0.5, lz);
          leg.castShadow = true;
          intactGroup.add(leg);
        }
      }
      // Teapot prop on top
      const teapot = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0x994a2b, roughness: 0.35 }),
      );
      teapot.position.set(0.3, h + 0.32, 0);
      intactGroup.add(teapot);
    } else {
      // Courtyard clothes-drying rack awning
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x9aa4ad, metalness: 0.6, roughness: 0.4 });
      const tarpMat = new THREE.MeshStandardMaterial({
        color: 0x3b7ca5,
        roughness: 0.75,
        side: THREE.DoubleSide,
      });
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(r * 2.0, 0.12, r * 1.8), tarpMat);
      canopy.position.y = h;
      canopy.rotation.z = 0.06;
      canopy.castShadow = true;
      intactGroup.add(canopy);

      for (const lx of [-r * 0.85, r * 0.85]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, h + 0.1, 8), poleMat);
        pole.position.set(lx, h * 0.5, 0);
        intactGroup.add(pole);
      }
    }

    // Golden-green claustro barrier floor ring
    const safeRing = new THREE.Mesh(
      new THREE.RingGeometry(r - 0.16, r, 32),
      new THREE.MeshBasicMaterial({
        color: 0xffd75e,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    safeRing.rotation.x = -Math.PI / 2;
    safeRing.position.y = 0.04;
    intactGroup.add(safeRing);

    // Rubble pieces shown once shelter is smashed!
    const rubbleMat = new THREE.MeshStandardMaterial({ color: 0x6c5842, roughness: 0.95 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const chunk = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.14, 0.5), rubbleMat);
      chunk.position.set(Math.cos(a) * (r * 0.45), 0.08, Math.sin(a) * (r * 0.45));
      chunk.rotation.set(0.15 * i, a, 0.2);
      rubbleGroup.add(chunk);
    }

    shelterRoot.add(intactGroup, rubbleGroup);
    group.add(shelterRoot);
    shelters.set(zone.id, { id: zone.id, zone, intactGroup, rubbleGroup });
  }

  // 4 Overhead Showerhead water-jet stations (descend & activate in Phase 2!)
  const showerLocations: Vec3Like[] = [
    { x: -5.5, y: 0, z: 2.0 },
    { x: 5.5, y: 0, z: 2.0 },
    { x: -4.8, y: 0, z: -6.8 },
    { x: 4.8, y: 0, z: -6.8 },
  ];

  const showerJets: ShowerJetVisual[] = [];
  for (let i = 0; i < showerLocations.length; i++) {
    const loc = showerLocations[i];
    const headGroup = new THREE.Group();
    headGroup.position.set(loc.x, 6.4, loc.z);
    headGroup.visible = false;

    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 2.2, 8),
      new THREE.MeshStandardMaterial({ color: 0xd0d7de, metalness: 0.75, roughness: 0.25 }),
    );
    pipe.position.y = 1.1;
    const nozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.65, 0.35, 14),
      new THREE.MeshStandardMaterial({ color: 0xe6edf3, metalness: 0.8, roughness: 0.2 }),
    );
    headGroup.add(pipe, nozzle);
    group.add(headGroup);

    const jetRadius = 2.05;
    const jetMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, jetRadius * 0.88, 6.2, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x3ecbff,
        transparent: true,
        opacity: 0.38,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    jetMesh.position.set(loc.x, 3.1, loc.z);
    jetMesh.visible = false;
    group.add(jetMesh);

    const splashRing = new THREE.Mesh(
      new THREE.RingGeometry(jetRadius - 0.3, jetRadius, 28),
      new THREE.MeshBasicMaterial({
        color: 0x5ce1ff,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    splashRing.rotation.x = -Math.PI / 2;
    splashRing.position.set(loc.x, 0.06, loc.z);
    splashRing.visible = false;
    group.add(splashRing);

    showerJets.push({
      id: `shower_${i}`,
      center: { ...loc },
      radius: jetRadius,
      headGroup,
      jetMesh,
      splashRing,
      active: false,
    });
  }

  return {
    group,
    shelters,
    showerJets,
    setShelterIntact(id: string, intact: boolean): void {
      const s = shelters.get(id);
      if (!s) return;
      s.intactGroup.visible = intact;
      s.rubbleGroup.visible = !intact;
    },
    setShowerJetsActive(active: boolean, activeIds?: string[]): void {
      const idSet = activeIds ? new Set(activeIds) : null;
      for (const jet of showerJets) {
        jet.headGroup.visible = active;
        const on = active && (!idSet || idSet.has(jet.id));
        jet.active = on;
        jet.jetMesh.visible = on;
        jet.splashRing.visible = on;
      }
    },
    update(elapsed: number): void {
      for (let i = 0; i < showerJets.length; i++) {
        const jet = showerJets[i];
        if (!jet.active) continue;
        jet.jetMesh.rotation.y = elapsed * 4.5 + i;
        const pulse = 0.92 + Math.sin(elapsed * 12 + i) * 0.08;
        jet.splashRing.scale.set(pulse, pulse, 1);
      }
    },
  };
}

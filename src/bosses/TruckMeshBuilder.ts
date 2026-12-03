import * as THREE from 'three';

export interface TruckVisualOptions {
  /** Linear speed in m/s used to spin the 6 tires */
  speed?: number;
  /** Whether the black-hole grille suction field is active */
  suctionActive?: boolean;
  /** Suction intensity 0..1 */
  suctionIntensity?: number;
  /** Body roll tilt angle in radians (e.g., ~0.61 rad = 35 deg on banana peel drift-tilt) */
  tiltAngle?: number;
  /** Flash headlights brightly during charge telegraph */
  headlightFlash?: boolean;
  /** Chassis vibration / engine rumble amplitude 0..1 */
  engineRumble?: number;
  /** Expose glowing belly weak-point pulse when tilted */
  exposeWeakBelly?: boolean;
}

export interface DayunTruckOptions {
  /** Overall scale multiplier (default 1.0 -> ~11m long x 3.6m wide x 4.2m tall) */
  scale?: number;
  /** Primary cab color (default bright Dayun crimson red) */
  cabColor?: number;
  /** Secondary cab/trailer accent color (default royal Dayun blue) */
  accentColor?: number;
  /** Cargo box color */
  cargoColor?: number;
  /** Custom roof sign text */
  roofText?: string;
  /** Custom bumper text */
  bumperText?: string;
  /** Custom side trailer banner text */
  sideBannerText?: string;
}

export interface DayunTruckRig {
  readonly root: THREE.Group;
  readonly bodyGroup: THREE.Group;
  readonly wheels: THREE.Object3D[];
  readonly vortexGroup: THREE.Group;
  readonly headlightCones: THREE.Mesh[];
  readonly bellyWeakCore: THREE.Mesh;
  update(dt: number, options?: TruckVisualOptions): void;
  dispose(): void;
}

/**
 * Creates a crisp Chinese meme sign CanvasTexture.
 * Safely returns null in headless/Node test environments without DOM canvas.
 */
function createSignCanvasTexture(
  width: number,
  height: number,
  bgColor: string,
  borderColor: string,
  lines: Array<{ text: string; color: string; font: string; y: number }>,
  hazardStripes = false,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, width, height);

  if (hazardStripes) {
    ctx.fillStyle = '#ffe135';
    const stripeW = 28;
    for (let x = -height; x < width + height; x += stripeW * 2) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + stripeW, 0);
      ctx.lineTo(x + stripeW - height * 0.6, height);
      ctx.lineTo(x - height * 0.6, height);
      ctx.closePath();
      ctx.fill();
    }
    // Inner dark backing bar for text readability
    ctx.fillStyle = 'rgba(18, 12, 12, 0.88)';
    ctx.fillRect(28, 14, width - 56, height - 28);
  }

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, width - 12, height - 12);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const line of lines) {
    ctx.font = line.font;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillText(line.text, width * 0.5 + 3, line.y + 3);
    ctx.fillStyle = line.color;
    ctx.fillText(line.text, width * 0.5, line.y);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the iconic 3D procedural 百吨王·大运重卡 (100-Ton Dayun Heavy Semi-Truck).
 * Local forward axis is +Z (matching ProceduralCatBuilder so rotation.y = atan2(dx, dz)).
 * Default dimensions at scale 1.0: length ~11.0m, width ~3.6m, height ~4.2m.
 */
export function buildDayunTruck(options: DayunTruckOptions = {}): DayunTruckRig {
  const scale = options.scale ?? 1.0;
  const cabColor = options.cabColor ?? 0xd92626;
  const accentColor = options.accentColor ?? 0x1656c4;
  const cargoColor = options.cargoColor ?? 0x243b6b;
  const roofText = options.roofText ?? '大运 · 百吨王';
  const bumperText = options.bumperText ?? '全险半挂 / 我以为是减速带';
  const sideBannerText = options.sideBannerText ?? '全险半挂 · 百吨王 · 专治哈基米';

  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const root = new THREE.Group();
  root.scale.setScalar(scale);

  // Body pivot tilts around Z when the 100-ton truck hilariously drifts on a banana peel!
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Shared materials
  const cabRedMat = track(
    new THREE.MeshStandardMaterial({ color: cabColor, roughness: 0.34, metalness: 0.32 }),
  );
  const accentBlueMat = track(
    new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.38, metalness: 0.28 }),
  );
  const cargoMat = track(
    new THREE.MeshStandardMaterial({ color: cargoColor, roughness: 0.55, metalness: 0.24 }),
  );
  const chassisMat = track(
    new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.8, metalness: 0.55 }),
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe6eef8, roughness: 0.16, metalness: 0.92 }),
  );
  const darkGlassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0e1828,
      roughness: 0.12,
      metalness: 0.85,
      emissive: 0x0b1a30,
      emissiveIntensity: 0.35,
    }),
  );
  const tireMat = track(
    new THREE.MeshStandardMaterial({ color: 0x151518, roughness: 0.9, metalness: 0.08 }),
  );
  const hubMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd0d8e4, roughness: 0.28, metalness: 0.85 }),
  );
  const headlightLensMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xfff2b2,
      emissiveIntensity: 2.2,
      roughness: 0.1,
    }),
  );
  const tailLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: 0xff1111,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    }),
  );
  const grilleInnerMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x26080c,
      emissive: 0xff1e2a,
      emissiveIntensity: 0.25,
      roughness: 0.5,
    }),
  );

  // --- 1. Heavy Steel Chassis Frame (z: -5.3 to +5.3) ---
  const chassisBeamGeo = track(new THREE.BoxGeometry(2.8, 0.42, 10.4));
  const chassisBeam = new THREE.Mesh(chassisBeamGeo, chassisMat);
  chassisBeam.position.set(0, 0.96, -0.05);
  chassisBeam.castShadow = true;
  chassisBeam.receiveShadow = true;
  bodyGroup.add(chassisBeam);

  // Exposed weak belly core underneath (glows hot orange-red when truck tilts 35 deg!)
  const bellyWeakMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff5a22,
      emissive: 0xff3b14,
      emissiveIntensity: 0.65,
      roughness: 0.35,
      metalness: 0.4,
    }),
  );
  const bellyWeakCore = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.75, 0.36, 3.6)),
    bellyWeakMat,
  );
  bellyWeakCore.position.set(0, 0.68, 0.7);
  bodyGroup.add(bellyWeakCore);

  // --- 2. Bright Red & Blue Heavy Cab (z: +2.1 to +5.25) ---
  const cabMain = new THREE.Mesh(track(new THREE.BoxGeometry(3.36, 2.35, 3.05)), cabRedMat);
  cabMain.position.set(0, 2.35, 3.68);
  cabMain.castShadow = true;
  cabMain.receiveShadow = true;
  bodyGroup.add(cabMain);

  // Aerodynamic royal-blue roof fairing / wind deflector
  const roofCap = new THREE.Mesh(track(new THREE.BoxGeometry(3.2, 0.58, 2.65)), accentBlueMat);
  roofCap.position.set(0, 3.68, 3.55);
  roofCap.castShadow = true;
  bodyGroup.add(roofCap);

  // Blue racing stripes along cab sides
  const sideStripeGeo = track(new THREE.BoxGeometry(3.42, 0.28, 2.95));
  const sideStripe = new THREE.Mesh(sideStripeGeo, accentBlueMat);
  sideStripe.position.set(0, 1.98, 3.68);
  bodyGroup.add(sideStripe);

  // Cab Windshield + Side Windows
  const windshield = new THREE.Mesh(track(new THREE.BoxGeometry(3.0, 0.92, 0.14)), darkGlassMat);
  windshield.position.set(0, 2.86, 5.18);
  windshield.rotation.x = -0.08;
  bodyGroup.add(windshield);

  const sideWinGeo = track(new THREE.BoxGeometry(3.42, 0.78, 1.32));
  const sideWin = new THREE.Mesh(sideWinGeo, darkGlassMat);
  sideWin.position.set(0, 2.86, 4.15);
  bodyGroup.add(sideWin);

  // Side mirrors on chrome arms
  const mirrorGeo = track(new THREE.BoxGeometry(0.18, 0.64, 0.26));
  const mirrorArmGeo = track(new THREE.BoxGeometry(0.36, 0.08, 0.08));
  for (const side of [-1, 1]) {
    const mirror = new THREE.Mesh(mirrorGeo, chromeMat);
    mirror.position.set(side * 1.92, 2.75, 4.88);
    const arm = new THREE.Mesh(mirrorArmGeo, chromeMat);
    arm.position.set(side * 1.74, 2.95, 4.88);
    bodyGroup.add(mirror, arm);
  }

  // Twin vertical chrome exhaust smokestacks behind cab
  const stackGeo = track(new THREE.CylinderGeometry(0.11, 0.13, 3.0, 10));
  for (const side of [-1, 1]) {
    const stack = new THREE.Mesh(stackGeo, chromeMat);
    stack.position.set(side * 1.62, 2.75, 2.15);
    stack.castShadow = true;
    bodyGroup.add(stack);
  }

  // --- 3. Iconic Glowing Roof Sign: 「大运 · 百吨王」 ---
  const roofSignTex = createSignCanvasTexture(
    512,
    128,
    '#b81111',
    '#ffdd44',
    [
      {
        text: roofText,
        color: '#fff6b0',
        font: '900 66px "Noto Serif SC", "PingFang SC", "Microsoft YaHei", sans-serif',
        y: 66,
      },
    ],
    false,
  );
  if (roofSignTex) track(roofSignTex);
  const roofSignMat = track(
    new THREE.MeshStandardMaterial({
      ...(roofSignTex ? { map: roofSignTex, emissiveMap: roofSignTex } : {}),
      color: roofSignTex ? 0xffffff : 0xffd43b,
      emissive: 0xffaa22,
      emissiveIntensity: 0.95,
      roughness: 0.25,
    }),
  );
  const roofSignHousing = new THREE.Mesh(track(new THREE.BoxGeometry(2.96, 0.68, 0.36)), chassisMat);
  roofSignHousing.position.set(0, 4.02, 4.55);
  const roofSignFace = new THREE.Mesh(track(new THREE.PlaneGeometry(2.86, 0.6)), roofSignMat);
  roofSignFace.position.set(0, 4.02, 4.74);
  bodyGroup.add(roofSignHousing, roofSignFace);

  // --- 4. Massive Chrome Front Grille + Black-Hole Suction Vortex ---
  const grilleBack = new THREE.Mesh(track(new THREE.BoxGeometry(2.45, 1.12, 0.18)), grilleInnerMat);
  grilleBack.position.set(0, 1.75, 5.2);
  bodyGroup.add(grilleBack);

  // Horizontal chrome grille slats
  const slatGeo = track(new THREE.BoxGeometry(2.4, 0.08, 0.12));
  for (let i = 0; i < 6; i++) {
    const slat = new THREE.Mesh(slatGeo, chromeMat);
    slat.position.set(0, 1.32 + i * 0.17, 5.28);
    bodyGroup.add(slat);
  }
  // Chrome grille border frame
  const frameVGeo = track(new THREE.BoxGeometry(0.12, 1.18, 0.16));
  for (const side of [-1, 1]) {
    const bar = new THREE.Mesh(frameVGeo, chromeMat);
    bar.position.set(side * 1.24, 1.75, 5.28);
    bodyGroup.add(bar);
  }

  // Black-Hole Suction Vortex Group (activates during 大卡车自动吸附!)
  const vortexGroup = new THREE.Group();
  vortexGroup.position.set(0, 1.75, 5.42);
  vortexGroup.visible = false;

  const vortexCoreMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x160005,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    }),
  );
  const vortexCore = new THREE.Mesh(track(new THREE.CircleGeometry(0.68, 24)), vortexCoreMat);
  vortexGroup.add(vortexCore);

  const vortexOuterMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xff2244,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const vortexInnerMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xff9933,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const outerRing = new THREE.Mesh(track(new THREE.TorusGeometry(1.18, 0.11, 10, 32)), vortexOuterMat);
  const midRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.84, 0.08, 8, 28)), vortexInnerMat);
  vortexGroup.add(outerRing, midRing);

  // Swirling radial vortex blades
  const spokeGeo = track(new THREE.BoxGeometry(0.1, 1.35, 0.06));
  for (let i = 0; i < 6; i++) {
    const spoke = new THREE.Mesh(spokeGeo, i % 2 === 0 ? vortexOuterMat : vortexInnerMat);
    const angle = (i / 6) * Math.PI * 2;
    spoke.position.set(Math.cos(angle) * 0.65, Math.sin(angle) * 0.65, 0.04);
    spoke.rotation.z = angle + 0.55;
    vortexGroup.add(spoke);
  }
  bodyGroup.add(vortexGroup);

  // --- 5. Heavy Front Bumper + Sticker 「全险半挂 / 我以为是减速带」 ---
  const bumper = new THREE.Mesh(track(new THREE.BoxGeometry(3.56, 0.56, 0.45)), chromeMat);
  bumper.position.set(0, 0.86, 5.36);
  bumper.castShadow = true;
  bodyGroup.add(bumper);

  const bumperTex = createSignCanvasTexture(
    640,
    120,
    '#cc1818',
    '#ffffff',
    [
      {
        text: bumperText,
        color: '#ffef70',
        font: '900 40px "PingFang SC", "Microsoft YaHei", sans-serif',
        y: 62,
      },
    ],
    true,
  );
  if (bumperTex) track(bumperTex);
  const bumperPlateMat = track(
    new THREE.MeshStandardMaterial({
      ...(bumperTex ? { map: bumperTex } : {}),
      color: bumperTex ? 0xffffff : 0xffdd33,
      emissive: 0x331100,
      emissiveIntensity: 0.4,
      roughness: 0.35,
    }),
  );
  const bumperPlate = new THREE.Mesh(track(new THREE.PlaneGeometry(3.32, 0.48)), bumperPlateMat);
  bumperPlate.position.set(0, 0.86, 5.6);
  bodyGroup.add(bumperPlate);

  // --- 6. Twin Volumetric Headlight Cones ---
  const headlightCones: THREE.Mesh[] = [];
  const coneGeo = track(new THREE.ConeGeometry(1.75, 8.2, 18, 1, true));
  const coneMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xfff4c2,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const lampGeo = track(new THREE.BoxGeometry(0.56, 0.34, 0.14));

  for (const side of [-1, 1]) {
    const lamp = new THREE.Mesh(lampGeo, headlightLensMat);
    lamp.position.set(side * 1.28, 1.38, 5.26);
    bodyGroup.add(lamp);

    const cone = new THREE.Mesh(coneGeo, coneMat);
    // Cone tip starts at lamp and opens forward toward +Z
    cone.rotation.x = -Math.PI / 2;
    cone.position.set(side * 1.28, 1.25, 9.35);
    bodyGroup.add(cone);
    headlightCones.push(cone);
  }

  // --- 7. Trailing Semi-Trailer Cargo Box (z: -5.45 to +1.95) ---
  const cargoBox = new THREE.Mesh(track(new THREE.BoxGeometry(3.52, 2.86, 7.4)), cargoMat);
  cargoBox.position.set(0, 2.68, -1.75);
  cargoBox.castShadow = true;
  cargoBox.receiveShadow = true;
  bodyGroup.add(cargoBox);

  // Corrugated steel vertical ribs along trailer sides
  const ribGeo = track(new THREE.BoxGeometry(3.58, 2.74, 0.12));
  for (let i = 0; i < 9; i++) {
    const rib = new THREE.Mesh(ribGeo, accentBlueMat);
    rib.position.set(0, 2.68, -5.0 + i * 0.82);
    bodyGroup.add(rib);
  }

  // Side trailer banners on left & right
  const sideBannerTex = createSignCanvasTexture(
    768,
    192,
    '#142552',
    '#ff4433',
    [
      {
        text: sideBannerText,
        color: '#ffe866',
        font: '900 50px "Noto Serif SC", "PingFang SC", "Microsoft YaHei", sans-serif',
        y: 72,
      },
      {
        text: '⚠️ 自动吸附警告 · 保持安全距离 ⚠️',
        color: '#ff6666',
        font: '700 32px "PingFang SC", "Microsoft YaHei", sans-serif',
        y: 142,
      },
    ],
    false,
  );
  if (sideBannerTex) track(sideBannerTex);
  const sideBannerMat = track(
    new THREE.MeshStandardMaterial({
      ...(sideBannerTex ? { map: sideBannerTex } : {}),
      color: sideBannerTex ? 0xffffff : 0xffd740,
      emissive: 0x332200,
      emissiveIntensity: 0.35,
      roughness: 0.45,
    }),
  );
  const sideBannerGeo = track(new THREE.PlaneGeometry(6.4, 1.55));
  const leftBanner = new THREE.Mesh(sideBannerGeo, sideBannerMat);
  leftBanner.position.set(-1.81, 2.75, -1.75);
  leftBanner.rotation.y = -Math.PI / 2;
  const rightBanner = new THREE.Mesh(sideBannerGeo, sideBannerMat);
  rightBanner.position.set(1.81, 2.75, -1.75);
  rightBanner.rotation.y = Math.PI / 2;
  bodyGroup.add(leftBanner, rightBanner);

  // Rear tail lights
  const tailGeo = track(new THREE.BoxGeometry(0.65, 0.24, 0.14));
  for (const side of [-1, 1]) {
    const tail = new THREE.Mesh(tailGeo, tailLightMat);
    tail.position.set(side * 1.25, 1.12, -5.48);
    bodyGroup.add(tail);
  }

  // --- 8. Six Oversized Spinning Black Tires (2 Front + 4 Rear Dual-Axle) ---
  const wheels: THREE.Object3D[] = [];
  const wheelRadius = 0.72;
  const tireGeo = track(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.56, 18));
  const rimGeo = track(new THREE.CylinderGeometry(0.38, 0.38, 0.6, 12));
  const lugGeo = track(new THREE.BoxGeometry(0.08, 0.62, 0.54));

  const wheelPositions: Array<[number, number]> = [
    [-1.68, 3.85],
    [1.68, 3.85],
    [-1.68, -2.05],
    [1.68, -2.05],
    [-1.68, -3.75],
    [1.68, -3.75],
  ];

  for (const [wx, wz] of wheelPositions) {
    const wheelPivot = new THREE.Group();
    wheelPivot.position.set(wx, wheelRadius, wz);

    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;

    const rim = new THREE.Mesh(rimGeo, hubMat);
    rim.rotation.z = Math.PI / 2;

    // Cross spokes so tire spin is visually unmistakable
    const lugA = new THREE.Mesh(lugGeo, chassisMat);
    const lugB = new THREE.Mesh(lugGeo, chassisMat);
    lugB.rotation.x = Math.PI / 2;

    wheelPivot.add(tire, rim, lugA, lugB);
    bodyGroup.add(wheelPivot);
    wheels.push(wheelPivot);
  }

  // Axle shafts connecting wheel pairs
  const axleGeo = track(new THREE.CylinderGeometry(0.14, 0.14, 3.4, 8));
  for (const az of [3.85, -2.05, -3.75]) {
    const axle = new THREE.Mesh(axleGeo, chassisMat);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, wheelRadius, az);
    bodyGroup.add(axle);
  }

  let animTime = 0;

  const update = (dt: number, visualOpts: TruckVisualOptions = {}): void => {
    animTime += dt;
    const speed = visualOpts.speed ?? 0;
    const suctionActive = visualOpts.suctionActive ?? false;
    const suctionIntensity = visualOpts.suctionIntensity ?? (suctionActive ? 1 : 0);
    const tiltAngle = visualOpts.tiltAngle ?? 0;
    const headlightFlash = visualOpts.headlightFlash ?? false;
    const engineRumble = visualOpts.engineRumble ?? 0.2;
    const exposeWeakBelly = visualOpts.exposeWeakBelly ?? Math.abs(tiltAngle) > 0.25;

    // Spin all 6 tires proportionally to forward speed
    const angularDelta = (speed / Math.max(0.3, wheelRadius * scale)) * dt;
    for (const wheel of wheels) {
      wheel.rotation.x += angularDelta;
    }

    // Smooth body roll tilt (e.g., 35° hilarious banana peel drift-tilt!)
    bodyGroup.rotation.z += (tiltAngle - bodyGroup.rotation.z) * Math.min(1, dt * 8);
    // Lift slightly on tilt so inner wheels stay grounded
    const tiltLift = Math.abs(Math.sin(bodyGroup.rotation.z)) * 1.15;
    const rumbleY = Math.sin(animTime * 42) * 0.035 * engineRumble;
    bodyGroup.position.y = tiltLift + rumbleY;

    // Black-hole grille suction vortex animation
    vortexGroup.visible = suctionActive || suctionIntensity > 0.05;
    if (vortexGroup.visible) {
      vortexGroup.rotation.z -= dt * (6 + suctionIntensity * 12);
      const pulse = 0.88 + Math.sin(animTime * 18) * 0.18 * suctionIntensity;
      vortexGroup.scale.setScalar(pulse * (0.75 + suctionIntensity * 0.55));
      grilleInnerMat.emissiveIntensity = 1.2 + Math.sin(animTime * 22) * 0.6;
    } else {
      grilleInnerMat.emissiveIntensity = 0.25;
    }

    // Headlight beam flash during charge telegraph
    const flashWave = headlightFlash ? 0.55 + Math.abs(Math.sin(animTime * 20)) * 0.45 : 1.0;
    coneMat.opacity = headlightFlash ? 0.34 * flashWave : 0.18;
    coneMat.color.setHex(headlightFlash ? 0xffdd77 : 0xfff4c2);
    headlightLensMat.emissiveIntensity = headlightFlash ? 3.2 * flashWave : 2.0;

    // Weak belly glow pulse when truck is tilted & vulnerable
    bellyWeakMat.emissiveIntensity = exposeWeakBelly
      ? 1.6 + Math.sin(animTime * 16) * 0.7
      : 0.45;
  };

  const dispose = (): void => {
    for (const item of disposables) {
      item.dispose();
    }
  };

  return {
    root,
    bodyGroup,
    wheels,
    vortexGroup,
    headlightCones,
    bellyWeakCore,
    update,
    dispose,
  };
}

/**
 * Smaller, brisk passing highway semi-truck variant for Boss 6 Phase 1 road flybys!
 * (~7.9m long, bright highway blue cab with red cargo stripe).
 */
export function buildHighwayTruck(): DayunTruckRig {
  return buildDayunTruck({
    scale: 0.72,
    cabColor: 0x1a68d1,
    accentColor: 0xd92626,
    cargoColor: 0x394b63,
    roofText: '国道大运 · 疾驰',
    bumperText: '让开！我以为是减速带！',
    sideBannerText: '绝命国道 · 自动吸附测试车',
  });
}

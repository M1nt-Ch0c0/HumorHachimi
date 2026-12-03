import * as THREE from 'three';

export type CatFaceExpression =
  | 'normal'
  | 'angry'
  | 'haqi'
  | 'happy'
  | 'cry'
  | 'blank'
  | 'maodie'
  | 'smug';

export type CatAccessoryType =
  | 'cardboard_box'
  | 'banana_suit'
  | 'sunglasses'
  | 'white_gloves'
  | 'halo'
  | 'crown';

export interface ProceduralCatOptions {
  furColor?: number;
  bellyColor?: number;
  earInnerColor?: number;
  pawColor?: number;
  stripeColor?: number;
  scale?: number;
  roundHead?: boolean;
  expression?: CatFaceExpression;
  accessories?: CatAccessoryType[];
}

export interface CatPoseParams {
  /** Walk/run stride phase in radians */
  walkCycle?: number;
  /** Walk speed blend 0..1 */
  walkAmount?: number;
  /** 飞机耳 / 圆头 flattening amount (0 = upright, 1 = full airplane ears) */
  airplaneEars?: number;
  /** 棘背龙弓背 spine arch amount (0..1) */
  spinosaurusArch?: number;
  /** Jaw open amount for 哈气 / 嚼口香糖 (0..1) */
  jawOpen?: number;
  /** Chewing gum cyclic animation phase in radians */
  chewingPhase?: number;
  /** Happy 巨化 / fried-fur puff multiplier (default 1.0) */
  puffScale?: number;
  /** Upright bipedal jump/stand factor for Happy猫 (0 = quadruped, 1 = upright) */
  standUp?: number;
  /** Tail wag phase in radians */
  tailWagPhase?: number;
  /** Tail puffiness 0..1 */
  tailPuff?: number;
  /** Right/left front paw swipe amount (-1..1) */
  pawSwipe?: number;
  /** Spin angle around Y (for OIIA旋转猫) */
  spinY?: number;
}

export interface ProceduralCatRig {
  readonly root: THREE.Group;
  readonly bodyPivot: THREE.Group;
  readonly headGroup: THREE.Group;
  readonly leftEar: THREE.Group;
  readonly rightEar: THREE.Group;
  readonly jawGroup: THREE.Group;
  readonly tailPivot: THREE.Group;
  readonly legs: {
    frontLeft: THREE.Group;
    frontRight: THREE.Group;
    backLeft: THREE.Group;
    backRight: THREE.Group;
  };
  readonly accessories: Map<CatAccessoryType, THREE.Object3D>;
  setExpression(expression: CatFaceExpression): void;
  setAccessoryVisible(accessory: CatAccessoryType, visible: boolean): void;
  applyPose(pose: CatPoseParams): void;
  dispose(): void;
}

/**
 * Generates a stylized meme cat face texture on an HTML canvas.
 * Falls back cleanly to null in headless/Node test environments.
 */
export function createCatFaceTexture(
  expression: CatFaceExpression,
  furColorHex = 0xd98a3b,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const baseColor = `#${furColorHex.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 256);

  // Forehead tabby "M" stripes
  ctx.strokeStyle = 'rgba(40, 22, 10, 0.35)';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(88, 36);
  ctx.lineTo(106, 62);
  ctx.lineTo(128, 42);
  ctx.lineTo(150, 62);
  ctx.lineTo(168, 36);
  ctx.stroke();

  // Cheek muzzle patch
  ctx.fillStyle = 'rgba(255, 248, 236, 0.72)';
  ctx.beginPath();
  ctx.ellipse(128, 166, 56, 40, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyes by expression
  const drawRoundEye = (cx: number, cy: number, pupilR: number, angryTilt = 0): void => {
    ctx.fillStyle = '#fff9e6';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 24, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#151210';
    ctx.beginPath();
    ctx.ellipse(cx, cy, pupilR, Math.min(20, pupilR * 1.15), 0, 0, Math.PI * 2);
    ctx.fill();

    // Eye catchlight
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx - 7, cy - 7, 5, 0, Math.PI * 2);
    ctx.fill();

    if (angryTilt !== 0) {
      ctx.fillStyle = baseColor;
      ctx.beginPath();
      ctx.moveTo(cx - 28, cy - 26);
      ctx.lineTo(cx + 28, cy - 26);
      ctx.lineTo(cx + 28, cy - 8 + angryTilt * 14);
      ctx.lineTo(cx - 28, cy - 8 - angryTilt * 14);
      ctx.closePath();
      ctx.fill();
    }
  };

  if (expression === 'happy') {
    ctx.strokeStyle = '#1b1410';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(82, 118, 20, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(174, 118, 20, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  } else if (expression === 'cry') {
    // Waterfall tears for 香蕉哭泣猫
    ctx.fillStyle = '#53c8ff';
    ctx.fillRect(64, 118, 26, 128);
    ctx.fillRect(166, 118, 26, 128);
    drawRoundEye(82, 112, 15, 0);
    drawRoundEye(174, 112, 15, 0);
  } else if (expression === 'angry' || expression === 'haqi') {
    drawRoundEye(82, 112, expression === 'haqi' ? 7 : 11, 1);
    drawRoundEye(174, 112, expression === 'haqi' ? 7 : 11, -1);
  } else if (expression === 'maodie') {
    // 圆头耄耋 iconic intense staring eyes
    drawRoundEye(82, 114, 13, 0.55);
    drawRoundEye(174, 114, 13, -0.55);
  } else if (expression === 'blank') {
    // Huh / 新鲜哥 wide blank eyes
    drawRoundEye(80, 114, 16, 0);
    drawRoundEye(176, 114, 16, 0);
  } else if (expression === 'smug') {
    drawRoundEye(82, 116, 11, 0.35);
    drawRoundEye(174, 116, 11, -0.35);
  } else {
    drawRoundEye(82, 114, 14, 0);
    drawRoundEye(174, 114, 14, 0);
  }

  // Pink nose
  ctx.fillStyle = '#e87a8c';
  ctx.beginPath();
  ctx.moveTo(116, 144);
  ctx.lineTo(140, 144);
  ctx.lineTo(128, 158);
  ctx.closePath();
  ctx.fill();

  // Mouth / Fangs
  ctx.strokeStyle = '#1b1410';
  ctx.lineWidth = 6;
  if (expression === 'haqi' || expression === 'angry') {
    ctx.fillStyle = '#8b1e28';
    ctx.beginPath();
    ctx.ellipse(128, 186, 30, expression === 'haqi' ? 28 : 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Sharp white fangs!
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(106, 168);
    ctx.lineTo(114, 188);
    ctx.lineTo(120, 168);
    ctx.moveTo(136, 168);
    ctx.lineTo(142, 188);
    ctx.lineTo(150, 168);
    ctx.fill();
  } else if (expression === 'happy') {
    ctx.fillStyle = '#d9536f';
    ctx.beginPath();
    ctx.arc(128, 174, 22, 0, Math.PI);
    ctx.fill();
    ctx.stroke();
  } else if (expression === 'cry') {
    ctx.fillStyle = '#7c2233';
    ctx.beginPath();
    ctx.ellipse(128, 186, 20, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // Classic ":3" cat mouth
    ctx.beginPath();
    ctx.moveTo(128, 158);
    ctx.lineTo(128, 172);
    ctx.moveTo(102, 172);
    ctx.quadraticCurveTo(115, 186, 128, 172);
    ctx.quadraticCurveTo(141, 186, 154, 172);
    ctx.stroke();
  }

  // Whiskers
  ctx.strokeStyle = 'rgba(28, 22, 18, 0.7)';
  ctx.lineWidth = 3.5;
  for (const dir of [-1, 1]) {
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(128 + dir * 48, 160 + i * 11);
      ctx.lineTo(128 + dir * 102, 156 + i * 16);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural Three.js 3D stylized meme cat factory.
 * Reusable for 天命咪 (Player) and all 6 Bosses with customizable colors,
 * ear tilt (飞机耳), spine arch (棘背龙), jaw (哈气/嚼口香糖), tail puff,
 * Happy巨化 stand-up/puff, and toggleable accessories.
 */
export function buildProceduralCat(options: ProceduralCatOptions = {}): ProceduralCatRig {
  const furColor = options.furColor ?? 0xd98a3b;
  const bellyColor = options.bellyColor ?? 0xf7ecd8;
  const earInnerColor = options.earInnerColor ?? 0xf29cb0;
  const pawColor = options.pawColor ?? 0xf7f2e8;
  const baseScale = options.scale ?? 1.0;

  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const furMat = track(
    new THREE.MeshStandardMaterial({ color: furColor, roughness: 0.78, metalness: 0.05 }),
  );
  const bellyMat = track(
    new THREE.MeshStandardMaterial({ color: bellyColor, roughness: 0.82, metalness: 0.02 }),
  );
  const earInnerMat = track(
    new THREE.MeshStandardMaterial({ color: earInnerColor, roughness: 0.65 }),
  );
  const pawMat = track(
    new THREE.MeshStandardMaterial({ color: pawColor, roughness: 0.7 }),
  );

  const root = new THREE.Group();
  root.scale.setScalar(baseScale);

  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.72;
  root.add(bodyPivot);

  // Torso composed of 3 segments so 棘背龙弓背 (Spinosaurus spine arch) bends smoothly!
  const torsoGeo = track(new THREE.SphereGeometry(0.46, 16, 14));
  const torsoRear = new THREE.Mesh(torsoGeo, furMat);
  torsoRear.scale.set(0.95, 0.9, 1.05);
  torsoRear.position.set(0, 0, -0.36);
  torsoRear.castShadow = true;
  torsoRear.receiveShadow = true;

  const torsoMid = new THREE.Mesh(torsoGeo, furMat);
  torsoMid.scale.set(1.02, 0.96, 1.15);
  torsoMid.position.set(0, 0.03, 0);
  torsoMid.castShadow = true;
  torsoMid.receiveShadow = true;

  const torsoFront = new THREE.Mesh(torsoGeo, furMat);
  torsoFront.scale.set(0.96, 0.92, 1.02);
  torsoFront.position.set(0, 0.02, 0.36);
  torsoFront.castShadow = true;
  torsoFront.receiveShadow = true;

  const bellyGeo = track(new THREE.SphereGeometry(0.36, 14, 12));
  const belly = new THREE.Mesh(bellyGeo, bellyMat);
  belly.scale.set(0.88, 0.72, 1.45);
  belly.position.set(0, -0.16, 0.04);

  // Spinosaurus dorsal fur spikes (shown/scaled when spinosaurusArch > 0)
  const dorsalGroup = new THREE.Group();
  const spikeGeo = track(new THREE.ConeGeometry(0.11, 0.36, 5));
  for (let i = 0; i < 5; i++) {
    const spike = new THREE.Mesh(spikeGeo, furMat);
    const t = i / 4;
    spike.position.set(0, 0.36 + Math.sin(t * Math.PI) * 0.14, -0.45 + t * 0.9);
    spike.scale.set(0.8, 0.001, 1.1);
    dorsalGroup.add(spike);
  }
  dorsalGroup.visible = false;

  bodyPivot.add(torsoRear, torsoMid, torsoFront, belly, dorsalGroup);

  // Head group
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.36, 0.74);
  bodyPivot.add(headGroup);

  const headRadius = options.roundHead ? 0.44 : 0.4;
  const headGeo = track(new THREE.SphereGeometry(headRadius, 18, 16));
  const headMesh = new THREE.Mesh(headGeo, furMat);
  if (options.roundHead) {
    headMesh.scale.set(1.08, 1.02, 1.02);
  } else {
    headMesh.scale.set(1.06, 0.94, 0.96);
  }
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Expressive meme face plate mapped onto front of head
  let faceTexture = createCatFaceTexture(options.expression ?? 'normal', furColor);
  const faceMat = track(
    new THREE.MeshStandardMaterial({
      map: faceTexture ?? undefined,
      color: faceTexture ? 0xffffff : bellyColor,
      roughness: 0.65,
      metalness: 0.02,
    }),
  );
  const faceGeo = track(new THREE.CircleGeometry(headRadius * 0.84, 24));
  const facePlane = new THREE.Mesh(faceGeo, faceMat);
  facePlane.position.set(0, 0.0, headRadius * 0.93);
  headGroup.add(facePlane);

  // Articulated lower jaw (for 嚼口香糖 / 哈气)
  const jawGroup = new THREE.Group();
  jawGroup.position.set(0, -0.15, headRadius * 0.68);
  const jawGeo = track(new THREE.SphereGeometry(0.14, 10, 8));
  const jawMesh = new THREE.Mesh(jawGeo, bellyMat);
  jawMesh.scale.set(1.1, 0.6, 0.9);
  jawGroup.add(jawMesh);
  headGroup.add(jawGroup);

  // Articulated ears (supports 飞机耳 airplane ears flattening!)
  const earOuterGeo = track(new THREE.ConeGeometry(0.16, 0.34, 4));
  const earInnerGeo = track(new THREE.ConeGeometry(0.1, 0.24, 4));

  const createEar = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.25, 0.3, 0.02);
    pivot.rotation.z = -side * 0.22;

    const outer = new THREE.Mesh(earOuterGeo, furMat);
    outer.position.y = 0.14;
    outer.castShadow = true;

    const inner = new THREE.Mesh(earInnerGeo, earInnerMat);
    inner.position.set(0, 0.12, 0.045);

    pivot.add(outer, inner);
    return pivot;
  };

  const leftEar = createEar(-1);
  const rightEar = createEar(1);
  headGroup.add(leftEar, rightEar);

  // Articulated 4 legs + paws
  const legGeo = track(new THREE.CylinderGeometry(0.11, 0.095, 0.54, 10));
  const pawGeo = track(new THREE.SphereGeometry(0.12, 10, 8));

  const createLeg = (x: number, z: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(x, -0.16, z);

    const limb = new THREE.Mesh(legGeo, furMat);
    limb.position.y = -0.25;
    limb.castShadow = true;

    const paw = new THREE.Mesh(pawGeo, pawMat);
    paw.scale.set(1.05, 0.72, 1.25);
    paw.position.set(0, -0.5, 0.05);
    paw.castShadow = true;

    legPivot.add(limb, paw);
    bodyPivot.add(legPivot);
    return legPivot;
  };

  const legs = {
    frontLeft: createLeg(-0.26, 0.42),
    frontRight: createLeg(0.26, 0.42),
    backLeft: createLeg(-0.28, -0.42),
    backRight: createLeg(0.28, -0.42),
  };

  // Tail pivot + tip
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.16, -0.78);
  const tailSegGeo = track(new THREE.CylinderGeometry(0.075, 0.09, 0.75, 10));
  const tailMesh = new THREE.Mesh(tailSegGeo, furMat);
  tailMesh.position.set(0, 0.32, -0.15);
  tailMesh.rotation.x = -0.45;
  tailMesh.castShadow = true;
  tailPivot.add(tailMesh);
  bodyPivot.add(tailPivot);

  // Accessories map (built lazily or pre-attached & toggled)
  const accessories = new Map<CatAccessoryType, THREE.Object3D>();
  const requestedAccessories = new Set(options.accessories ?? []);

  // 1. Cardboard box (幽闭牛逼症纸箱)
  const boxGroup = new THREE.Group();
  const boxMat = track(
    new THREE.MeshStandardMaterial({ color: 0xb98b56, roughness: 0.92, side: THREE.DoubleSide }),
  );
  const boxTop = new THREE.Mesh(track(new THREE.BoxGeometry(1.55, 0.08, 1.85)), boxMat);
  boxTop.position.set(0, 1.48, 0.05);
  boxTop.castShadow = true;
  const boxLeft = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 1.42, 1.85)), boxMat);
  boxLeft.position.set(-0.75, 0.76, 0.05);
  const boxRight = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 1.42, 1.85)), boxMat);
  boxRight.position.set(0.75, 0.76, 0.05);
  const boxBack = new THREE.Mesh(track(new THREE.BoxGeometry(1.55, 1.42, 0.08)), boxMat);
  boxBack.position.set(0, 0.76, -0.86);
  boxGroup.add(boxTop, boxLeft, boxRight, boxBack);
  boxGroup.visible = requestedAccessories.has('cardboard_box');
  root.add(boxGroup);
  accessories.set('cardboard_box', boxGroup);

  // 2. Banana suit (香蕉猫)
  const bananaGroup = new THREE.Group();
  const bananaMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf5d442, roughness: 0.48, metalness: 0.05 }),
  );
  const bananaShell = new THREE.Mesh(
    track(new THREE.CapsuleGeometry(0.56, 1.15, 8, 16)),
    bananaMat,
  );
  bananaShell.rotation.x = Math.PI * 0.42;
  bananaShell.position.set(0, 0.14, 0.02);
  bananaGroup.add(bananaShell);
  bananaGroup.visible = requestedAccessories.has('banana_suit');
  bodyPivot.add(bananaGroup);
  accessories.set('banana_suit', bananaGroup);

  // 3. Sunglasses
  const shadesGroup = new THREE.Group();
  const shadesMat = track(
    new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.2, metalness: 0.8 }),
  );
  const lensGeo = track(new THREE.BoxGeometry(0.24, 0.12, 0.05));
  const leftLens = new THREE.Mesh(lensGeo, shadesMat);
  leftLens.position.set(-0.15, 0.05, headRadius * 0.98);
  const rightLens = new THREE.Mesh(lensGeo, shadesMat);
  rightLens.position.set(0.15, 0.05, headRadius * 0.98);
  const bridge = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.03, 0.04)), shadesMat);
  bridge.position.set(0, 0.06, headRadius * 0.98);
  shadesGroup.add(leftLens, rightLens, bridge);
  shadesGroup.visible = requestedAccessories.has('sunglasses');
  headGroup.add(shadesGroup);
  accessories.set('sunglasses', shadesGroup);

  // 4. White gloves (小白手套 enlarged pristine white mittens)
  const glovesGroup = new THREE.Group();
  const gloveMat = track(
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x222222, roughness: 0.45 }),
  );
  const gloveGeo = track(new THREE.SphereGeometry(0.16, 12, 10));
  const leftGlove = new THREE.Mesh(gloveGeo, gloveMat);
  leftGlove.position.set(0, -0.52, 0.08);
  const rightGlove = new THREE.Mesh(gloveGeo, gloveMat);
  rightGlove.position.set(0, -0.52, 0.08);
  legs.frontLeft.add(leftGlove);
  legs.frontRight.add(rightGlove);
  const glovesVisible = requestedAccessories.has('white_gloves');
  leftGlove.visible = glovesVisible;
  rightGlove.visible = glovesVisible;
  // Store proxy group to toggle both gloves cleanly
  glovesGroup.visible = glovesVisible;
  accessories.set('white_gloves', glovesGroup);

  // 5. Golden Halo (老吴道祖 / 圆头耄耋仙光)
  const haloMesh = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.45, 0.045, 10, 28)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0xffd76a,
        emissive: 0xffaa22,
        emissiveIntensity: 0.85,
        roughness: 0.25,
      }),
    ),
  );
  haloMesh.rotation.x = Math.PI * 0.5;
  haloMesh.position.set(0, 0.65, -0.05);
  haloMesh.visible = requestedAccessories.has('halo');
  headGroup.add(haloMesh);
  accessories.set('halo', haloMesh);

  // 6. Crown
  const crownMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.24, 0.18, 0.22, 6, 1, true)),
    track(new THREE.MeshStandardMaterial({ color: 0xffcc33, metalness: 0.75, roughness: 0.25 })),
  );
  crownMesh.position.set(0, 0.48, 0);
  crownMesh.visible = requestedAccessories.has('crown');
  headGroup.add(crownMesh);
  accessories.set('crown', crownMesh);

  const setExpression = (expression: CatFaceExpression): void => {
    const nextTex = createCatFaceTexture(expression, furColor);
    if (!nextTex) return;
    if (faceTexture) {
      faceTexture.dispose();
    }
    faceTexture = nextTex;
    faceMat.map = faceTexture;
    faceMat.color.setHex(0xffffff);
    faceMat.needsUpdate = true;
  };

  const setAccessoryVisible = (accessory: CatAccessoryType, visible: boolean): void => {
    if (accessory === 'white_gloves') {
      leftGlove.visible = visible;
      rightGlove.visible = visible;
    }
    const obj = accessories.get(accessory);
    if (obj) obj.visible = visible;
  };

  const applyPose = (pose: CatPoseParams): void => {
    const walkPhase = pose.walkCycle ?? 0;
    const walkAmt = Math.max(0, Math.min(1, pose.walkAmount ?? 0));
    const airplane = Math.max(0, Math.min(1, pose.airplaneEars ?? 0));
    const arch = Math.max(0, Math.min(1, pose.spinosaurusArch ?? 0));
    const jawOpen = Math.max(0, Math.min(1, pose.jawOpen ?? 0));
    const chewPhase = pose.chewingPhase ?? 0;
    const puff = Math.max(0.5, pose.puffScale ?? 1.0);
    const standUp = Math.max(0, Math.min(1, pose.standUp ?? 0));
    const tailWag = pose.tailWagPhase ?? 0;
    const tailPuff = Math.max(0, Math.min(1, pose.tailPuff ?? 0));
    const pawSwipe = Math.max(-1, Math.min(1, pose.pawSwipe ?? 0));

    // Scale / Happy巨化 puff
    root.scale.setScalar(baseScale * puff);

    // Bipedal stand-up (Happy猫 standing/jumping)
    bodyPivot.rotation.x = -standUp * 1.05;
    bodyPivot.position.y = 0.72 + standUp * 0.38;

    // SpinY (OIIA猫)
    if (pose.spinY !== undefined) {
      bodyPivot.rotation.y = pose.spinY;
    }

    // 棘背龙弓背 (Spinosaurus arch)
    torsoMid.position.y = 0.03 + arch * 0.34;
    torsoMid.scale.set(1.02 + arch * 0.14, 0.96 + arch * 0.32, 1.15);
    torsoFront.position.y = 0.02 + arch * 0.14;
    torsoRear.position.y = arch * 0.14;
    dorsalGroup.visible = arch > 0.08;
    if (dorsalGroup.visible) {
      dorsalGroup.children.forEach((child, idx) => {
        const peak = 0.6 + 0.4 * Math.sin((idx / 4) * Math.PI);
        child.scale.set(0.9, Math.max(0.05, arch * 1.45 * peak), 1.1);
        child.position.y = 0.38 + arch * 0.3 * peak;
      });
    }

    // 飞机耳 (Airplane ears flatten out sideways & back!)
    leftEar.rotation.z = 0.22 + airplane * 1.05;
    rightEar.rotation.z = -0.22 - airplane * 1.05;
    leftEar.rotation.x = -airplane * 0.45;
    rightEar.rotation.x = -airplane * 0.45;

    // Jaw animation (哈气 open mouth + 嚼口香糖 chewing oscillation)
    const chewOsc = chewPhase > 0 ? Math.abs(Math.sin(chewPhase)) * 0.35 : 0;
    jawGroup.position.y = -0.15 - (jawOpen * 0.14 + chewOsc * 0.09);
    jawGroup.rotation.x = jawOpen * 0.55 + chewOsc * 0.4;

    // Leg walk stride + front paw swipe
    const stride = Math.sin(walkPhase) * 0.58 * walkAmt;
    legs.frontLeft.rotation.x = stride - Math.max(0, -pawSwipe) * 1.35 - standUp * 0.65;
    legs.frontRight.rotation.x = -stride - Math.max(0, pawSwipe) * 1.35 - standUp * 0.65;
    legs.backLeft.rotation.x = -stride + standUp * 0.75;
    legs.backRight.rotation.x = stride + standUp * 0.75;

    // Tail wag & puff
    tailPivot.rotation.z = Math.sin(tailWag) * 0.42;
    tailPivot.rotation.x = 0.2 + arch * 0.5;
    const tailThickness = 1 + tailPuff * 0.95;
    tailPivot.scale.set(tailThickness, 1 + tailPuff * 0.18, tailThickness);
  };

  const dispose = (): void => {
    if (faceTexture) {
      faceTexture.dispose();
      faceTexture = null;
    }
    for (const item of disposables) {
      item.dispose();
    }
  };

  return {
    root,
    bodyPivot,
    headGroup,
    leftEar,
    rightEar,
    jawGroup,
    tailPivot,
    legs,
    accessories,
    setExpression,
    setAccessoryVisible,
    applyPose,
    dispose,
  };
}

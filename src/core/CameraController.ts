import * as THREE from 'three';
import type { GamePhase, ICameraController, Vec3Like } from '@/types/game';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export interface CameraUpdateContext {
  adhesionStrength?: number;
  wangBuJianWangActive?: boolean;
  truckPullStrength?: number;
  bossScale?: number;
  playerFacingAngle?: number;
}

/**
 * Signature HumorHachimi Camera Controller:
 * - Mandatory Lock-On during boss fights (CANNOT be unlocked in 'combat' phase!)
 * - Always frames both 天命咪 and the Boss
 * - Dynamic crooked Dutch-angle roll ("王不见王" tilted 5°–12°, intensifying during
 *   "王不见王" face-offs, "自动吸附" pulls, and "百吨王大运" magnetism)
 * - Screen shake, hit-zoom FOV punch, dramatic boss-intro orbit, and truck-magnet whip-pan
 */
export class CameraController implements ICameraController {
  public static readonly MIN_COMBAT_ROLL_DEG = 5.0;
  public static readonly MAX_COMBAT_ROLL_DEG = 12.0;

  private readonly camera: THREE.PerspectiveCamera;
  private readonly baseFov: number;

  private _isLockedOn = false;
  private _currentPhase: GamePhase = 'title';
  private _currentRollRad = 0;

  private readonly currentPos = new THREE.Vector3(0, 6, 12);
  private readonly currentLookAt = new THREE.Vector3(0, 1, 0);
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLookAt = new THREE.Vector3();

  // Shake state
  private shakeIntensity = 0;
  private shakeDuration = 0;
  private shakeElapsed = 0;
  private shakeFrequency = 32;

  // Hit-zoom state
  private hitZoomAmount = 0;
  private hitZoomDuration = 0;
  private hitZoomElapsed = 0;

  // Boss intro orbit state
  private introElapsed = 0;
  private introDuration = 3.2;
  private readonly introTarget = new THREE.Vector3();

  // Truck whip-pan state
  private truckWhipRemaining = 0;
  private truckWhipDuration = 0.65;
  private readonly truckWhipTarget = new THREE.Vector3();

  // Ambient time & tilt sign
  private elapsed = 0;
  private rollSign: 1 | -1 = 1;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
    this.baseFov = camera.fov || 55;
    this.currentPos.copy(camera.position);
  }

  get isLockedOn(): boolean {
    return this._isLockedOn;
  }

  get currentRollRad(): number {
    return this._currentRollRad;
  }

  get currentRollDeg(): number {
    return this._currentRollRad * RAD2DEG;
  }

  /**
   * Attempts to set combat lock state.
   * INVARIANT: During 'combat' phase, lock-on is MANDATORY and cannot be disabled!
   */
  setCombatLock(locked: boolean): void {
    if (this._currentPhase === 'combat') {
      this._isLockedOn = true;
      return;
    }
    this._isLockedOn = locked;
  }

  triggerShake(intensity: number, duration: number, frequency = 34): void {
    if (intensity <= 0 || duration <= 0) return;
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeDuration = Math.max(this.shakeDuration - this.shakeElapsed, duration);
    this.shakeElapsed = 0;
    this.shakeFrequency = frequency;
  }

  triggerHitZoom(amount: number, duration: number): void {
    if (duration <= 0) return;
    this.hitZoomAmount = Math.max(this.hitZoomAmount, amount);
    this.hitZoomDuration = Math.max(this.hitZoomDuration - this.hitZoomElapsed, duration);
    this.hitZoomElapsed = 0;
  }

  triggerTruckWhipPan(truckPos: Vec3Like, duration = 0.65): void {
    this.truckWhipTarget.set(truckPos.x, truckPos.y + 1.4, truckPos.z);
    this.truckWhipDuration = Math.max(0.15, duration);
    this.truckWhipRemaining = this.truckWhipDuration;
    this.triggerShake(0.28, 0.35, 28);
  }

  startBossIntro(bossPos: Vec3Like, duration = 3.2): void {
    this.introTarget.set(bossPos.x, bossPos.y + 1.4, bossPos.z);
    this.introDuration = Math.max(0.5, duration);
    this.introElapsed = 0;
  }

  snapTo(position: Vec3Like, lookAt: Vec3Like): void {
    this.currentPos.set(position.x, position.y, position.z);
    this.currentLookAt.set(lookAt.x, lookAt.y, lookAt.z);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLookAt);
  }

  update(
    dt: number,
    phase: GamePhase,
    playerPos: Vec3Like,
    bossPos: Vec3Like | null,
    context?: CameraUpdateContext,
  ): void {
    const safeDt = Math.max(0, Math.min(0.1, dt));
    this.elapsed += safeDt;
    this._currentPhase = phase;

    const adhesion = Math.max(0, Math.min(1, context?.adhesionStrength ?? 0));
    const wangActive = Boolean(context?.wangBuJianWangActive);
    const truckPull = Math.max(0, Math.min(1, context?.truckPullStrength ?? 0));
    const bossScale = Math.max(0.6, context?.bossScale ?? 1);

    let targetRollDeg = 0;
    let lerpRate = 6.5;

    if (phase === 'combat' && bossPos) {
      // MANDATORY LOCK-ON INVARIANT
      this._isLockedOn = true;

      const dx = bossPos.x - playerPos.x;
      const dz = bossPos.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      const dirX = dist > 1e-4 ? dx / dist : 0;
      const dirZ = dist > 1e-4 ? dz / dist : -1;

      // Lateral vector perpendicular to player->boss axis
      const rightX = -dirZ;
      const rightZ = dirX;

      // Dynamic standoff distance scales cleanly with arena distance & Happy giant boss scale
      const backDist = 6.8 + Math.min(5.0, dist * 0.28) + (bossScale - 1) * 2.2;
      const height = 4.2 + Math.min(3.5, dist * 0.14) + (bossScale - 1) * 1.4;
      // Slight canted shoulder offset so both 天命咪 and Boss stay cleanly framed
      const sideOffset = 2.1 * this.rollSign;

      this.desiredPos.set(
        playerPos.x - dirX * backDist + rightX * sideOffset,
        playerPos.y + height,
        playerPos.z - dirZ * backDist + rightZ * sideOffset,
      );

      // Focus weighted between player and boss so both cats remain in frame
      const bossWeight = 0.62;
      this.desiredLookAt.set(
        playerPos.x * (1 - bossWeight) + bossPos.x * bossWeight,
        Math.max(playerPos.y, bossPos.y) + 0.9 + (bossScale - 1) * 0.7,
        playerPos.z * (1 - bossWeight) + bossPos.z * bossWeight,
      );

      // Signature crooked Dutch-angle roll (5°–12°)
      // Base 5.6°, intensifies with 王不见王 face-off, 自动吸附 pull, and 百吨王 truck magnet
      const breathe = Math.sin(this.elapsed * 2.1) * 0.6;
      const rawDeg =
        5.8 +
        (wangActive ? 2.2 : 0) +
        adhesion * 2.6 +
        truckPull * 2.2 +
        breathe;
      const clampedMag = Math.max(
        CameraController.MIN_COMBAT_ROLL_DEG,
        Math.min(CameraController.MAX_COMBAT_ROLL_DEG, rawDeg),
      );
      targetRollDeg = clampedMag * this.rollSign;
      lerpRate = 8.5;
    } else if (phase === 'boss_intro' && bossPos) {
      this._isLockedOn = true;
      this.introElapsed += safeDt;
      const t = Math.min(1, this.introElapsed / this.introDuration);
      const angle = -Math.PI * 0.65 + t * Math.PI * 0.9;
      const orbitR = 7.5 + (bossScale - 1) * 2.4;

      this.desiredPos.set(
        bossPos.x + Math.cos(angle) * orbitR,
        bossPos.y + 2.4 + (1 - t) * 2.0 + (bossScale - 1) * 0.9,
        bossPos.z + Math.sin(angle) * orbitR,
      );
      this.desiredLookAt.set(bossPos.x, bossPos.y + 1.25 * bossScale, bossPos.z);
      targetRollDeg = (6.0 + 3.0 * Math.sin(t * Math.PI)) * this.rollSign;
      lerpRate = 5.5;
    } else if (phase === 'hub') {
      this._isLockedOn = false;
      const facing = context?.playerFacingAngle ?? 0;
      const behindX = -Math.sin(facing);
      const behindZ = -Math.cos(facing);
      this.desiredPos.set(
        playerPos.x + behindX * 8.5,
        playerPos.y + 5.2,
        playerPos.z + behindZ * 8.5,
      );
      this.desiredLookAt.set(playerPos.x, playerPos.y + 1.2, playerPos.z);
      targetRollDeg = 1.5; // Subtle signature meme quirk even in Hub
      lerpRate = 5.0;
    } else if (phase === 'victory' || phase === 'ending') {
      this._isLockedOn = false;
      const orbit = this.elapsed * 0.45;
      this.desiredPos.set(
        playerPos.x + Math.cos(orbit) * 7.2,
        playerPos.y + 3.4,
        playerPos.z + Math.sin(orbit) * 7.2,
      );
      this.desiredLookAt.set(playerPos.x, playerPos.y + 1.1, playerPos.z);
      targetRollDeg = 3.0 * Math.sin(this.elapsed * 0.8);
      lerpRate = 4.0;
    } else if (phase === 'defeat') {
      this._isLockedOn = false;
      this.desiredPos.set(playerPos.x + 5.5, playerPos.y + 6.5, playerPos.z + 5.5);
      this.desiredLookAt.set(playerPos.x, playerPos.y + 0.4, playerPos.z);
      targetRollDeg = -11.0; // Dramatic defeated Dutch tilt
      lerpRate = 3.0;
    } else {
      // Title / Intro dramatic wide showcase orbit
      this._isLockedOn = false;
      const angle = this.elapsed * 0.25;
      this.desiredPos.set(Math.cos(angle) * 11, 4.8 + Math.sin(angle * 0.7) * 0.6, Math.sin(angle) * 11);
      this.desiredLookAt.set(0, 1.3, 0);
      targetRollDeg = 4.5;
      lerpRate = 3.5;
    }

    // Apply truck-magnet whip-pan blend if active
    if (this.truckWhipRemaining > 0) {
      this.truckWhipRemaining = Math.max(0, this.truckWhipRemaining - safeDt);
      const whipNorm = this.truckWhipRemaining / this.truckWhipDuration;
      const whipBlend = Math.sin(whipNorm * Math.PI) * 0.52;
      this.desiredLookAt.lerp(this.truckWhipTarget, whipBlend);
      if (phase === 'combat') {
        targetRollDeg =
          Math.sign(targetRollDeg || 1) *
          Math.min(CameraController.MAX_COMBAT_ROLL_DEG, Math.abs(targetRollDeg) + 2.5 * whipNorm);
      }
    }

    // Smooth exponential damping
    const alpha = safeDt > 0 ? 1 - Math.exp(-lerpRate * safeDt) : 1;
    this.currentPos.lerp(this.desiredPos, alpha);
    this.currentLookAt.lerp(this.desiredLookAt, alpha);

    // Roll damping — in combat, snap/keep within mandatory 5°–12° band immediately once locked
    const targetRollRad = targetRollDeg * DEG2RAD;
    if (phase === 'combat' && bossPos) {
      const nextRoll = this._currentRollRad + (targetRollRad - this._currentRollRad) * Math.min(1, alpha * 1.4);
      const minRad = CameraController.MIN_COMBAT_ROLL_DEG * DEG2RAD;
      const maxRad = CameraController.MAX_COMBAT_ROLL_DEG * DEG2RAD;
      const clampedMag = Math.max(minRad, Math.min(maxRad, Math.abs(nextRoll)));
      this._currentRollRad = clampedMag * this.rollSign;
    } else {
      this._currentRollRad += (targetRollRad - this._currentRollRad) * alpha;
    }

    // Screen shake offset
    let shakeX = 0;
    let shakeY = 0;
    let shakeRoll = 0;
    if (this.shakeDuration > 0 && this.shakeElapsed < this.shakeDuration) {
      this.shakeElapsed += safeDt;
      const decay = Math.max(0, 1 - this.shakeElapsed / this.shakeDuration);
      const damp = decay * decay * this.shakeIntensity;
      shakeX = Math.sin(this.shakeElapsed * this.shakeFrequency * 1.13) * damp;
      shakeY = Math.cos(this.shakeElapsed * this.shakeFrequency * 0.91) * damp;
      shakeRoll = Math.sin(this.shakeElapsed * this.shakeFrequency * 1.7) * damp * 0.06;
    } else {
      this.shakeIntensity = 0;
      this.shakeDuration = 0;
      this.shakeElapsed = 0;
    }

    // Hit-zoom FOV punch
    let fovOffset = 0;
    if (this.hitZoomDuration > 0 && this.hitZoomElapsed < this.hitZoomDuration) {
      this.hitZoomElapsed += safeDt;
      const progress = Math.min(1, this.hitZoomElapsed / this.hitZoomDuration);
      fovOffset = -this.hitZoomAmount * Math.sin(progress * Math.PI);
    } else {
      this.hitZoomAmount = 0;
      this.hitZoomDuration = 0;
      this.hitZoomElapsed = 0;
    }

    const desiredFov = Math.max(36, Math.min(72, this.baseFov + fovOffset));
    if (Math.abs(this.camera.fov - desiredFov) > 0.01) {
      this.camera.fov = desiredFov;
      this.camera.updateProjectionMatrix();
    }

    // Apply transform: position -> lookAt -> deterministic Dutch-angle roll
    this.camera.position.set(
      this.currentPos.x + shakeX,
      Math.max(1.2, this.currentPos.y + shakeY),
      this.currentPos.z,
    );
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.currentLookAt);
    this.camera.rotateZ(this._currentRollRad + shakeRoll);
  }
}

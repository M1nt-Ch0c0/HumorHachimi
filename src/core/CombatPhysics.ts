import type {
  AdhesionStepResult,
  ArenaConfig,
  ICombatPhysics,
  OverheadCoverZone,
  TruckHazardState,
  TruckMagnetResult,
  Vec3Like,
} from '@/types/game';

export interface AdhesionOptions {
  isDashing?: boolean;
  isAttacking?: boolean;
  orbitDirection?: 1 | -1;
  engagementRange?: number;
  minDistance?: number;
  basePullStrength?: number;
  baseOrbitStrength?: number;
}

export interface CircleCollisionResult {
  collided: boolean;
  overlap: number;
  normal: Vec3Like;
}

export interface TruckCollisionResult {
  collided: boolean;
  truck: TruckHazardState | null;
  normal: Vec3Like;
}

/**
 * Core combat physics & meme-law simulation engine:
 * - Arena bounds clamping (circular & rectangular)
 * - Circle / cylinder collision resolution
 * - Cat-to-Cat Auto-Adhesion ("自动吸附") + "王不见王" sideways orbital tension
 * - Big Truck Auto-Adhesion ("自动吸附大卡车 / 百吨王大运") magnetic attraction
 * - 幽闭牛逼症 overhead cover / cardboard box invincibility check
 * - Hitstop freeze-frame timer & knockback helper
 */
export class CombatPhysics implements ICombatPhysics {
  private _hitstopRemaining = 0;

  get hitstopRemaining(): number {
    return this._hitstopRemaining;
  }

  triggerHitstop(seconds: number): void {
    if (seconds <= 0) return;
    this._hitstopRemaining = Math.max(this._hitstopRemaining, seconds);
  }

  /**
   * Advances hitstop timer and returns the effective simulation delta time.
   * Returns 0 while hitstop freeze-frame is active.
   */
  stepHitstop(dt: number): number {
    if (this._hitstopRemaining <= 0) return dt;
    if (dt < this._hitstopRemaining) {
      this._hitstopRemaining -= dt;
      return 0;
    }
    const leftover = dt - this._hitstopRemaining;
    this._hitstopRemaining = 0;
    return leftover;
  }

  resetHitstop(): void {
    this._hitstopRemaining = 0;
  }

  clampToArena(position: Vec3Like, radius: number, arena: ArenaConfig): Vec3Like {
    const out: Vec3Like = { x: position.x, y: Math.max(0, position.y), z: position.z };
    const safeRadius = Math.max(0, radius);

    if (arena.shape === 'rect') {
      const halfW = Math.max(0.5, (arena.halfWidth ?? arena.radius) - safeRadius);
      const halfD = Math.max(0.5, (arena.halfDepth ?? arena.radius) - safeRadius);
      out.x = Math.max(-halfW, Math.min(halfW, out.x));
      out.z = Math.max(-halfD, Math.min(halfD, out.z));
      return out;
    }

    const maxR = Math.max(0.5, arena.radius - safeRadius);
    const distSq = out.x * out.x + out.z * out.z;
    if (distSq > maxR * maxR) {
      const dist = Math.sqrt(distSq);
      const scale = maxR / dist;
      out.x *= scale;
      out.z *= scale;
    }
    return out;
  }

  resolveCircleCollision(
    posA: Vec3Like,
    radiusA: number,
    posB: Vec3Like,
    radiusB: number,
  ): CircleCollisionResult {
    const dx = posA.x - posB.x;
    const dz = posA.z - posB.z;
    const minDist = Math.max(0, radiusA) + Math.max(0, radiusB);
    const distSq = dx * dx + dz * dz;

    if (distSq >= minDist * minDist) {
      return { collided: false, overlap: 0, normal: { x: 0, y: 0, z: 0 } };
    }

    const dist = Math.sqrt(distSq);
    if (dist < 1e-6) {
      return {
        collided: true,
        overlap: minDist,
        normal: { x: 1, y: 0, z: 0 },
      };
    }

    return {
      collided: true,
      overlap: minDist - dist,
      normal: { x: dx / dist, y: 0, z: dz / dist },
    };
  }

  resolveCylinderCollision(
    posA: Vec3Like,
    radiusA: number,
    heightA: number,
    posB: Vec3Like,
    radiusB: number,
    heightB: number,
  ): CircleCollisionResult {
    const yOverlap = posA.y < posB.y + heightB && posA.y + heightA > posB.y;
    if (!yOverlap) {
      return { collided: false, overlap: 0, normal: { x: 0, y: 0, z: 0 } };
    }
    return this.resolveCircleCollision(posA, radiusA, posB, radiusB);
  }

  /**
   * Computes Cat-to-Cat Auto-Adhesion ("自动吸附") and "王不见王" sideways orbital tension.
   *
   * Meme law:
   * 1. When two cats enter engagement range, an irresistible magnetic pull ("自动吸附")
   *    draws them toward combat distance — surging strongly when dashing or attacking!
   * 2. Simultaneously, "王不见王" creates lateral orbital tension so both cats circle
   *    each other crookedly rather than walking away cleanly.
   */
  computeCatAutoAdhesion(
    playerPos: Vec3Like,
    bossPos: Vec3Like,
    options?: AdhesionOptions,
  ): AdhesionStepResult {
    const engagementRange = options?.engagementRange ?? 14.0;
    const minDistance = options?.minDistance ?? 1.8;
    const basePull = options?.basePullStrength ?? 4.8;
    const baseOrbit = options?.baseOrbitStrength ?? 2.6;
    const orbitDir = options?.orbitDirection ?? 1;

    const dx = bossPos.x - playerPos.x;
    const dz = bossPos.z - playerPos.z;
    const distance = Math.hypot(dx, dz);

    if (distance < 1e-5 || distance > engagementRange) {
      return {
        pullVector: { x: 0, y: 0, z: 0 },
        orbitVector: { x: 0, y: 0, z: 0 },
        totalForce: { x: 0, y: 0, z: 0 },
        adhesionStrength: 0,
        wangBuJianWangActive: false,
        distance,
      };
    }

    const dirX = dx / distance;
    const dirZ = dz / distance;

    // Proximity factor peaks in mid-close engagement range (0..1)
    const normalizedRange = 1 - Math.max(0, Math.min(1, (distance - minDistance) / (engagementRange - minDistance)));
    const proximityCurve = 0.25 + 0.75 * normalizedRange;

    // Dash or attack dramatically amplifies auto-adhesion snap
    let actionMultiplier = 1.0;
    if (options?.isAttacking) actionMultiplier += 0.85;
    if (options?.isDashing) actionMultiplier += 0.65;

    // Soften radial pull right inside minDistance so cats don't collapse to exact same point
    const radialGate = distance <= minDistance ? 0 : Math.min(1, (distance - minDistance) / 1.4);
    const pullMag = basePull * proximityCurve * actionMultiplier * radialGate;

    // "王不见王" orbital tangent: perpendicular to cat-to-cat axis
    // Active across engagement band, peaking around standoff range (2.0..10.0)
    const wangBand = distance <= engagementRange * 0.85;
    const orbitWeight = wangBand ? 0.45 + 0.55 * Math.sin(Math.min(1, normalizedRange) * Math.PI) : 0;
    const tangentX = -dirZ * orbitDir;
    const tangentZ = dirX * orbitDir;
    const orbitMag = baseOrbit * orbitWeight;

    const pullVector: Vec3Like = { x: dirX * pullMag, y: 0, z: dirZ * pullMag };
    const orbitVector: Vec3Like = { x: tangentX * orbitMag, y: 0, z: tangentZ * orbitMag };
    const totalForce: Vec3Like = {
      x: pullVector.x + orbitVector.x,
      y: 0,
      z: pullVector.z + orbitVector.z,
    };

    const adhesionStrength = Math.max(
      0,
      Math.min(1, proximityCurve * (options?.isAttacking || options?.isDashing ? 1.0 : 0.78)),
    );

    return {
      pullVector,
      orbitVector,
      totalForce,
      adhesionStrength,
      wangBuJianWangActive: wangBand,
      distance,
    };
  }

  /**
   * Computes Big Truck Auto-Adhesion ("自动吸附大卡车 / 百吨王大运").
   * Any active truck exerts a terrifying comedic magnetic pull on nearby cats!
   */
  computeTruckMagnetism(
    entityPos: Vec3Like,
    trucks: readonly TruckHazardState[],
  ): TruckMagnetResult {
    let totalX = 0;
    let totalZ = 0;
    let maxStrength = 0;
    let closestTruck: TruckHazardState | null = null;
    let closestDistance = Number.POSITIVE_INFINITY;

    for (const truck of trucks) {
      if (!truck.active) continue;
      const dx = truck.position.x - entityPos.x;
      const dz = truck.position.z - entityPos.z;
      const dist = Math.hypot(dx, dz);

      if (dist < closestDistance) {
        closestDistance = dist;
        closestTruck = truck;
      }

      if (dist < 1e-5 || dist > truck.magnetRadius) continue;

      // Quadratic ramp as the cat gets sucked closer to the 百吨王
      const falloff = 1 - dist / truck.magnetRadius;
      const intensity = falloff * falloff;
      const force = truck.magnetStrength * (0.35 + 0.65 * intensity);

      totalX += (dx / dist) * force;
      totalZ += (dz / dist) * force;
      if (falloff > maxStrength) {
        maxStrength = falloff;
      }
    }

    return {
      pullVector: { x: totalX, y: 0, z: totalZ },
      strength: Math.max(0, Math.min(1, maxStrength)),
      closestTruck,
      distance: Number.isFinite(closestDistance) ? closestDistance : -1,
    };
  }

  /**
   * Checks oriented bounding box collision between a circular entity and active trucks.
   */
  checkTruckCollision(
    entityPos: Vec3Like,
    entityRadius: number,
    trucks: readonly TruckHazardState[],
  ): TruckCollisionResult {
    for (const truck of trucks) {
      if (!truck.active) continue;
      const dirLen = Math.hypot(truck.direction.x, truck.direction.z) || 1;
      const fwdX = truck.direction.x / dirLen;
      const fwdZ = truck.direction.z / dirLen;
      const rightX = -fwdZ;
      const rightZ = fwdX;

      const relX = entityPos.x - truck.position.x;
      const relZ = entityPos.z - truck.position.z;

      const localFwd = relX * fwdX + relZ * fwdZ;
      const localRight = relX * rightX + relZ * rightZ;

      const halfLen = truck.length * 0.5;
      const halfWid = truck.width * 0.5;

      const clampedFwd = Math.max(-halfLen, Math.min(halfLen, localFwd));
      const clampedRight = Math.max(-halfWid, Math.min(halfWid, localRight));

      const diffFwd = localFwd - clampedFwd;
      const diffRight = localRight - clampedRight;
      const distSq = diffFwd * diffFwd + diffRight * diffRight;

      if (distSq <= entityRadius * entityRadius) {
        const dist = Math.sqrt(distSq);
        let nx = fwdX;
        let nz = fwdZ;
        if (dist > 1e-5) {
          nx = (diffFwd * fwdX + diffRight * rightX) / dist;
          nz = (diffFwd * fwdZ + diffRight * rightZ) / dist;
        }
        return {
          collided: true,
          truck,
          normal: { x: nx, y: 0, z: nz },
        };
      }
    }

    return { collided: false, truck: null, normal: { x: 0, y: 0, z: 0 } };
  }

  /**
   * 幽闭牛逼症 (Claustrophobia Invincibility) overhead cover check:
   * True when the cat is inside its deployed cardboard box OR standing beneath an arena cover
   * (e.g., under a table, awning, sink, car chassis, or cardboard shelter).
   */
  isUnderOverheadCover(
    position: Vec3Like,
    covers: readonly OverheadCoverZone[],
    isInCardboardBox = false,
  ): { underCover: boolean; coverZone: OverheadCoverZone | null } {
    if (isInCardboardBox) {
      return {
        underCover: true,
        coverZone: {
          id: 'player_cardboard_box',
          center: { ...position },
          radius: 1.2,
          ceilingHeight: 1.6,
          label: '天命幽闭纸箱',
        },
      };
    }

    for (const zone of covers) {
      if (position.y > zone.ceilingHeight) continue;
      const dx = position.x - zone.center.x;
      const dz = position.z - zone.center.z;
      if (dx * dx + dz * dz <= zone.radius * zone.radius) {
        return { underCover: true, coverZone: zone };
      }
    }

    return { underCover: false, coverZone: null };
  }

  /**
   * Computes knockback velocity impulse from a normalized or unnormalized hit direction.
   */
  computeKnockback(direction: Vec3Like, strength: number, mass = 1): Vec3Like {
    const len = Math.hypot(direction.x, direction.z);
    if (len < 1e-6 || strength <= 0) {
      return { x: 0, y: 0, z: 0 };
    }
    const safeMass = Math.max(0.25, mass);
    const mag = strength / safeMass;
    return {
      x: (direction.x / len) * mag,
      y: 0,
      z: (direction.z / len) * mag,
    };
  }

  /**
   * Checks whether an entity currently has invincibility frames (dodge i-frames OR 幽闭牛逼症).
   */
  hasInvincibility(
    invincibleTimer: number,
    isUnderCover: boolean,
    claustroBuffActive: boolean,
  ): boolean {
    return invincibleTimer > 0 || (isUnderCover && claustroBuffActive);
  }
}

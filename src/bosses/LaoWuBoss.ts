import * as THREE from 'three';
import {
  buildLaoWuArenaDecor,
  type LaoWuArenaDecorHandle,
  type ShowerJetVisual,
} from '@/bosses/ArenaDecor';
import { BaseBoss, type BeforeDamageResult } from '@/bosses/BaseBoss';
import { BOSS_CONFIGS } from '@/bosses/BossData';
import { buildProceduralCat, type ProceduralCatRig } from '@/core/ProceduralCatBuilder';
import type { DamagePacket, IGameContext, OverheadCoverZone, PlayerState, Vec3Like } from '@/types/game';

export interface DestructibleShelterState {
  id: string;
  zone: OverheadCoverZone;
  intact: boolean;
}

type LaoWuAttackPhase =
  | 'idle'
  | 'dart_to_shelter'
  | 'shelter_taunt_haqi'
  | 'chew_gum_heal'
  | 'slam_windup'
  | 'slam_strike'
  | 'haqi_formula_windup'
  | 'haqi_formula_fire'
  | 'crab_charge_windup'
  | 'crab_charge';

/**
 * Boss 3 — 棘背道祖 · 老吴 (Grandmaster Lao Wu)
 *
 * Signature meme mechanics:
 * 1. **幽闭牛逼症 (`claustro_invincible`)**: Arena has 3 destructible overhead shelters.
 *    When Lao Wu stands beneath any intact shelter, he gains a golden invincibility barrier
 *    (0 damage taken!) and spams 哈气第一公式. Heavy attacks smash the shelter, stripping
 *    invincibility and staggering him!
 * 2. **嚼口香糖回血 (`chewing_gum`)**: At 75%, 45%, and 20% HP, Lao Wu calmly sits and
 *    chews pink bubble gum (+4% maxHP/s for 4.0s). Hitting him with a heavy attack or Haqi
 *    wave pops the bubble in his face for a 2.0s stagger!
 * 3. **Phase 2 洗澡花洒应激**: Ceiling showerheads activate glowing blue water-jet zones.
 *    Lao Wu screams "老吴——！NO——！" and enters giant Spinosaurus crab-charge; luring him
 *    into an active water jet shocks him into a 3.0s stagger!
 */
export class LaoWuBoss extends BaseBoss {
  static readonly GUM_THRESHOLDS = [0.75, 0.45, 0.2] as const;

  private readonly rig: ProceduralCatRig;
  private readonly claustroBarrierMesh: THREE.Mesh;
  private readonly gumBubbleMesh: THREE.Mesh;
  private decor: LaoWuArenaDecorHandle | null = null;

  private shelters: DestructibleShelterState[] = [];
  private activeShelterId: string | null = null;

  private gumTriggered: boolean[] = [false, false, false];
  private pendingGumHeal = false;
  private gumHealRemaining = 0;

  private attackState: LaoWuAttackPhase = 'idle';
  private stateTimer = 0.8;
  private attackCounter = 0;
  private shelterFireCooldown = 0;
  private targetShelterId: string | null = null;

  // Crab charge & shower sub-state
  private crabDir: Vec3Like = { x: 0, y: 0, z: 1 };
  private showerCycleTimer = 0;
  private showerGroupToggle = false;
  private showerShockCooldown = 0;
  private playerShowerDamageCooldown = 0;

  constructor() {
    super(BOSS_CONFIGS.lao_wu, 110);
    this.rig = buildProceduralCat({
      furColor: 0x2e2e36,
      bellyColor: 0xf4f2ee,
      pawColor: 0xffffff,
      earInnerColor: 0xeb9eb0,
      expression: 'angry',
      roundHead: false,
      scale: 1.08,
      accessories: ['crown'],
    });
    // Lean agile tuxedo Taoist silhouette
    this.rig.bodyPivot.scale.set(0.92, 0.98, 1.12);
    this.mesh.add(this.rig.root);

    // Golden 幽闭牛逼症 invincibility dome attached to boss
    const barrierGeo = this.trackDisposable(new THREE.SphereGeometry(1.55, 20, 16));
    const barrierMat = this.trackDisposable(
      new THREE.MeshBasicMaterial({
        color: 0xffd75e,
        transparent: true,
        opacity: 0.34,
        wireframe: false,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.claustroBarrierMesh = new THREE.Mesh(barrierGeo, barrierMat);
    this.claustroBarrierMesh.position.y = 1.05;
    this.claustroBarrierMesh.visible = false;
    this.mesh.add(this.claustroBarrierMesh);

    // Pink bubble-gum sphere attached to Lao Wu's mouth during 嚼口香糖回血
    const gumGeo = this.trackDisposable(new THREE.SphereGeometry(0.28, 14, 12));
    const gumMat = this.trackDisposable(
      new THREE.MeshStandardMaterial({
        color: 0xff7eb6,
        emissive: 0xff4c98,
        emissiveIntensity: 0.35,
        roughness: 0.2,
        transparent: true,
        opacity: 0.88,
      }),
    );
    this.gumBubbleMesh = new THREE.Mesh(gumGeo, gumMat);
    this.gumBubbleMesh.position.set(0, -0.14, 0.56);
    this.gumBubbleMesh.visible = false;
    this.rig.headGroup.add(this.gumBubbleMesh);

    this.initShelterStates();
  }

  getShelters(): readonly DestructibleShelterState[] {
    return this.shelters;
  }

  getIntactShelterCount(): number {
    return this.shelters.filter((s) => s.intact).length;
  }

  isChewingGum(): boolean {
    return this.attackState === 'chew_gum_heal';
  }

  getActiveShowerZones(): readonly ShowerJetVisual[] {
    if (!this.decor) return [];
    return this.decor.showerJets.filter((j) => j.active);
  }

  /**
   * Smashes a shelter by ID (or whichever shelter Lao Wu is currently hiding under).
   * Strips claustro invincibility and staggers Lao Wu if he was sheltered beneath it!
   */
  smashShelter(shelterId?: string): boolean {
    const id = shelterId ?? this.activeShelterId;
    if (!id) return false;
    const shelter = this.shelters.find((s) => s.id === id);
    if (!shelter || !shelter.intact) return false;

    shelter.intact = false;
    this.decor?.setShelterIntact(shelter.id, false);
    this.emitAudio('laowu_slam', 0.9);
    this.emitVfx('dust_puff', shelter.zone.center, { color: 0xc29159, scale: 2.4 });
    this.emitDanmaku(`【${shelter.zone.label ?? '遮挡物'}】被砸碎！幽闭无敌失效！`, '#ff6b35', true);

    if (this.activeShelterId === shelter.id) {
      this.activeShelterId = null;
      this.state.isUnderCover = false;
      this.state.isInvincible = false;
      this.claustroBarrierMesh.visible = false;
      this.removeStatus('claustro_invincible');
      this.triggerStagger(1.8, '头顶没盖了！社恐破防！', undefined, 1.35);
    }
    return true;
  }

  protected override onInit(_ctx: IGameContext): void {
    this.decor = buildLaoWuArenaDecor(
      this.config.arena.radius,
      this.config.arena.overheadCovers,
    );
    this.setArenaDecor(this.decor.group);
  }

  protected override onReset(): void {
    this.initShelterStates();
    for (const s of this.shelters) {
      this.decor?.setShelterIntact(s.id, true);
    }
    this.decor?.setShowerJetsActive(false);

    this.activeShelterId = null;
    this.gumTriggered = [false, false, false];
    this.pendingGumHeal = false;
    this.gumHealRemaining = 0;
    this.attackState = 'idle';
    this.stateTimer = 0.85;
    this.attackCounter = 0;
    this.shelterFireCooldown = 0;
    this.targetShelterId = null;
    this.showerCycleTimer = 0;
    this.showerGroupToggle = false;
    this.showerShockCooldown = 0;
    this.playerShowerDamageCooldown = 0;

    this.claustroBarrierMesh.visible = false;
    this.gumBubbleMesh.visible = false;
    this.state.scale = 1.08;
    this.state.position = { x: 0, y: 0, z: -6 };
    this.rig.setExpression('angry');
  }

  protected override onBeforeDamage(packet: DamagePacket): BeforeDamageResult | void {
    const isHaqiHit =
      packet.attackName.includes('哈气') ||
      packet.attackName.toLowerCase().includes('haqi');

    // 1. Check 幽闭牛逼症 cover invincibility & heavy-attack shelter smashing!
    this.refreshClaustroCoverState();
    if (this.state.isInvincible && this.activeShelterId) {
      if (packet.isHeavy) {
        this.smashShelter(this.activeShelterId);
        // Shelter took the smash; cancel the damage packet itself or allow follow-up hits
        return { cancelled: true };
      }
      // Non-heavy attacks bounce off the golden claustro barrier (handled by BaseBoss isInvincible)
      return undefined;
    }

    // 2. Check 嚼口香糖回血 interrupt!
    if (this.attackState === 'chew_gum_heal' && (packet.isHeavy || isHaqiHit)) {
      this.interruptGumHeal();
      return { multiplier: 1.3, extraStagger: 0 };
    }

    return undefined;
  }

  protected override onAfterDamage(_packet: DamagePacket, _finalDamage: number): void {
    // Check 75%, 45%, 20% HP chewing-gum heal thresholds
    const hpRatio = this.state.hp / this.state.maxHp;
    for (let i = 0; i < LaoWuBoss.GUM_THRESHOLDS.length; i++) {
      if (!this.gumTriggered[i] && this.state.hp > 0 && hpRatio <= LaoWuBoss.GUM_THRESHOLDS[i]) {
        this.gumTriggered[i] = true;
        this.pendingGumHeal = true;
        break;
      }
    }
  }

  protected override onPhase2Enter(): void {
    this.state.scale = 1.24;
    this.applyStatus('spinosaurus_arch', 999, 1.0, '棘背龙终极形态');
    this.rig.setExpression('haqi');
    this.emitAudio('laowu_howl', 1.1, 1.0);
    this.emitVfx('spinosaurus_flare', this.elevatedPos(1.1), { color: 0xff6b35, scale: 1.8 });
    this.emitDanmaku('老吴——！！NO——！！别给我洗澡啊！！！（棘背龙形态启动）', '#3ecbff', true);

    // Drop ceiling showerheads & turn on first pair of water jets!
    this.showerGroupToggle = false;
    this.showerCycleTimer = 6.5;
    this.activateCurrentShowerPair();

    // Immediately launch into Spinosaurus crab-charge panic!
    this.attackState = 'idle';
    this.stateTimer = 0.45;
  }

  protected override onStaggered(_duration: number, _label: string): void {
    this.attackState = 'idle';
    this.stateTimer = 0.65;
    this.gumBubbleMesh.visible = false;
    this.removeStatus('chewing_gum');
    this.rig.setExpression('cry');
  }

  protected override onStaggerEnd(): void {
    this.rig.setExpression(this.state.phase === 2 ? 'haqi' : 'angry');
  }

  protected override onUpdateStaggered(dt: number, playerState: PlayerState): void {
    this.updateShowers(dt, playerState);
    this.rig.applyPose({
      airplaneEars: 0.95,
      spinosaurusArch: 0.15,
      jawOpen: 0.6,
      tailWagPhase: this.elapsed * 2,
      puffScale: this.state.scale,
    });
    this.rig.bodyPivot.rotation.z = Math.sin(this.elapsed * 16) * 0.25;
    this.decor?.update(this.elapsed);
  }

  protected override onUpdate(dt: number, playerState: PlayerState): void {
    this.rig.bodyPivot.rotation.z = 0;
    this.state.attackTimer = Math.max(0, this.stateTimer);

    if (this.showerShockCooldown > 0) {
      this.showerShockCooldown = Math.max(0, this.showerShockCooldown - dt);
    }

    // Update 幽闭牛逼症 overhead cover state continuously
    this.refreshClaustroCoverState();

    // Update Phase 2 overhead showerheads & water-jet collision
    this.updateShowers(dt, playerState);
    if (this.stunTimer > 0) {
      this.decor?.update(this.elapsed);
      return;
    }

    // Trigger pending 嚼口香糖回血 as soon as we're not mid-strike or already chewing
    if (
      this.pendingGumHeal &&
      this.attackState !== 'chew_gum_heal' &&
      this.attackState !== 'slam_strike'
    ) {
      this.pendingGumHeal = false;
      this.startChewGumHeal();
    }

    switch (this.attackState) {
      case 'idle':
        this.updateIdle(dt, playerState);
        break;
      case 'dart_to_shelter':
        this.updateDartToShelter(dt, playerState);
        break;
      case 'shelter_taunt_haqi':
        this.updateShelterTauntHaqi(dt, playerState);
        break;
      case 'chew_gum_heal':
        this.updateChewGumHeal(dt, playerState);
        break;
      case 'slam_windup':
        this.updateSlamWindup(dt, playerState);
        break;
      case 'slam_strike':
        this.updateSlamStrike(dt);
        break;
      case 'haqi_formula_windup':
        this.updateHaqiFormulaWindup(dt, playerState);
        break;
      case 'haqi_formula_fire':
        this.updateHaqiFormulaFire(dt);
        break;
      case 'crab_charge_windup':
        this.updateCrabChargeWindup(dt, playerState);
        break;
      case 'crab_charge':
        this.updateCrabCharge(dt, playerState);
        break;
    }

    this.applyRigPose();
    this.decor?.update(this.elapsed);
  }

  protected override onDispose(): void {
    this.rig.dispose();
    this.decor = null;
  }

  // ---------------------------------------------------------------------------
  // 幽闭牛逼症 (Overhead Shelter Invincibility)
  // ---------------------------------------------------------------------------

  private initShelterStates(): void {
    this.shelters = this.config.arena.overheadCovers.map((z) => ({
      id: z.id,
      zone: { ...z, center: { ...z.center } },
      intact: true,
    }));
  }

  private refreshClaustroCoverState(): void {
    let found: DestructibleShelterState | null = null;
    for (const s of this.shelters) {
      if (!s.intact) continue;
      const dx = this.state.position.x - s.zone.center.x;
      const dz = this.state.position.z - s.zone.center.z;
      if (dx * dx + dz * dz <= s.zone.radius * s.zone.radius) {
        found = s;
        break;
      }
    }

    if (found) {
      const newlyEntered = this.activeShelterId !== found.id;
      this.activeShelterId = found.id;
      this.state.isUnderCover = true;
      this.state.isInvincible = true;
      this.claustroBarrierMesh.visible = true;
      const pulse = 1.0 + Math.sin(this.elapsed * 9) * 0.05;
      this.claustroBarrierMesh.scale.setScalar(pulse);
      this.applyStatus('claustro_invincible', 1.2, 1, '幽闭牛逼症·无敌');

      if (newlyEntered) {
        this.emitAudio('claustro_ding', 1.0);
        this.emitVfx('box_aura', this.state.position, { color: 0xffd75e, scale: 1.4 });
        this.emitDanmaku('老吴钻进遮挡物！头顶有盖，老子无敌！快用重击砸烂它！', '#ffd75e', true);
      }
    } else {
      if (this.activeShelterId !== null) {
        this.removeStatus('claustro_invincible');
      }
      this.activeShelterId = null;
      this.state.isUnderCover = false;
      this.state.isInvincible = false;
      this.claustroBarrierMesh.visible = false;
    }
  }

  // ---------------------------------------------------------------------------
  // 嚼口香糖回血 (Chewing Gum Heal)
  // ---------------------------------------------------------------------------

  private startChewGumHeal(): void {
    this.attackState = 'chew_gum_heal';
    this.state.currentAttack = 'chew_gum_heal';
    this.gumHealRemaining = 4.0;
    this.stateTimer = 4.0;
    this.gumBubbleMesh.visible = true;
    this.applyStatus('chewing_gum', 4.0, 1, '嚼口香糖回血 +4%/s');
    this.emitAudio('chew_gum', 0.95);
    this.emitVfx('gum_bubble', this.elevatedPos(1.3), { color: 0xff7eb6, scale: 1.2 });
    this.emitDanmaku('老吴淡定坐下开始嚼口香糖回血！快用重击或哈气波打断！', '#ff7eb6', true);
  }

  private updateChewGumHeal(dt: number, playerState: PlayerState): void {
    this.state.facingAngle = this.angleTo(playerState.position);
    this.gumHealRemaining -= dt;
    this.stateTimer = Math.max(0, this.gumHealRemaining);

    // +4% max HP per second while chewing!
    const healDelta = this.state.maxHp * 0.04 * dt;
    this.heal(healDelta, false);

    // Animate growing & pulsing pink bubble gum!
    const bubbleScale = 0.6 + Math.abs(Math.sin(this.elapsed * 5.2)) * 1.15;
    this.gumBubbleMesh.scale.setScalar(bubbleScale);

    if (this.gumHealRemaining <= 0) {
      this.gumBubbleMesh.visible = false;
      this.removeStatus('chewing_gum');
      this.emitAudio('pop_cat', 1.2);
      this.emitVfx('floating_text', this.elevatedPos(2.1), {
        text: '口香糖回血完成！',
        color: 0x6dff9c,
      });
      this.attackState = 'idle';
      this.stateTimer = 0.65;
    }
  }

  private interruptGumHeal(): void {
    this.gumHealRemaining = 0;
    this.gumBubbleMesh.visible = false;
    this.removeStatus('chewing_gum');
    this.emitAudio('pop_cat', 0.75);
    this.emitVfx('gum_bubble', this.elevatedPos(1.3), { color: 0xff4c98, scale: 2.0 });
    this.emitDanmaku('啪！口香糖在老吴脸上炸开！回血被打断！', '#7ef7ff', true);
    this.triggerStagger(2.0, '口香糖糊脸！打断回血！', undefined, 1.3);
  }

  // ---------------------------------------------------------------------------
  // Phase 2 洗澡花洒应激 (Showerhead Water Jets)
  // ---------------------------------------------------------------------------

  private activateCurrentShowerPair(): void {
    if (!this.decor) return;
    const ids = this.showerGroupToggle ? ['shower_1', 'shower_2'] : ['shower_0', 'shower_3'];
    this.decor.setShowerJetsActive(true, ids);
  }

  private updateShowers(dt: number, playerState: PlayerState): void {
    if (this.state.phase < 2 || !this.decor) return;

    this.showerCycleTimer -= dt;
    if (this.showerCycleTimer <= 0) {
      this.showerCycleTimer = 6.5;
      this.showerGroupToggle = !this.showerGroupToggle;
      this.activateCurrentShowerPair();
      this.emitDanmaku('浴室花洒切换喷水区域！把老吴引进去洗澡！', '#3ecbff');
    }

    if (this.playerShowerDamageCooldown > 0) {
      this.playerShowerDamageCooldown = Math.max(0, this.playerShowerDamageCooldown - dt);
    }

    for (const jet of this.decor.showerJets) {
      if (!jet.active) continue;

      // Check if Lao Wu stepped / charged into an active water jet!
      if (this.showerShockCooldown <= 0 && this.stunTimer <= 0) {
        const distBoss = Math.hypot(
          this.state.position.x - jet.center.x,
          this.state.position.z - jet.center.z,
        );
        if (distBoss <= jet.radius + this.state.radius * 0.5) {
          this.showerShockCooldown = 5.5;
          this.emitAudio('laowu_howl', 1.35, 1.0);
          this.emitVfx('dust_puff', jet.center, { color: 0x3ecbff, scale: 2.2 });
          this.emitDanmaku('老吴踩进洗澡花洒水柱！惨叫「老吴——NO——！」3秒大破防！', '#3ecbff', true);
          this.triggerStagger(3.0, '踩进洗澡水！老吴应激破防！', undefined, 1.5);
          return;
        }
      }

      // Water jet gently damages player if standing inside it
      if (this.playerShowerDamageCooldown <= 0) {
        const distPlayer = Math.hypot(
          playerState.position.x - jet.center.x,
          playerState.position.z - jet.center.z,
        );
        if (distPlayer <= jet.radius) {
          this.playerShowerDamageCooldown = 1.1;
          this.dealDamageToPlayer(8, '浴室高压花洒水柱', {
            source: 'hazard',
            knockback: 4,
          });
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Attack State Machine
  // ---------------------------------------------------------------------------

  private updateIdle(dt: number, playerState: PlayerState): void {
    this.state.currentAttack = 'idle';
    this.state.facingAngle = this.angleTo(playerState.position);

    const dist = this.distanceTo(playerState.position);
    if (dist > 4.8) {
      this.moveToward(playerState.position, this.config.baseSpeed * 0.78, dt);
    }

    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.chooseNextAttack(playerState);
    }
  }

  private chooseNextAttack(playerState: PlayerState): void {
    this.attackCounter++;

    if (this.state.phase === 2) {
      const slot = this.attackCounter % 4;
      if (slot === 1 || slot === 3) {
        this.startSpinosaurusCrabCharge(playerState);
      } else if (slot === 2) {
        this.startLaoWuGroundSlam(playerState);
      } else {
        this.startHaqiFirstFormula(playerState);
      }
      return;
    }

    // Phase 1 rotation
    const slot = this.attackCounter % 3;
    if (slot === 1) {
      this.startLaoWuGroundSlam(playerState);
    } else if (slot === 2 && this.getIntactShelterCount() > 0) {
      this.startDartToShelter();
    } else {
      this.startHaqiFirstFormula(playerState);
    }
  }

  // --- Attack 1: 钻箱无敌嘲讽 (Dart under nearest intact shelter) ---

  private startDartToShelter(): void {
    let best: DestructibleShelterState | null = null;
    let bestDist = Infinity;
    for (const s of this.shelters) {
      if (!s.intact) continue;
      const d = this.distanceTo(s.zone.center);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    if (!best) {
      this.attackState = 'idle';
      this.stateTimer = 0.5;
      return;
    }

    this.targetShelterId = best.id;
    this.attackState = 'dart_to_shelter';
    this.state.currentAttack = 'dart_to_shelter';
    this.stateTimer = 2.6;
    this.emitAudio('dodge_whoosh', 1.1);
  }

  private updateDartToShelter(dt: number, _playerState: PlayerState): void {
    const shelter = this.shelters.find((s) => s.id === this.targetShelterId && s.intact);
    if (!shelter) {
      this.attackState = 'idle';
      this.stateTimer = 0.5;
      return;
    }

    this.moveToward(shelter.zone.center, this.config.baseSpeed * 1.45, dt);
    this.stateTimer -= dt;

    if (this.distanceTo(shelter.zone.center) <= 0.7 || this.stateTimer <= 0) {
      this.attackState = 'shelter_taunt_haqi';
      this.state.currentAttack = 'claustro_haqi_spam';
      this.stateTimer = 4.2;
      this.shelterFireCooldown = 0.35;
    }
  }

  private updateShelterTauntHaqi(dt: number, playerState: PlayerState): void {
    this.state.facingAngle = this.angleTo(playerState.position);
    this.stateTimer -= dt;

    // If shelter got smashed or Lao Wu left cover, exit taunt
    if (!this.state.isInvincible) {
      this.attackState = 'idle';
      this.stateTimer = 0.6;
      return;
    }

    this.shelterFireCooldown -= dt;
    if (this.shelterFireCooldown <= 0) {
      this.shelterFireCooldown = 1.05;
      this.fireHaqiSpread(playerState, 3, 0.24, 13);
    }

    if (this.stateTimer <= 0) {
      this.attackState = 'idle';
      this.stateTimer = 0.6;
    }
  }

  // --- Attack 2: 正宗·老吴撼地掌 (3-lane fan ground slam!) ---

  private startLaoWuGroundSlam(playerState: PlayerState): void {
    this.attackState = 'slam_windup';
    this.state.currentAttack = 'laowu_ground_slam';
    this.stateTimer = 0.55;
    this.state.facingAngle = this.angleTo(playerState.position);
    this.emitAudio('laowu_howl', 0.95);
    this.emitDanmaku('正宗·老吴撼地掌！零帧起手！', '#ff6b35');

    // Show 3 fan lane telegraphs
    for (const offset of [-0.36, 0, 0.36]) {
      this.spawnLaneTelegraph(
        this.state.position,
        this.state.facingAngle + offset,
        9.5,
        1.7,
        this.stateTimer,
        0xff6b35,
      );
    }
  }

  private updateSlamWindup(dt: number, playerState: PlayerState): void {
    // Quick lunge-brake forward toward player
    if (this.distanceTo(playerState.position) > 2.8) {
      this.moveToward(playerState.position, this.config.baseSpeed * 1.15, dt);
    }
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.attackState = 'slam_strike';
      this.stateTimer = 0.45;
      this.emitAudio('laowu_slam', 1.0);
      this.emitShake(0.48, 0.3);
      this.emitVfx('ground_slam', this.state.position, { color: 0xff6b35, scale: 1.5 });

      // Launch 3 ground shockwave projectiles along the fan!
      for (const offset of [-0.36, 0, 0.36]) {
        const ang = this.state.facingAngle + offset;
        this.spawnProjectile({
          position: this.elevatedPos(0.45),
          velocity: { x: Math.sin(ang) * 14.5, y: 0, z: Math.cos(ang) * 14.5 },
          radius: 0.72,
          damage: 20,
          knockback: 9,
          attackName: '正宗·老吴撼地掌',
          color: 0xff6b35,
          shape: 'disc',
          clearableByHaqi: true,
          maxLifetime: 1.4,
        });
      }
    }
  }

  private updateSlamStrike(dt: number): void {
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.attackState = 'idle';
      this.stateTimer = this.state.phase === 2 ? 0.65 : 0.95;
    }
  }

  // --- Attack 3: 哈气第一公式 (Arched spine high-pressure Haqi wave) ---

  private startHaqiFirstFormula(playerState: PlayerState): void {
    this.attackState = 'haqi_formula_windup';
    this.state.currentAttack = 'haqi_first_formula';
    this.stateTimer = 0.62;
    this.state.facingAngle = this.angleTo(playerState.position);
    this.applyStatus('spinosaurus_arch', 1.6, 1.0, '哈气第一公式');
    this.spawnConeTelegraph(
      this.state.position,
      this.state.facingAngle,
      9.0,
      Math.PI * 0.45,
      this.stateTimer,
      0xe6f7ff,
    );
  }

  private updateHaqiFormulaWindup(dt: number, playerState: PlayerState): void {
    this.state.facingAngle = this.angleTo(playerState.position);
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.attackState = 'haqi_formula_fire';
      this.stateTimer = 0.55;
      this.fireHaqiSpread(playerState, this.state.phase === 2 ? 7 : 5, 0.16, 16);
    }
  }

  private updateHaqiFormulaFire(dt: number): void {
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.attackState = 'idle';
      this.stateTimer = 0.9;
    }
  }

  private fireHaqiSpread(
    playerState: PlayerState,
    count: number,
    spreadStep: number,
    damage: number,
  ): void {
    const baseAngle = this.angleTo(playerState.position);
    this.emitAudio('haqi_hiss', 0.92);
    this.emitVfx('haqi_wave', this.elevatedPos(0.9), { color: 0xe6f7ff, scale: 1.3 });

    const half = (count - 1) / 2;
    for (let i = 0; i < count; i++) {
      const ang = baseAngle + (i - half) * spreadStep;
      this.spawnProjectile({
        position: this.elevatedPos(0.8),
        velocity: { x: Math.sin(ang) * 12.5, y: 0, z: Math.cos(ang) * 12.5 },
        radius: 0.55,
        damage,
        knockback: 6,
        attackName: '哈气第一公式',
        color: 0xdff6ff,
        shape: 'sphere',
        clearableByHaqi: true,
        maxLifetime: 2.2,
      });
    }
  }

  // --- Attack 4 (Phase 2): 棘背龙侧向螃蟹冲撞 (Bait into shower water jets!) ---

  private startSpinosaurusCrabCharge(playerState: PlayerState): void {
    this.attackState = 'crab_charge_windup';
    this.state.currentAttack = 'spinosaurus_crab_charge';
    this.stateTimer = 0.65;
    this.state.facingAngle = this.angleTo(playerState.position);
    this.crabDir = {
      x: Math.sin(this.state.facingAngle),
      y: 0,
      z: Math.cos(this.state.facingAngle),
    };
    this.emitAudio('laowu_howl', 1.15);
    this.emitDanmaku('棘背龙侧向螃蟹冲撞！快引它冲进蓝色花洒水柱！', '#3ecbff', true);
    this.spawnLaneTelegraph(
      this.state.position,
      this.state.facingAngle,
      14.0,
      2.6,
      this.stateTimer,
      0xff5533,
    );
  }

  private updateCrabChargeWindup(dt: number, playerState: PlayerState): void {
    this.state.facingAngle = this.angleTo(playerState.position);
    this.crabDir = {
      x: Math.sin(this.state.facingAngle),
      y: 0,
      z: Math.cos(this.state.facingAngle),
    };
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.attackState = 'crab_charge';
      this.stateTimer = 0.92;
      this.emitAudio('haqi_hiss', 0.8);
    }
  }

  private updateCrabCharge(dt: number, playerState: PlayerState): void {
    const speed = 16.5;
    this.state.position.x += this.crabDir.x * speed * dt;
    this.state.position.z += this.crabDir.z * speed * dt;
    this.applyArenaClamp();

    if (this.distanceTo(playerState.position) <= this.state.radius + playerState.radius + 0.4) {
      this.dealDamageToPlayer(24, '棘背龙侧向螃蟹冲撞', {
        knockback: 11,
        direction: this.crabDir,
        isHeavy: true,
      });
      this.attackState = 'idle';
      this.stateTimer = 0.75;
      return;
    }

    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.attackState = 'idle';
      this.stateTimer = 0.8;
    }
  }

  // ---------------------------------------------------------------------------
  // Visual Rig Pose Sync
  // ---------------------------------------------------------------------------

  private applyRigPose(): void {
    const isArched =
      this.state.phase === 2 ||
      this.attackState === 'haqi_formula_windup' ||
      this.attackState === 'haqi_formula_fire' ||
      this.attackState === 'crab_charge_windup' ||
      this.attackState === 'crab_charge';

    const chewing = this.attackState === 'chew_gum_heal';
    const moving =
      this.attackState === 'idle' ||
      this.attackState === 'dart_to_shelter' ||
      this.attackState === 'crab_charge';

    this.rig.applyPose({
      walkCycle: this.elapsed * (this.attackState === 'crab_charge' ? 18 : 9),
      walkAmount: moving ? 0.85 : 0.1,
      airplaneEars: chewing ? 0.15 : isArched ? 0.95 : 0.55,
      spinosaurusArch: chewing ? 0.0 : isArched ? 1.0 : 0.35,
      jawOpen: this.attackState === 'haqi_formula_fire' ? 0.9 : 0.15,
      chewingPhase: chewing ? this.elapsed * 11 : 0,
      tailWagPhase: this.elapsed * 6,
      tailPuff: isArched ? 1.0 : 0.45,
      puffScale: this.state.scale,
      // Iconic sideways crab-walk twist during Spinosaurus crab charge!
      spinY: this.attackState === 'crab_charge' ? Math.PI * 0.45 : 0,
    });
  }
}

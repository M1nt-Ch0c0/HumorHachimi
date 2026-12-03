import type { RootConfig, RootId } from '@/types/game';

/**
 * The Six Roots of 圆头耄耋 (六根系统) — aligned with docs/MEME_DESIGN.md §4.3 & §7.
 */
export const ROOT_CONFIGS: readonly RootConfig[] = [
  {
    id: 'eye_happy',
    name: '眼看哈',
    senseTitle: '眼看喜 · Happy巨化根',
    bossId: 'happy_cat',
    description: '越打越膨胀：连续命中达到 6 连击时体型渐进膨胀至 1.25x，空气猫拳范围 +25%，第 4 段附带彩虹 Happy 音符爆炸。',
    passiveSummary: '6连击体型1.25x · 轻击范围+25% · 第4段彩虹爆破(+12)',
    color: '#ffd75e',
  },
  {
    id: 'nose_fresh',
    name: '鼻嗅鲜',
    senseTitle: '鼻嗅爱 · 新鲜挑食根',
    bossId: 'fresh_bro',
    description: '只吃新鲜的：嚼口香糖回血提速 35% 且额外回复 +10% HP；每 20 秒场上掉落「刚倒的新鲜猫粮」，拾取回 15% HP 并获 6 秒干饭狂暴（攻速+25%）。',
    passiveSummary: '口香糖提速35%/多回10% · 每20s刷新鲜猫粮(+25%攻速)',
    color: '#76e89b',
  },
  {
    id: 'ear_laowu',
    name: '耳听吴',
    senseTitle: '耳听怒 · 棘背老吴根',
    bossId: 'lao_wu',
    description: '哈气第一公式：重击「老吴撼地掌」升级为双段震波并附带 0.3s 棘背龙霸体；在幽闭纸箱或头顶遮挡物下蓄力后的下一次攻击伤害翻倍！',
    passiveSummary: '老吴撼地掌双震波+0.3s霸体 · 幽闭遮挡下攻击2x伤害',
    color: '#ff6b35',
  },
  {
    id: 'tongue_banana',
    name: '舌尝蕉',
    senseTitle: '舌尝思 · 泪海香蕉根',
    bossId: 'banana_silver',
    description: '破防香蕉皮：液体滑步在起点留下一块「委屈香蕉皮」（持续 8 秒），Boss 踩中立刻打滑摔倒造成 1.2s 破防硬直！',
    passiveSummary: '液体滑步掉落委屈香蕉皮 · 令Boss打滑破防1.2s',
    color: '#f5d442',
  },
  {
    id: 'body_oiia',
    name: '身本旋',
    senseTitle: '身本忧 · 陀螺旋转根',
    bossId: 'oiia_cat',
    description: '超频陀螺：哈气波 Q 附带 0.8s 360° OIIA 高速旋转反弹护盾（反弹敌招 150% 伤害），闪避附带「虚空索敌」追踪反击！',
    passiveSummary: 'Q附带0.8s OIIA反弹护盾 · 闪避触发虚空索敌反击',
    color: '#7ef7ff',
  },
  {
    id: 'mind_truck',
    name: '意吸运',
    senseTitle: '意见欲 · 百吨大运真意根',
    bossId: 'maodie_truck',
    description: '掌控底层代码：免疫一切大卡车自动吸附减益，随时可用 F 键释放终极奥义「南北绿豆·天命大运哈气阵」，并佩戴金色圆头光环！',
    passiveSummary: '免疫大卡车磁吸 · 随时解锁F键曼波奥义 · 金色圆头光环',
    color: '#ff4d4f',
  },
] as const;

export const ROOT_CONFIG_MAP: Record<RootId, RootConfig> = {
  eye_happy: ROOT_CONFIGS[0],
  nose_fresh: ROOT_CONFIGS[1],
  ear_laowu: ROOT_CONFIGS[2],
  tongue_banana: ROOT_CONFIGS[3],
  body_oiia: ROOT_CONFIGS[4],
  mind_truck: ROOT_CONFIGS[5],
};

export interface PlayerRootBonuses {
  hasEyeHappy: boolean;
  hasNoseFresh: boolean;
  hasEarLaowu: boolean;
  hasTongueBanana: boolean;
  hasBodyOiia: boolean;
  hasMindTruck: boolean;

  /** Dynamic scale multiplier from 眼看哈 (1.0 -> up to 1.25 at 6+ combo) */
  scaleMultiplier: number;
  /** Light attack reach multiplier (1.25 when 眼看哈 combo >= 6) */
  lightRangeMultiplier: number;
  /** Extra rainbow Happy burst damage on 4th light combo hit */
  happyFinisherBonusDamage: number;

  /** Chewing gum duration multiplier (1 / 1.35 with 鼻嗅鲜) */
  gumDurationMultiplier: number;
  /** Fraction of max HP healed across 3 gum ticks (0.38 base, 0.48 with 鼻嗅鲜) */
  gumHealFraction: number;
  /** Attack speed multiplier (1.25 when 干饭狂暴 active) */
  attackSpeedMultiplier: number;

  /** Whether 老吴撼地掌 emits a second follow-up shockwave */
  heavyDoubleShockwave: boolean;
  /** 棘背龙 hyper-armor window on heavy slam */
  heavyHyperArmorSeconds: number;
  /** Damage multiplier when empowered by overhead cover / 幽闭纸箱 */
  coverDamageMultiplier: number;

  /** Whether Space 液体滑步 drops a banana peel hazard */
  dropsBananaPeelOnDodge: boolean;

  /** Duration of 360° OIIA reflection shield triggered by Q */
  haqiOiiaShieldSeconds: number;
  /** Homing 虚空索敌 counter-bolt damage triggered on dodge */
  dodgeVoidCounterDamage: number;

  /** Complete immunity to Big Truck auto-adhesion suction */
  immuneToTruckMagnet: boolean;
  /** Can cast F 南北绿豆曼波阵 against any boss once Haqi reaches 100 */
  canUseFinisherAnywhere: boolean;
}

export function getRootConfig(rootId: RootId): RootConfig {
  return ROOT_CONFIG_MAP[rootId];
}

export function computeRootBonuses(
  collectedRoots: readonly RootId[],
  options: {
    comboCount?: number;
    coverEmpowered?: boolean;
    freshRageActive?: boolean;
  } = {},
): PlayerRootBonuses {
  const owned = new Set(collectedRoots);
  const combo = Math.max(0, options.comboCount ?? 0);

  const hasEyeHappy = owned.has('eye_happy');
  const hasNoseFresh = owned.has('nose_fresh');
  const hasEarLaowu = owned.has('ear_laowu');
  const hasTongueBanana = owned.has('tongue_banana');
  const hasBodyOiia = owned.has('body_oiia');
  const hasMindTruck = owned.has('mind_truck');

  // 眼看哈: ramps smoothly across 1..6 combo, peaking at 1.25x scale & +25% range at 6+
  const eyeHappyActivated = hasEyeHappy && combo >= 6;
  const scaleMultiplier = hasEyeHappy ? 1 + Math.min(6, combo) * (0.25 / 6) : 1.0;

  return {
    hasEyeHappy,
    hasNoseFresh,
    hasEarLaowu,
    hasTongueBanana,
    hasBodyOiia,
    hasMindTruck,

    scaleMultiplier,
    lightRangeMultiplier: eyeHappyActivated ? 1.25 : 1.0,
    happyFinisherBonusDamage: eyeHappyActivated ? 12 : 0,

    gumDurationMultiplier: hasNoseFresh ? 1 / 1.35 : 1.0,
    gumHealFraction: hasNoseFresh ? 0.48 : 0.38,
    attackSpeedMultiplier: options.freshRageActive ? 1.25 : 1.0,

    heavyDoubleShockwave: hasEarLaowu,
    heavyHyperArmorSeconds: hasEarLaowu ? 0.3 : 0,
    coverDamageMultiplier: hasEarLaowu && options.coverEmpowered ? 2.0 : 1.0,

    dropsBananaPeelOnDodge: hasTongueBanana,

    haqiOiiaShieldSeconds: hasBodyOiia ? 0.8 : 0,
    dodgeVoidCounterDamage: hasBodyOiia ? 14 : 0,

    immuneToTruckMagnet: hasMindTruck,
    canUseFinisherAnywhere: hasMindTruck,
  };
}

import type {
  BossState,
  CombatEvent,
  IGameContext,
  MemeStatusEffect,
  PlayerState,
  RootId,
  StatusEffectInstance,
} from '@/types/game';
import { ROOT_METADATA } from '@/ui/MemeEncyclopedia';

export interface HudViewCallbacks {
  onToggleMute: () => void;
  onToggleDanmaku: () => void;
  onOpenEncyclopedia: () => void;
  onTogglePause: () => void;
}

export interface HudLogEntry {
  level: 'SYS' | 'WARN' | 'OK' | 'ERR';
  message: string;
}

export interface StatusChipSpec {
  id: string;
  label: string;
  tone: 'gold' | 'crimson' | 'jade' | 'cyan' | 'purple';
}

const EFFECT_CHIP_MAP: Record<MemeStatusEffect, { label: string; tone: StatusChipSpec['tone'] }> = {
  auto_adhesion: { label: '🧲 猫猫自动吸附', tone: 'purple' },
  wang_bu_jian_wang: { label: '🔒 王不见王对峙', tone: 'gold' },
  claustro_invincible: { label: '📦 幽闭牛逼症·无敌', tone: 'gold' },
  chewing_gum: { label: '🍬 嚼口香糖回血!', tone: 'jade' },
  truck_magnet: { label: '🚛 大卡车磁吸锁定', tone: 'crimson' },
  airplane_ears: { label: '✈️ 飞机耳预警', tone: 'crimson' },
  spinosaurus_arch: { label: '🦖 棘背龙弓背', tone: 'crimson' },
  happy_giant: { label: '⬆️ Happy巨化', tone: 'gold' },
  oiia_spin: { label: '🌀 OIIA超频旋转', tone: 'cyan' },
  liquid_dodge: { label: '💧 液体猫形态', tone: 'cyan' },
  parkour_3am: { label: '⚡ 凌晨三点跑酷', tone: 'jade' },
  fresh_rage: { label: '🍖 干饭狂暴', tone: 'crimson' },
  disgust_stun: { label: '😒 嫌弃破防', tone: 'purple' },
  banana_slip: { label: '🍌 香蕉皮打滑', tone: 'gold' },
  haqi_overdrive: { label: '🔥 哈气过载', tone: 'crimson' },
  void_lockon: { label: '👁️ 虚空索敌', tone: 'purple' },
};

const SKILL_SLOTS: ReadonlyArray<{
  key: string;
  name: string;
  action: 'light' | 'heavy' | 'dodge' | 'gum' | 'haqi' | 'ult' | 'finisher';
  hint: string;
}> = [
  { key: 'J', name: '空气猫拳', action: 'light', hint: '左键 / J · 4段连击攒哈气' },
  { key: 'K', name: '老吴撼地掌', action: 'heavy', hint: '右键 / K · 破防打断重击' },
  { key: 'Space', name: '液体滑步', action: 'dodge', hint: 'Space · 无敌帧挣脱吸附' },
  { key: 'E', name: '口香糖', action: 'gum', hint: 'E · 淡定吹泡泡回血' },
  { key: 'Q', name: '哈气波/飞扑', action: 'haqi', hint: 'Q · 50哈气清弹或磁吸飞扑' },
  { key: 'R', name: '幽闭纸箱', action: 'ult', hint: 'R · 头顶有盖无敌弹反' },
  { key: 'F', name: '曼波奥义', action: 'finisher', hint: 'F · 南北绿豆天命大哈气' },
];

export function deriveBossStatusChips(boss: BossState): StatusChipSpec[] {
  const chips: StatusChipSpec[] = [];
  const seen = new Set<string>();

  const pushUnique = (id: string, label: string, tone: StatusChipSpec['tone']) => {
    if (seen.has(id)) return;
    seen.add(id);
    chips.push({ id, label, tone });
  };

  if (boss.isInvincible || boss.isUnderCover) {
    pushUnique('claustro_invincible', '📦 幽闭牛逼症·无敌', 'gold');
  }

  for (const eff of boss.activeEffects) {
    const mapped = EFFECT_CHIP_MAP[eff.effect];
    if (mapped) {
      pushUnique(eff.effect, eff.label ?? mapped.label, mapped.tone);
    }
  }

  if (boss.id === 'happy_cat' && boss.scale > 1.2) {
    pushUnique('happy_giant', `⬆️ Happy巨化 ${boss.scale.toFixed(1)}x`, 'gold');
  }
  if (boss.id === 'oiia_cat' && boss.currentAttack.toLowerCase().includes('spin')) {
    pushUnique('oiia_spin', '🌀 OIIA超频旋转', 'cyan');
  }
  if (boss.currentAttack.toLowerCase().includes('gum') || boss.currentAttack.toLowerCase().includes('chew')) {
    pushUnique('chewing_gum', '🍬 嚼口香糖回血!', 'jade');
  }
  if (boss.isEnraged) {
    pushUnique('enraged', '🔥 二阶段暴走', 'crimson');
  }

  return chips.slice(0, 6);
}

export function derivePlayerStatusChips(player: PlayerState): StatusChipSpec[] {
  const chips: StatusChipSpec[] = [];
  const seen = new Set<string>();

  const pushUnique = (id: string, label: string, tone: StatusChipSpec['tone']) => {
    if (seen.has(id)) return;
    seen.add(id);
    chips.push({ id, label, tone });
  };

  if (player.isInBox || player.isUnderCover) {
    pushUnique('claustro_invincible', '📦 幽闭牛逼症·无敌', 'gold');
  }
  if (player.action === 'chew_gum') {
    pushUnique('chewing_gum', '🍬 嚼口香糖回血中', 'jade');
  }
  if (player.action === 'dodge') {
    pushUnique('liquid_dodge', '💧 液体滑步', 'cyan');
  }
  if (player.scale > 1.06) {
    pushUnique('eye_happy_scale', `⬆️ 眼看哈膨胀 ${player.scale.toFixed(2)}x`, 'gold');
  }

  for (const eff of player.activeEffects) {
    const mapped = EFFECT_CHIP_MAP[eff.effect];
    if (mapped) {
      pushUnique(eff.effect, eff.label ?? mapped.label, mapped.tone);
    }
  }

  return chips.slice(0, 5);
}

export function formatCombatEventLog(ev: CombatEvent): HudLogEntry | null {
  switch (ev.kind) {
    case 'perfect_dodge':
      return { level: 'OK', message: '液体猫闪避！触发 03:00 凌晨跑酷' };
    case 'claustro_block':
      return { level: 'OK', message: '幽闭牛逼症生效：纸箱反震弹反！' };
    case 'heal_gum':
      return { level: 'OK', message: '淡定嚼口香糖，HP 正在恢复' };
    case 'haqi_burst':
      return { level: 'SYS', message: '哈气第一公式触发：声波威慑！' };
    case 'adhesion_engage':
      return { level: 'SYS', message: '底层代码：猫猫自动吸附已接合' };
    case 'wang_faceoff':
      return { level: 'SYS', message: '王不见王：歪斜镜头强制锁定' };
    case 'truck_warning':
      return { level: 'WARN', message: '⚠️ 检测到百吨王大运重卡逼近！' };
    case 'truck_magnet_pull':
      return { level: 'ERR', message: '⚠️ 大卡车自动吸附激活！快横滑！' };
    case 'truck_hit':
      return { level: 'ERR', message: 'FATAL: 我以为是减速带（物理撞击）' };
    case 'boss_phase_change':
      return { level: 'WARN', message: `Boss 屎山代码超频！${ev.label ?? '进入二阶段'}` };
    case 'boss_stagger':
      return { level: 'OK', message: `老吴撼地掌破防！${ev.label ?? 'Boss 硬直中'}` };
    case 'boss_defeated':
      return { level: 'OK', message: `已降伏 ${ev.label ?? '妖猫'} · 根器归位` };
    case 'player_defeated':
      return { level: 'ERR', message: 'CRASH: 天命咪道心破碎，待重启' };
    default:
      return null;
  }
}

export class HudView {
  private container: HTMLElement | null = null;

  // Boss HUD refs
  private bossWrapEl: HTMLElement | null = null;
  private bossTitleEl: HTMLElement | null = null;
  private bossNameEl: HTMLElement | null = null;
  private bossPhaseEl: HTMLElement | null = null;
  private bossHpFillEl: HTMLElement | null = null;
  private bossHpTrailEl: HTMLElement | null = null;
  private bossHpTextEl: HTMLElement | null = null;
  private bossStaggerFillEl: HTMLElement | null = null;
  private bossChipsEl: HTMLElement | null = null;

  // Top-left mandatory invariant & alert refs
  private lockTextEl: HTMLElement | null = null;
  private lockNeedleEl: HTMLElement | null = null;
  private adhesionBadgeEl: HTMLElement | null = null;
  private adhesionPctEl: HTMLElement | null = null;
  private truckAlertEl: HTMLElement | null = null;
  private truckPullFillEl: HTMLElement | null = null;

  // Top-right logs & controls refs
  private logListEl: HTMLElement | null = null;
  private muteBtnEl: HTMLButtonElement | null = null;
  private danmakuBtnEl: HTMLButtonElement | null = null;

  // Player status refs
  private playerHpFillEl: HTMLElement | null = null;
  private playerHpTextEl: HTMLElement | null = null;
  private playerStaminaFillEl: HTMLElement | null = null;
  private playerHaqiFillEl: HTMLElement | null = null;
  private playerHaqiTextEl: HTMLElement | null = null;
  private gumCountEl: HTMLElement | null = null;
  private playerBuffsEl: HTMLElement | null = null;
  private miniRootsEl: HTMLElement | null = null;

  // Skill bar refs
  private readonly skillButtons = new Map<string, HTMLButtonElement>();
  private toastEl: HTMLElement | null = null;
  private toastTimer = 0;

  private readonly callbacks: HudViewCallbacks;
  private ctx: IGameContext | null = null;
  private logs: HudLogEntry[] = [
    { level: 'SYS', message: '天命咪底层代码已加载 (v6.66-hachimi)' },
    { level: 'SYS', message: '王不见王：歪斜锁头模块常驻运行' },
    { level: 'OK', message: '口香糖与快递纸箱已就绪' },
  ];
  private bossTrailRatio = 1;
  private lastBossId = '';
  private lastRootsKey = '';

  constructor(callbacks: HudViewCallbacks) {
    this.callbacks = callbacks;
  }

  mount(parent: HTMLElement, ctx: IGameContext): void {
    if (this.container) return;
    this.ctx = ctx;

    const hud = document.createElement('section');
    hud.className = 'hh-hud hh-hidden';
    hud.setAttribute('aria-label', '战斗状态界面');

    const skillButtonsHtml = SKILL_SLOTS.map(
      (slot) => `
        <button
          type="button"
          class="hh-skill-btn"
          data-skill="${slot.action}"
          data-interactive="true"
          title="${slot.hint}"
        >
          <span class="hh-skill-key">${slot.key}</span>
          <span class="hh-skill-name">${slot.name}</span>
          <span class="hh-skill-meta" data-skill-meta="${slot.action}"></span>
          <span class="hh-skill-cd" data-skill-cd="${slot.action}"></span>
        </button>
      `,
    ).join('');

    hud.innerHTML = `
      <!-- Top Left: Mandatory Combat Rules & Truck Alert -->
      <div class="hh-hud-tl">
        <div class="hh-invariant-badge ink-frame">
          <span class="hh-tilt-needle" data-role="lock-needle"></span>
          <span data-role="lock-text">🔒 王不见王 · 歪斜锁定 0.0°</span>
        </div>
        <div class="hh-adhesion-badge ink-frame hh-hidden" data-role="adhesion-badge">
          <span>🧲 自动吸附中</span>
          <strong data-role="adhesion-pct">0%</strong>
        </div>
        <div class="hh-truck-alert hh-hidden" data-role="truck-alert" role="alert">
          <div class="hh-truck-alert-text">⚠️ 百吨王大卡车自动吸附！快横滑！</div>
          <div class="hh-truck-pull-track">
            <div class="hh-truck-pull-fill" data-role="truck-pull-fill"></div>
          </div>
        </div>
      </div>

      <!-- Top Center: Boss HP, Stagger & Meme Status Chips -->
      <div class="hh-hud-tc" data-role="boss-wrap">
        <div class="hh-boss-hud-head">
          <span class="hh-boss-hud-title" data-role="boss-title">第一回</span>
          <span class="meme-title-serif hh-boss-hud-name" data-role="boss-name">Boss</span>
          <span class="hh-boss-phase-pill" data-role="boss-phase">第一阶段</span>
        </div>
        <div class="hh-boss-hp-track">
          <div class="hh-boss-hp-trail" data-role="boss-hp-trail"></div>
          <div class="hh-boss-hp-fill" data-role="boss-hp-fill"></div>
          <div class="hh-boss-phase-notch" title="二阶段阈值"></div>
          <span class="hh-boss-hp-text" data-role="boss-hp-text">600 / 600</span>
        </div>
        <div class="hh-boss-stagger-track" title="破防 / 削韧槽">
          <div class="hh-boss-stagger-fill" data-role="boss-stagger-fill"></div>
        </div>
        <div class="hh-status-chips" data-role="boss-chips"></div>
      </div>

      <!-- Top Right: 3-Line Spaghetti Code Log & Quick Utility Controls -->
      <div class="hh-hud-tr">
        <div class="hh-hud-actions">
          <button type="button" class="hh-icon-btn" data-action="mute" data-interactive="true" title="音效开关">🔊</button>
          <button type="button" class="hh-icon-btn" data-action="danmaku" data-interactive="true" title="弹幕开关">💬 开</button>
          <button type="button" class="hh-icon-btn" data-action="encyclopedia" data-interactive="true" title="哈基米屎山图鉴">📖 图鉴</button>
          <button type="button" class="hh-icon-btn" data-action="pause" data-interactive="true" title="暂停 (Esc)">⏸ 暂停</button>
        </div>
        <div class="hh-code-log ink-frame">
          <div class="hh-code-log-head">基米底层代码日志</div>
          <div class="hh-code-log-lines" data-role="log-lines"></div>
        </div>
      </div>

      <!-- Center Toast -->
      <div class="hh-toast ink-frame hh-hidden" data-role="toast"></div>

      <!-- Bottom Left: 天命咪 Gauges & 6-Root Mini Seals -->
      <div class="hh-hud-bl ink-frame">
        <div class="hh-player-top">
          <div class="hh-player-emblem">咪</div>
          <div class="hh-player-bars">
            <div class="hh-bar-row">
              <span class="hh-bar-label">生命</span>
              <div class="hh-bar-track hh-bar-hp">
                <div class="hh-bar-fill" data-role="player-hp-fill"></div>
              </div>
              <span class="hh-bar-val" data-role="player-hp-text">100/100</span>
            </div>
            <div class="hh-bar-row">
              <span class="hh-bar-label">体力</span>
              <div class="hh-bar-track hh-bar-stamina">
                <div class="hh-bar-fill" data-role="player-stamina-fill"></div>
              </div>
            </div>
            <div class="hh-bar-row">
              <span class="hh-bar-label">哈气</span>
              <div class="hh-bar-track hh-bar-haqi">
                <div class="hh-bar-fill" data-role="player-haqi-fill"></div>
              </div>
              <span class="hh-bar-val" data-role="player-haqi-text">0</span>
            </div>
          </div>
          <div class="hh-gum-counter" title="口香糖回血次数 (按 E 咀嚼)">
            <span class="hh-gum-icon">🍬</span>
            <span data-role="gum-count">×3</span>
          </div>
        </div>
        <div class="hh-player-buffs" data-role="player-buffs"></div>
        <div class="hh-mini-roots" data-role="mini-roots"></div>
      </div>

      <!-- Bottom Center: Interactive Skill Bar -->
      <div class="hh-hud-bc">
        <div class="hh-skill-bar">${skillButtonsHtml}</div>
      </div>
    `;

    this.bossWrapEl = hud.querySelector<HTMLElement>('[data-role="boss-wrap"]');
    this.bossTitleEl = hud.querySelector<HTMLElement>('[data-role="boss-title"]');
    this.bossNameEl = hud.querySelector<HTMLElement>('[data-role="boss-name"]');
    this.bossPhaseEl = hud.querySelector<HTMLElement>('[data-role="boss-phase"]');
    this.bossHpFillEl = hud.querySelector<HTMLElement>('[data-role="boss-hp-fill"]');
    this.bossHpTrailEl = hud.querySelector<HTMLElement>('[data-role="boss-hp-trail"]');
    this.bossHpTextEl = hud.querySelector<HTMLElement>('[data-role="boss-hp-text"]');
    this.bossStaggerFillEl = hud.querySelector<HTMLElement>('[data-role="boss-stagger-fill"]');
    this.bossChipsEl = hud.querySelector<HTMLElement>('[data-role="boss-chips"]');

    this.lockTextEl = hud.querySelector<HTMLElement>('[data-role="lock-text"]');
    this.lockNeedleEl = hud.querySelector<HTMLElement>('[data-role="lock-needle"]');
    this.adhesionBadgeEl = hud.querySelector<HTMLElement>('[data-role="adhesion-badge"]');
    this.adhesionPctEl = hud.querySelector<HTMLElement>('[data-role="adhesion-pct"]');
    this.truckAlertEl = hud.querySelector<HTMLElement>('[data-role="truck-alert"]');
    this.truckPullFillEl = hud.querySelector<HTMLElement>('[data-role="truck-pull-fill"]');

    this.logListEl = hud.querySelector<HTMLElement>('[data-role="log-lines"]');
    this.muteBtnEl = hud.querySelector<HTMLButtonElement>('[data-action="mute"]');
    this.danmakuBtnEl = hud.querySelector<HTMLButtonElement>('[data-action="danmaku"]');

    this.playerHpFillEl = hud.querySelector<HTMLElement>('[data-role="player-hp-fill"]');
    this.playerHpTextEl = hud.querySelector<HTMLElement>('[data-role="player-hp-text"]');
    this.playerStaminaFillEl = hud.querySelector<HTMLElement>('[data-role="player-stamina-fill"]');
    this.playerHaqiFillEl = hud.querySelector<HTMLElement>('[data-role="player-haqi-fill"]');
    this.playerHaqiTextEl = hud.querySelector<HTMLElement>('[data-role="player-haqi-text"]');
    this.gumCountEl = hud.querySelector<HTMLElement>('[data-role="gum-count"]');
    this.playerBuffsEl = hud.querySelector<HTMLElement>('[data-role="player-buffs"]');
    this.miniRootsEl = hud.querySelector<HTMLElement>('[data-role="mini-roots"]');
    this.toastEl = hud.querySelector<HTMLElement>('[data-role="toast"]');

    this.muteBtnEl?.addEventListener('click', () => this.callbacks.onToggleMute());
    this.danmakuBtnEl?.addEventListener('click', () => this.callbacks.onToggleDanmaku());
    hud.querySelector('[data-action="encyclopedia"]')?.addEventListener('click', () =>
      this.callbacks.onOpenEncyclopedia(),
    );
    hud.querySelector('[data-action="pause"]')?.addEventListener('click', () =>
      this.callbacks.onTogglePause(),
    );

    hud.querySelectorAll<HTMLButtonElement>('[data-skill]').forEach((btn) => {
      const action = btn.dataset.skill as
        | 'light'
        | 'heavy'
        | 'dodge'
        | 'gum'
        | 'haqi'
        | 'ult'
        | 'finisher';
      this.skillButtons.set(action, btn);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.ctx?.input.triggerVirtualAction(action);
      });
    });

    parent.appendChild(hud);
    this.container = hud;
    this.renderLogs();
  }

  show(): void {
    this.container?.classList.remove('hh-hidden');
  }

  hide(): void {
    this.container?.classList.add('hh-hidden');
  }

  setMuted(muted: boolean): void {
    if (this.muteBtnEl) {
      this.muteBtnEl.textContent = muted ? '🔇' : '🔊';
      this.muteBtnEl.classList.toggle('is-muted', muted);
    }
  }

  setDanmakuEnabled(enabled: boolean): void {
    if (this.danmakuBtnEl) {
      this.danmakuBtnEl.textContent = enabled ? '💬 开' : '💬 关';
      this.danmakuBtnEl.classList.toggle('is-muted', !enabled);
    }
  }

  pushLog(entry: HudLogEntry): void {
    this.logs.push(entry);
    if (this.logs.length > 3) {
      this.logs = this.logs.slice(this.logs.length - 3);
    }
    this.renderLogs();
  }

  getLogs(): ReadonlyArray<HudLogEntry> {
    return [...this.logs];
  }

  resetLogs(bossName?: string): void {
    this.logs = [
      { level: 'SYS', message: '王不见王：歪斜锁头模块已锁定' },
      { level: 'OK', message: '口香糖与快递纸箱已就绪' },
      {
        level: 'SYS',
        message: bossName ? `切入战局：${bossName}` : '天命咪底层代码已重启',
      },
    ];
    this.toastTimer = 0;
    this.toastEl?.classList.add('hh-hidden');
    this.renderLogs();
  }

  pushStatusEffectLog(target: 'player' | 'boss', effect: StatusEffectInstance): void {
    const mapped = EFFECT_CHIP_MAP[effect.effect];
    if (!mapped) return;
    const who = target === 'player' ? '天命咪' : 'Boss';
    this.pushLog({
      level: effect.effect === 'truck_magnet' ? 'ERR' : 'SYS',
      message: `${who} 触发 ${effect.label ?? mapped.label}`,
    });
  }

  showToast(title: string, subtitle?: string, durationSec = 2.4): void {
    if (!this.toastEl) return;
    this.toastEl.innerHTML = `
      <div class="meme-title-serif hh-toast-title">${escapeHtml(title)}</div>
      ${subtitle ? `<div class="hh-toast-sub">${escapeHtml(subtitle)}</div>` : ''}
    `;
    this.toastEl.classList.remove('hh-hidden');
    this.toastTimer = Math.max(0.6, durationSec);
  }

  update(dt: number, ctx: IGameContext): void {
    if (!this.container || this.container.classList.contains('hh-hidden')) return;

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0 && this.toastEl) {
        this.toastEl.classList.add('hh-hidden');
      }
    }

    const player = ctx.getPlayerState();
    const boss = ctx.getBossState();
    const rollDeg = ctx.cameraController.currentRollDeg;

    // 1. Top-left: 王不见王 live roll & adhesion & truck warning
    if (this.lockTextEl) {
      const sign = rollDeg >= 0 ? '+' : '';
      this.lockTextEl.textContent = `🔒 王不见王 · 歪斜锁定 ${sign}${rollDeg.toFixed(1)}°`;
    }
    if (this.lockNeedleEl) {
      this.lockNeedleEl.style.transform = `rotate(${rollDeg.toFixed(1)}deg)`;
    }

    if (this.adhesionBadgeEl) {
      const showAdhesion = player.adhesionStrength > 0.15;
      this.adhesionBadgeEl.classList.toggle('hh-hidden', !showAdhesion);
      if (showAdhesion && this.adhesionPctEl) {
        this.adhesionPctEl.textContent = `${Math.round(Math.min(1, player.adhesionStrength) * 100)}%`;
      }
    }

    if (this.truckAlertEl) {
      const showTruck = player.truckPullStrength > 0.08;
      this.truckAlertEl.classList.toggle('hh-hidden', !showTruck);
      if (showTruck && this.truckPullFillEl) {
        const pct = Math.min(100, Math.max(8, player.truckPullStrength * 100));
        this.truckPullFillEl.style.width = `${pct.toFixed(1)}%`;
      }
    }

    // 2. Top-center: Boss HUD
    if (this.bossWrapEl) {
      this.bossWrapEl.classList.toggle('hh-hidden', !boss);
    }
    if (boss) {
      if (this.lastBossId !== boss.id) {
        this.lastBossId = boss.id;
        this.bossTrailRatio = boss.maxHp > 0 ? boss.hp / boss.maxHp : 1;
      }
      const hpRatio = boss.maxHp > 0 ? Math.max(0, Math.min(1, boss.hp / boss.maxHp)) : 0;
      this.bossTrailRatio += (hpRatio - this.bossTrailRatio) * Math.min(1, dt * 4.5);

      if (this.bossTitleEl) this.bossTitleEl.textContent = boss.title;
      if (this.bossNameEl) this.bossNameEl.textContent = boss.name;
      if (this.bossPhaseEl) {
        this.bossPhaseEl.textContent = boss.phase === 2 ? '第二阶段 · 暴走' : '第一阶段';
        this.bossPhaseEl.classList.toggle('is-phase2', boss.phase === 2);
      }
      if (this.bossHpFillEl) {
        this.bossHpFillEl.style.width = `${(hpRatio * 100).toFixed(2)}%`;
      }
      if (this.bossHpTrailEl) {
        this.bossHpTrailEl.style.width = `${(this.bossTrailRatio * 100).toFixed(2)}%`;
      }
      if (this.bossHpTextEl) {
        this.bossHpTextEl.textContent = `${Math.ceil(boss.hp)} / ${Math.ceil(boss.maxHp)}`;
      }
      if (this.bossStaggerFillEl) {
        const stagRatio =
          boss.maxStagger > 0 ? Math.max(0, Math.min(1, boss.stagger / boss.maxStagger)) : 0;
        this.bossStaggerFillEl.style.width = `${(stagRatio * 100).toFixed(2)}%`;
      }
      if (this.bossChipsEl) {
        const chips = deriveBossStatusChips(boss);
        this.bossChipsEl.innerHTML = chips
          .map((c) => `<span class="hh-chip hh-chip-${c.tone}">${escapeHtml(c.label)}</span>`)
          .join('');
      }
    }

    // 3. Bottom-left: 天命咪 gauges, gum, buffs & 6-root mini seals
    const playerHpRatio = player.maxHp > 0 ? Math.max(0, Math.min(1, player.hp / player.maxHp)) : 0;
    const staminaRatio =
      player.maxStamina > 0 ? Math.max(0, Math.min(1, player.stamina / player.maxStamina)) : 0;
    const haqiRatio =
      player.maxHaqi > 0 ? Math.max(0, Math.min(1, player.haqi / player.maxHaqi)) : 0;

    if (this.playerHpFillEl) this.playerHpFillEl.style.width = `${(playerHpRatio * 100).toFixed(1)}%`;
    if (this.playerHpTextEl) {
      this.playerHpTextEl.textContent = `${Math.ceil(player.hp)}/${Math.ceil(player.maxHp)}`;
    }
    if (this.playerStaminaFillEl) {
      this.playerStaminaFillEl.style.width = `${(staminaRatio * 100).toFixed(1)}%`;
    }
    if (this.playerHaqiFillEl) {
      this.playerHaqiFillEl.style.width = `${(haqiRatio * 100).toFixed(1)}%`;
      this.playerHaqiFillEl.classList.toggle('is-ready', player.haqi >= 50);
      this.playerHaqiFillEl.classList.toggle('is-full', player.haqi >= player.maxHaqi);
    }
    if (this.playerHaqiTextEl) {
      this.playerHaqiTextEl.textContent = `${Math.floor(player.haqi)}`;
    }
    if (this.gumCountEl) {
      this.gumCountEl.textContent = `×${player.gumCharges}`;
    }

    if (this.playerBuffsEl) {
      const buffs = derivePlayerStatusChips(player);
      this.playerBuffsEl.innerHTML = buffs
        .map((c) => `<span class="hh-chip hh-chip-${c.tone}">${escapeHtml(c.label)}</span>`)
        .join('');
    }

    const roots = ctx.getCollectedRoots();
    const rootsKey = roots.join(',');
    if (this.miniRootsEl && rootsKey !== this.lastRootsKey) {
      this.lastRootsKey = rootsKey;
      const rootSet = new Set<RootId>(roots);
      this.miniRootsEl.innerHTML = ROOT_METADATA.map((r) => {
        const lit = rootSet.has(r.id);
        return `<span class="hh-mini-root${lit ? ' is-lit' : ''}" style="--root-color:${r.color}" title="${r.name}：${r.passiveSummary}">${r.name.slice(0, 1)}</span>`;
      }).join('');
    }

    // 4. Bottom-center: Interactive skill bar live state & cooldowns
    this.updateSkillSlots(player, boss, roots);
  }

  dispose(): void {
    if (this.container?.parentElement) {
      this.container.parentElement.removeChild(this.container);
    }
    this.container = null;
    this.skillButtons.clear();
    this.ctx = null;
  }

  private renderLogs(): void {
    if (!this.logListEl) return;
    this.logListEl.innerHTML = this.logs
      .map(
        (line) =>
          `<div class="hh-log-line hh-log-${line.level.toLowerCase()}"><span class="hh-log-tag">[${line.level}]</span> ${escapeHtml(line.message)}</div>`,
      )
      .join('');
  }

  private updateSkillSlots(player: PlayerState, boss: BossState | null, roots: RootId[]): void {
    // Gum button
    const gumBtn = this.skillButtons.get('gum');
    if (gumBtn) {
      const meta = gumBtn.querySelector<HTMLElement>('[data-skill-meta="gum"]');
      if (meta) meta.textContent = `×${player.gumCharges}`;
      gumBtn.classList.toggle('is-disabled', player.gumCharges <= 0);
      gumBtn.classList.toggle('is-active', player.action === 'chew_gum');
    }

    // Haqi Q button
    const haqiBtn = this.skillButtons.get('haqi');
    if (haqiBtn) {
      const cdEl = haqiBtn.querySelector<HTMLElement>('[data-skill-cd="haqi"]');
      const meta = haqiBtn.querySelector<HTMLElement>('[data-skill-meta="haqi"]');
      const onCd = player.haqiCooldown > 0.05;
      const enoughHaqi = player.haqi >= 50;
      if (cdEl) cdEl.textContent = onCd ? `${player.haqiCooldown.toFixed(1)}s` : '';
      if (meta) meta.textContent = onCd ? '' : enoughHaqi ? '就绪' : '50哈';
      haqiBtn.classList.toggle('is-ready', !onCd && enoughHaqi);
      haqiBtn.classList.toggle('is-disabled', onCd || !enoughHaqi);
    }

    // Claustro Box R button
    const ultBtn = this.skillButtons.get('ult');
    if (ultBtn) {
      const cdEl = ultBtn.querySelector<HTMLElement>('[data-skill-cd="ult"]');
      const meta = ultBtn.querySelector<HTMLElement>('[data-skill-meta="ult"]');
      const onCd = player.boxCooldown > 0.05;
      if (cdEl) cdEl.textContent = onCd ? `${player.boxCooldown.toFixed(1)}s` : '';
      if (meta) meta.textContent = player.isInBox ? '无敌!' : onCd ? '' : '就绪';
      ultBtn.classList.toggle('is-active', player.isInBox);
      ultBtn.classList.toggle('is-disabled', onCd && !player.isInBox);
    }

    // Finisher F button (unlocked with mind_truck OR final boss phase 2 at 100 haqi)
    const finBtn = this.skillButtons.get('finisher');
    if (finBtn) {
      const hasMindTruck = roots.includes('mind_truck');
      const finalShowdown = boss?.id === 'maodie_truck' && boss.phase === 2;
      const unlocked = hasMindTruck || finalShowdown;
      const ready = unlocked && player.haqi >= player.maxHaqi;
      const meta = finBtn.querySelector<HTMLElement>('[data-skill-meta="finisher"]');
      if (meta) meta.textContent = ready ? '满气!' : unlocked ? '100哈' : '六根解锁';
      finBtn.classList.toggle('is-ready', ready);
      finBtn.classList.toggle('is-disabled', !ready);
    }
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

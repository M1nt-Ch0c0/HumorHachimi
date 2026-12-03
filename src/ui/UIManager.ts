import type {
  BossConfig,
  BossId,
  GamePhase,
  IAudioEngine,
  IGameContext,
  IUIManager,
  RootId,
} from '@/types/game';
import { DanmakuSystem } from '@/ui/DanmakuSystem';
import { HudView, formatCombatEventLog } from '@/ui/HudView';
import { HubView, resolveBossCatalog } from '@/ui/HubView';
import {
  BOSS_ORDER,
  CHAPTER_NUMERALS,
  FALLBACK_BOSS_CATALOG,
  MemeEncyclopediaModal,
  ROOT_METADATA,
  getRootConfig,
} from '@/ui/MemeEncyclopedia';
import { OpeningCutscene } from '@/ui/OpeningCutscene';

export interface UIManagerOptions {
  audio?: IAudioEngine;
}

const DEFEAT_ROAST_TIPS: Record<BossId, string[]> = {
  happy_cat: [
    '提示：Happy 巨化咪起跳前摇摆时，用 K「老吴撼地掌」一巴掌给它放气缩回原形！',
    '提示：别让它越跳越大！实在躲不开冲击波，按 R 扣快递纸箱触发幽闭牛逼症！',
  ],
  fresh_bro: [
    '提示：新鲜哥只吃刚倒的鲜粮！把过期陈粮拍向它，能触发 3 秒听泉嫌弃大破防！',
    '提示：面对埋屎猫砂风暴，按 Space「液体滑步」可无伤丝滑穿过！',
  ],
  lao_wu: [
    '提示：老吴钻进纸箱/亭棚会触发「幽闭牛逼症」无敌！先用 K 老吴撼地掌砸碎它的顶盖！',
    '提示：看见老吴坐下嚼口香糖回血时，立刻按 Q 自动吸附飞扑打断！二阶段可引它撞花洒！',
  ],
  banana_silver: [
    '提示：诱导空中偷袭的邪恶银渐层踩中香蕉猫甩出的「委屈香蕉皮」，能让他们双双滑倒破防！',
    '提示：泪海减速期间多用 Space 液体滑步脱离，血量见底赶紧按 E 嚼口香糖！',
  ],
  oiia_cat: [
    '提示：OIIA 猫听声辨位！在霓虹低音炮音响柱前按 Q 哈气再横滑闪开，引它一头撞晕停转！',
    '提示：旋转态硬拼会掉血飞快，留好 R 幽闭纸箱弹反它的超频冲锋！',
  ],
  maodie_truck: [
    '提示：大运重卡开启黑洞格栅吸力时，立刻垂直于车头方向连续按 Space 液体滑步或躲在博古架后！',
    '提示：在百吨王冲锋车辙上用液体滑步放下香蕉皮（舌尝蕉根器），能让百吨王当场漂移打滑！',
  ],
};

const TRUCK_ROAST_TIPS = [
  '「我以为是减速带！跟我的全险半挂说去吧！」—— 触发大卡车自动吸附时，请疯狂横向液体滑步或躲掩体！',
  '「代码师欠建模师三个响头」—— 被百吨王吸住千万别发呆，贴脸瞬间也可按 R 幽闭纸箱极限弹反！',
];

export function getNextBossId(currentId: BossId): BossId | null {
  const idx = BOSS_ORDER.indexOf(currentId);
  if (idx < 0 || idx + 1 >= BOSS_ORDER.length) return null;
  return BOSS_ORDER[idx + 1];
}

export function getDefeatStampText(killedByTruck: boolean): string {
  return killedByTruck ? '我以为是减速带' : '道心破碎';
}

export class UIManager implements IUIManager {
  private ctx: IGameContext | null = null;
  private audioRef: IAudioEngine | null = null;

  private readonly danmaku = new DanmakuSystem();
  private cutscene: OpeningCutscene | null = null;
  private hubView: HubView | null = null;
  private hudView: HudView | null = null;
  private encyclopedia: MemeEncyclopediaModal | null = null;

  private titleEl: HTMLElement | null = null;
  private bossIntroEl: HTMLElement | null = null;
  private victoryEl: HTMLElement | null = null;
  private defeatEl: HTMLElement | null = null;
  private endingEl: HTMLElement | null = null;
  private pauseEl: HTMLElement | null = null;

  private readonly unsubscribers: Array<() => void> = [];

  private currentPhase: GamePhase = 'title';
  private activeBossId: BossId = 'happy_cat';
  private lastUnlockedRootId: RootId | null = null;
  private lastDefeatByTruck = false;
  private recentTruckHitTimestamp = 0;
  private muted = false;
  private paused = false;

  constructor(options: UIManagerOptions = {}) {
    this.audioRef = options.audio ?? null;
  }

  init(root: HTMLElement, danmakuLayer: HTMLElement, ctx: IGameContext): void {
    this.dispose();
    this.ctx = ctx;

    // Pick up audio engine if exposed on ctx
    const maybeAudio = (ctx as unknown as { audio?: IAudioEngine }).audio;
    if (!this.audioRef && maybeAudio) {
      this.audioRef = maybeAudio;
    }
    this.muted = this.audioRef?.isMuted() ?? false;

    this.danmaku.init(danmakuLayer, ctx.events);

    this.encyclopedia = new MemeEncyclopediaModal();
    this.encyclopedia.mount(root);

    this.cutscene = new OpeningCutscene({
      events: ctx.events,
      onComplete: () => {
        this.ctx?.setPhase('hub');
      },
    });
    this.cutscene.mount(root);

    this.hubView = new HubView({
      onSelectBoss: (bossId) => {
        this.playUiClick();
        this.ctx?.setPhase('boss_intro', bossId);
      },
      onReplayIntro: () => {
        this.playUiClick();
        this.ctx?.setPhase('intro');
      },
      onOpenEncyclopedia: () => {
        this.playUiClick();
        this.encyclopedia?.open();
      },
      onToggleMute: () => {
        this.toggleMute();
      },
      onReturnTitle: () => {
        this.playUiClick();
        this.ctx?.setPhase('title');
      },
    });
    this.hubView.mount(root);

    this.hudView = new HudView({
      onToggleMute: () => this.toggleMute(),
      onToggleDanmaku: () => this.toggleDanmaku(),
      onOpenEncyclopedia: () => {
        this.playUiClick();
        this.encyclopedia?.open();
      },
      onTogglePause: () => {
        this.playUiClick();
        this.setPaused(!this.paused);
      },
    });
    this.hudView.mount(root, ctx);

    this.mountTitleOverlay(root);
    this.mountBossIntroOverlay(root);
    this.mountVictoryOverlay(root);
    this.mountDefeatOverlay(root);
    this.mountEndingOverlay(root);
    this.mountPauseModal(root);

    this.wireEvents(ctx);
    this.applyPhase(ctx.getPhase(), this.activeBossId);
  }

  update(dt: number): void {
    if (!this.ctx) return;

    if (this.currentPhase === 'intro') {
      this.cutscene?.update(dt);
    } else if (this.currentPhase === 'combat') {
      this.hudView?.update(dt, this.ctx);
    }
  }

  dispose(): void {
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers.length = 0;

    this.danmaku.dispose();
    this.cutscene?.dispose();
    this.hubView?.dispose();
    this.hudView?.dispose();
    this.encyclopedia?.dispose();

    for (const el of [
      this.titleEl,
      this.bossIntroEl,
      this.victoryEl,
      this.defeatEl,
      this.endingEl,
      this.pauseEl,
    ]) {
      el?.parentElement?.removeChild(el);
    }

    this.cutscene = null;
    this.hubView = null;
    this.hudView = null;
    this.encyclopedia = null;
    this.titleEl = null;
    this.bossIntroEl = null;
    this.victoryEl = null;
    this.defeatEl = null;
    this.endingEl = null;
    this.pauseEl = null;
    this.ctx = null;
    this.paused = false;
  }

  // --- Inspection & Control APIs (helpful for integration & unit tests) ---

  getCurrentPhase(): GamePhase {
    return this.currentPhase;
  }

  isPaused(): boolean {
    return this.paused;
  }

  isMuted(): boolean {
    return this.muted;
  }

  isLastDefeatByTruck(): boolean {
    return this.lastDefeatByTruck;
  }

  getDanmakuSystem(): DanmakuSystem {
    return this.danmaku;
  }

  getCutscene(): OpeningCutscene | null {
    return this.cutscene;
  }

  getHudView(): HudView | null {
    return this.hudView;
  }

  getEncyclopedia(): MemeEncyclopediaModal | null {
    return this.encyclopedia;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.audioRef?.setMuted(this.muted);
    if (this.muted) {
      this.ctx?.events.emit('audio:stop', { allBgm: true });
    } else {
      this.playPhaseBgm(this.currentPhase);
    }
    this.syncMuteButtons();
    return this.muted;
  }

  toggleDanmaku(): boolean {
    const enabled = this.danmaku.toggle();
    this.hudView?.setDanmakuEnabled(enabled);
    const pauseDmBtn = this.pauseEl?.querySelector<HTMLButtonElement>('[data-action="toggle-danmaku"]');
    if (pauseDmBtn) {
      pauseDmBtn.textContent = enabled ? '💬 弹幕：开启' : '💬 弹幕：关闭';
    }
    return enabled;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.pauseEl?.classList.toggle('hh-hidden', !paused);
    this.ctx?.events.emit('ui:pause', { paused });
  }

  // --- Private Event Wiring & Phase Transitions ---

  private wireEvents(ctx: IGameContext): void {
    this.unsubscribers.push(
      ctx.events.on('phase:change', ({ to, bossId }) => {
        this.applyPhase(to, bossId);
      }),
      ctx.events.on('ui:pause', ({ paused }) => {
        this.paused = paused;
        this.pauseEl?.classList.toggle('hh-hidden', !paused);
      }),
      ctx.events.on('ui:toast', ({ title, subtitle, duration }) => {
        this.hudView?.showToast(title, subtitle, duration);
      }),
      ctx.events.on('root:collected', ({ rootId }) => {
        this.lastUnlockedRootId = rootId;
      }),
      ctx.events.on('status:applied', ({ target, effect }) => {
        this.hudView?.pushStatusEffectLog(target, effect);
      }),
      ctx.events.on('combat:damage', (packet) => {
        if (packet.target === 'player') {
          if (packet.source === 'truck') {
            this.recentTruckHitTimestamp = Date.now();
            this.lastDefeatByTruck = true;
          } else {
            // Only clear if not hit by truck in the last 1.5s
            if (Date.now() - this.recentTruckHitTimestamp > 1500) {
              this.lastDefeatByTruck = false;
            }
          }
        }
      }),
      ctx.events.on('combat:event', (ev) => {
        const entry = formatCombatEventLog(ev);
        if (entry) {
          this.hudView?.pushLog(entry);
        }
        if (ev.kind === 'truck_hit') {
          this.recentTruckHitTimestamp = Date.now();
          this.lastDefeatByTruck = true;
        }
        if (ev.kind === 'boss_phase_change' && ev.label) {
          this.hudView?.showToast('二阶段 · 底层代码暴走', ev.label, 2.5);
        }
      }),
    );
  }

  private applyPhase(next: GamePhase, bossId?: BossId): void {
    const prevPhase = this.currentPhase;
    const bossChanged = Boolean(bossId && bossId !== this.activeBossId);
    this.currentPhase = next;
    if (bossId) {
      this.activeBossId = bossId;
    }
    this.paused = false;
    this.pauseEl?.classList.add('hh-hidden');

    // Clear stale flying danmaku on phase boundaries or boss switches
    if (
      bossChanged ||
      next === 'title' ||
      next === 'intro' ||
      next === 'hub' ||
      next === 'boss_intro' ||
      next === 'ending'
    ) {
      this.danmaku.clear();
    }

    // Hide all major layers first
    this.titleEl?.classList.add('hh-hidden');
    this.bossIntroEl?.classList.add('hh-hidden');
    this.victoryEl?.classList.add('hh-hidden');
    this.defeatEl?.classList.add('hh-hidden');
    this.endingEl?.classList.add('hh-hidden');
    this.hubView?.hide();
    this.hudView?.hide();
    if (next !== 'intro') {
      this.cutscene?.stop();
    }

    switch (next) {
      case 'title':
        this.titleEl?.classList.remove('hh-hidden');
        this.syncMuteButtons();
        this.playPhaseBgm('title');
        break;

      case 'intro':
        this.cutscene?.start();
        break;

      case 'hub':
        if (this.ctx) {
          this.hubView?.show(this.ctx, this.muted);
        }
        this.playPhaseBgm('hub');
        break;

      case 'boss_intro': {
        this.lastDefeatByTruck = false;
        this.lastUnlockedRootId = null;
        const bossCfg = this.findBossConfig(this.activeBossId);
        this.hudView?.resetLogs(bossCfg.name);
        this.renderBossIntroContent(this.activeBossId);
        this.bossIntroEl?.classList.remove('hh-hidden');
        this.ctx?.events.emit('audio:play', { type: 'boss_intro_gong', volume: 0.9 });
        if (bossCfg.danmakuPool.length > 0) {
          this.ctx?.events.emit('danmaku:push', {
            text: bossCfg.danmakuPool[0],
            color: '#ffe08a',
            size: 'lg',
            emphasis: true,
          });
        }
        break;
      }

      case 'combat': {
        const bossCfg = this.findBossConfig(this.activeBossId);
        if (prevPhase !== 'boss_intro' || bossChanged) {
          this.hudView?.resetLogs(bossCfg.name);
        }
        this.hudView?.show();
        this.hudView?.setMuted(this.muted);
        this.hudView?.setDanmakuEnabled(this.danmaku.isEnabled());
        this.playPhaseBgm('combat');
        break;
      }

      case 'victory':
        this.renderVictoryContent(this.activeBossId);
        this.victoryEl?.classList.remove('hh-hidden');
        this.ctx?.events.emit('audio:play', { type: 'victory_gong', volume: 0.95 });
        break;

      case 'defeat':
        this.renderDefeatContent(this.activeBossId, this.lastDefeatByTruck);
        this.defeatEl?.classList.remove('hh-hidden');
        this.ctx?.events.emit('audio:play', { type: 'defeat_bell', volume: 0.9 });
        break;

      case 'ending':
        this.renderEndingContent();
        this.endingEl?.classList.remove('hh-hidden');
        this.ctx?.events.emit('audio:play', { type: 'victory_gong', volume: 0.95 });
        this.ctx?.events.emit('audio:play', { type: 'mambo', volume: 0.85 });
        break;
    }
  }

  private playPhaseBgm(phase: GamePhase): void {
    if (this.muted || !this.ctx) return;
    if (phase === 'title') {
      this.ctx.events.emit('audio:play', { type: 'bgm_title', loop: true });
    } else if (phase === 'hub') {
      this.ctx.events.emit('audio:play', { type: 'bgm_hub', loop: true });
    } else if (phase === 'combat') {
      const bgm = this.activeBossId === 'maodie_truck' ? 'bgm_boss_final' : 'bgm_combat';
      this.ctx.events.emit('audio:play', { type: bgm, loop: true });
    }
  }

  private playUiClick(): void {
    if (!this.muted) {
      this.ctx?.events.emit('audio:play', { type: 'ui_click', volume: 0.65 });
    }
  }

  private findBossConfig(bossId: BossId): BossConfig {
    if (this.ctx) {
      const list = resolveBossCatalog(this.ctx);
      const found = list.find((b) => b.id === bossId);
      if (found) return found;
    }
    return FALLBACK_BOSS_CATALOG.find((b) => b.id === bossId) ?? FALLBACK_BOSS_CATALOG[0];
  }

  private syncMuteButtons(): void {
    const titleMute = this.titleEl?.querySelector<HTMLButtonElement>('[data-action="mute"]');
    if (titleMute) {
      titleMute.textContent = this.muted ? '🔇 音效：关' : '🔊 音效：开';
    }
    const pauseMute = this.pauseEl?.querySelector<HTMLButtonElement>('[data-action="toggle-mute"]');
    if (pauseMute) {
      pauseMute.textContent = this.muted ? '🔇 音效：关闭' : '🔊 音效：开启';
    }
    this.hubView?.setMuted(this.muted);
    this.hudView?.setMuted(this.muted);
  }

  // --- Overlay Mount Builders ---

  private mountTitleOverlay(parent: HTMLElement): void {
    const el = document.createElement('section');
    el.className = 'hh-screen hh-title-screen hh-hidden';
    el.dataset.interactive = 'true';
    el.setAttribute('aria-label', '哈神话·老悟 主标题界面');

    el.innerHTML = `
      <div class="hh-title-mist"></div>
      <div class="hh-title-center">
        <div class="hh-title-eyebrow">3D 抽象动作 Boss-Rush · 幽默哈基米屎山宇宙</div>
        <div class="hh-title-lockup">
          <h1 class="meme-title-serif hh-main-logo">哈神话·老悟</h1>
          <div class="hh-title-chop" aria-hidden="true">天<br/>命<br/>咪</div>
        </div>
        <p class="hh-title-subtitle">直面百吨大运 · 重走哈气西行</p>
        <p class="hh-title-tagline">圆头耄耋大战大卡车不幸飞升，六根散落六界——天命咪，该你上博古架了！</p>

        <div class="hh-title-menu">
          <button type="button" class="hh-btn hh-btn-primary hh-btn-lg" data-action="start-story" data-interactive="true">
            ▶ 踏上寻根路（播开场设定）
          </button>
          <button type="button" class="hh-btn hh-btn-secondary hh-btn-lg" data-action="enter-hub" data-interactive="true">
            🗺 直入圆哈镇（选关大厅）
          </button>
          <div class="hh-title-sub-actions">
            <button type="button" class="hh-btn hh-btn-ghost" data-action="encyclopedia" data-interactive="true">
              📖 哈基米屎山图鉴
            </button>
            <button type="button" class="hh-btn hh-btn-ghost" data-action="mute" data-interactive="true">
              🔊 音效：开
            </button>
          </div>
        </div>

        <div class="hh-title-footer-note">
          <span>🔒 王不见王歪斜锁头</span>
          <span>·</span>
          <span>🧲 猫猫与大卡车自动吸附</span>
          <span>·</span>
          <span>📦 幽闭牛逼症纸箱无敌</span>
          <span>·</span>
          <span>🍬 淡定嚼口香糖回血</span>
        </div>
      </div>
    `;

    el.querySelector('[data-action="start-story"]')?.addEventListener('click', () => {
      this.playUiClick();
      this.ctx?.setPhase('intro');
    });
    el.querySelector('[data-action="enter-hub"]')?.addEventListener('click', () => {
      this.playUiClick();
      this.ctx?.setPhase('hub');
    });
    el.querySelector('[data-action="encyclopedia"]')?.addEventListener('click', () => {
      this.playUiClick();
      this.encyclopedia?.open();
    });
    el.querySelector('[data-action="mute"]')?.addEventListener('click', () => {
      this.toggleMute();
    });

    parent.appendChild(el);
    this.titleEl = el;
  }

  private mountBossIntroOverlay(parent: HTMLElement): void {
    const el = document.createElement('section');
    el.className = 'hh-boss-intro hh-hidden';
    el.setAttribute('aria-label', 'Boss 登场定场诗');

    el.innerHTML = `
      <div class="hh-letterbox hh-letterbox-top">
        <span class="hh-letterbox-brand">《哈神话·老悟》</span>
      </div>
      <div class="hh-boss-intro-body">
        <div class="hh-boss-intro-vertical" data-role="chapter">第一回</div>
        <div class="hh-boss-intro-main">
          <div class="hh-boss-intro-arena" data-role="arena"></div>
          <h2 class="meme-title-serif hh-boss-intro-name" data-role="name"></h2>
          <div class="hh-boss-intro-sub" data-role="subtitle"></div>
          <blockquote class="hh-boss-intro-quote" data-role="quote"></blockquote>
        </div>
      </div>
      <div class="hh-letterbox hh-letterbox-bottom">
        <span class="hh-intro-hint">按 Enter / Space 立即开战</span>
      </div>
    `;

    parent.appendChild(el);
    this.bossIntroEl = el;
  }

  private renderBossIntroContent(bossId: BossId): void {
    if (!this.bossIntroEl) return;
    const boss = this.findBossConfig(bossId);
    const chapterEl = this.bossIntroEl.querySelector<HTMLElement>('[data-role="chapter"]');
    const arenaEl = this.bossIntroEl.querySelector<HTMLElement>('[data-role="arena"]');
    const nameEl = this.bossIntroEl.querySelector<HTMLElement>('[data-role="name"]');
    const subEl = this.bossIntroEl.querySelector<HTMLElement>('[data-role="subtitle"]');
    const quoteEl = this.bossIntroEl.querySelector<HTMLElement>('[data-role="quote"]');

    if (chapterEl) chapterEl.textContent = CHAPTER_NUMERALS[boss.id] ?? boss.title;
    if (arenaEl) arenaEl.textContent = `${boss.title} · ${boss.arena.name}`;
    if (nameEl) nameEl.textContent = boss.name;
    if (subEl) subEl.textContent = `「${boss.subtitle}」`;
    if (quoteEl) quoteEl.textContent = boss.introLines[0] ?? '按理来说，你这个级别的基米还无权哈我！';
  }

  private mountVictoryOverlay(parent: HTMLElement): void {
    const el = document.createElement('section');
    el.className = 'hh-screen hh-result-screen hh-hidden';
    el.dataset.interactive = 'true';
    el.setAttribute('aria-label', '降伏胜利结算');

    el.innerHTML = `
      <div class="hh-result-card ink-frame">
        <div class="hh-stamp hh-stamp-gold">降伏 · 根器入手</div>
        <div class="hh-result-boss" data-role="victory-boss"></div>
        <div class="hh-root-spotlight" data-role="victory-root"></div>
        <div class="hh-result-actions">
          <button type="button" class="hh-btn hh-btn-primary" data-action="next-boss" data-interactive="true">⚔️ 挑战下一回</button>
          <button type="button" class="hh-btn hh-btn-secondary" data-action="return-hub" data-interactive="true">🗺 返回圆哈镇</button>
          <button type="button" class="hh-btn hh-btn-ghost" data-action="retry-boss" data-interactive="true">🔁 再打一次</button>
        </div>
      </div>
    `;

    el.querySelector('[data-action="next-boss"]')?.addEventListener('click', () => {
      this.playUiClick();
      const next = getNextBossId(this.activeBossId);
      if (next) {
        this.ctx?.setPhase('boss_intro', next);
      } else {
        this.ctx?.setPhase('hub');
      }
    });
    el.querySelector('[data-action="return-hub"]')?.addEventListener('click', () => {
      this.playUiClick();
      this.ctx?.setPhase('hub');
    });
    el.querySelector('[data-action="retry-boss"]')?.addEventListener('click', () => {
      this.playUiClick();
      this.ctx?.setPhase('boss_intro', this.activeBossId);
    });

    parent.appendChild(el);
    this.victoryEl = el;
  }

  private renderVictoryContent(bossId: BossId): void {
    if (!this.victoryEl) return;
    const boss = this.findBossConfig(bossId);
    const root = getRootConfig(this.lastUnlockedRootId ?? boss.rootReward);
    const nextBoss = getNextBossId(bossId);
    const nextBtn = this.victoryEl.querySelector<HTMLButtonElement>('[data-action="next-boss"]');
    const bossLabel = this.victoryEl.querySelector<HTMLElement>('[data-role="victory-boss"]');
    const rootBox = this.victoryEl.querySelector<HTMLElement>('[data-role="victory-root"]');

    if (bossLabel) {
      bossLabel.textContent = `已降伏 ${boss.name} · 《哈神话·老悟》`;
    }
    if (rootBox) {
      rootBox.innerHTML = `
        <div class="hh-root-spotlight-badge" style="--root-color:${root.color}">${escapeHtml(root.name)}</div>
        <div class="hh-root-spotlight-info">
          <div class="meme-title-serif hh-root-spotlight-title" style="color:${root.color}">${escapeHtml(root.senseTitle)}</div>
          <p class="hh-root-spotlight-desc">${escapeHtml(root.description)}</p>
          <div class="hh-root-spotlight-passive">✦ 永久强化：${escapeHtml(root.passiveSummary)}</div>
        </div>
      `;
    }
    if (nextBtn) {
      if (nextBoss) {
        const nextCfg = this.findBossConfig(nextBoss);
        nextBtn.textContent = `⚔️ 挑战下一回：${CHAPTER_NUMERALS[nextBoss]} ${nextCfg.name.split('·')[0].trim()}`;
        nextBtn.classList.remove('hh-hidden');
      } else {
        nextBtn.classList.add('hh-hidden');
      }
    }
  }

  private mountDefeatOverlay(parent: HTMLElement): void {
    const el = document.createElement('section');
    el.className = 'hh-screen hh-result-screen hh-defeat-screen hh-hidden';
    el.dataset.interactive = 'true';
    el.setAttribute('aria-label', '败北界面');

    el.innerHTML = `
      <div class="hh-result-card ink-frame">
        <div class="hh-stamp hh-stamp-crimson" data-role="defeat-stamp">道心破碎</div>
        <div class="hh-result-boss" data-role="defeat-sub"></div>
        <p class="hh-roast-tip" data-role="defeat-tip"></p>
        <div class="hh-result-actions">
          <button type="button" class="hh-btn hh-btn-primary" data-action="retry-now" data-interactive="true">🔥 立刻再战</button>
          <button type="button" class="hh-btn hh-btn-secondary" data-action="return-hub" data-interactive="true">🗺 返回圆哈镇</button>
        </div>
      </div>
    `;

    el.querySelector('[data-action="retry-now"]')?.addEventListener('click', () => {
      this.playUiClick();
      this.ctx?.events.emit('game:restart_boss', { bossId: this.activeBossId });
    });
    el.querySelector('[data-action="return-hub"]')?.addEventListener('click', () => {
      this.playUiClick();
      this.ctx?.setPhase('hub');
    });

    parent.appendChild(el);
    this.defeatEl = el;
  }

  private renderDefeatContent(bossId: BossId, killedByTruck: boolean): void {
    if (!this.defeatEl) return;
    const boss = this.findBossConfig(bossId);
    const stampEl = this.defeatEl.querySelector<HTMLElement>('[data-role="defeat-stamp"]');
    const subEl = this.defeatEl.querySelector<HTMLElement>('[data-role="defeat-sub"]');
    const tipEl = this.defeatEl.querySelector<HTMLElement>('[data-role="defeat-tip"]');

    if (stampEl) {
      stampEl.textContent = getDefeatStampText(killedByTruck);
    }
    if (subEl) {
      subEl.textContent = killedByTruck
        ? '天命咪触发祖传大卡车自动吸附 · 物理超度'
        : `败于 ${boss.name} 之手 · 哈基米底层代码重启中`;
    }
    if (tipEl) {
      const pool = killedByTruck ? TRUCK_ROAST_TIPS : (DEFEAT_ROAST_TIPS[bossId] ?? TRUCK_ROAST_TIPS);
      tipEl.textContent = pool[Math.floor(Date.now() / 1000) % pool.length];
    }
  }

  private mountEndingOverlay(parent: HTMLElement): void {
    const el = document.createElement('section');
    el.className = 'hh-screen hh-ending-screen hh-hidden';
    el.dataset.interactive = 'true';
    el.setAttribute('aria-label', '六根圆满真结局');

    el.innerHTML = `
      <div class="hh-ending-card ink-frame">
        <div class="hh-eyebrow">《哈神话·老悟》 · 真结局达成</div>
        <div class="hh-stamp hh-stamp-gold">六根圆满 · 斗战胜咪</div>
        <h2 class="meme-title-serif hh-ending-title">大运震飞天际，耄耋六根归位！</h2>
        <p class="hh-ending-lore">
          天命咪携圆头耄耋残影并肩跃起，一记遮天蔽日的「南北绿豆曼波大哈气」将百吨王大运重卡震飞九霄化作流星！
          至此，眼看哈、鼻嗅鲜、耳听吴、舌尝蕉、身本旋、意吸运六根齐聚，哈基米自动吸附大卡车的千年魔咒彻底瓦解——
          白手套院中博古架金光常明，圆哈镇哈气永不落幕！
        </p>
        <div class="hh-ending-roots" data-role="ending-roots"></div>
        <div class="hh-result-actions">
          <button type="button" class="hh-btn hh-btn-primary" data-action="ending-hub" data-interactive="true">🗺 返回圆哈镇（自由重战）</button>
          <button type="button" class="hh-btn hh-btn-secondary" data-action="ending-intro" data-interactive="true">🎬 重看开场设定</button>
          <button type="button" class="hh-btn hh-btn-ghost" data-action="ending-encyclopedia" data-interactive="true">📖 哈基米图鉴</button>
          <button type="button" class="hh-btn hh-btn-ghost" data-action="ending-title" data-interactive="true">🏠 返回标题</button>
        </div>
      </div>
    `;

    el.querySelector('[data-action="ending-hub"]')?.addEventListener('click', () => {
      this.playUiClick();
      this.ctx?.setPhase('hub');
    });
    el.querySelector('[data-action="ending-intro"]')?.addEventListener('click', () => {
      this.playUiClick();
      this.ctx?.setPhase('intro');
    });
    el.querySelector('[data-action="ending-encyclopedia"]')?.addEventListener('click', () => {
      this.playUiClick();
      this.encyclopedia?.open();
    });
    el.querySelector('[data-action="ending-title"]')?.addEventListener('click', () => {
      this.playUiClick();
      this.ctx?.setPhase('title');
    });

    parent.appendChild(el);
    this.endingEl = el;
  }

  private renderEndingContent(): void {
    const grid = this.endingEl?.querySelector<HTMLElement>('[data-role="ending-roots"]');
    if (!grid) return;
    grid.innerHTML = ROOT_METADATA.map(
      (root) => `
        <div class="hh-ending-root-pill" style="--root-color:${root.color}">
          <span class="hh-ending-root-glyph">${root.name.slice(0, 1)}</span>
          <div>
            <div class="hh-ending-root-name">${root.name}</div>
            <div class="hh-ending-root-sub">${root.senseTitle.split('·')[1]?.trim() ?? ''}</div>
          </div>
        </div>
      `,
    ).join('');
  }

  private mountPauseModal(parent: HTMLElement): void {
    const el = document.createElement('div');
    el.className = 'hh-modal-backdrop hh-hidden';
    el.dataset.interactive = 'true';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', '游戏暂停');

    el.innerHTML = `
      <div class="hh-modal-panel hh-pause-panel ink-frame" data-interactive="true">
        <div class="hh-eyebrow">《哈神话·老悟》</div>
        <h2 class="meme-title-serif hh-modal-title">⏸ 屎山代码暂停中</h2>
        <div class="hh-pause-controls-box">
          <div><kbd>WASD</kbd> 绕圈对峙 · <kbd>J/左键</kbd> 空气猫拳 · <kbd>K/右键</kbd> 老吴撼地掌</div>
          <div><kbd>Space</kbd> 液体滑步 · <kbd>E</kbd> 嚼口香糖 · <kbd>Q</kbd> 哈气波/飞扑 · <kbd>R</kbd> 幽闭纸箱 · <kbd>F</kbd> 曼波奥义</div>
        </div>
        <div class="hh-pause-actions">
          <button type="button" class="hh-btn hh-btn-primary" data-action="resume" data-interactive="true">▶ 继续降妖</button>
          <button type="button" class="hh-btn hh-btn-secondary" data-action="encyclopedia" data-interactive="true">📖 哈基米屎山图鉴</button>
          <div class="hh-pause-toggles">
            <button type="button" class="hh-btn hh-btn-ghost hh-btn-sm" data-action="toggle-mute" data-interactive="true">🔊 音效：开启</button>
            <button type="button" class="hh-btn hh-btn-ghost hh-btn-sm" data-action="toggle-danmaku" data-interactive="true">💬 弹幕：开启</button>
          </div>
          <button type="button" class="hh-btn hh-btn-ghost" data-action="return-hub" data-interactive="true">🗺 返回圆哈镇</button>
        </div>
      </div>
    `;

    el.querySelector('[data-action="resume"]')?.addEventListener('click', () => {
      this.playUiClick();
      this.setPaused(false);
    });
    el.querySelector('[data-action="encyclopedia"]')?.addEventListener('click', () => {
      this.playUiClick();
      this.encyclopedia?.open();
    });
    el.querySelector('[data-action="toggle-mute"]')?.addEventListener('click', () => {
      this.toggleMute();
    });
    el.querySelector('[data-action="toggle-danmaku"]')?.addEventListener('click', () => {
      this.toggleDanmaku();
    });
    el.querySelector('[data-action="return-hub"]')?.addEventListener('click', () => {
      this.playUiClick();
      this.setPaused(false);
      this.ctx?.setPhase('hub');
    });

    parent.appendChild(el);
    this.pauseEl = el;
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

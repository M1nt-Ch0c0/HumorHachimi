import type { BossConfig, BossId, IBossRegistry, IGameContext, RootId } from '@/types/game';
import {
  BOSS_ORDER,
  CHAPTER_NUMERALS,
  FALLBACK_BOSS_CATALOG,
  ROOT_METADATA,
  getRootConfig,
} from '@/ui/MemeEncyclopedia';

interface ContextWithOptionalRegistry extends IGameContext {
  getBossRegistry?: () => IBossRegistry;
}

export interface HubViewCallbacks {
  onSelectBoss: (bossId: BossId) => void;
  onReplayIntro: () => void;
  onOpenEncyclopedia: () => void;
  onToggleMute: () => void;
  onReturnTitle: () => void;
}

export function resolveBossCatalog(ctx: IGameContext): BossConfig[] {
  const maybe = ctx as ContextWithOptionalRegistry;
  const fromRegistry = maybe.getBossRegistry?.()?.listConfigs?.();
  if (fromRegistry && fromRegistry.length >= 6) {
    // Keep canonical order 第一回..第六回 while preserving any richer config from registry
    const byId = new Map<BossId, BossConfig>();
    for (const cfg of fromRegistry) {
      byId.set(cfg.id, cfg);
    }
    return BOSS_ORDER.map(
      (id) => byId.get(id) ?? FALLBACK_BOSS_CATALOG.find((c) => c.id === id)!,
    );
  }
  return [...FALLBACK_BOSS_CATALOG];
}

export class HubView {
  private container: HTMLElement | null = null;
  private gridEl: HTMLDivElement | null = null;
  private rootsEl: HTMLDivElement | null = null;
  private rootProgressEl: HTMLElement | null = null;
  private muteBtnEl: HTMLButtonElement | null = null;

  private readonly callbacks: HubViewCallbacks;

  constructor(callbacks: HubViewCallbacks) {
    this.callbacks = callbacks;
  }

  mount(parent: HTMLElement): void {
    if (this.container) return;

    const wrap = document.createElement('section');
    wrap.className = 'hh-hub hh-hidden';
    wrap.dataset.interactive = 'true';
    wrap.setAttribute('aria-label', '圆哈镇选关大厅');

    wrap.innerHTML = `
      <div class="hh-hub-shell">
        <header class="hh-hub-header ink-frame">
          <div class="hh-hub-brand">
            <div class="hh-brand-chop">老悟</div>
            <div>
              <div class="hh-eyebrow">《哈神话·老悟》 · 六界寻根大厅</div>
              <h1 class="meme-title-serif hh-hub-title">圆哈镇 · 六界寻根图</h1>
            </div>
          </div>
          <div class="hh-hub-toolbar">
            <button type="button" class="hh-btn hh-btn-ghost hh-btn-sm" data-action="intro" data-interactive="true">🎬 重看开场</button>
            <button type="button" class="hh-btn hh-btn-ghost hh-btn-sm" data-action="encyclopedia" data-interactive="true">📖 哈基米图鉴</button>
            <button type="button" class="hh-btn hh-btn-ghost hh-btn-sm" data-action="mute" data-interactive="true">🔊 音效开</button>
            <button type="button" class="hh-btn hh-btn-ghost hh-btn-sm" data-action="title" data-interactive="true">🏠 标题</button>
          </div>
        </header>

        <section class="hh-roots-bar ink-frame" aria-label="六根收集盘">
          <div class="hh-roots-bar-head">
            <span class="meme-title-serif hh-roots-heading">圆头耄耋 · 六根收集盘</span>
            <span class="hh-pill-count" data-role="root-progress">0 / 6 根器归位</span>
          </div>
          <div class="hh-roots-slots" data-role="roots-slots"></div>
        </section>

        <div class="hh-boss-grid" data-role="boss-grid"></div>

        <footer class="hh-hub-controls ink-frame">
          <span class="hh-ctrl-chip"><kbd>WASD</kbd> 王不见王绕圈</span>
          <span class="hh-ctrl-chip"><kbd>J / 左键</kbd> 空气猫拳</span>
          <span class="hh-ctrl-chip"><kbd>K / 右键</kbd> 老吴撼地掌</span>
          <span class="hh-ctrl-chip"><kbd>Space</kbd> 液体滑步</span>
          <span class="hh-ctrl-chip"><kbd>E</kbd> 嚼口香糖回血</span>
          <span class="hh-ctrl-chip"><kbd>Q</kbd> 哈气波 / 飞扑</span>
          <span class="hh-ctrl-chip"><kbd>R</kbd> 幽闭纸箱弹反</span>
          <span class="hh-ctrl-chip"><kbd>F</kbd> 南北绿豆曼波阵</span>
          <span class="hh-ctrl-chip"><kbd>Esc</kbd> 暂停</span>
        </footer>
      </div>
    `;

    this.gridEl = wrap.querySelector<HTMLDivElement>('[data-role="boss-grid"]');
    this.rootsEl = wrap.querySelector<HTMLDivElement>('[data-role="roots-slots"]');
    this.rootProgressEl = wrap.querySelector<HTMLElement>('[data-role="root-progress"]');
    this.muteBtnEl = wrap.querySelector<HTMLButtonElement>('[data-action="mute"]');

    wrap.querySelector('[data-action="intro"]')?.addEventListener('click', () => {
      this.callbacks.onReplayIntro();
    });
    wrap.querySelector('[data-action="encyclopedia"]')?.addEventListener('click', () => {
      this.callbacks.onOpenEncyclopedia();
    });
    this.muteBtnEl?.addEventListener('click', () => {
      this.callbacks.onToggleMute();
    });
    wrap.querySelector('[data-action="title"]')?.addEventListener('click', () => {
      this.callbacks.onReturnTitle();
    });

    parent.appendChild(wrap);
    this.container = wrap;
  }

  show(ctx: IGameContext, muted: boolean): void {
    this.container?.classList.remove('hh-hidden');
    this.setMuted(muted);
    this.refresh(ctx);
  }

  hide(): void {
    this.container?.classList.add('hh-hidden');
  }

  setMuted(muted: boolean): void {
    if (this.muteBtnEl) {
      this.muteBtnEl.textContent = muted ? '🔇 已静音' : '🔊 音效开';
    }
  }

  refresh(ctx: IGameContext): void {
    const collected = new Set<RootId>(ctx.getCollectedRoots());
    const bosses = resolveBossCatalog(ctx);

    if (this.rootProgressEl) {
      this.rootProgressEl.textContent = `${collected.size} / 6 根器归位`;
    }

    if (this.rootsEl) {
      this.rootsEl.innerHTML = ROOT_METADATA.map((root) => {
        const lit = collected.has(root.id);
        return `
          <div class="hh-root-seal${lit ? ' is-lit' : ''}" style="--root-color:${root.color}" tabindex="0">
            <span class="hh-root-glyph">${root.name.slice(0, 1)}</span>
            <span class="hh-root-name">${root.name}</span>
            <div class="hh-root-tooltip ink-frame">
              <div class="hh-root-tooltip-title" style="color:${root.color}">${root.senseTitle}</div>
              <div class="hh-root-tooltip-state">${lit ? '✦ 已回收激活' : '✧ 尚未回收'}</div>
              <p>${root.passiveSummary}</p>
            </div>
          </div>
        `;
      }).join('');
    }

    if (this.gridEl) {
      this.gridEl.innerHTML = '';
      for (const boss of bosses) {
        const chapter = CHAPTER_NUMERALS[boss.id] ?? boss.title;
        const defeated = collected.has(boss.rootReward);
        const root = getRootConfig(boss.rootReward);
        const accentHex = `#${boss.accentColor.toString(16).padStart(6, '0')}`;

        const card = document.createElement('article');
        card.className = `hh-boss-card ink-frame${defeated ? ' is-defeated' : ''}`;
        card.style.setProperty('--boss-accent', accentHex);
        card.dataset.bossId = boss.id;

        const tagsHtml = boss.memeTags
          .slice(0, 4)
          .map((tag) => `<span class="hh-tag">${escapeHtml(tag)}</span>`)
          .join('');

        card.innerHTML = `
          <div class="hh-boss-card-head">
            <div>
              <div class="hh-boss-chapter">${escapeHtml(chapter)} · ${escapeHtml(boss.arena.name)}</div>
              <h2 class="meme-title-serif hh-boss-name">${escapeHtml(boss.name)}</h2>
              <div class="hh-boss-subtitle">${escapeHtml(boss.subtitle)}</div>
            </div>
            ${defeated ? '<div class="hh-defeated-seal">已降伏</div>' : '<div class="hh-pending-seal">待降伏</div>'}
          </div>
          <p class="hh-boss-lore">${escapeHtml(boss.lore)}</p>
          <div class="hh-boss-tags">${tagsHtml}</div>
          <div class="hh-boss-card-foot">
            <span class="hh-boss-root-reward" style="color:${root.color}">✦ 根器：${escapeHtml(root.name)}</span>
            <button type="button" class="hh-btn hh-btn-primary hh-btn-sm" data-fight="${boss.id}" data-interactive="true">
              ${defeated ? '⚔️ 再战！' : '⚔️ 开打！'}
            </button>
          </div>
        `;

        card.querySelector<HTMLButtonElement>('[data-fight]')?.addEventListener('click', () => {
          this.callbacks.onSelectBoss(boss.id);
        });

        this.gridEl.appendChild(card);
      }
    }
  }

  dispose(): void {
    if (this.container?.parentElement) {
      this.container.parentElement.removeChild(this.container);
    }
    this.container = null;
    this.gridEl = null;
    this.rootsEl = null;
    this.rootProgressEl = null;
    this.muteBtnEl = null;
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

import type { AudioCueType, IEventBus } from '@/types/game';

export interface StorySceneSpec {
  id: string;
  actLabel: string;
  title: string;
  subtitle: string;
  durationSec: number;
  audioCues: Array<{ atSec: number; cue: AudioCueType; volume?: number }>;
  danmaku?: Array<{ atSec: number; text: string; color?: string; emphasis?: boolean }>;
  stampText?: string;
}

export const STORY_SCENES: ReadonlyArray<StorySceneSpec> = [
  {
    id: 'scene_1_bogujia',
    actLabel: '第一幕',
    title: '圆哈圣地 · 博古架传奇',
    subtitle: '昔日圆哈镇，白手套院中，有一橘白战神，名曰『圆头耄耋』。飞机耳一展，一口金色哈气震碎浮尘，院角马犬旺财瑟瑟发抖。',
    durationSec: 4.4,
    audioCues: [
      { atSec: 0.05, cue: 'boss_intro_gong', volume: 0.8 },
      { atSec: 1.15, cue: 'haqi_hiss', volume: 0.9 },
    ],
    danmaku: [
      { atSec: 0.6, text: '史上最强战猫 · 博古架战神！', color: '#ffe08a', emphasis: true },
      { atSec: 1.8, text: '按理来说，你这个级别的基米还无权哈我', color: '#f5ebd6' },
    ],
  },
  {
    id: 'scene_2_highway',
    actLabel: '第二幕',
    title: '宿命降临 · 自动吸附之灾',
    subtitle: '然哈基米一族，代码师欠建模师一个响头——祖传『自动吸附』之诅咒发作，深夜绝命国道上，血红磁力线将爪子死死拖向双束远光灯。',
    durationSec: 4.4,
    audioCues: [
      { atSec: 0.1, cue: 'wang_lock', volume: 0.75 },
      { atSec: 1.0, cue: 'adhesion_snap', volume: 0.85 },
    ],
    danmaku: [
      { atSec: 0.5, text: '⚠️ 检测到百吨王！自动吸附忘关了！', color: '#ff5252', emphasis: true },
      { atSec: 1.9, text: '快横向液体滑步啊祖师爷！', color: '#ffb347' },
    ],
  },
  {
    id: 'scene_3_dayun_impact',
    actLabel: '第三幕',
    title: '百吨王降世 · 减速带之殇',
    subtitle: '百吨王·大运重卡疾驰而至！圆头耄耋拼尽『老吴撼地掌』与『哈气第一公式』，终因大运全险半挂、重量守恒，不幸物理飞升……',
    durationSec: 4.6,
    audioCues: [
      { atSec: 0.12, cue: 'truck_horn', volume: 0.95 },
      { atSec: 1.25, cue: 'truck_impact', volume: 0.95 },
    ],
    danmaku: [
      { atSec: 0.9, text: '我以为是减速带！！', color: '#ff3b30', emphasis: true },
      { atSec: 2.1, text: '跟我的全险半挂说去吧！', color: '#ff8a80' },
    ],
    stampText: '我以为是减速带',
  },
  {
    id: 'scene_4_six_roots',
    actLabel: '第四幕',
    title: '六根散落 · 六界大乱',
    subtitle: '祖师虽已赛博飞升，其一身修为却化作『六根』——眼看哈、鼻嗅鲜、耳听吴、舌尝蕉、身本旋、意吸运，爆散飞向六界猫域！',
    durationSec: 4.5,
    audioCues: [
      { atSec: 0.1, cue: 'root_unlock', volume: 0.85 },
      { atSec: 1.1, cue: 'happy_jump', volume: 0.65 },
      { atSec: 2.1, cue: 'oiia_spin', volume: 0.65 },
    ],
    danmaku: [
      { atSec: 0.7, text: 'Happy! / 老吴! / 新鲜! / 呜呜! / OIIA! / 曼波!', color: '#7ef7ff', emphasis: true },
      { atSec: 2.0, text: '群猫无首，底层代码彻底暴走！', color: '#ffe08a' },
    ],
  },
  {
    id: 'scene_5_destined_meow',
    actLabel: '第五幕',
    title: '天命觉醒 · 屎山重启',
    subtitle: '唯有顶着快递纸箱、淡定咀嚼口香糖的『天命咪』，能重走寻根路，收齐六根，直面百吨王大运！',
    durationSec: 4.2,
    audioCues: [
      { atSec: 0.15, cue: 'box_deploy', volume: 0.85 },
      { atSec: 1.2, cue: 'chew_gum', volume: 0.9 },
      { atSec: 2.4, cue: 'mambo', volume: 0.8 },
    ],
    danmaku: [
      { atSec: 0.8, text: '头顶有盖，老子无敌！', color: '#ffe08a', emphasis: true },
      { atSec: 2.1, text: '清澈愚蠢但战力爆表的天命咪觉醒了！', color: '#4cd9a0' },
    ],
  },
  {
    id: 'scene_6_title_drop',
    actLabel: '第六幕',
    title: '《哈神话·老悟》',
    subtitle: '直面百吨大运 · 重走哈气西行。圆哈镇的大门，已为你敞开。',
    durationSec: 4.0,
    audioCues: [
      { atSec: 0.08, cue: 'boss_intro_gong', volume: 0.95 },
      { atSec: 1.25, cue: 'mambo', volume: 0.85 },
    ],
    danmaku: [
      { atSec: 0.8, text: '《哈神话·老悟》正式开演！', color: '#ffe08a', emphasis: true },
    ],
  },
];

export interface OpeningCutsceneCallbacks {
  onComplete: () => void;
  events?: IEventBus;
}

export class OpeningCutscene {
  private container: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private actLabelEl: HTMLElement | null = null;
  private titleEl: HTMLElement | null = null;
  private subtitleEl: HTMLElement | null = null;
  private progressFillEl: HTMLElement | null = null;
  private dotsEl: HTMLElement | null = null;
  private nextBtnEl: HTMLButtonElement | null = null;

  private readonly callbacks: OpeningCutsceneCallbacks;
  private active = false;
  private finished = false;
  private sceneIndex = 0;
  private sceneElapsed = 0;
  private firedAudioIndices = new Set<number>();
  private firedDanmakuIndices = new Set<number>();
  private keydownHandler: ((e: KeyboardEvent) => void) | null = null;

  constructor(callbacks: OpeningCutsceneCallbacks) {
    this.callbacks = callbacks;
  }

  mount(parent: HTMLElement): void {
    if (this.container) return;

    const wrap = document.createElement('section');
    wrap.className = 'hh-cutscene hh-hidden';
    wrap.dataset.interactive = 'true';
    wrap.setAttribute('aria-label', '开场剧情过场动画');

    wrap.innerHTML = `
      <div class="hh-cutscene-stage">
        <canvas class="hh-cutscene-canvas" width="1280" height="720"></canvas>
        <div class="hh-cutscene-vignette"></div>
        <div class="hh-cutscene-topbar">
          <div class="hh-cutscene-act">
            <span class="hh-seal-chip" data-role="act">第一幕</span>
            <span class="meme-title-serif hh-cutscene-scene-title" data-role="title"></span>
          </div>
          <div class="hh-cutscene-actions">
            <button type="button" class="hh-btn hh-btn-secondary hh-btn-sm" data-action="next" data-interactive="true">下一幕 →</button>
            <button type="button" class="hh-btn hh-btn-ghost hh-btn-sm" data-action="skip" data-interactive="true">跳过剧情 (Space)</button>
          </div>
        </div>
        <div class="hh-cutscene-bottom">
          <div class="hh-cutscene-subtitle-box ink-frame">
            <p class="hh-cutscene-subtitle" data-role="subtitle"></p>
          </div>
          <div class="hh-cutscene-footer">
            <div class="hh-cutscene-dots" data-role="dots"></div>
            <div class="hh-cutscene-progress-track">
              <div class="hh-cutscene-progress-fill" data-role="progress"></div>
            </div>
          </div>
        </div>
      </div>
    `;

    this.canvas = wrap.querySelector<HTMLCanvasElement>('.hh-cutscene-canvas');
    this.actLabelEl = wrap.querySelector<HTMLElement>('[data-role="act"]');
    this.titleEl = wrap.querySelector<HTMLElement>('[data-role="title"]');
    this.subtitleEl = wrap.querySelector<HTMLElement>('[data-role="subtitle"]');
    this.progressFillEl = wrap.querySelector<HTMLElement>('[data-role="progress"]');
    this.dotsEl = wrap.querySelector<HTMLElement>('[data-role="dots"]');
    this.nextBtnEl = wrap.querySelector<HTMLButtonElement>('[data-action="next"]');

    if (this.dotsEl) {
      this.dotsEl.innerHTML = STORY_SCENES.map(
        (scene, idx) =>
          `<button type="button" class="hh-cutscene-dot" data-scene-idx="${idx}" data-interactive="true" title="${scene.actLabel}：${scene.title}"></button>`,
      ).join('');
      this.dotsEl.addEventListener('click', (e) => {
        const target = e.target as HTMLElement | null;
        const idxAttr = target?.dataset?.sceneIdx;
        if (idxAttr !== undefined) {
          this.goToScene(Number(idxAttr));
        }
      });
    }

    this.nextBtnEl?.addEventListener('click', () => {
      this.callbacks.events?.emit('audio:play', { type: 'ui_click' });
      this.nextScene();
    });

    wrap.querySelector('[data-action="skip"]')?.addEventListener('click', () => {
      this.callbacks.events?.emit('audio:play', { type: 'ui_click' });
      this.skip();
    });

    parent.appendChild(wrap);
    this.container = wrap;
  }

  start(): void {
    this.active = true;
    this.finished = false;
    this.sceneIndex = 0;
    this.sceneElapsed = 0;
    this.firedAudioIndices.clear();
    this.firedDanmakuIndices.clear();
    this.container?.classList.remove('hh-hidden');
    this.bindKeyboard();
    this.syncSceneChrome();
    this.processSceneCues();
    this.renderFrame();
  }

  stop(): void {
    this.active = false;
    this.unbindKeyboard();
    this.container?.classList.add('hh-hidden');
  }

  isActive(): boolean {
    return this.active;
  }

  isFinished(): boolean {
    return this.finished;
  }

  getCurrentSceneIndex(): number {
    return this.sceneIndex;
  }

  getCurrentScene(): StorySceneSpec {
    return STORY_SCENES[Math.min(this.sceneIndex, STORY_SCENES.length - 1)];
  }

  /** Normalized progress of current scene [0..1] */
  getSceneProgress(): number {
    const scene = this.getCurrentScene();
    return Math.max(0, Math.min(1, this.sceneElapsed / scene.durationSec));
  }

  /** Normalized overall progress across all 6 scenes [0..1] */
  getTotalProgress(): number {
    return Math.max(
      0,
      Math.min(1, (this.sceneIndex + this.getSceneProgress()) / STORY_SCENES.length),
    );
  }

  /** Typewriter visible portion of the current scene subtitle */
  getVisibleSubtitle(): string {
    const scene = this.getCurrentScene();
    const charsPerSec = Math.max(16, scene.subtitle.length / (scene.durationSec * 0.58));
    const count = Math.min(scene.subtitle.length, Math.max(1, Math.floor(this.sceneElapsed * charsPerSec)));
    return scene.subtitle.slice(0, count);
  }

  goToScene(index: number): void {
    if (!this.active) return;
    if (index < 0 || index >= STORY_SCENES.length) return;
    this.sceneIndex = index;
    this.sceneElapsed = 0;
    this.firedAudioIndices.clear();
    this.firedDanmakuIndices.clear();
    this.syncSceneChrome();
    this.processSceneCues();
    this.renderFrame();
  }

  nextScene(): void {
    if (!this.active) return;
    if (this.sceneIndex + 1 < STORY_SCENES.length) {
      this.goToScene(this.sceneIndex + 1);
    } else {
      this.finish();
    }
  }

  skip(): void {
    if (!this.active) return;
    this.finish();
  }

  update(dt: number): void {
    if (!this.active || this.finished) return;
    const clampedDt = Math.max(0, Math.min(0.25, dt));
    this.sceneElapsed += clampedDt;

    this.processSceneCues();

    if (this.sceneElapsed >= this.getCurrentScene().durationSec) {
      this.nextScene();
      return;
    }

    if (this.subtitleEl) {
      this.subtitleEl.textContent = this.getVisibleSubtitle();
    }
    if (this.progressFillEl) {
      this.progressFillEl.style.width = `${(this.getTotalProgress() * 100).toFixed(2)}%`;
    }
    this.renderFrame();
  }

  dispose(): void {
    this.stop();
    if (this.container?.parentElement) {
      this.container.parentElement.removeChild(this.container);
    }
    this.container = null;
    this.canvas = null;
    this.actLabelEl = null;
    this.titleEl = null;
    this.subtitleEl = null;
    this.progressFillEl = null;
    this.dotsEl = null;
    this.nextBtnEl = null;
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.stop();
    this.callbacks.onComplete();
  }

  private bindKeyboard(): void {
    if (typeof window === 'undefined' || this.keydownHandler) return;
    this.keydownHandler = (e: KeyboardEvent) => {
      if (!this.active) return;
      if (e.code === 'Space' || e.code === 'Escape') {
        e.preventDefault();
        this.skip();
      } else if (e.code === 'Enter' || e.code === 'ArrowRight') {
        e.preventDefault();
        this.nextScene();
      }
    };
    window.addEventListener('keydown', this.keydownHandler);
  }

  private unbindKeyboard(): void {
    if (typeof window === 'undefined' || !this.keydownHandler) return;
    window.removeEventListener('keydown', this.keydownHandler);
    this.keydownHandler = null;
  }

  private syncSceneChrome(): void {
    const scene = this.getCurrentScene();
    if (this.actLabelEl) this.actLabelEl.textContent = scene.actLabel;
    if (this.titleEl) this.titleEl.textContent = scene.title;
    if (this.subtitleEl) this.subtitleEl.textContent = this.getVisibleSubtitle();
    if (this.progressFillEl) {
      this.progressFillEl.style.width = `${(this.getTotalProgress() * 100).toFixed(2)}%`;
    }
    if (this.nextBtnEl) {
      this.nextBtnEl.textContent =
        this.sceneIndex === STORY_SCENES.length - 1 ? '踏入圆哈镇 →' : '下一幕 →';
    }
    if (this.dotsEl) {
      const dots = this.dotsEl.querySelectorAll<HTMLElement>('.hh-cutscene-dot');
      dots.forEach((dot, idx) => {
        dot.classList.toggle('is-active', idx === this.sceneIndex);
        dot.classList.toggle('is-done', idx < this.sceneIndex);
      });
    }
  }

  private processSceneCues(): void {
    const scene = this.getCurrentScene();
    const events = this.callbacks.events;
    if (!events) return;

    scene.audioCues.forEach((entry, idx) => {
      if (!this.firedAudioIndices.has(idx) && this.sceneElapsed >= entry.atSec) {
        this.firedAudioIndices.add(idx);
        events.emit('audio:play', { type: entry.cue, volume: entry.volume });
      }
    });

    scene.danmaku?.forEach((dm, idx) => {
      if (!this.firedDanmakuIndices.has(idx) && this.sceneElapsed >= dm.atSec) {
        this.firedDanmakuIndices.add(idx);
        events.emit('danmaku:push', {
          text: dm.text,
          color: dm.color,
          emphasis: dm.emphasis,
          size: dm.emphasis ? 'lg' : 'md',
        });
      }
    });
  }

  private renderFrame(): void {
    if (!this.canvas) return;
    const ctx = this.canvas.getContext?.('2d');
    if (!ctx) return;

    const w = this.canvas.width;
    const h = this.canvas.height;
    const scene = this.getCurrentScene();
    renderCutsceneArt(ctx, this.sceneIndex, w, h, this.sceneElapsed, scene.durationSec);
  }
}

/**
 * Custom 2D ink-wash stylized illustrator for all 6 opening scenes.
 */
export function renderCutsceneArt(
  ctx: CanvasRenderingContext2D,
  sceneIndex: number,
  w: number,
  h: number,
  t: number,
  duration: number,
): void {
  const p = Math.max(0, Math.min(1, t / Math.max(0.1, duration)));
  ctx.save();
  ctx.clearRect(0, 0, w, h);

  // Base ink gradient
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.42, 40, w * 0.5, h * 0.5, w * 0.72);
  bg.addColorStop(0, '#1e1714');
  bg.addColorStop(0.65, '#0e0b0c');
  bg.addColorStop(1, '#060506');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle ink brush clouds
  drawInkClouds(ctx, w, h, t);

  switch (sceneIndex) {
    case 0:
      drawSceneBogujia(ctx, w, h, t, p);
      break;
    case 1:
      drawSceneHighwayAdhesion(ctx, w, h, t, p);
      break;
    case 2:
      drawSceneTruckImpact(ctx, w, h, t, p);
      break;
    case 3:
      drawSceneSixRootsScatter(ctx, w, h, t, p);
      break;
    case 4:
      drawSceneDestinedBox(ctx, w, h, t, p);
      break;
    default:
      drawSceneTitleDrop(ctx, w, h, t, p);
      break;
  }

  ctx.restore();
}

function drawInkClouds(ctx: CanvasRenderingContext2D, w: number, h: number, t: number): void {
  ctx.save();
  for (let i = 0; i < 4; i++) {
    const cx = ((i * 360 + t * (14 + i * 5)) % (w + 320)) - 160;
    const cy = h * (0.18 + i * 0.2);
    const rad = 160 + i * 35;
    const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, rad);
    grad.addColorStop(0, 'rgba(230, 184, 92, 0.055)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawCatSilhouette(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  options: {
    fill: string;
    stroke?: string;
    airplaneEars?: number;
    arched?: boolean;
    scarf?: boolean;
    eyesColor?: string;
  },
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  const earFlat = options.airplaneEars ?? 0;

  // Tail
  ctx.strokeStyle = options.fill;
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(32, 18);
  ctx.bezierCurveTo(68, 4, 72, -40, 48, -54);
  ctx.stroke();

  // Body
  ctx.fillStyle = options.fill;
  ctx.beginPath();
  if (options.arched) {
    ctx.ellipse(0, 8, 42, 34, -0.1, 0, Math.PI * 2);
  } else {
    ctx.ellipse(0, 14, 38, 28, 0, 0, Math.PI * 2);
  }
  ctx.fill();

  // Round head (圆头耄耋 silhouette!)
  ctx.beginPath();
  ctx.arc(-18, -22, 26, 0, Math.PI * 2);
  ctx.fill();

  // Left & Right Ears (flatten outward as airplaneEars -> 1)
  const leftTipX = -38 - earFlat * 20;
  const leftTipY = -56 + earFlat * 24;
  ctx.beginPath();
  ctx.moveTo(-36, -38);
  ctx.lineTo(leftTipX, leftTipY);
  ctx.lineTo(-20, -44);
  ctx.closePath();
  ctx.fill();

  const rightTipX = 2 + earFlat * 20;
  const rightTipY = -56 + earFlat * 24;
  ctx.beginPath();
  ctx.moveTo(-14, -44);
  ctx.lineTo(rightTipX, rightTipY);
  ctx.lineTo(2, -36);
  ctx.closePath();
  ctx.fill();

  if (options.stroke) {
    ctx.strokeStyle = options.stroke;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  // Fierce eyes
  ctx.fillStyle = options.eyesColor ?? '#ffe08a';
  ctx.beginPath();
  ctx.ellipse(-26, -24, 5, 3, -0.25, 0, Math.PI * 2);
  ctx.ellipse(-10, -24, 5, 3, 0.25, 0, Math.PI * 2);
  ctx.fill();

  // Red Destiny scarf
  if (options.scarf) {
    ctx.fillStyle = '#d93829';
    ctx.fillRect(-38, -2, 38, 10);
    ctx.beginPath();
    ctx.moveTo(-2, 0);
    ctx.lineTo(24, 14);
    ctx.lineTo(14, 24);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

/** Scene 1: 圆头耄耋 atop 博古架 with golden hiss + shivering 马犬旺财 */
function drawSceneBogujia(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  p: number,
): void {
  // Warm gilded moon halo behind 博古架
  const moonGrad = ctx.createRadialGradient(w * 0.44, h * 0.34, 12, w * 0.44, h * 0.34, 230);
  moonGrad.addColorStop(0, 'rgba(247, 216, 139, 0.34)');
  moonGrad.addColorStop(0.55, 'rgba(230, 184, 92, 0.12)');
  moonGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = moonGrad;
  ctx.beginPath();
  ctx.arc(w * 0.44, h * 0.34, 230, 0, Math.PI * 2);
  ctx.fill();

  // Tall wooden Chinese 博古架
  const shelfX = w * 0.28;
  const shelfY = h * 0.36;
  const shelfW = 340;
  const shelfH = 310;
  ctx.strokeStyle = '#9c713c';
  ctx.lineWidth = 7;
  ctx.strokeRect(shelfX, shelfY, shelfW, shelfH);
  // Inner asymmetrical antique cubbies
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(shelfX, shelfY + 95);
  ctx.lineTo(shelfX + shelfW, shelfY + 95);
  ctx.moveTo(shelfX, shelfY + 200);
  ctx.lineTo(shelfX + shelfW, shelfY + 200);
  ctx.moveTo(shelfX + 120, shelfY);
  ctx.lineTo(shelfX + 120, shelfY + 200);
  ctx.moveTo(shelfX + 230, shelfY + 95);
  ctx.lineTo(shelfX + 230, shelfY + shelfH);
  ctx.stroke();

  // Tiny antique porcelain vase & spilled cat-food bowl on shelf
  ctx.fillStyle = 'rgba(230, 184, 92, 0.35)';
  ctx.beginPath();
  ctx.ellipse(shelfX + 60, shelfY + 75, 16, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d93829';
  ctx.fillRect(shelfX + 260, shelfY + 184, 44, 14);

  // 圆头耄耋 perched heroically atop 博古架 with maximum airplane ears!
  const earFlat = Math.min(1, 0.55 + p * 0.6);
  drawCatSilhouette(ctx, shelfX + shelfW * 0.56, shelfY - 40, 1.35, {
    fill: '#d6893b',
    stroke: '#ffe08a',
    airplaneEars: earFlat,
    arched: true,
    eyesColor: '#fff4c2',
  });

  // Golden Haqi hiss shockwave arcs radiating from 圆头耄耋
  if (t > 0.7) {
    const waveT = (t - 0.7) * 1.4;
    for (let i = 0; i < 4; i++) {
      const r = ((waveT * 180 + i * 70) % 290) + 35;
      const alpha = Math.max(0, 1 - r / 310) * 0.75;
      ctx.strokeStyle = `rgba(255, 214, 112, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(shelfX + shelfW * 0.52, shelfY - 62, r, -0.5, 0.55);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffe08a';
    ctx.font = '900 42px "Noto Serif SC", "Songti SC", serif';
    ctx.fillText('哈——！', shelfX + shelfW + 18, shelfY - 48 + Math.sin(t * 14) * 3);
  }

  // Shivering 马犬旺财 silhouette on bottom right
  const shake = Math.sin(t * 48) * 3.5;
  const dogX = w * 0.76 + shake;
  const dogY = h * 0.63;
  ctx.save();
  ctx.translate(dogX, dogY);
  ctx.fillStyle = '#332924';
  ctx.strokeStyle = 'rgba(230, 184, 92, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 26, 46, 30, 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-34, -18, 22, 17, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Pointy Malinois ears
  ctx.beginPath();
  ctx.moveTo(-42, -32);
  ctx.lineTo(-46, -64);
  ctx.lineTo(-30, -35);
  ctx.moveTo(-26, -32);
  ctx.lineTo(-20, -64);
  ctx.lineTo(-14, -30);
  ctx.fill();
  // Nervous label
  ctx.fillStyle = '#a69882';
  ctx.font = '700 18px "Noto Sans SC", sans-serif';
  ctx.fillText('马犬旺财（瑟瑟发抖）', -64, 78);
  ctx.restore();
}

/** Scene 2: Dark highway with blazing headlights & crimson auto-adhesion magnetic lines */
function drawSceneHighwayAdhesion(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  p: number,
): void {
  // Perspective highway asphalt
  ctx.fillStyle = '#151418';
  ctx.beginPath();
  ctx.moveTo(w * 0.42, h * 0.24);
  ctx.lineTo(w * 0.58, h * 0.24);
  ctx.lineTo(w * 0.96, h);
  ctx.lineTo(w * 0.04, h);
  ctx.closePath();
  ctx.fill();

  // Animated yellow dashed center line
  ctx.strokeStyle = 'rgba(244, 211, 60, 0.72)';
  ctx.lineWidth = 5;
  ctx.setLineDash([28, 22]);
  ctx.lineDashOffset = -t * 180;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.26);
  ctx.lineTo(w * 0.5, h);
  ctx.stroke();
  ctx.setLineDash([]);

  // Twin blinding white headlight beams from approaching 百吨王
  const beamScale = 0.7 + p * 0.65;
  const leftLampX = w * (0.46 - p * 0.04);
  const rightLampX = w * (0.54 + p * 0.04);
  const lampY = h * (0.28 + p * 0.08);

  for (const lx of [leftLampX, rightLampX]) {
    const cone = ctx.createRadialGradient(lx, lampY, 6, lx, lampY + 180, 290 * beamScale);
    cone.addColorStop(0, 'rgba(255, 252, 230, 0.96)');
    cone.addColorStop(0.25, 'rgba(255, 238, 175, 0.42)');
    cone.addColorStop(1, 'rgba(255, 220, 120, 0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(lx, lampY);
    ctx.lineTo(lx - 170 * beamScale, h * 0.95);
    ctx.lineTo(lx + 170 * beamScale, h * 0.95);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(lx, lampY, 10 + p * 9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cat being magnetically pulled from roadside toward center
  const catX = w * (0.22 + p * 0.22);
  const catY = h * 0.68;
  drawCatSilhouette(ctx, catX, catY, 1.05, {
    fill: '#d6893b',
    stroke: '#ff5252',
    airplaneEars: 1,
    arched: true,
    eyesColor: '#ff5252',
  });

  // Crimson pulsing magnetic auto-adhesion lines pulling cat paws to truck center
  const targetX = w * 0.5;
  const targetY = lampY + 35;
  for (let i = -2; i <= 2; i++) {
    ctx.strokeStyle = `rgba(255, 59, 48, ${(0.5 + 0.4 * Math.sin(t * 14 + i)).toFixed(2)})`;
    ctx.lineWidth = i === 0 ? 4 : 2.5;
    ctx.setLineDash([16, 12]);
    ctx.lineDashOffset = -t * 210;
    ctx.beginPath();
    ctx.moveTo(catX + 12, catY + i * 10);
    ctx.quadraticCurveTo((catX + targetX) * 0.5, catY - 40 + i * 18, targetX, targetY);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Warning HUD frame on canvas
  ctx.fillStyle = 'rgba(217, 56, 41, 0.22)';
  ctx.strokeStyle = '#ff4757';
  ctx.lineWidth = 2;
  ctx.fillRect(w * 0.31, h * 0.12, w * 0.38, 44);
  ctx.strokeRect(w * 0.31, h * 0.12, w * 0.38, 44);
  ctx.fillStyle = '#ffe5e5';
  ctx.font = '800 20px "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('⚠️ 哈基米底层代码：自动吸附大卡车已锁定', w * 0.5, h * 0.12 + 29);
  ctx.textAlign = 'start';
}

/** Scene 3: High-contrast monochrome impact freeze-frame + crimson stamp 「我以为是减速带」 */
function drawSceneTruckImpact(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  p: number,
): void {
  const flash = t < 0.22 || (t > 1.2 && t < 1.38);
  ctx.fillStyle = flash ? '#f5ebd6' : '#0b0a0d';
  ctx.fillRect(0, 0, w, h);

  const inkColor = flash ? '#0b0a0d' : '#f5ebd6';

  // Explosive manga speedlines radiating from center impact
  ctx.save();
  ctx.translate(w * 0.5, h * 0.46);
  ctx.strokeStyle = flash ? 'rgba(11,10,13,0.42)' : 'rgba(245,235,214,0.22)';
  for (let i = 0; i < 42; i++) {
    const angle = (i / 42) * Math.PI * 2 + Math.sin(t * 2) * 0.03;
    ctx.lineWidth = i % 3 === 0 ? 4 : 1.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * 140, Math.sin(angle) * 140);
    ctx.lineTo(Math.cos(angle) * 760, Math.sin(angle) * 760);
    ctx.stroke();
  }
  ctx.restore();

  // Giant monochrome 100-ton Dayun Truck front silhouette
  const shakeX = Math.sin(t * 60) * (1 - p * 0.5) * 8;
  const shakeY = Math.cos(t * 54) * (1 - p * 0.5) * 6;
  ctx.save();
  ctx.translate(w * 0.5 + shakeX, h * 0.46 + shakeY);

  // Truck cab body
  ctx.fillStyle = flash ? '#111014' : '#1f1c20';
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = 5;
  ctx.fillRect(-230, -170, 460, 290);
  ctx.strokeRect(-230, -170, 460, 290);

  // Roof light sign: 大运 · 百吨王
  ctx.fillStyle = '#d93829';
  ctx.fillRect(-130, -212, 260, 40);
  ctx.fillStyle = '#ffe08a';
  ctx.font = '900 24px "Noto Serif SC", serif';
  ctx.textAlign = 'center';
  ctx.fillText('大运 · 百吨王', 0, -184);

  // Windshield
  ctx.fillStyle = flash ? '#302c32' : '#0a090c';
  ctx.fillRect(-195, -145, 390, 95);

  // Chrome front grille bars
  ctx.fillStyle = inkColor;
  for (let row = 0; row < 5; row++) {
    ctx.fillRect(-145, -24 + row * 19, 290, 9);
  }

  // Blazing twin headlights
  ctx.fillStyle = '#fff9d6';
  ctx.fillRect(-215, 32, 54, 34);
  ctx.fillRect(161, 32, 54, 34);

  // Massive bumper & wheels
  ctx.fillStyle = inkColor;
  ctx.fillRect(-248, 86, 496, 36);
  ctx.fillStyle = '#09080a';
  ctx.fillRect(-220, 122, 82, 54);
  ctx.fillRect(138, 122, 82, 54);

  // Tiny valiant silhouette of 圆头耄耋 standing firm before bumper
  drawCatSilhouette(ctx, 0, 132, 0.72, {
    fill: '#f5ebd6',
    stroke: '#d93829',
    airplaneEars: 1,
    arched: true,
    eyesColor: '#d93829',
  });
  ctx.restore();

  // Giant slamming crimson ink stamp 「我以为是减速带」
  if (t >= 0.85) {
    const stampP = Math.min(1, (t - 0.85) / 0.25);
    const stampScale = 2.1 - stampP * 1.1;
    ctx.save();
    ctx.translate(w * 0.5, h * 0.44);
    ctx.rotate(-0.08);
    ctx.scale(stampScale, stampScale);
    ctx.fillStyle = 'rgba(217, 56, 41, 0.92)';
    ctx.strokeStyle = '#ffd7b8';
    ctx.lineWidth = 5;
    ctx.fillRect(-260, -52, 520, 104);
    ctx.strokeRect(-252, -44, 504, 88);
    ctx.fillStyle = '#fff5ea';
    ctx.font = '900 54px "Noto Serif SC", "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.fillText('我以为是减速带', 0, 18);
    ctx.restore();
  }
  ctx.textAlign = 'start';
}

/** Scene 4: Six glowing Root orbs scattering to the 6 boss realms */
function drawSceneSixRootsScatter(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  p: number,
): void {
  const cx = w * 0.5;
  const cy = h * 0.44;

  // Golden ascension beam
  const beam = ctx.createLinearGradient(cx, 0, cx, h);
  beam.addColorStop(0, 'rgba(255, 224, 138, 0.45)');
  beam.addColorStop(0.5, 'rgba(232, 184, 92, 0.16)');
  beam.addColorStop(1, 'rgba(232, 184, 92, 0)');
  ctx.fillStyle = beam;
  ctx.fillRect(cx - 56, 0, 112, h * 0.72);

  // Subtle translucent haloed 圆头耄耋 silhouette ascending
  ctx.save();
  ctx.globalAlpha = Math.max(0.18, 0.75 - p * 0.5);
  drawCatSilhouette(ctx, cx, cy - p * 46, 0.95, {
    fill: '#ffe08a',
    airplaneEars: 1,
    eyesColor: '#0b0a0d',
  });
  ctx.restore();

  const roots = [
    { label: '眼看哈 · Happy巨化咪', color: '#ffd75e', angle: -2.55 },
    { label: '鼻嗅鲜 · 新鲜哥', color: '#76e89b', angle: -1.65 },
    { label: '耳听吴 · 棘背老吴', color: '#ff6b35', angle: -0.62 },
    { label: '舌尝蕉 · 香蕉银渐层', color: '#f4d33c', angle: 0.42 },
    { label: '身本旋 · OIIA旋转猫', color: '#7ef7ff', angle: 1.55 },
    { label: '意吸运 · 百吨王大运', color: '#ff4757', angle: 2.52 },
  ];

  const travel = Math.min(1, p * 1.28);
  const eased = 1 - Math.pow(1 - travel, 3);

  roots.forEach((root, idx) => {
    const distX = 360 * eased;
    const distY = 195 * eased;
    const rx = cx + Math.cos(root.angle) * distX;
    const ry = cy + Math.sin(root.angle) * distY;

    // Ink trail from center
    ctx.strokeStyle = root.color;
    ctx.globalAlpha = 0.48;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.quadraticCurveTo(
      (cx + rx) * 0.5 + Math.sin(t * 3 + idx) * 28,
      (cy + ry) * 0.5 - 24,
      rx,
      ry,
    );
    ctx.stroke();

    // Glowing Root orb
    ctx.globalAlpha = 1;
    const glow = ctx.createRadialGradient(rx, ry, 4, rx, ry, 46);
    glow.addColorStop(0, '#ffffff');
    glow.addColorStop(0.35, root.color);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(rx, ry, 46, 0, Math.PI * 2);
    ctx.fill();

    // Root label
    if (eased > 0.45) {
      ctx.fillStyle = '#f5ebd6';
      ctx.font = '700 18px "Noto Serif SC", serif';
      ctx.textAlign = 'center';
      ctx.fillText(root.label, rx, ry + 54);
    }
  });
  ctx.textAlign = 'start';
}

/** Scene 5: 天命咪 popping out of a cardboard box blowing a pink gum bubble */
function drawSceneDestinedBox(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  p: number,
): void {
  const cx = w * 0.5;
  const cy = h * 0.56;

  // Golden spotlight behind 天命咪
  const spot = ctx.createRadialGradient(cx, cy - 60, 20, cx, cy - 40, 280);
  spot.addColorStop(0, 'rgba(247, 216, 139, 0.34)');
  spot.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = spot;
  ctx.beginPath();
  ctx.arc(cx, cy - 40, 280, 0, Math.PI * 2);
  ctx.fill();

  // Pop-out rise curve
  const rise = Math.min(1, p * 1.9);
  const popOffset = (1 - Math.pow(1 - rise, 3)) * 88;

  // Back flap of cardboard box
  ctx.fillStyle = '#8b6239';
  ctx.fillRect(cx - 120, cy - 30, 240, 44);

  // 天命咪 emerging!
  drawCatSilhouette(ctx, cx + 18, cy - popOffset + 24, 1.4, {
    fill: '#e39b48',
    stroke: '#ffe08a',
    airplaneEars: Math.max(0, Math.min(1, (p - 0.35) * 2.5)),
    scarf: true,
    eyesColor: '#fff5d6',
  });

  // Pink bubblegum bubble inflating near mouth, then popping!
  const bubblePhase = Math.max(0, Math.min(1, (t - 0.9) / 1.5));
  const bubblePopped = t > 2.45;
  if (bubblePhase > 0 && !bubblePopped) {
    const br = 8 + bubblePhase * 34;
    const bx = cx - 42;
    const by = cy - popOffset - 8;
    const bGrad = ctx.createRadialGradient(bx - br * 0.3, by - br * 0.3, 2, bx, by, br);
    bGrad.addColorStop(0, '#ffe3f1');
    bGrad.addColorStop(0.55, '#ff7eb6');
    bGrad.addColorStop(1, 'rgba(255, 92, 160, 0.65)');
    ctx.fillStyle = bGrad;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  } else if (bubblePopped && t < 3.1) {
    const burst = (t - 2.45) * 95;
    ctx.strokeStyle = '#ff9ec7';
    ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx - 42 + Math.cos(a) * burst * 0.5, cy - popOffset - 8 + Math.sin(a) * burst * 0.5);
      ctx.lineTo(cx - 42 + Math.cos(a) * burst, cy - popOffset - 8 + Math.sin(a) * burst);
      ctx.stroke();
    }
  }

  // Front face of corrugated cardboard box「哈基米速递」
  ctx.fillStyle = '#b4824d';
  ctx.strokeStyle = '#5a3d1f';
  ctx.lineWidth = 4;
  ctx.fillRect(cx - 125, cy, 250, 128);
  ctx.strokeRect(cx - 125, cy, 250, 128);

  // Packing tape stripe
  ctx.fillStyle = 'rgba(245, 235, 214, 0.35)';
  ctx.fillRect(cx - 24, cy, 48, 128);

  // Stamp text on box
  ctx.fillStyle = '#3b2410';
  ctx.font = '900 26px "Noto Serif SC", serif';
  ctx.textAlign = 'center';
  ctx.fillText('哈基米速递', cx, cy + 56);
  ctx.font = '700 15px "Noto Sans SC", sans-serif';
  ctx.fillText('头顶有盖 · 幽闭无敌', cx, cy + 88);
  ctx.textAlign = 'start';
}

/** Scene 6: Grand gold calligraphy title drop 《哈神话·老悟》 */
function drawSceneTitleDrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  p: number,
): void {
  const cx = w * 0.5;
  const cy = h * 0.44;

  // Golden radial temple glow
  const glow = ctx.createRadialGradient(cx, cy, 24, cx, cy, 380);
  glow.addColorStop(0, 'rgba(247, 216, 139, 0.32)');
  glow.addColorStop(0.5, 'rgba(217, 56, 41, 0.12)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, 380, 0, Math.PI * 2);
  ctx.fill();

  // Floating gold embers
  for (let i = 0; i < 24; i++) {
    const ex = ((i * 97 + t * 24) % w);
    const ey = h - ((i * 53 + t * (40 + (i % 4) * 14)) % h);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(217, 56, 41, 0.7)' : 'rgba(255, 224, 138, 0.75)';
    ctx.beginPath();
    ctx.arc(ex, ey, 2 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }

  // Slam-in scale
  const slamP = Math.min(1, t / 0.45);
  const titleScale = 1.45 - 0.45 * (1 - Math.pow(1 - slamP, 3));

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(titleScale, titleScale);

  // Brush-stroke gold horizontal accent
  ctx.strokeStyle = 'rgba(230, 184, 92, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-290, 56);
  ctx.lineTo(290, 56);
  ctx.stroke();

  // Grand Gold Calligraphy Title
  ctx.shadowColor = 'rgba(232, 184, 92, 0.65)';
  ctx.shadowBlur = 28;
  ctx.fillStyle = '#f7d88b';
  ctx.font = '900 94px "Noto Serif SC", "Songti SC", serif';
  ctx.textAlign = 'center';
  ctx.fillText('哈神话·老悟', 0, 22);
  ctx.shadowBlur = 0;

  // Crimson traditional chop seal 「天命咪」
  ctx.fillStyle = '#d93829';
  ctx.fillRect(268, -56, 46, 86);
  ctx.strokeStyle = '#ffd8c2';
  ctx.lineWidth = 2;
  ctx.strokeRect(272, -52, 38, 78);
  ctx.fillStyle = '#fff3e8';
  ctx.font = '900 20px "Noto Serif SC", serif';
  ctx.fillText('天', 291, -28);
  ctx.fillText('命', 291, -4);
  ctx.fillText('咪', 291, 20);

  // Subtitle fade-in
  ctx.globalAlpha = Math.max(0, Math.min(1, (p - 0.15) * 2.5));
  ctx.fillStyle = '#f5ebd6';
  ctx.font = '700 24px "Noto Serif SC", serif';
  ctx.fillText('直面百吨大运 · 重走哈气西行', 0, 102);

  ctx.restore();
  ctx.textAlign = 'start';
}

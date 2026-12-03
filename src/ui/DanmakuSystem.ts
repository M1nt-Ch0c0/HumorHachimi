import type { CombatEvent, CombatEventKind, DanmakuItem, IEventBus } from '@/types/game';

export interface ActiveDanmakuRecord {
  id: string;
  text: string;
  color: string;
  size: 'sm' | 'md' | 'lg';
  lane: number;
  durationSec: number;
  emphasis: boolean;
  spawnedAtMs: number;
  expiresAtMs: number;
}

const COMBAT_DANMAKU_BANK: Partial<Record<CombatEventKind, ReadonlyArray<{ text: string; color?: string; emphasis?: boolean }>>> = {
  hit: [
    { text: '空气猫拳！啪啪啪！', color: '#ffe08a' },
    { text: '代码师给建模师磕一个', color: '#f5ebd6' },
    { text: '气势拉满，伤害看缘分！', color: '#ffd280' },
  ],
  dodge: [
    { text: '物理状态：液态', color: '#7ef7ff' },
    { text: '丝滑过招！', color: '#d8f9ff' },
  ],
  perfect_dodge: [
    { text: '猫是液体实锤！！', color: '#4cd9a0', emphasis: true },
    { text: '03:00 凌晨跑酷启动！', color: '#7ef7ff', emphasis: true },
    { text: '这闪避也太丝滑了！', color: '#ffe08a' },
  ],
  claustro_block: [
    { text: '幽闭牛逼症发作！头顶有盖老子无敌！', color: '#ffe08a', emphasis: true },
    { text: '快递纸箱弹反成功！', color: '#4cd9a0', emphasis: true },
    { text: '安全区已激活，天王老子也打不穿！', color: '#ffd75e' },
  ],
  heal_gum: [
    { text: '淡定嚼口香糖回血中…', color: '#ff9ec7', emphasis: true },
    { text: '面对屎山依然松弛感拉满', color: '#ffb8d8' },
    { text: 'HP 正在通过吹泡泡加载…', color: '#f5ebd6' },
  ],
  haqi_burst: [
    { text: '哈——！你这个级别的基米无权哈我！', color: '#ff8a4c', emphasis: true },
    { text: '哈气第一公式触发！', color: '#ffe08a' },
  ],
  adhesion_engage: [
    { text: '自动吸附忘关了！', color: '#e59bff' },
    { text: '两猫磁吸贴脸缠斗中！', color: '#f5ebd6' },
  ],
  wang_faceoff: [
    { text: '王不见王，镜头已经歪了！', color: '#ffe08a' },
    { text: '眼神锁定，谁先眨眼谁是狗！', color: '#f5ebd6' },
  ],
  truck_warning: [
    { text: '⚠️ 撞大运咯！百吨王来袭！', color: '#ff5252', emphasis: true },
    { text: '跟我的全险半挂说去吧！', color: '#ff7b72', emphasis: true },
  ],
  truck_magnet_pull: [
    { text: '⚠️ 哈基米底层代码：强制自动吸附大卡车！', color: '#ff5252', emphasis: true },
    { text: '快横向液体滑步啊！别往车头吸！', color: '#ffb347', emphasis: true },
  ],
  truck_hit: [
    { text: '我以为是减速带！！', color: '#ff3b30', emphasis: true },
    { text: '物理飞升警告！！', color: '#ff6b6b', emphasis: true },
  ],
  boss_phase_change: [
    { text: '⚠️ 底层代码彻底暴走！进入二阶段！', color: '#ff6b35', emphasis: true },
    { text: '棘背龙拉满！前方高能！', color: '#ffe08a', emphasis: true },
  ],
  boss_stagger: [
    { text: '零帧起手老吴撼地掌破防！！', color: '#ffe08a', emphasis: true },
    { text: '破防了！趁现在疯狂空气猫拳！', color: '#4cd9a0', emphasis: true },
  ],
  boss_defeated: [
    { text: '曼波！哈基米南北绿豆！', color: '#ffe08a', emphasis: true },
    { text: '阿西噶哈呀库奶龙！又收一根！', color: '#7ef7ff', emphasis: true },
    { text: '史上最强天命咪！', color: '#ffd75e', emphasis: true },
  ],
  player_defeated: [
    { text: '哈基米底层代码报错，建模师在哭泣…', color: '#ff7b72', emphasis: true },
    { text: '道心破碎，快重新嚼口香糖再战！', color: '#f5ebd6' },
  ],
};

export interface DanmakuOptions {
  laneCount?: number;
  maxConcurrent?: number;
  laneCooldownMs?: number;
  now?: () => number;
}

export const DEFAULT_DANMAKU_LANE_COUNT = 5;
export const DEFAULT_DANMAKU_MAX_CONCURRENT = 7;

/** Maps a lane index into the upper viewport band (12%–30%) above the 3D combat center */
export function computeDanmakuLaneTopPercent(lane: number, laneCount = DEFAULT_DANMAKU_LANE_COUNT): number {
  const minTop = 12.5;
  const maxTop = 29.5;
  if (laneCount <= 1) return minTop;
  const clamped = Math.max(0, Math.min(laneCount - 1, lane));
  return Number((minTop + (clamped / (laneCount - 1)) * (maxTop - minTop)).toFixed(2));
}

export class DanmakuSystem {
  private layer: HTMLElement | null = null;
  private readonly unsubscribers: Array<() => void> = [];

  private enabled = true;
  private readonly laneCount: number;
  private readonly maxConcurrent: number;
  private readonly laneCooldownMs: number;
  private readonly nowFn: () => number;

  private laneReadyAtMs: number[];
  private activeRecords: ActiveDanmakuRecord[] = [];
  private readonly activeDomNodes = new Map<string, HTMLElement>();
  private readonly lastAutoEmitByKind = new Map<CombatEventKind, number>();
  private seq = 0;

  constructor(options: DanmakuOptions = {}) {
    this.laneCount = Math.max(3, options.laneCount ?? DEFAULT_DANMAKU_LANE_COUNT);
    this.maxConcurrent = Math.max(4, options.maxConcurrent ?? DEFAULT_DANMAKU_MAX_CONCURRENT);
    this.laneCooldownMs = Math.max(250, options.laneCooldownMs ?? 1350);
    this.nowFn = options.now ?? (() => Date.now());
    this.laneReadyAtMs = new Array<number>(this.laneCount).fill(0);
  }

  init(layer: HTMLElement | null, events: IEventBus): void {
    this.dispose();
    this.layer = layer;

    this.unsubscribers.push(
      events.on('danmaku:push', (item) => {
        this.push(item);
      }),
      events.on('combat:event', (ev) => {
        this.handleCombatEvent(ev);
      }),
      events.on('root:collected', ({ totalCollected }) => {
        this.push({
          text: `✨ 根器入手！六根进度 ${totalCollected}/6 · 哈基米修为大涨！`,
          color: '#ffe08a',
          size: 'lg',
          emphasis: true,
        });
      }),
    );
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.clear();
    }
    if (this.layer) {
      this.layer.style.visibility = enabled ? 'visible' : 'hidden';
    }
  }

  toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  getActiveRecords(): ReadonlyArray<ActiveDanmakuRecord> {
    this.pruneExpired();
    return [...this.activeRecords];
  }

  push(item: DanmakuItem): ActiveDanmakuRecord | null {
    if (!this.enabled) return null;
    const text = item.text.trim();
    if (!text) return null;

    const now = this.nowFn();
    this.pruneExpired(now);

    // Enforce concurrent cap by evicting oldest non-emphasis item if full
    if (this.activeRecords.length >= this.maxConcurrent) {
      const oldest = this.activeRecords.shift();
      if (oldest) {
        this.removeDomNode(oldest.id);
      }
    }

    const lane = this.allocateLane(now, item.lane);
    const speedFactor = Math.max(0.5, Math.min(2.2, item.speed ?? 1));
    const baseDuration = item.size === 'lg' ? 7.6 : item.size === 'sm' ? 6.2 : 6.8;
    const durationSec = Number((baseDuration / speedFactor).toFixed(2));
    const id = item.id ?? `dm_${++this.seq}`;

    const record: ActiveDanmakuRecord = {
      id,
      text,
      color: item.color ?? '#f5ebd6',
      size: item.size ?? 'md',
      lane,
      durationSec,
      emphasis: Boolean(item.emphasis),
      spawnedAtMs: now,
      expiresAtMs: now + durationSec * 1000,
    };

    this.laneReadyAtMs[lane] = now + this.laneCooldownMs + Math.min(900, text.length * 38);
    this.activeRecords.push(record);
    this.mountDomNode(record);
    return record;
  }

  clear(): void {
    this.activeRecords = [];
    for (const node of this.activeDomNodes.values()) {
      node.parentElement?.removeChild(node);
    }
    this.activeDomNodes.clear();
    this.laneReadyAtMs.fill(0);
  }

  dispose(): void {
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers.length = 0;
    this.clear();
    this.lastAutoEmitByKind.clear();
    this.layer = null;
  }

  /** Selects the least-congested horizontal lane to prevent danmaku overlap */
  allocateLane(nowMs: number, preferredLane?: number): number {
    if (
      typeof preferredLane === 'number' &&
      preferredLane >= 0 &&
      preferredLane < this.laneCount &&
      this.laneReadyAtMs[preferredLane] <= nowMs
    ) {
      return preferredLane;
    }

    const freeLanes: number[] = [];
    for (let i = 0; i < this.laneCount; i++) {
      if (this.laneReadyAtMs[i] <= nowMs) {
        freeLanes.push(i);
      }
    }
    if (freeLanes.length > 0) {
      // Deterministic round-robin with subtle spread across free lanes
      return freeLanes[this.seq % freeLanes.length];
    }

    // All busy: pick the lane that becomes free soonest
    let bestLane = 0;
    let earliest = this.laneReadyAtMs[0];
    for (let i = 1; i < this.laneCount; i++) {
      if (this.laneReadyAtMs[i] < earliest) {
        earliest = this.laneReadyAtMs[i];
        bestLane = i;
      }
    }
    return bestLane;
  }

  private handleCombatEvent(ev: CombatEvent): void {
    if (!this.enabled) return;
    const pool = COMBAT_DANMAKU_BANK[ev.kind];
    if (!pool || pool.length === 0) return;

    const now = this.nowFn();
    const minInterval = ev.kind === 'hit' || ev.kind === 'dodge' ? 4200 : 1800;
    const prev = this.lastAutoEmitByKind.get(ev.kind) ?? -Infinity;
    if (now - prev < minInterval) return;

    this.lastAutoEmitByKind.set(ev.kind, now);
    const pick = pool[this.seq % pool.length];
    this.push({
      text: pick.text,
      color: pick.color,
      emphasis: pick.emphasis,
      size: pick.emphasis ? 'lg' : 'md',
    });
  }

  private pruneExpired(nowMs = this.nowFn()): void {
    if (this.activeRecords.length === 0) return;
    const remaining: ActiveDanmakuRecord[] = [];
    for (const rec of this.activeRecords) {
      if (rec.expiresAtMs <= nowMs) {
        this.removeDomNode(rec.id);
      } else {
        remaining.push(rec);
      }
    }
    this.activeRecords = remaining;
  }

  private mountDomNode(record: ActiveDanmakuRecord): void {
    if (!this.layer || typeof document === 'undefined') return;

    const el = document.createElement('div');
    el.className = `hh-danmaku-item hh-danmaku-${record.size}${record.emphasis ? ' is-emphasis' : ''}`;
    el.textContent = record.text;
    const topPercent = computeDanmakuLaneTopPercent(record.lane, this.laneCount);
    el.style.top = `${topPercent}%`;
    el.style.color = record.color;
    el.style.animationDuration = `${record.durationSec}s`;

    const cleanup = () => {
      this.removeDomNode(record.id);
      this.activeRecords = this.activeRecords.filter((r) => r.id !== record.id);
    };

    el.addEventListener?.('animationend', cleanup, { once: true });
    this.layer.appendChild(el);
    this.activeDomNodes.set(record.id, el);
  }

  private removeDomNode(id: string): void {
    const el = this.activeDomNodes.get(id);
    if (!el) return;
    el.parentElement?.removeChild(el);
    this.activeDomNodes.delete(id);
  }
}

export {
  DEFAULT_DANMAKU_LANE_COUNT,
  DEFAULT_DANMAKU_MAX_CONCURRENT,
  DanmakuSystem,
  computeDanmakuLaneTopPercent,
} from '@/ui/DanmakuSystem';
export type { ActiveDanmakuRecord, DanmakuOptions } from '@/ui/DanmakuSystem';

export { HudView, deriveBossStatusChips, derivePlayerStatusChips, formatCombatEventLog } from '@/ui/HudView';
export type { HudLogEntry, HudViewCallbacks, StatusChipSpec } from '@/ui/HudView';

export { HubView, resolveBossCatalog } from '@/ui/HubView';
export type { HubViewCallbacks } from '@/ui/HubView';

export {
  BOSS_ORDER,
  CHAPTER_NUMERALS,
  FALLBACK_BOSS_CATALOG,
  MEME_CATEGORY_TABS,
  MEME_ENCYCLOPEDIA_ENTRIES,
  MemeEncyclopediaModal,
  ROOT_METADATA,
  filterEncyclopediaEntries,
  getRootConfig,
} from '@/ui/MemeEncyclopedia';
export type { MemeCategory, MemeEncyclopediaEntry } from '@/ui/MemeEncyclopedia';

export { OpeningCutscene, STORY_SCENES, renderCutsceneArt } from '@/ui/OpeningCutscene';
export type { OpeningCutsceneCallbacks, StorySceneSpec } from '@/ui/OpeningCutscene';

export { UIManager, getDefeatStampText, getNextBossId } from '@/ui/UIManager';
export type { UIManagerOptions } from '@/ui/UIManager';

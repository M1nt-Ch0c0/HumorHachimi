import { BananaSilverBoss } from '@/bosses/BananaSilverBoss';
import { BOSS_CONFIGS, BOSS_ORDER } from '@/bosses/BossData';
import { FreshBroBoss } from '@/bosses/FreshBroBoss';
import { HappyCatBoss } from '@/bosses/HappyCatBoss';
import { LaoWuBoss } from '@/bosses/LaoWuBoss';
import { MaodieTruckBoss } from '@/bosses/MaodieTruckBoss';
import { OiiaCatBoss } from '@/bosses/OiiaCatBoss';
import type {
  BossConfig,
  BossId,
  IBossInstance,
  IBossRegistry,
  IGameContext,
} from '@/types/game';

/**
 * Unified Registry for all 6 《哈神话·老悟》 (HumorHachimi) Meme Bosses.
 */
export class BossRegistry implements IBossRegistry {
  listConfigs(): BossConfig[] {
    return BOSS_ORDER.map((id) => BOSS_CONFIGS[id]);
  }

  getConfig(id: BossId): BossConfig | undefined {
    return BOSS_CONFIGS[id];
  }

  createBoss(id: BossId, ctx: IGameContext): IBossInstance {
    let boss: IBossInstance;
    switch (id) {
      case 'happy_cat':
        boss = new HappyCatBoss();
        break;
      case 'fresh_bro':
        boss = new FreshBroBoss();
        break;
      case 'lao_wu':
        boss = new LaoWuBoss();
        break;
      case 'banana_silver':
        boss = new BananaSilverBoss();
        break;
      case 'oiia_cat':
        boss = new OiiaCatBoss();
        break;
      case 'maodie_truck':
        boss = new MaodieTruckBoss();
        break;
      default: {
        const exhaustive: never = id;
        throw new Error(`Unknown boss id: ${String(exhaustive)}`);
      }
    }

    boss.init(ctx);
    return boss;
  }
}

export function createBossRegistry(): BossRegistry {
  return new BossRegistry();
}

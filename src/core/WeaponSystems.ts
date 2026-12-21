import { ITEMS } from '../data/items';
import { ItemStack, ModSlot, Rarity, WeaponAffix } from '../types/game';

export const STARTER_BLUEPRINTS: string[] = ['toz34', 'aks74u', 'sks_carbine'];

export interface WeaponBlueprint {
  weaponId: string;
  unlockFrags: number; // blueprint_frag cost to permanently unlock (0 = starter unlocked)
  rubles: number;
  materials: Array<{ itemId: 'gun_parts' | 'precision_alloy' | 'scrap_bolts'; count: number }>;
  note: string;
}

export const WEAPON_BLUEPRINTS: WeaponBlueprint[] = [
  {
    weaponId: 'toz34',
    unlockFrags: 0,
    rubles: 1600,
    materials: [
      { itemId: 'gun_parts', count: 2 },
      { itemId: 'scrap_bolts', count: 1 }
    ],
    note: '新手可靠双管猎枪，必出 1–2 条随机词条'
  },
  {
    weaponId: 'aks74u',
    unlockFrags: 0,
    rubles: 3800,
    materials: [
      { itemId: 'gun_parts', count: 4 },
      { itemId: 'scrap_bolts', count: 2 }
    ],
    note: '短突突击步枪，机动轻巧，适合室内搜刮'
  },
  {
    weaponId: 'sks_carbine',
    unlockFrags: 0,
    rubles: 4500,
    materials: [
      { itemId: 'gun_parts', count: 4 },
      { itemId: 'precision_alloy', count: 1 }
    ],
    note: '精准半自动卡宾枪，稳瞄暴击极强'
  },
  {
    weaponId: 'mp153',
    unlockFrags: 2,
    rubles: 5200,
    materials: [
      { itemId: 'gun_parts', count: 5 },
      { itemId: 'precision_alloy', count: 1 }
    ],
    note: '连发半自动霰弹，尸潮近战清场利器'
  },
  {
    weaponId: 'pp19_bizon',
    unlockFrags: 2,
    rubles: 4800,
    materials: [
      { itemId: 'gun_parts', count: 5 },
      { itemId: 'scrap_bolts', count: 3 }
    ],
    note: '螺旋大弹鼓冲锋枪，边跑边打火力倾泻'
  },
  {
    weaponId: 'ak74m',
    unlockFrags: 3,
    rubles: 8200,
    materials: [
      { itemId: 'gun_parts', count: 6 },
      { itemId: 'precision_alloy', count: 2 }
    ],
    note: '现代制式步枪，均衡全能主力武器'
  },
  {
    weaponId: 'saiga12k',
    unlockFrags: 3,
    rubles: 11000,
    materials: [
      { itemId: 'gun_parts', count: 7 },
      { itemId: 'precision_alloy', count: 3 }
    ],
    note: '弹匣快换战斗霰弹，中阶重甲怪克星'
  },
  {
    weaponId: 'as_val',
    unlockFrags: 4,
    rubles: 16500,
    materials: [
      { itemId: 'gun_parts', count: 8 },
      { itemId: 'precision_alloy', count: 4 }
    ],
    note: '自带微声消音与高穿甲 9×39 特种弹'
  },
  {
    weaponId: 'svd_dragunov',
    unlockFrags: 4,
    rubles: 18000,
    materials: [
      { itemId: 'gun_parts', count: 8 },
      { itemId: 'precision_alloy', count: 4 }
    ],
    note: '超远距重型精确射手步枪，极高单发穿甲'
  },
  {
    weaponId: 'pkm_machinegun',
    unlockFrags: 5,
    rubles: 26000,
    materials: [
      { itemId: 'gun_parts', count: 10 },
      { itemId: 'precision_alloy', count: 6 }
    ],
    note: '终极阵地压制重机枪，高概率锻出史诗/神话词条'
  }
];

export const WEAPON_AFFIX_POOL: WeaponAffix[] = [
  // Good (common / green-ish)
  {
    id: 'rifled_barrel',
    label: '强化膛线',
    statTag: '+10%伤',
    tier: 'good',
    damageMult: 1.1,
    valueMult: 1.12
  },
  {
    id: 'polished_bolt',
    label: '精密枪机',
    statTag: '+10%射速',
    tier: 'good',
    fireRateMult: 0.91,
    valueMult: 1.1
  },
  {
    id: 'flared_magwell',
    label: '快拔弹井',
    statTag: '-18%换弹',
    tier: 'good',
    reloadMult: 0.82,
    valueMult: 1.09
  },
  {
    id: 'matched_choke',
    label: '精调准星',
    statTag: '-18%散布',
    tier: 'good',
    spreadMult: 0.82,
    valueMult: 1.1
  },
  {
    id: 'extended_tube',
    label: '加长枪管',
    statTag: '+16%射程',
    tier: 'good',
    rangeMult: 1.16,
    valueMult: 1.09
  },
  {
    id: 'gas_tuned',
    label: '微声导气',
    statTag: '-20%噪音',
    tier: 'good',
    noiseMult: 0.8,
    valueMult: 1.09
  },
  {
    id: 'expanded_feed',
    label: '扩容改造',
    statTag: '+18%弹匣',
    tier: 'good',
    magSizeMult: 1.18,
    valueMult: 1.12
  },
  {
    id: 'lightweight_frame',
    label: '轻量化',
    statTag: '+6%移速',
    tier: 'good',
    moveSpeedBonus: 0.06,
    valueMult: 1.08
  },
  {
    id: 'chrome_lined',
    label: '镀铬内膛',
    statTag: '-35%磨损',
    tier: 'good',
    wearMult: 0.65,
    valueMult: 1.1
  },
  {
    id: 'vital_zero',
    label: '弱点校准',
    statTag: '+8%暴击',
    tier: 'good',
    critChanceBonus: 0.08,
    valueMult: 1.11
  },

  // Rare (cyan/purple)
  {
    id: 'ap_tuned',
    label: '钢芯穿甲',
    statTag: '+1穿甲/+6%伤',
    tier: 'rare',
    armorPenBonus: 1,
    damageMult: 1.06,
    valueMult: 1.22
  },
  {
    id: 'match_grade',
    label: '竞赛精工',
    statTag: '+12%伤/-20%散布',
    tier: 'rare',
    damageMult: 1.12,
    spreadMult: 0.8,
    valueMult: 1.24
  },
  {
    id: 'ghost_trigger',
    label: '幽灵击发',
    statTag: '-28%噪音/+10%暴击',
    tier: 'rare',
    noiseMult: 0.72,
    critChanceBonus: 0.1,
    valueMult: 1.22
  },

  // Mythic (red/gold masterwork)
  {
    id: 'zone_masterwork',
    label: '禁区神工',
    statTag: '+16%伤/+12%射速/+1穿甲',
    tier: 'mythic',
    damageMult: 1.16,
    fireRateMult: 0.89,
    armorPenBonus: 1,
    wearMult: 0.7,
    valueMult: 1.38
  }
];

const RARITY_TIER_NUM: Record<Rarity, number> = {
  common: 1,
  uncommon: 2,
  rare: 3,
  epic: 4,
  legendary: 5,
  mythic: 6
};

export function rollWeaponAffixes(
  weaponId: string,
  source: 'loot' | 'craft' | 'boss',
  bonusMythicLuck = 0
): WeaponAffix[] {
  const def = ITEMS[weaponId];
  if (!def?.weapon) return [];
  const rTier = RARITY_TIER_NUM[def.rarity];

  let count = 0;
  if (source === 'boss') {
    count = 2;
  } else if (source === 'craft') {
    const roll = Math.random();
    if (rTier >= 4 && roll < 0.28 + bonusMythicLuck) count = 3;
    else if (roll < 0.65 + bonusMythicLuck) count = 2;
    else count = 1;
  } else {
    // loot
    const roll = Math.random();
    if (rTier >= 4 && roll < 0.24) count = 2;
    else if (roll < 0.42 + rTier * 0.05) count = 1;
    else count = 0;
  }
  if (count <= 0) return [];

  const chosen: WeaponAffix[] = [];
  const usedIds = new Set<string>();
  const goodPool = WEAPON_AFFIX_POOL.filter((a) => a.tier === 'good');
  const rarePool = WEAPON_AFFIX_POOL.filter((a) => a.tier === 'rare');
  const mythicPool = WEAPON_AFFIX_POOL.filter((a) => a.tier === 'mythic');

  for (let i = 0; i < count; i++) {
    const tr = Math.random();
    const mythicChance =
      source === 'boss'
        ? 0.22
        : source === 'craft'
          ? 0.08 + bonusMythicLuck + (rTier >= 5 ? 0.08 : 0)
          : rTier >= 5
            ? 0.07
            : 0.025;
    const rareChance = source === 'craft' ? 0.36 : source === 'boss' ? 0.48 : 0.22;

    const pool =
      tr < mythicChance && !usedIds.has('zone_masterwork')
        ? mythicPool
        : tr < mythicChance + rareChance
          ? rarePool
          : goodPool;
    const avail = pool.filter((a) => !usedIds.has(a.id));
    const fallback = WEAPON_AFFIX_POOL.filter((a) => !usedIds.has(a.id));
    const pickFrom = avail.length > 0 ? avail : fallback;
    if (pickFrom.length === 0) break;
    const pick = pickFrom[Math.floor(Math.random() * pickFrom.length)];
    usedIds.add(pick.id);
    chosen.push({ ...pick });
  }
  return chosen;
}

export function getAffixStyle(tier: WeaponAffix['tier']): { color: string; bg: string; border: string } {
  if (tier === 'mythic') {
    return { color: '#ff8a80', bg: 'rgba(220, 60, 60, 0.22)', border: '#e05a63' };
  }
  if (tier === 'rare') {
    return { color: '#8cd9ff', bg: 'rgba(65, 165, 225, 0.2)', border: '#4da8db' };
  }
  return { color: '#9ee8a6', bg: 'rgba(85, 195, 105, 0.16)', border: '#54ab66' };
}

export interface SalvageYield {
  gunParts: number;
  precisionAlloy: number;
  scrapBolts: number;
  blueprintFrag: number;
  returnedModNames: string[];
}

export function getWeaponSalvageYield(st: ItemStack): SalvageYield {
  const def = ITEMS[st.itemId];
  if (!def?.weapon) {
    return { gunParts: 0, precisionAlloy: 0, scrapBolts: 0, blueprintFrag: 0, returnedModNames: [] };
  }
  const rTier = RARITY_TIER_NUM[def.rarity];
  const cond = st.durability === undefined ? 100 : Math.max(0, Math.min(100, st.durability));
  const condMult = 0.65 + 0.35 * (cond / 100);
  const classBonus =
    def.weapon.weaponClass === 'lmg' || def.weapon.weaponClass === 'sniper'
      ? 2
      : def.weapon.weaponClass === 'ar' || def.weapon.weaponClass === 'shotgun'
        ? 1
        : 0;

  const gunParts = Math.max(1, Math.round((rTier + 1 + classBonus) * condMult));
  const precisionAlloy = rTier >= 3 ? Math.max(1, Math.round((rTier - 2) * condMult)) : rTier === 2 ? 1 : 0;
  const scrapBolts = 1 + Math.floor(rTier / 2);
  const blueprintFrag = rTier >= 5 ? 2 : rTier >= 4 ? 1 : 0;

  const returnedModNames: string[] = [];
  if (st.mods) {
    for (const modId of Object.values(st.mods)) {
      if (modId && ITEMS[modId]) returnedModNames.push(ITEMS[modId].cnName);
    }
  }

  return { gunParts, precisionAlloy, scrapBolts, blueprintFrag, returnedModNames };
}

/**
 * Scores a compatible attachment for one-click optimal gunsmith auto-fitting!
 * Higher score = stronger tactical upgrade for that weapon slot.
 */
export function scoreAttachmentForGun(weaponId: string, modId: string): number {
  const wDef = ITEMS[weaponId]?.weapon;
  const mDef = ITEMS[modId];
  const att = mDef?.attachment;
  if (!wDef || !mDef || !att) return -1;

  const rarityScore = RARITY_TIER_NUM[mDef.rarity] * 100;
  let statScore = 0;
  if (att.damageMult) statScore += (att.damageMult - 1) * 260;
  if (att.fireRateMult) statScore += (1 - att.fireRateMult) * 220;
  if (att.spreadMult) statScore += (1 - att.spreadMult) * 180;
  if (att.reloadMult) statScore += (1 - att.reloadMult) * 160;
  if (att.rangeMult) statScore += (att.rangeMult - 1) * 140;
  if (att.noiseMult) statScore += (1 - att.noiseMult) * 110;
  if (att.magSizeMult) statScore += (att.magSizeMult - 1) * 190;
  if (att.magSizeBonus) statScore += att.magSizeBonus * 3;
  if (att.armorPenBonus) statScore += att.armorPenBonus * 90;
  if (att.moveSpeedBonus) statScore += att.moveSpeedBonus * 250;
  if (att.grantsSilencer) statScore += 55;
  if (att.grantsLaser) statScore += 45;
  if (att.grantsThermal) statScore += 160;
  if (att.visionBonusPx) statScore += att.visionBonusPx * (wDef.weaponClass === 'sniper' ? 0.55 : 0.2);

  return Math.round(rarityScore + statScore);
}

export function getModSlotsOrder(): ModSlot[] {
  return ['muzzle', 'optic', 'grip', 'mag'];
}

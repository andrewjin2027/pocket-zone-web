import { ITEMS } from '../data/items';
import {
  autoPackSpatialGrid,
  canPlaceInGrid,
  countOccupiedGridCells,
  ensureGridLayout,
  findFreeGridSpot,
  getBackpackGridDims,
  getContainerGridDims,
  getItemBaseGridSize,
  getItemGridSize,
  getSafeBoxGridDims,
  layoutContainerGridRandomly,
  moveItemInSpatialGrid,
  rotateItemInSpatialGrid
} from './SpatialGrid';
import { AmmoCaliber, ArtifactStats, ItemDef, ItemStack, ModSlot, PlayerSave, WeaponAffix, WeaponClass } from '../types/game';
import {
  MAX_ARTIFACT_LV,
  RARITY_DUR_MULT,
  WEAPON_BASE_DURABILITY,
  getArtifactTier,
  getArtifactTierMeta,
  getGearDurLv,
  getWeaponStatLv,
  getWeaponTotalUpgradeLv,
  scaleAttachmentStatsByLv
} from './UpgradeSystems';
import { STARTER_BLUEPRINTS } from './WeaponSystems';

export { MAX_ARTIFACT_LV };

export {
  autoPackSpatialGrid,
  canPlaceInGrid,
  countOccupiedGridCells,
  ensureGridLayout,
  findFreeGridSpot,
  getBackpackGridDims,
  getContainerGridDims,
  getItemBaseGridSize,
  getItemGridSize,
  getSafeBoxGridDims,
  layoutContainerGridRandomly,
  moveItemInSpatialGrid,
  rotateItemInSpatialGrid
};

const STORAGE_KEY = 'pocket_zone_extraction_save_v1';
const GUNSMITH_GIFT_KEY = 'pocket_zone_gunsmith_gift_v2';
const CRAFTING_GIFT_KEY = 'pocket_zone_crafting_gift_v1';

let uidSeq = 1;
export function makeUid(): string {
  uidSeq += 1;
  return `pz_${Date.now().toString(36)}_${uidSeq}_${Math.floor(Math.random() * 999)}`;
}

export function createItemStack(itemId: string, count = 1, inspected = true): ItemStack {
  const def = ITEMS[itemId];
  const stack: ItemStack = {
    uid: makeUid(),
    itemId,
    count,
    inspected
  };
  if (def?.weapon) {
    stack.mag = def.weapon.magSize;
    stack.durVersion = 2;
    stack.durability = getItemMaxDurability(stack);
  }
  if (def?.armor || def?.helmet || def?.boots || def?.gloves) {
    stack.durVersion = 2;
    stack.durability = getItemMaxDurability(stack);
  }
  return stack;
}

export function getItemMaxDurability(st: ItemStack | null | undefined): number {
  if (!st) return 0;
  const def = ITEMS[st.itemId];
  if (!def) return 0;
  const rarMult = RARITY_DUR_MULT[def.rarity] ?? 1;
  const rarRank =
    def.rarity === 'mythic'
      ? 5
      : def.rarity === 'legendary'
        ? 4
        : def.rarity === 'epic'
          ? 3
          : def.rarity === 'rare'
            ? 2
            : def.rarity === 'uncommon'
              ? 1
              : 0;
  if (def.weapon) {
    const base = WEAPON_BASE_DURABILITY[def.weapon.weaponClass] ?? 1400;
    const uDur = getWeaponStatLv(st, 'durability');
    return Math.round(base * rarMult * (1 + uDur * 0.12));
  }
  if (def.armor) {
    const lv = getGearDurLv(st);
    return Math.round(def.armor.maxDurability * 4 * (0.9 + rarRank * 0.12) * (1 + lv * 0.12));
  }
  if (def.helmet) {
    const lv = getGearDurLv(st);
    return Math.round(def.helmet.maxDurability * 4 * (0.9 + rarRank * 0.12) * (1 + lv * 0.12));
  }
  if (def.boots) {
    const lv = getGearDurLv(st);
    return Math.round(600 * rarMult * (1 + lv * 0.12));
  }
  if (def.gloves) {
    const lv = getGearDurLv(st);
    return Math.round(300 * rarMult * (1 + lv * 0.12));
  }
  return 0;
}

export function getItemDurabilityNums(st: ItemStack | null | undefined): {
  cur: number;
  max: number;
  pct: number;
} {
  const max = getItemMaxDurability(st);
  if (!st || max <= 0) return { cur: 0, max: 0, pct: 100 };
  const cur = Math.max(0, Math.min(max, Math.round(st.durability ?? max)));
  return { cur, max, pct: Math.round((cur / max) * 100) };
}

export function migrateStackDurability(st: ItemStack | null | undefined): boolean {
  if (!st || st.durVersion === 2) return false;
  const def = ITEMS[st.itemId];
  if (!def) return false;
  if (def.weapon) {
    const newMax = getItemMaxDurability(st);
    const oldPct = Math.max(0, Math.min(100, st.durability ?? 100)) / 100;
    st.durability = Math.round(oldPct * newMax);
    st.durVersion = 2;
    return true;
  }
  if (def.armor || def.helmet) {
    const oldMax = def.armor?.maxDurability ?? def.helmet?.maxDurability ?? 100;
    const oldPct = Math.max(0, Math.min(oldMax, st.durability ?? oldMax)) / Math.max(1, oldMax);
    const newMax = getItemMaxDurability(st);
    st.durability = Math.round(oldPct * newMax);
    st.durVersion = 2;
    return true;
  }
  if (def.boots || def.gloves) {
    st.durability = getItemMaxDurability(st);
    st.durVersion = 2;
    return true;
  }
  return false;
}

export function getWeaponCondition(st: ItemStack | null): number {
  if (!st || !ITEMS[st.itemId]?.weapon) return 100;
  return getItemDurabilityNums(st).pct;
}

export function getEffectiveGearMaxDurability(st: ItemStack | null | undefined): number {
  return getItemMaxDurability(st);
}

export function getWeaponConditionMeta(cond: number): { label: string; color: string } {
  if (cond >= 85) return { label: '全新', color: '#5dff8e' };
  if (cond >= 55) return { label: '良好', color: '#a8e66b' };
  if (cond >= 35) return { label: '磨损', color: '#ffd24c' };
  return { label: '破损·易卡壳', color: '#ff5c66' };
}

export function getWeaponRepairCost(st: ItemStack): { rubles: number; missing: number; cur: number; max: number } {
  const def = ITEMS[st.itemId];
  if (!def?.weapon) return { rubles: 0, missing: 0, cur: 0, max: 0 };
  const d = getItemDurabilityNums(st);
  const missing = Math.max(0, d.max - d.cur);
  if (missing === 0) return { rubles: 0, missing: 0, cur: d.cur, max: d.max };
  const rubles = Math.max(200, Math.round(def.price * 0.36 * (missing / Math.max(1, d.max))));
  return { rubles, missing, cur: d.cur, max: d.max };
}

export function createDefaultSave(): PlayerSave {
  const fresh: PlayerSave = {
    rubles: 4500,
    level: 1,
    xp: 0,
    raidsPlayed: 0,
    raidsExtracted: 0,
    totalKills: 0,
    bestRaidValue: 0,
    loadout: {
      primary: createItemStack('toz34', 1),
      secondary: createItemStack('pm_makarov', 1),
      tertiary: null,
      armor: createItemStack('bandit_jacket', 1),
      helmet: null,
      boots: null,
      gloves: null,
      backpack: createItemStack('sling_bag', 1),
      artifact1: null,
      artifact2: null
    },
    pocketSlots: [
      createItemStack('ai2_medkit', 1),
      createItemStack('bandage', 2),
      createItemStack('antirad_vodka', 1),
      createItemStack('flashbang', 1)
    ],
    backpackItems: [
      createItemStack('ammo_12g', 16),
      createItemStack('ammo_9x18', 32)
    ],
    safeBoxItems: [],
    stashItems: [
      createItemStack('mod_choke_12g', 1),
      createItemStack('mod_optic_kobra', 1),
      createItemStack('gun_parts', 4),
      createItemStack('scrap_bolts', 2),
      createItemStack('ammo_12g', 16),
      createItemStack('ammo_9x18', 36),
      createItemStack('ai2_medkit', 1),
      createItemStack('bandage', 2),
      createItemStack('tushonka', 1)
    ],
    hideout: {
      medbayLv: 1,
      safeBoxLv: 1,
      stashLv: 1,
      scannerLv: 1,
      generatorLv: 0,
      workbenchLv: 0,
      farmLv: 0,
      gymLv: 0
    },
    pendingBaseLoot: [],
    questProgress: {},
    completedQuests: [],
    unlockedBlueprints: [...STARTER_BLUEPRINTS],
    touchMode: 'auto'
  };
  const bpD = getBackpackGridDims(fresh);
  ensureGridLayout(fresh.backpackItems, bpD.cols, bpD.rows);
  return fresh;
}

export function loadPlayerSave(): PlayerSave {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(GUNSMITH_GIFT_KEY, '1');
      localStorage.setItem(CRAFTING_GIFT_KEY, '1');
      const fresh = createDefaultSave();
      persistSave(fresh);
      return fresh;
    }
    const parsed = JSON.parse(raw) as Partial<PlayerSave>;
    const def = createDefaultSave();
    const loaded: PlayerSave = {
      ...def,
      ...parsed,
      loadout: { ...def.loadout, ...(parsed.loadout ?? {}) },
      hideout: { ...def.hideout, ...(parsed.hideout ?? {}) },
      pocketSlots: Array.isArray(parsed.pocketSlots) ? parsed.pocketSlots : def.pocketSlots,
      backpackItems: Array.isArray(parsed.backpackItems) ? parsed.backpackItems : def.backpackItems,
      safeBoxItems: Array.isArray(parsed.safeBoxItems) ? parsed.safeBoxItems : def.safeBoxItems,
      stashItems: Array.isArray(parsed.stashItems) ? parsed.stashItems : def.stashItems,
      unlockedBlueprints: Array.isArray(parsed.unlockedBlueprints) && parsed.unlockedBlueprints.length > 0
        ? Array.from(new Set([...STARTER_BLUEPRINTS, ...parsed.unlockedBlueprints]))
        : [...STARTER_BLUEPRINTS]
    };

    // Migrate legacy percentage durability stacks seamlessly to numeric durability (v2)!
    let migratedDur = false;
    for (const eq of [
      loaded.loadout.primary,
      loaded.loadout.secondary,
      loaded.loadout.tertiary,
      loaded.loadout.armor,
      loaded.loadout.helmet,
      loaded.loadout.boots,
      loaded.loadout.gloves
    ]) {
      if (migrateStackDurability(eq)) migratedDur = true;
    }
    for (const list of [loaded.pocketSlots, loaded.backpackItems, loaded.safeBoxItems, loaded.stashItems]) {
      for (const s of list) {
        if (migrateStackDurability(s)) migratedDur = true;
      }
    }
    if (migratedDur) persistSave(loaded);

    // One-time Gunsmith update gift for existing players so they immediately have mods & new rifle to test!
    if (!localStorage.getItem(GUNSMITH_GIFT_KEY)) {
      localStorage.setItem(GUNSMITH_GIFT_KEY, '1');
      loaded.stashItems.unshift(
        createItemStack('sks_carbine', 1),
        createItemStack('mod_supp_pbs', 1),
        createItemStack('mod_optic_kobra', 1),
        createItemStack('mod_laser_perst', 1),
        createItemStack('mod_choke_12g', 1),
        createItemStack('ammo_762x39', 60)
      );
      persistSave(loaded);
    }

    // One-time Crafting & Blueprint starter pack for existing players!
    if (!localStorage.getItem(CRAFTING_GIFT_KEY)) {
      localStorage.setItem(CRAFTING_GIFT_KEY, '1');
      loaded.stashItems.unshift(
        createItemStack('gun_parts', 6),
        createItemStack('precision_alloy', 2),
        createItemStack('blueprint_frag', 2)
      );
      persistSave(loaded);
    }

    const safeD = getSafeBoxGridDims(loaded);
    const bpD = getBackpackGridDims(loaded);
    ensureGridLayout(loaded.safeBoxItems, safeD.cols, safeD.rows);
    ensureGridLayout(loaded.backpackItems, bpD.cols, bpD.rows);
    syncDiscoveredTrophies(loaded);

    // Ensure backward-compatible weapon durability (100%) on legacy saves
    const initWeaponDur = (s: ItemStack | null) => {
      if (s && ITEMS[s.itemId]?.weapon && s.durability === undefined) s.durability = 100;
    };
    initWeaponDur(loaded.loadout.primary);
    initWeaponDur(loaded.loadout.secondary);
    initWeaponDur(loaded.loadout.tertiary ?? null);
    for (const list of [loaded.stashItems, loaded.backpackItems, loaded.safeBoxItems, loaded.pocketSlots]) {
      for (const s of list) initWeaponDur(s);
    }

    return loaded;
  } catch {
    return createDefaultSave();
  }
}

export function persistSave(save: PlayerSave): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetPlayerSave(): PlayerSave {
  try {
    localStorage.setItem(GUNSMITH_GIFT_KEY, '1');
  } catch {
    // Ignore storage errors
  }
  const fresh = createDefaultSave();
  persistSave(fresh);
  return fresh;
}

export function getXpForNextLevel(level: number): number {
  // Exponential extraction curve: Lv.1->2 = 350, Lv.2->3 = 975, Lv.3->4 = 1780, Lv.4->5 = 2720, ...
  return Math.round(350 * Math.pow(Math.max(1, level), 1.48));
}

export function addPlayerXp(save: PlayerSave, amount: number): boolean {
  save.xp += amount;
  let leveled = false;
  while (save.xp >= getXpForNextLevel(save.level)) {
    save.xp -= getXpForNextLevel(save.level);
    save.level += 1;
    leveled = true;
  }
  return leveled;
}

export function getMaxPlayerHp(save: PlayerSave): number {
  const table = [100, 110, 120, 132, 145];
  const idx = Math.max(0, Math.min(table.length - 1, save.hideout.medbayLv - 1));
  const farmBonus = (save.hideout.farmLv ?? 0) * 10;
  return table[idx] + farmBonus;
}

export function getHideoutUpgradeDiscountMult(save: PlayerSave): number {
  const wb = Math.max(0, Math.min(3, save.hideout.workbenchLv ?? 0));
  return Math.max(0.72, +(1 - wb * 0.08).toFixed(2));
}

export function generatePostRaidBaseProduction(save: PlayerSave): ItemStack[] {
  const genLv = Math.max(0, save.hideout.generatorLv ?? 0);
  const wbLv = Math.max(0, save.hideout.workbenchLv ?? 0);
  const farmLv = Math.max(0, save.hideout.farmLv ?? 0);
  if (wbLv <= 0 && farmLv <= 0 && genLv <= 0) return [];

  if (!save.pendingBaseLoot) save.pendingBaseLoot = [];
  const generated: ItemStack[] = [];
  const extraYieldChance = genLv * 0.28;
  const pushItem = (itemId: string, count: number) => {
    if (!ITEMS[itemId] || count <= 0) return;
    generated.push(createItemStack(itemId, count));
    if (save.pendingBaseLoot!.length < 18) {
      save.pendingBaseLoot!.push(createItemStack(itemId, count));
    }
  };

  if (wbLv >= 1) {
    pushItem('gun_parts', wbLv >= 3 ? 2 : 1);
    if (wbLv >= 2 || Math.random() < extraYieldChance) {
      pushItem('scrap_bolts', wbLv >= 3 ? 2 : 1);
    }
    if (wbLv >= 3 || (wbLv >= 2 && Math.random() < 0.45 + extraYieldChance * 0.4)) {
      pushItem('precision_alloy', 1);
    }
    if (wbLv >= 2 && Math.random() < 0.4 + extraYieldChance * 0.5) {
      const apPool = ['ammo_545_bs', 'ammo_762x39_bp', 'ammo_12g_ap20', 'ammo_9x18_ap'];
      pushItem(apPool[Math.floor(Math.random() * apPool.length)], wbLv >= 3 ? 12 : 8);
    }
  }

  if (farmLv >= 1) {
    pushItem(farmLv >= 2 ? 'army_medkit' : 'ai2_medkit', 1);
    if (farmLv >= 2 || Math.random() < extraYieldChance) {
      pushItem('bandage', farmLv >= 3 ? 2 : 1);
    }
    if (farmLv >= 3 || (farmLv >= 2 && Math.random() < 0.4 + extraYieldChance * 0.5)) {
      pushItem('antirad_pills', 1);
    }
  }

  if (genLv >= 2 && Math.random() < 0.45) {
    pushItem('artifact_shard', 1);
  }

  return generated;
}

export function getSafeBoxCapacity(save: PlayerSave): number {
  const d = getSafeBoxGridDims(save);
  return d.cols * d.rows;
}

export function getStashCapacity(save: PlayerSave): number {
  const table = [36, 50, 66, 84, 108];
  const idx = Math.max(0, Math.min(table.length - 1, save.hideout.stashLv - 1));
  return table[idx];
}

export function getBackpackSlotCapacity(save: PlayerSave): number {
  const d = getBackpackGridDims(save);
  return d.cols * d.rows;
}

export function getArtifactLevel(st: ItemStack | null | undefined): number {
  if (!st || !ITEMS[st.itemId]?.artifact) return 1;
  return Math.max(1, Math.min(MAX_ARTIFACT_LV, st.artifactLv ?? 1));
}

export function getEffectiveArtifactStats(st: ItemStack): ArtifactStats | null {
  const base = ITEMS[st.itemId]?.artifact;
  if (!base) return null;
  const lv = getArtifactLevel(st);
  const tierMeta = getArtifactTierMeta(getArtifactTier(st));
  const posMult = tierMeta.statMult * (1 + (lv - 1) * 0.16);
  const radMult =
    base.radPerSec > 0
      ? Math.max(0.28, tierMeta.radPenaltyMult * Math.max(0.35, 1 - (lv - 1) * 0.08))
      : posMult;
  return {
    hpRegenPerSec: +(base.hpRegenPerSec * posMult).toFixed(2),
    speedBonus: +(base.speedBonus * posMult).toFixed(3),
    damageReductionBonus: +(base.damageReductionBonus * posMult).toFixed(3),
    bonusWeightKg: +(base.bonusWeightKg * posMult).toFixed(1),
    radPerSec: +(base.radPerSec * radMult).toFixed(2),
    glowColor: tierMeta.tier >= 6 ? tierMeta.color : base.glowColor
  };
}

export function getArtifactUpgradeCost(
  st: ItemStack
): { rubles: number; alloy: number; shards: number; nextLv: number } | null {
  const lv = getArtifactLevel(st);
  if (lv >= MAX_ARTIFACT_LV) return null;
  const rublesTable = [6000, 12000, 22000, 36000, 56000, 82000, 118000, 165000, 230000];
  const alloyTable = [0, 1, 1, 2, 2, 3, 4, 5, 7];
  const shardTable = [0, 0, 1, 1, 2, 2, 3, 4, 6];
  const idx = Math.max(0, Math.min(rublesTable.length - 1, lv - 1));
  return { rubles: rublesTable[idx], alloy: alloyTable[idx], shards: shardTable[idx], nextLv: lv + 1 };
}

export function getCombinedArtifactBonuses(save: PlayerSave): ArtifactStats {
  const acc: ArtifactStats = {
    hpRegenPerSec: 0,
    speedBonus: 0,
    damageReductionBonus: 0,
    bonusWeightKg: 0,
    radPerSec: 0,
    glowColor: '#6bf2a5'
  };
  for (const slot of [save.loadout.artifact1, save.loadout.artifact2]) {
    if (!slot) continue;
    const art = getEffectiveArtifactStats(slot);
    if (!art) continue;
    acc.hpRegenPerSec += art.hpRegenPerSec;
    acc.speedBonus += art.speedBonus;
    acc.damageReductionBonus += art.damageReductionBonus;
    acc.bonusWeightKg += art.bonusWeightKg;
    acc.radPerSec += art.radPerSec;
  }
  return acc;
}

export const TROPHY_ITEM_IDS: string[] = [
  'gold_watch',
  'gpu_card',
  'ledx_scanner',
  'nuclear_blackbox',
  'military_radio',
  'keycard_red',
  'raid_monolith_pack',
  'helmet_altyn_omega',
  'art_compass',
  'art_nightstar',
  'mod_optic_thermal'
];

export function syncDiscoveredTrophies(save: PlayerSave): number {
  const set = new Set(save.discoveredTrophies ?? []);
  const before = set.size;
  const check = (st: ItemStack | null | undefined) => {
    if (st && TROPHY_ITEM_IDS.includes(st.itemId)) set.add(st.itemId);
  };
  check(save.loadout.primary);
  check(save.loadout.secondary);
  check(save.loadout.tertiary);
  check(save.loadout.artifact1);
  check(save.loadout.artifact2);
  check(save.loadout.helmet);
  for (const list of [save.stashItems, save.safeBoxItems, save.backpackItems, save.pocketSlots]) {
    for (const s of list) check(s);
  }
  save.discoveredTrophies = Array.from(set);
  return save.discoveredTrophies.length - before;
}

export function getMaxCarryWeightKg(save: PlayerSave): number {
  const bpId = save.loadout.backpack?.itemId;
  const baseW = bpId && ITEMS[bpId]?.backpack ? ITEMS[bpId].backpack!.maxWeightKg : 16;
  const armorBonus =
    save.loadout.armor && ITEMS[save.loadout.armor.itemId]?.armor
      ? ITEMS[save.loadout.armor.itemId].armor!.bonusWeightKg
      : 0;
  const artBonus = getCombinedArtifactBonuses(save).bonusWeightKg;
  const bootBonus = save.loadout.boots ? (ITEMS[save.loadout.boots.itemId]?.boots?.bonusWeightKg ?? 0) : 0;
  const trophyBonus = save.discoveredTrophies?.length ?? 0; // +1kg max carry weight per unlocked Mythic Trophy!
  const gymBonus = (save.hideout.gymLv ?? 0) * 4; // +4kg per Tactical Shooting Range / Gym level!
  return baseW + armorBonus + artBonus + bootBonus + trophyBonus + gymBonus;
}

export function getStackWeightKg(st: ItemStack | null): number {
  if (!st) return 0;
  const def = ITEMS[st.itemId];
  if (!def) return 0;
  let w = def.weightKg * st.count;
  if (st.mods) {
    for (const modId of Object.values(st.mods)) {
      if (modId && ITEMS[modId]) w += ITEMS[modId].weightKg;
    }
  }
  return Math.round(w * 100) / 100;
}

export function getStackValueRubles(st: ItemStack | null): number {
  if (!st) return 0;
  const def = ITEMS[st.itemId];
  if (!def) return 0;
  let val = def.price * st.count;
  if ((def.armor || def.helmet || def.boots || def.gloves) && st.durability !== undefined) {
    const d = getItemDurabilityNums(st);
    const ratio = 0.4 + 0.6 * (d.cur / Math.max(1, d.max));
    val = Math.round(def.price * ratio);
  } else if (def.artifact) {
    const lv = getArtifactLevel(st);
    const tierMeta = getArtifactTierMeta(getArtifactTier(st));
    val = Math.round(def.price * tierMeta.valueMult * (1 + (lv - 1) * 0.25));
  } else if (def.attachment && (st.attachLv ?? 0) > 0) {
    val = Math.round(def.price * (1 + (st.attachLv ?? 0) * 0.18) * st.count);
  } else if (def.weapon) {
    const cond = getWeaponCondition(st);
    const ratio = 0.28 + 0.72 * (cond / 100);
    let affixValMult = 1;
    if (st.affixes) {
      for (const ax of st.affixes) {
        if (ax.valueMult) affixValMult *= ax.valueMult;
      }
    }
    const upgLvSum = getWeaponTotalUpgradeLv(st);
    val = Math.round(def.price * ratio * affixValMult * (1 + upgLvSum * 0.03));
  }
  if (st.mods) {
    for (const [slot, modId] of Object.entries(st.mods)) {
      if (modId && ITEMS[modId]) {
        const mLv = st.modLevels?.[slot as ModSlot] ?? 0;
        val += Math.round(ITEMS[modId].price * (1 + mLv * 0.18));
      }
    }
  }
  return val;
}

/**
 * Realistic Trader buyback value: Valuables ("大红/变卖物") & Artifacts cash out at 100% market value,
 * while secondhand weapons, armor, bags, attachments, ammo, and meds sell at 48% trade-in value!
 */
export function getStackSellRubles(st: ItemStack | null): number {
  if (!st) return 0;
  const def = ITEMS[st.itemId];
  if (!def) return 0;
  const full = getStackValueRubles(st);
  if (def.category === 'valuable' || def.category === 'artifact') {
    return full;
  }
  return Math.max(1, Math.round(full * 0.48));
}

export const CLASS_CN_MAP: Record<WeaponClass, string> = {
  pistol: '手枪',
  smg: '冲锋枪',
  shotgun: '霰弹枪',
  ar: '突击步枪',
  sniper: '射手与狙击枪',
  lmg: '轻重机枪'
};

export function canAttachMod(weaponId: string, modId: string): { ok: boolean; reason?: string } {
  const wDef = ITEMS[weaponId]?.weapon;
  const mDef = ITEMS[modId]?.attachment;
  if (!wDef || !mDef) return { ok: false, reason: '非有效武器或配件' };
  if (!wDef.allowedSlots.includes(mDef.slot)) {
    if (mDef.slot === 'muzzle' && wDef.silenced) {
      return { ok: false, reason: '该枪自带一体式消音管，无需额外枪口配件' };
    }
    return { ok: false, reason: `该武器不支持改装【${mDef.slotCn}】槽位` };
  }
  if (!mDef.compatibleClasses.includes(wDef.weaponClass)) {
    const allowedText = mDef.compatibleClasses.map((c) => CLASS_CN_MAP[c]).join('、');
    return { ok: false, reason: `仅适配：${allowedText}` };
  }
  return { ok: true };
}

export interface EffectiveWeaponStats {
  weaponClass: WeaponClass;
  classCn: string;
  caliber: AmmoCaliber;
  damage: number;
  pellets: number;
  burstDamage: number;
  armorPen: number;
  fireRate: number;
  rpm: number;
  magSize: number;
  reloadTime: number;
  spreadDeg: number;
  accuracyPct: number;
  rangePx: number;
  rangeMeters: number;
  falloffMinRatio: number;
  projectileSpeed: number;
  moveSpeedMult: number;
  automatic: boolean;
  silenced: boolean;
  noiseRadiusPx: number;
  noiseMeters: number;
  soundKind: 'handgun' | 'shotgun' | 'smg' | 'rifle' | 'heavy';
  spriteStyle: 'pistol' | 'revolver' | 'shotgun' | 'smg' | 'ak' | 'sniper' | 'vss' | 'lmg';
  hasLaser: boolean;
  hasOpticVisual: boolean;
  hasThermal: boolean;
  visionBonusPx: number;
  visionRangePx: number; // Final forward vision distance shaped by weapon class + optic!
  visionFovDeg: number; // Full forward vision cone angle in degrees (wider for pistol/SMG, tighter for sniper/4x!)
  visionHalfFovRad: number;
  camLeadPx: number; // Forward aim look-ahead camera shift (higher for sniper/long scopes!)
  critChanceBonus: number; // From weapon affixes
  wearMult: number; // From weapon affixes (<1 = slower wear)
  affixes: WeaponAffix[];
  installedMods: ItemDef[];
}

export function computeWeaponStats(stackOrId: ItemStack | string): EffectiveWeaponStats | null {
  const itemId = typeof stackOrId === 'string' ? stackOrId : stackOrId.itemId;
  const mods = typeof stackOrId === 'string' ? undefined : stackOrId.mods;
  const modLevels = typeof stackOrId === 'string' ? undefined : stackOrId.modLevels;
  const affixes = typeof stackOrId === 'string' ? undefined : stackOrId.affixes;
  const gunStackRef = typeof stackOrId === 'string' ? null : stackOrId;
  const w = ITEMS[itemId]?.weapon;
  if (!w) return null;

  let dmgMult = 1;
  let fireRateMult = 1;
  let rangeMult = 1;
  let spreadMult = 1;
  let noiseMult = 1;
  let reloadMult = 1;
  let magMult = 1;
  let magBonus = 0;
  let moveBonus = 0;
  let penBonus = 0;
  let critChanceBonus = 0;
  let wearMult = 1;
  let silenced = w.silenced;
  let hasLaser = false;
  let hasOpticVisual = w.spriteStyle === 'sniper' || w.spriteStyle === 'vss';
  let hasThermal = false;
  let visionBonusPx = 0;
  let visionFovDeltaDeg = 0;
  const installedMods: ItemDef[] = [];

  if (mods) {
    for (const slot of ['muzzle', 'optic', 'grip', 'mag'] as ModSlot[]) {
      const modId = mods[slot];
      if (!modId) continue;
      const mItem = ITEMS[modId];
      const baseAtt = mItem?.attachment;
      if (!mItem || !baseAtt) continue;
      const att = scaleAttachmentStatsByLv(baseAtt, modLevels?.[slot] ?? 0);
      installedMods.push(mItem);
      if (att.damageMult) dmgMult *= att.damageMult;
      if (att.fireRateMult) fireRateMult *= att.fireRateMult;
      if (att.rangeMult) rangeMult *= att.rangeMult;
      if (att.spreadMult) spreadMult *= att.spreadMult;
      if (att.noiseMult) noiseMult *= att.noiseMult;
      if (att.reloadMult) reloadMult *= att.reloadMult;
      if (att.magSizeMult) magMult *= att.magSizeMult;
      if (att.magSizeBonus) magBonus += att.magSizeBonus;
      if (att.moveSpeedBonus) moveBonus += att.moveSpeedBonus;
      if (att.armorPenBonus) penBonus += att.armorPenBonus;
      if (att.grantsSilencer) silenced = true;
      if (att.grantsLaser) hasLaser = true;
      if (att.grantsOpticVisual) hasOpticVisual = true;
      if (att.grantsThermal) hasThermal = true;
      if (att.visionBonusPx) visionBonusPx += att.visionBonusPx;
      if (att.visionFovDeltaDeg) visionFovDeltaDeg += att.visionFovDeltaDeg;
    }
  }

  if (affixes && affixes.length > 0) {
    for (const ax of affixes) {
      if (ax.damageMult) dmgMult *= ax.damageMult;
      if (ax.fireRateMult) fireRateMult *= ax.fireRateMult;
      if (ax.rangeMult) rangeMult *= ax.rangeMult;
      if (ax.spreadMult) spreadMult *= ax.spreadMult;
      if (ax.noiseMult) noiseMult *= ax.noiseMult;
      if (ax.reloadMult) reloadMult *= ax.reloadMult;
      if (ax.magSizeMult) magMult *= ax.magSizeMult;
      if (ax.armorPenBonus) penBonus += ax.armorPenBonus;
      if (ax.moveSpeedBonus) moveBonus += ax.moveSpeedBonus;
      if (ax.critChanceBonus) critChanceBonus += ax.critChanceBonus;
      if (ax.wearMult) wearMult *= ax.wearMult;
    }
  }

  // Per-weapon individual attribute upgrades (Lv.0..10 per stat!)
  if (gunStackRef?.gunUpgrades) {
    const uDmg = getWeaponStatLv(gunStackRef, 'damage');
    const uRof = getWeaponStatLv(gunStackRef, 'fireRate');
    const uRng = getWeaponStatLv(gunStackRef, 'range');
    const uAcc = getWeaponStatLv(gunStackRef, 'accuracy');
    const uRel = getWeaponStatLv(gunStackRef, 'reload');
    const uMag = getWeaponStatLv(gunStackRef, 'mag');
    const uNoi = getWeaponStatLv(gunStackRef, 'noise');
    const uMob = getWeaponStatLv(gunStackRef, 'mobility');
    const uDur = getWeaponStatLv(gunStackRef, 'durability');
    if (uDmg > 0) dmgMult *= 1 + uDmg * 0.04;
    if (uRof > 0) fireRateMult /= 1 + uRof * 0.03;
    if (uRng > 0) rangeMult *= 1 + uRng * 0.04;
    if (uAcc > 0) spreadMult *= Math.max(0.45, 1 - uAcc * 0.045);
    if (uRel > 0) reloadMult *= Math.max(0.50, 1 - uRel * 0.04);
    if (uMag > 0) {
      magMult *= 1 + uMag * 0.04;
      magBonus += Math.floor(uMag / 3);
    }
    if (uNoi > 0) noiseMult *= Math.max(0.45, 1 - uNoi * 0.045);
    if (uMob > 0) moveBonus += uMob * 0.012;
    if (uDur > 0) wearMult *= Math.max(0.30, 1 - uDur * 0.07);
  }

  const damage = Math.round(w.damage * dmgMult);
  const fireRate = Math.max(0.05, +(w.fireRate * fireRateMult).toFixed(3));
  const rpm = Math.round(60 / fireRate);
  const magSize = Math.max(1, Math.round(w.magSize * magMult) + magBonus);
  const reloadTime = Math.max(0.55, +(w.reloadTime * reloadMult).toFixed(2));
  const spreadDeg = Math.max(0.3, +(w.spreadDeg * spreadMult).toFixed(1));
  const accuracyPct = Math.round(Math.max(25, Math.min(99, 100 - spreadDeg * 4.5)));
  const rangePx = Math.round(w.rangePx * rangeMult);
  const rangeMeters = Math.round(rangePx / 18);
  const noiseRadiusPx = Math.round(w.noiseRadiusPx * noiseMult);
  const noiseMeters = Math.max(3, Math.round(noiseRadiusPx / 18));
  const armorPen = Math.min(6, Math.max(1, w.armorPen + penBonus));
  const moveSpeedMult = +(w.moveSpeedMult + moveBonus).toFixed(2);

  // Weapon-class + Optic Vision Geometry (Snipers see far with tight FOV & camera lead; Pistols/SMGs/Shotguns see wide!)
  const classVisionBase: Record<WeaponClass, { range: number; fovDeg: number; lead: number }> = {
    pistol: { range: 410, fovDeg: 144, lead: 12 },
    shotgun: { range: 425, fovDeg: 138, lead: 16 },
    smg: { range: 435, fovDeg: 134, lead: 18 },
    ar: { range: 500, fovDeg: 112, lead: 28 },
    lmg: { range: 520, fovDeg: 100, lead: 32 },
    sniper: { range: 640, fovDeg: 72, lead: 48 }
  };
  const cv = classVisionBase[w.weaponClass];
  const visionRangePx = Math.max(320, Math.min(820, Math.round(cv.range + visionBonusPx)));
  const visionFovDeg = Math.max(44, Math.min(160, Math.round(cv.fovDeg + visionFovDeltaDeg)));
  const visionHalfFovRad = (visionFovDeg * 0.5 * Math.PI) / 180;
  const camLeadPx = Math.max(8, Math.min(68, Math.round(cv.lead + Math.max(0, visionBonusPx * 0.14))));

  return {
    weaponClass: w.weaponClass,
    classCn: w.classCn,
    caliber: w.caliber,
    damage,
    pellets: w.pellets,
    burstDamage: damage * w.pellets,
    armorPen,
    fireRate,
    rpm,
    magSize,
    reloadTime,
    spreadDeg,
    accuracyPct,
    rangePx,
    rangeMeters,
    falloffMinRatio: w.falloffMinRatio,
    projectileSpeed: Math.round(w.projectileSpeed * Math.sqrt(rangeMult)),
    moveSpeedMult,
    automatic: w.automatic,
    silenced,
    noiseRadiusPx,
    noiseMeters,
    soundKind: w.soundKind,
    spriteStyle: w.spriteStyle,
    hasLaser,
    hasOpticVisual,
    hasThermal,
    visionBonusPx,
    visionRangePx,
    visionFovDeg,
    visionHalfFovRad,
    camLeadPx,
    critChanceBonus,
    wearMult,
    affixes: affixes ?? [],
    installedMods
  };
}

export function getCurrentCarryWeightKg(save: PlayerSave): number {
  let total = 0;
  for (const eq of [
    save.loadout.primary,
    save.loadout.secondary,
    save.loadout.tertiary ?? null,
    save.loadout.armor,
    save.loadout.helmet ?? null,
    save.loadout.boots ?? null,
    save.loadout.gloves ?? null,
    save.loadout.backpack,
    save.loadout.artifact1,
    save.loadout.artifact2
  ]) {
    total += getStackWeightKg(eq);
  }
  for (const s of save.pocketSlots) total += getStackWeightKg(s);
  for (const s of save.backpackItems) total += getStackWeightKg(s);
  for (const s of save.safeBoxItems) total += getStackWeightKg(s);
  return Math.round(total * 10) / 10;
}

export function tryStoreInSpatialGrid(
  list: ItemStack[],
  cols: number,
  rows: number,
  incoming: ItemStack,
  preferX?: number,
  preferY?: number,
  preferRotated = false
): boolean {
  const def = ITEMS[incoming.itemId];
  if (!def) return false;

  ensureGridLayout(list, cols, rows);

  // Merge stackable items first (unless explicit manual grid placement was requested)
  if (def.maxStack > 1 && preferX === undefined && preferY === undefined) {
    for (const existing of list) {
      if (incoming.count <= 0) return true;
      if (
        existing.itemId === incoming.itemId &&
        existing.count < def.maxStack &&
        (existing.attachLv ?? 0) === (incoming.attachLv ?? 0) &&
        (existing.artifactTier ?? 3) === (incoming.artifactTier ?? 3)
      ) {
        const space = def.maxStack - existing.count;
        const move = Math.min(space, incoming.count);
        existing.count += move;
        incoming.count -= move;
      }
    }
  }

  while (incoming.count > 0) {
    let spot: { x: number; y: number; rotated: boolean } | null = null;
    if (preferX !== undefined && preferY !== undefined) {
      const { w, h } = getItemGridSize(incoming.itemId, preferRotated);
      if (canPlaceInGrid(list, cols, rows, preferX, preferY, w, h)) {
        spot = { x: preferX, y: preferY, rotated: preferRotated };
      } else {
        // Explicit target cell was blocked
        return false;
      }
      preferX = undefined;
      preferY = undefined;
    } else {
      spot = findFreeGridSpot(list, cols, rows, incoming.itemId, undefined, preferRotated);
    }

    if (!spot) return false;
    const chunk = Math.min(incoming.count, def.maxStack);
    list.push({
      ...incoming,
      uid: makeUid(),
      count: chunk,
      inspected: true,
      gridX: spot.x,
      gridY: spot.y,
      rotated: spot.rotated
    });
    incoming.count -= chunk;
  }
  return true;
}

/**
 * Adds an item stack into a target container array, merging with existing stacks first.
 * Returns true if completely stored; mutates `incoming.count` if partially merged.
 */
export function tryStoreInList(list: ItemStack[], maxSlots: number, incoming: ItemStack): boolean {
  const def = ITEMS[incoming.itemId];
  if (!def) return false;

  if (def.maxStack > 1) {
    for (const existing of list) {
      if (incoming.count <= 0) return true;
      if (
        existing.itemId === incoming.itemId &&
        existing.count < def.maxStack &&
        (existing.attachLv ?? 0) === (incoming.attachLv ?? 0) &&
        (existing.artifactTier ?? 3) === (incoming.artifactTier ?? 3)
      ) {
        const space = def.maxStack - existing.count;
        const move = Math.min(space, incoming.count);
        existing.count += move;
        incoming.count -= move;
      }
    }
  }

  while (incoming.count > 0) {
    if (list.length >= maxSlots) return false;
    const chunk = Math.min(incoming.count, def.maxStack);
    list.push({
      ...incoming,
      uid: makeUid(),
      count: chunk,
      inspected: true
    });
    incoming.count -= chunk;
  }
  return true;
}

/**
 * Counts reserve ammo across pockets & backpack during a raid
 */
export function getDefaultAmmoIdForCaliber(caliber: AmmoCaliber): string {
  const found = Object.values(ITEMS).find(
    (it) => it.category === 'ammo' && it.caliber === caliber && (it.ammoTier?.tierRank ?? 1) === 1
  );
  return found?.id ?? `ammo_${caliber}`;
}

export function getAvailableAmmoIdsForCaliber(save: PlayerSave, caliber: AmmoCaliber): string[] {
  const ids = new Set<string>();
  for (const list of [save.pocketSlots, save.backpackItems]) {
    for (const it of list) {
      const def = ITEMS[it.itemId];
      if (def?.category === 'ammo' && def.caliber === caliber && it.count > 0) {
        ids.add(it.itemId);
      }
    }
  }
  return Array.from(ids).sort(
    (a, b) => (ITEMS[a]?.ammoTier?.tierRank ?? 1) - (ITEMS[b]?.ammoTier?.tierRank ?? 1)
  );
}

export function countReserveAmmo(save: PlayerSave, caliber: AmmoCaliber, ammoId?: string): number {
  let sum = 0;
  for (const list of [save.pocketSlots, save.backpackItems]) {
    for (const it of list) {
      if (ammoId) {
        if (it.itemId === ammoId) sum += it.count;
      } else if (ITEMS[it.itemId]?.caliber === caliber) {
        sum += it.count;
      }
    }
  }
  return sum;
}

/**
 * Consumes reserve ammo from pockets/backpack when reloading (strictly matching preferred tier first,
 * falling back to another owned tier of the same caliber if the preferred type is depleted!).
 */
export function consumeReserveAmmoByPreference(
  save: PlayerSave,
  caliber: AmmoCaliber,
  preferredAmmoId: string | undefined,
  needed: number
): { taken: number; usedAmmoId: string; switched: boolean } {
  const targetId =
    preferredAmmoId && ITEMS[preferredAmmoId]?.caliber === caliber
      ? preferredAmmoId
      : getDefaultAmmoIdForCaliber(caliber);

  const takeFromId = (ammoId: string, maxTake: number): number => {
    let taken = 0;
    for (const list of [save.pocketSlots, save.backpackItems]) {
      for (let i = list.length - 1; i >= 0; i--) {
        if (taken >= maxTake) break;
        const it = list[i];
        if (it.itemId === ammoId) {
          const use = Math.min(it.count, maxTake - taken);
          it.count -= use;
          taken += use;
          if (it.count <= 0) list.splice(i, 1);
        }
      }
    }
    return taken;
  };

  const first = takeFromId(targetId, needed);
  if (first > 0) {
    return { taken: first, usedAmmoId: targetId, switched: false };
  }

  // Fallback to any other available tier of the same caliber
  const avail = getAvailableAmmoIdsForCaliber(save, caliber).filter((id) => id !== targetId);
  for (const altId of avail) {
    const got = takeFromId(altId, needed);
    if (got > 0) {
      return { taken: got, usedAmmoId: altId, switched: true };
    }
  }

  return { taken: 0, usedAmmoId: targetId, switched: false };
}

export function refundAmmoToInventory(save: PlayerSave, ammoId: string, count: number): boolean {
  if (count <= 0 || !ITEMS[ammoId]) return true;
  const maxStack = ITEMS[ammoId].maxStack || 60;
  let rem = count;
  for (const list of [save.pocketSlots, save.backpackItems]) {
    for (const it of list) {
      if (rem <= 0) break;
      if (it.itemId === ammoId && it.count < maxStack) {
        const add = Math.min(maxStack - it.count, rem);
        it.count += add;
        rem -= add;
      }
    }
  }
  if (rem > 0) {
    const bpD = getBackpackGridDims(save);
    if (tryStoreInSpatialGrid(save.backpackItems, bpD.cols, bpD.rows, createItemStack(ammoId, rem))) {
      rem = 0;
    } else if (tryStoreInList(save.pocketSlots, 4, createItemStack(ammoId, rem))) {
      rem = 0;
    }
  }
  return rem === 0;
}

/**
 * Consumes reserve ammo from pockets/backpack when reloading
 */
export function consumeReserveAmmo(save: PlayerSave, caliber: AmmoCaliber, needed: number): number {
  return consumeReserveAmmoByPreference(save, caliber, undefined, needed).taken;
}

/**
 * Applies Tarkov / Delta Force raid death penalty:
 * - Safe Box items are 100% preserved!
 * - Carried loadout, pockets & backpack are lost in the Zone.
 * - Sidorovich supplies an emergency Makarov starter kit if player has no weapon left!
 */
export function applyRaidDeathPenalty(save: PlayerSave): boolean {
  save.loadout.primary = null;
  save.loadout.secondary = null;
  save.loadout.tertiary = null;
  save.loadout.armor = null;
  save.loadout.helmet = null;
  save.loadout.boots = null;
  save.loadout.gloves = null;
  save.loadout.backpack = null;
  save.loadout.artifact1 = null;
  save.loadout.artifact2 = null;
  save.pocketSlots = [];
  save.backpackItems = [];

  const hasWeaponInStash = save.stashItems.some((s) => ITEMS[s.itemId]?.category === 'weapon');
  let grantedRelief = false;
  if (!hasWeaponInStash) {
    save.loadout.secondary = createItemStack('pm_makarov', 1);
    save.loadout.backpack = createItemStack('sling_bag', 1);
    save.pocketSlots.push(createItemStack('bandage', 2), createItemStack('ai2_medkit', 1));
    save.backpackItems.push(createItemStack('ammo_9x18', 48));
    const bpD = getBackpackGridDims(save);
    ensureGridLayout(save.backpackItems, bpD.cols, bpD.rows);
    grantedRelief = true;
  }
  persistSave(save);
  return grantedRelief;
}

import { ITEMS } from '../data/items';
import { AmmoCaliber, ArtifactStats, ItemStack, PlayerSave } from '../types/game';

const STORAGE_KEY = 'pocket_zone_extraction_save_v1';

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
  }
  if (def?.armor) {
    stack.durability = def.armor.maxDurability;
  }
  return stack;
}

export function createDefaultSave(): PlayerSave {
  return {
    rubles: 12500,
    level: 1,
    xp: 0,
    raidsPlayed: 0,
    raidsExtracted: 0,
    totalKills: 0,
    bestRaidValue: 0,
    loadout: {
      primary: createItemStack('toz34', 1),
      secondary: createItemStack('pm_makarov', 1),
      armor: createItemStack('bandit_jacket', 1),
      backpack: createItemStack('sling_bag', 1),
      artifact1: null,
      artifact2: null
    },
    pocketSlots: [
      createItemStack('ai2_medkit', 2),
      createItemStack('bandage', 3),
      createItemStack('antirad_vodka', 2),
      createItemStack('frag_grenade', 1)
    ],
    backpackItems: [
      createItemStack('ammo_12g', 24),
      createItemStack('ammo_9x18', 48)
    ],
    safeBoxItems: [],
    stashItems: [
      createItemStack('aks74u', 1),
      createItemStack('ammo_545', 90),
      createItemStack('ammo_12g', 24),
      createItemStack('ammo_9x18', 60),
      createItemStack('ai2_medkit', 2),
      createItemStack('bandage', 3),
      createItemStack('tushonka', 2)
    ],
    hideout: {
      medbayLv: 1,
      safeBoxLv: 1,
      stashLv: 1,
      scannerLv: 1
    },
    questProgress: {},
    completedQuests: [],
    touchMode: 'auto'
  };
}

export function loadPlayerSave(): PlayerSave {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<PlayerSave>;
    const def = createDefaultSave();
    return {
      ...def,
      ...parsed,
      loadout: { ...def.loadout, ...(parsed.loadout ?? {}) },
      hideout: { ...def.hideout, ...(parsed.hideout ?? {}) },
      pocketSlots: Array.isArray(parsed.pocketSlots) ? parsed.pocketSlots : def.pocketSlots,
      backpackItems: Array.isArray(parsed.backpackItems) ? parsed.backpackItems : def.backpackItems,
      safeBoxItems: Array.isArray(parsed.safeBoxItems) ? parsed.safeBoxItems : def.safeBoxItems,
      stashItems: Array.isArray(parsed.stashItems) ? parsed.stashItems : def.stashItems
    };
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
  const fresh = createDefaultSave();
  persistSave(fresh);
  return fresh;
}

export function getXpForNextLevel(level: number): number {
  return 180 + (level - 1) * 140;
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
  return 100 + (save.hideout.medbayLv - 1) * 20;
}

export function getSafeBoxCapacity(save: PlayerSave): number {
  return save.hideout.safeBoxLv === 1 ? 2 : save.hideout.safeBoxLv === 2 ? 4 : 6;
}

export function getStashCapacity(save: PlayerSave): number {
  return save.hideout.stashLv === 1 ? 42 : save.hideout.stashLv === 2 ? 66 : 96;
}

export function getBackpackSlotCapacity(save: PlayerSave): number {
  const bpId = save.loadout.backpack?.itemId;
  const bpDef = bpId ? ITEMS[bpId]?.backpack : undefined;
  return bpDef ? bpDef.slots : 8;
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
    const art = ITEMS[slot.itemId]?.artifact;
    if (!art) continue;
    acc.hpRegenPerSec += art.hpRegenPerSec;
    acc.speedBonus += art.speedBonus;
    acc.damageReductionBonus += art.damageReductionBonus;
    acc.bonusWeightKg += art.bonusWeightKg;
    acc.radPerSec += art.radPerSec;
  }
  return acc;
}

export function getMaxCarryWeightKg(save: PlayerSave): number {
  const bpId = save.loadout.backpack?.itemId;
  const baseW = bpId && ITEMS[bpId]?.backpack ? ITEMS[bpId].backpack!.maxWeightKg : 16;
  const armorBonus =
    save.loadout.armor && ITEMS[save.loadout.armor.itemId]?.armor
      ? ITEMS[save.loadout.armor.itemId].armor!.bonusWeightKg
      : 0;
  const artBonus = getCombinedArtifactBonuses(save).bonusWeightKg;
  return baseW + armorBonus + artBonus;
}

export function getStackWeightKg(st: ItemStack | null): number {
  if (!st) return 0;
  const def = ITEMS[st.itemId];
  return def ? def.weightKg * st.count : 0;
}

export function getStackValueRubles(st: ItemStack | null): number {
  if (!st) return 0;
  const def = ITEMS[st.itemId];
  if (!def) return 0;
  if (def.armor && st.durability !== undefined) {
    const ratio = 0.4 + 0.6 * (st.durability / def.armor.maxDurability);
    return Math.round(def.price * ratio);
  }
  return def.price * st.count;
}

export function getCurrentCarryWeightKg(save: PlayerSave): number {
  let total = 0;
  for (const eq of [
    save.loadout.primary,
    save.loadout.secondary,
    save.loadout.armor,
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
      if (existing.itemId === incoming.itemId && existing.count < def.maxStack) {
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
export function countReserveAmmo(save: PlayerSave, caliber: AmmoCaliber): number {
  let sum = 0;
  for (const list of [save.pocketSlots, save.backpackItems]) {
    for (const it of list) {
      if (ITEMS[it.itemId]?.caliber === caliber) sum += it.count;
    }
  }
  return sum;
}

/**
 * Consumes reserve ammo from pockets/backpack when reloading
 */
export function consumeReserveAmmo(save: PlayerSave, caliber: AmmoCaliber, needed: number): number {
  let taken = 0;
  for (const list of [save.pocketSlots, save.backpackItems]) {
    for (let i = list.length - 1; i >= 0; i--) {
      if (taken >= needed) break;
      const it = list[i];
      if (ITEMS[it.itemId]?.caliber === caliber) {
        const use = Math.min(it.count, needed - taken);
        it.count -= use;
        taken += use;
        if (it.count <= 0) list.splice(i, 1);
      }
    }
  }
  return taken;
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
  save.loadout.armor = null;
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
    grantedRelief = true;
  }
  persistSave(save);
  return grantedRelief;
}

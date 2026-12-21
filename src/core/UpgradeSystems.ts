import {
  ArtifactQualityTier,
  AttachmentStats,
  ItemStack,
  WeaponUpgradeStatKey
} from '../types/game';

// ===================== 1. WEAPON INDIVIDUAL STAT UPGRADES (Lv.0..10) =====================
export const MAX_GUN_STAT_LV = 10;

export interface WeaponUpgradeStatMeta {
  key: WeaponUpgradeStatKey;
  label: string;
  shortTag: string;
  color: string;
  effectPerLv: string;
}

export const WEAPON_UPGRADE_STAT_LIST: WeaponUpgradeStatMeta[] = [
  { key: 'damage', label: '威力 / 伤害', shortTag: '威力', color: '#e06358', effectPerLv: '+4%/级' },
  { key: 'fireRate', label: '射速 / 循环', shortTag: '射速', color: '#e6b44c', effectPerLv: '+3%/级' },
  { key: 'range', label: '有效射程', shortTag: '射程', color: '#639cd6', effectPerLv: '+4%/级' },
  { key: 'accuracy', label: '精准 / 散布', shortTag: '精准', color: '#69c983', effectPerLv: '散布-4.5%/级' },
  { key: 'reload', label: '换弹速度', shortTag: '换弹', color: '#7de2ff', effectPerLv: '耗时-4%/级' },
  { key: 'mag', label: '弹匣容量', shortTag: '弹匣', color: '#a882e8', effectPerLv: '+4%/级' },
  { key: 'noise', label: '消音 / 降噪', shortTag: '降噪', color: '#67c4d1', effectPerLv: '噪音-4.5%/级' },
  { key: 'mobility', label: '机动 / 人体工学', shortTag: '机动', color: '#7cc994', effectPerLv: '移速+1.2%/级' },
  { key: 'durability', label: '耐用 / 耐久上限', shortTag: '耐用', color: '#f0b86e', effectPerLv: '上限+12%·磨损-7%' }
];

export function getWeaponStatLv(st: ItemStack | null | undefined, key: WeaponUpgradeStatKey): number {
  if (!st?.gunUpgrades) return 0;
  return Math.max(0, Math.min(MAX_GUN_STAT_LV, Math.floor(st.gunUpgrades[key] ?? 0)));
}

export function getWeaponTotalUpgradeLv(st: ItemStack | null | undefined): number {
  if (!st?.gunUpgrades) return 0;
  let sum = 0;
  for (const m of WEAPON_UPGRADE_STAT_LIST) {
    sum += getWeaponStatLv(st, m.key);
  }
  return sum;
}

export function getWeaponStatUpgradeCost(currentLv: number): {
  rubles: number;
  parts: number;
  bolts: number;
  alloy: number;
  nextLv: number;
} | null {
  const lv = Math.max(0, Math.floor(currentLv));
  if (lv >= MAX_GUN_STAT_LV) return null;
  const rubles = [1800, 3200, 5200, 8000, 12000, 18000, 26000, 38000, 54000, 75000][lv] ?? 75000;
  const parts = lv < 3 ? 1 : lv < 6 ? 2 : lv < 8 ? 3 : 4;
  const bolts = lv < 4 ? 1 : lv < 7 ? 2 : 3;
  const alloy = lv < 5 ? 0 : lv < 8 ? 1 : lv < 9 ? 2 : 3;
  return { rubles, parts, bolts, alloy, nextLv: lv + 1 };
}

// ===================== 2. ATTACHMENT ENHANCEMENT (Lv.0..10) =====================
export const MAX_ATTACH_LV = 10;

export function getAttachLv(st: ItemStack | null | undefined): number {
  if (!st) return 0;
  return Math.max(0, Math.min(MAX_ATTACH_LV, Math.floor(st.attachLv ?? 0)));
}

export function getAttachUpgradeCost(currentLv: number): {
  rubles: number;
  parts: number;
  alloy: number;
  nextLv: number;
} | null {
  const lv = Math.max(0, Math.floor(currentLv));
  if (lv >= MAX_ATTACH_LV) return null;
  const rubles = [1200, 2400, 4000, 6200, 9200, 13500, 19500, 28000, 40000, 56000][lv] ?? 56000;
  const parts = lv < 3 ? 1 : lv < 7 ? 2 : 3;
  const alloy = lv < 5 ? 0 : lv < 8 ? 1 : 2;
  return { rubles, parts, alloy, nextLv: lv + 1 };
}

/**
 * Scales every positive bonus of an attachment by +8% per enhancement level (up to +80% at Lv.10!).
 * Penalties (if any, e.g. heavy drum mag slowing reload or move speed) stay mild and never worsen.
 */
export function scaleAttachmentStatsByLv(att: AttachmentStats, rawLv: number): AttachmentStats {
  const lv = Math.max(0, Math.min(MAX_ATTACH_LV, Math.floor(rawLv)));
  if (lv <= 0) return att;
  const boost = 1 + lv * 0.08;

  const scaleGoodMultAbove1 = (v?: number) => {
    if (v === undefined) return undefined;
    if (v > 1) return +(1 + (v - 1) * boost).toFixed(3);
    return v;
  };
  const scaleGoodMultBelow1 = (v?: number) => {
    if (v === undefined) return undefined;
    if (v < 1) return +Math.max(0.25, 1 - (1 - v) * boost).toFixed(3);
    return v;
  };

  return {
    ...att,
    damageMult: scaleGoodMultAbove1(att.damageMult),
    fireRateMult: scaleGoodMultBelow1(att.fireRateMult),
    rangeMult: scaleGoodMultAbove1(att.rangeMult),
    spreadMult: scaleGoodMultBelow1(att.spreadMult),
    noiseMult: scaleGoodMultBelow1(att.noiseMult),
    reloadMult: scaleGoodMultBelow1(att.reloadMult),
    magSizeMult: scaleGoodMultAbove1(att.magSizeMult),
    magSizeBonus:
      att.magSizeBonus && att.magSizeBonus > 0
        ? Math.round(att.magSizeBonus * boost)
        : att.magSizeBonus,
    moveSpeedBonus:
      att.moveSpeedBonus && att.moveSpeedBonus > 0
        ? +(att.moveSpeedBonus * boost).toFixed(3)
        : att.moveSpeedBonus,
    armorPenBonus:
      att.armorPenBonus && att.armorPenBonus > 0
        ? att.armorPenBonus + (lv >= 7 ? 1 : 0)
        : att.armorPenBonus,
    visionBonusPx:
      att.visionBonusPx && att.visionBonusPx > 0
        ? Math.round(att.visionBonusPx * boost)
        : att.visionBonusPx
  };
}

export function formatAttachmentSummary(att: AttachmentStats): string {
  const parts: string[] = [];
  if (att.damageMult && att.damageMult !== 1)
    parts.push(`伤${att.damageMult > 1 ? '+' : ''}${Math.round((att.damageMult - 1) * 100)}%`);
  if (att.fireRateMult && att.fireRateMult !== 1)
    parts.push(`射速${att.fireRateMult < 1 ? '+' : ''}${Math.round((1 / att.fireRateMult - 1) * 100)}%`);
  if (att.rangeMult && att.rangeMult !== 1)
    parts.push(`射程${att.rangeMult > 1 ? '+' : ''}${Math.round((att.rangeMult - 1) * 100)}%`);
  if (att.spreadMult && att.spreadMult !== 1)
    parts.push(`散布${att.spreadMult < 1 ? '-' : '+'}${Math.round(Math.abs(1 - att.spreadMult) * 100)}%`);
  if (att.noiseMult && att.noiseMult !== 1)
    parts.push(`噪音-${Math.round((1 - att.noiseMult) * 100)}%`);
  if (att.reloadMult && att.reloadMult !== 1)
    parts.push(`换弹${att.reloadMult < 1 ? '-' : '+'}${Math.round(Math.abs(1 - att.reloadMult) * 100)}%`);
  if (att.magSizeMult && att.magSizeMult !== 1)
    parts.push(`弹容+${Math.round((att.magSizeMult - 1) * 100)}%`);
  if (att.magSizeBonus) parts.push(`弹容+${att.magSizeBonus}`);
  if (att.moveSpeedBonus && att.moveSpeedBonus > 0)
    parts.push(`机动+${Math.round(att.moveSpeedBonus * 100)}%`);
  if (att.armorPenBonus) parts.push(`穿甲+${att.armorPenBonus}`);
  if (att.visionBonusPx && att.visionBonusPx > 0) parts.push(`视野+${Math.round(att.visionBonusPx / 18)}m`);
  if (att.grantsThermal) parts.push('热成像');
  if (att.grantsLaser) parts.push('激光');
  return parts.join(' · ') || '基础改装';
}

// ===================== 2.5 NUMERIC DURABILITY & GEAR REINFORCEMENT (Lv.0..10) =====================
export const MAX_GEAR_DUR_LV = 10;

export const RARITY_DUR_MULT: Record<string, number> = {
  common: 1.0,
  uncommon: 1.25,
  rare: 1.55,
  epic: 1.95,
  legendary: 2.45,
  mythic: 3.1
};

export const WEAPON_BASE_DURABILITY: Record<string, number> = {
  pistol: 1200,
  shotgun: 950,
  smg: 1650,
  ar: 1850,
  sniper: 1050,
  lmg: 2500
};

export function getGearDurLv(st: ItemStack | null | undefined): number {
  if (!st) return 0;
  return Math.max(0, Math.min(MAX_GEAR_DUR_LV, Math.floor(st.durLv ?? 0)));
}

export function getGearDurUpgradeCost(currentLv: number): {
  rubles: number;
  parts: number;
  bolts: number;
  alloy: number;
  nextLv: number;
} | null {
  const lv = Math.max(0, Math.floor(currentLv));
  if (lv >= MAX_GEAR_DUR_LV) return null;
  const rubles = [1500, 2800, 4600, 7200, 10800, 16000, 23000, 33000, 47000, 66000][lv] ?? 66000;
  const parts = lv < 4 ? 1 : lv < 8 ? 2 : 3;
  const bolts = lv < 3 ? 1 : lv < 6 ? 2 : 3;
  const alloy = lv < 4 ? 0 : lv < 7 ? 1 : lv < 9 ? 2 : 3;
  return { rubles, parts, bolts, alloy, nextLv: lv + 1 };
}

// ===================== 3. ARTIFACT 9-TIER FUSION QUALITY & Lv.1..10 =====================
export const MAX_ARTIFACT_LV = 10;

export interface ArtifactTierMeta {
  tier: ArtifactQualityTier;
  name: string;
  shortName: string;
  color: string;
  border: string;
  bg: string;
  statMult: number;
  radPenaltyMult: number;
  valueMult: number;
}

export const ARTIFACT_QUALITY_TIERS: ArtifactTierMeta[] = [
  { tier: 0, name: '神器碎片', shortName: '碎片', color: '#8f9ca6', border: '#53616b', bg: 'rgba(143,156,166,0.10)', statMult: 0.42, radPenaltyMult: 1.15, valueMult: 0.30 },
  { tier: 1, name: '神器部件', shortName: '部件', color: '#9fb89f', border: '#5e765e', bg: 'rgba(159,184,159,0.11)', statMult: 0.60, radPenaltyMult: 1.08, valueMult: 0.50 },
  { tier: 2, name: '残破神器', shortName: '残破', color: '#b7b59e', border: '#75735d', bg: 'rgba(183,181,158,0.12)', statMult: 0.78, radPenaltyMult: 1.04, valueMult: 0.75 },
  { tier: 3, name: '普通神器', shortName: '普通', color: '#dce6df', border: '#7d8f83', bg: 'rgba(220,230,223,0.10)', statMult: 1.00, radPenaltyMult: 1.00, valueMult: 1.00 },
  { tier: 4, name: '精致神器', shortName: '精致', color: '#74e08a', border: '#3d9953', bg: 'rgba(116,224,138,0.13)', statMult: 1.28, radPenaltyMult: 0.90, valueMult: 1.45 },
  { tier: 5, name: '稀有神器', shortName: '稀有', color: '#5db7ff', border: '#2e7bbd', bg: 'rgba(93,183,255,0.14)', statMult: 1.62, radPenaltyMult: 0.80, valueMult: 2.10 },
  { tier: 6, name: '史诗神器', shortName: '史诗', color: '#c084fc', border: '#844bb8', bg: 'rgba(192,132,252,0.15)', statMult: 2.05, radPenaltyMult: 0.70, valueMult: 3.10 },
  { tier: 7, name: '传说神器', shortName: '传说', color: '#ffba49', border: '#b87d1c', bg: 'rgba(255,186,73,0.16)', statMult: 2.60, radPenaltyMult: 0.60, valueMult: 4.60 },
  { tier: 8, name: '创世神器', shortName: '创世', color: '#ff5a7a', border: '#d92f56', bg: 'rgba(255,90,122,0.18)', statMult: 3.30, radPenaltyMult: 0.45, valueMult: 7.00 }
];

export function getArtifactTier(st: ItemStack | null | undefined): ArtifactQualityTier {
  if (!st) return 3;
  const raw = st.artifactTier ?? 3;
  return Math.max(0, Math.min(8, Math.floor(raw))) as ArtifactQualityTier;
}

export function getArtifactTierMeta(tier: ArtifactQualityTier): ArtifactTierMeta {
  return ARTIFACT_QUALITY_TIERS[Math.max(0, Math.min(8, tier))] ?? ARTIFACT_QUALITY_TIERS[3];
}

export function getArtifactSameTierFuseFee(tier: ArtifactQualityTier): {
  rubles: number;
  alloy: number;
  nextTier: ArtifactQualityTier;
} | null {
  if (tier >= 8) return null;
  const rublesTable = [2500, 4500, 7500, 12000, 22000, 42000, 78000, 145000];
  const alloyTable = [0, 0, 1, 1, 2, 3, 5, 8];
  return {
    rubles: rublesTable[tier] ?? 145000,
    alloy: alloyTable[tier] ?? 8,
    nextTier: (tier + 1) as ArtifactQualityTier
  };
}

export function getArtifactDirectFuseCost(tier: ArtifactQualityTier): {
  rubles: number;
  shards: number;
  parts: number;
  alloy: number;
  nextTier: ArtifactQualityTier;
} | null {
  if (tier >= 8) return null;
  const table: Array<{ rubles: number; shards: number; parts: number; alloy: number }> = [
    { rubles: 3500, shards: 3, parts: 0, alloy: 0 }, // 碎片 → 部件
    { rubles: 6500, shards: 4, parts: 1, alloy: 0 }, // 部件 → 残破
    { rubles: 11000, shards: 4, parts: 2, alloy: 1 }, // 残破 → 普通
    { rubles: 18000, shards: 5, parts: 3, alloy: 1 }, // 普通 → 精致
    { rubles: 32000, shards: 6, parts: 4, alloy: 2 }, // 精致 → 稀有
    { rubles: 58000, shards: 8, parts: 6, alloy: 3 }, // 稀有 → 史诗
    { rubles: 105000, shards: 10, parts: 8, alloy: 5 }, // 史诗 → 传说
    { rubles: 190000, shards: 14, parts: 12, alloy: 8 } // 传说 → 创世
  ];
  return { ...table[tier], nextTier: (tier + 1) as ArtifactQualityTier };
}

export function getArtifactSalvageYield(
  tier: ArtifactQualityTier,
  lv: number
): { shards: number; parts: number } {
  const shardBase = [1, 2, 3, 4, 5, 7, 10, 14, 20][tier] ?? 4;
  const partBase = [0, 1, 1, 2, 3, 4, 6, 9, 14][tier] ?? 2;
  const extraShards = Math.max(0, lv - 1);
  return { shards: shardBase + extraShards, parts: partBase + Math.floor((lv - 1) / 3) };
}

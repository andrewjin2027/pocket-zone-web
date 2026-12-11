export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';

export type ItemCategory =
  | 'weapon'
  | 'armor'
  | 'backpack'
  | 'artifact'
  | 'ammo'
  | 'med'
  | 'valuable'
  | 'throwable';

export type AmmoCaliber = '9x18' | '12g' | '545' | '9x39' | '762x54';

export interface WeaponStats {
  caliber: AmmoCaliber;
  damage: number;
  pellets: number;
  fireRate: number; // seconds between shots
  magSize: number;
  reloadTime: number;
  spreadDeg: number;
  rangePx: number;
  projectileSpeed: number;
  automatic: boolean;
  silenced: boolean;
  noiseRadiusPx: number;
  soundKind: 'handgun' | 'shotgun' | 'smg' | 'rifle' | 'heavy';
  spriteStyle: 'pistol' | 'shotgun' | 'smg' | 'ak' | 'sniper' | 'vss';
}

export interface ArmorStats {
  damageReduction: number; // 0..0.75
  radProtection: number; // 0..0.95
  maxDurability: number;
  bonusWeightKg: number;
  suitColor: string;
  accentColor: string;
}

export interface BackpackStats {
  slots: number;
  maxWeightKg: number;
}

export interface ArtifactStats {
  hpRegenPerSec: number;
  speedBonus: number; // e.g. 0.14 = +14%
  damageReductionBonus: number;
  bonusWeightKg: number;
  radPerSec: number; // positive adds rads, negative cleanses rads!
  glowColor: string;
}

export interface MedStats {
  healHp: number;
  curesBleed: boolean;
  clearsRad: number;
  restoresEnergy: number;
  useTimeSec: number;
}

export interface ItemDef {
  id: string;
  cnName: string;
  ruName: string;
  category: ItemCategory;
  rarity: Rarity;
  price: number; // Value in Rubles (₽)
  weightKg: number;
  maxStack: number;
  searchSec: number; // Time to reveal magnifying glass when looting!
  icon: string;
  shortTag: string;
  description: string;
  shopUnlockedLevel?: number; // If undefined, raid-only drop (cannot buy directly)
  weapon?: WeaponStats;
  armor?: ArmorStats;
  backpack?: BackpackStats;
  artifact?: ArtifactStats;
  med?: MedStats;
  caliber?: AmmoCaliber;
}

export interface ItemStack {
  uid: string;
  itemId: string;
  count: number;
  durability?: number; // For armor
  mag?: number; // Loaded ammo inside weapon
  inspected?: boolean; // False when unrevealed inside raid loot containers!
}

export interface PlayerLoadout {
  primary: ItemStack | null;
  secondary: ItemStack | null;
  armor: ItemStack | null;
  backpack: ItemStack | null;
  artifact1: ItemStack | null;
  artifact2: ItemStack | null;
}

export interface HideoutState {
  medbayLv: number; // 1..3 (faster heal / max HP bonus: +0, +15, +30)
  safeBoxLv: number; // 1..3 (safe container capacity: 2 -> 4 -> 6 slots!)
  stashLv: number; // 1..3 (stash capacity: 40 -> 64 -> 90 slots)
  scannerLv: number; // 1..3 (artifact & high-value loot radar hints)
}

export interface QuestDef {
  id: string;
  giverCn: string;
  giverRu: string;
  title: string;
  description: string;
  kind: 'kill_zombies' | 'kill_bandits' | 'hand_in_item' | 'extract_zone';
  targetId?: string; // itemId or zoneId
  targetCount: number;
  rewardRubles: number;
  rewardXp: number;
  rewardItemId?: string;
  rewardItemCount?: number;
}

export interface PlayerSave {
  rubles: number;
  level: number;
  xp: number;
  raidsPlayed: number;
  raidsExtracted: number;
  totalKills: number;
  bestRaidValue: number;
  loadout: PlayerLoadout;
  pocketSlots: ItemStack[]; // Always 4 tactical pockets
  backpackItems: ItemStack[];
  safeBoxItems: ItemStack[]; // Protected even if killed in raid!
  stashItems: ItemStack[];
  hideout: HideoutState;
  questProgress: Record<string, number>; // questId -> count
  completedQuests: string[];
  touchMode: 'auto' | 'on' | 'off';
}

export type ZoneId = 'cordon' | 'depot' | 'lab_x4';

export interface RaidZoneConfig {
  id: ZoneId;
  cnName: string;
  ruName: string;
  dangerLabel: string;
  dangerColor: string;
  recommendedGear: string;
  unlockLevel: number;
  entryFee: number;
  raidDurationSec: number;
  mapSizeTiles: number;
  zombieCount: number;
  houndCount: number;
  banditCount: number;
  bossType: 'none' | 'butcher' | 'chimera';
  bossNameCn: string;
  anomalyCount: number;
  lootMultiplier: number; // Boosts epic/legendary/mythic drop chance
  theme: 'grassland' | 'industrial' | 'laboratory';
  description: string;
}

export type TileKind =
  | 'grass'
  | 'dirt'
  | 'road'
  | 'floor_wood'
  | 'floor_tile'
  | 'wall_brick'
  | 'wall_concrete'
  | 'door_closed'
  | 'door_open'
  | 'fence'
  | 'water'
  | 'sandbag'
  | 'furniture';

export interface BuildingRoom {
  id: number;
  nameCn: string;
  x: number; // tile x
  y: number; // tile y
  w: number;
  h: number;
  roofColor: string;
  highValue: boolean;
}

export type ContainerKind = 'wood_crate' | 'military_box' | 'med_cabinet' | 'iron_safe' | 'corpse_bag' | 'artifact_pod';

export interface LootContainer {
  id: string;
  kind: ContainerKind;
  nameCn: string;
  x: number; // world px
  y: number; // world px
  items: ItemStack[];
  openedOnce: boolean;
}

export type AnomalyKind = 'electro' | 'acid' | 'vortex';

export interface AnomalyZone {
  id: string;
  kind: AnomalyKind;
  x: number;
  y: number;
  radius: number;
  disabledTimer: number; // >0 after hit by thrown bolt 🔩
  pulsePhase: number;
  hasSpawnedArtifact: boolean;
}

export interface ExtractionPoint {
  id: string;
  nameCn: string;
  ruTag: string;
  x: number;
  y: number;
  radius: number;
  costRubles: number; // 0 for standard extracts, >0 for paid fast vehicle extract
}

export type EnemyKind = 'zombie' | 'fast_hound' | 'armored_zombie' | 'bandit' | 'boss_butcher';

export interface RaidSummary {
  extracted: boolean;
  extractName: string;
  zone: RaidZoneConfig;
  durationSec: number;
  killsZombies: number;
  killsBandits: number;
  killsBoss: number;
  lootedValue: number;
  safeBoxValue: number;
  xpEarned: number;
  highlightItems: Array<{ itemId: string; count: number; inSafeBox: boolean }>;
  deathReason?: string;
}

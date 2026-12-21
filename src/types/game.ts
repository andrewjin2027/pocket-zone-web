export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';
export type AlarmLevel = 'minor' | 'security' | 'lockdown';
export type KeycardTier = 'green' | 'blue' | 'red';

export type ItemCategory =
  | 'weapon'
  | 'attachment'
  | 'armor'
  | 'helmet'
  | 'boots'
  | 'gloves'
  | 'backpack'
  | 'artifact'
  | 'ammo'
  | 'med'
  | 'valuable'
  | 'keycard'
  | 'throwable'
  | 'material';

export type AmmoCaliber = '9x18' | '12g' | '545' | '762x39' | '9x39' | '762x54';

export type WeaponClass = 'pistol' | 'smg' | 'shotgun' | 'ar' | 'sniper' | 'lmg';

export type ModSlot = 'muzzle' | 'optic' | 'grip' | 'mag';

export type WeaponUpgradeStatKey =
  | 'damage'
  | 'fireRate'
  | 'range'
  | 'accuracy'
  | 'reload'
  | 'mag'
  | 'noise'
  | 'mobility'
  | 'durability';

export type ArtifactQualityTier = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface WeaponStats {
  weaponClass: WeaponClass;
  classCn: string;
  caliber: AmmoCaliber;
  damage: number;
  armorPen: number; // 1..6 penetration tier
  pellets: number;
  fireRate: number; // seconds between shots
  magSize: number;
  reloadTime: number;
  spreadDeg: number;
  rangePx: number; // effective full-damage range (18px = 1m)
  falloffMinRatio: number; // min damage multiplier at max falloff (e.g. 0.45 for SMG, 0.9 for sniper)
  projectileSpeed: number;
  moveSpeedMult: number; // ergonomics / mobility (e.g. 1.05 pistol, 0.86 PKM heavy MG)
  automatic: boolean;
  silenced: boolean;
  noiseRadiusPx: number;
  allowedSlots: ModSlot[];
  soundKind: 'handgun' | 'shotgun' | 'smg' | 'rifle' | 'heavy';
  spriteStyle: 'pistol' | 'revolver' | 'shotgun' | 'smg' | 'ak' | 'sniper' | 'vss' | 'lmg';
}

export interface AttachmentStats {
  slot: ModSlot;
  slotCn: string;
  compatibleClasses: WeaponClass[];
  damageMult?: number;
  fireRateMult?: number; // <1 means faster firing!
  rangeMult?: number;
  spreadMult?: number; // <1 means tighter accuracy!
  noiseMult?: number; // <1 means quieter!
  reloadMult?: number; // <1 means faster reload!
  magSizeMult?: number; // >1 means larger magazine!
  magSizeBonus?: number; // flat bonus rounds
  moveSpeedBonus?: number;
  armorPenBonus?: number;
  grantsSilencer?: boolean;
  grantsLaser?: boolean;
  grantsOpticVisual?: boolean;
  grantsThermal?: boolean;
  visionBonusPx?: number;
  visionFovDeltaDeg?: number; // Negative = tighter scope tunnel vision; positive = wider reflex peripheral view!
}

export interface ArmorStats {
  damageReduction: number; // 0..0.75
  radProtection: number; // 0..0.95 (抗辐射)
  bleedProtection: number; // 0..0.95 (抗流血/防撕裂)
  poisonProtection: number; // 0..0.95 (抗中毒/防化学酸蚀)
  maxDurability: number;
  bonusWeightKg: number;
  suitColor: string;
  accentColor: string;
}

export interface BootsStats {
  speedBonus: number; // +0.05..+0.16 movement speed
  staminaDrainMult: number; // <1 slower sprint stamina drain
  terrainPenaltyResist: number; // 0..0.75 reduces mud/rubble/wire slow!
  hazardDmgResist: number; // 0..0.60 reduces barbed wire & toxic sludge dmg!
  noiseMult: number; // <1 quieter footsteps
  bonusWeightKg: number; // extra carry weight limit
  poisonProtection?: number;
  bootColor: string;
  accentColor: string;
}

export interface GlovesStats {
  reloadSpeedBonus: number; // 0..0.30 faster reload!
  searchSpeedBonus: number; // 0..0.45 faster loot inspect/search!
  medSpeedBonus: number; // 0..0.30 faster medkit/heal use!
  spreadMult: number; // <1 tighter weapon accuracy
  wearMult?: number; // <1 slower weapon durability wear
  bleedProtection?: number;
  gloveColor: string;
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
  curesPoison?: boolean;
  clearsRad: number;
  restoresEnergy: number;
  useTimeSec: number;
}

export interface AmmoTierStats {
  tierLabel: string; // e.g. "常规", "PBM穿甲", "AP-20独头", "7N37钨芯"
  tierColor: string;
  tierRank: number; // 1 = standard, 2 = high-tier AP
  dmgMult: number;
  penBonus: number;
  speedMult?: number; // Projectile flight velocity multiplier!
  spreadMult?: number;
  tracerColor?: string;
}

export interface HelmetStats {
  damageReduction: number; // Additive helmet ballistic mitigation (0..0.30)
  radProtection: number; // Additive rad resistance (0..0.60)
  bleedProtection: number; // Additive bleed resistance (0..0.40)
  poisonProtection: number; // Additive poison resistance (0..0.60)
  flashResist: number; // 0..0.80 flashbang blind/ghost reduction
  visionBonusPx: number; // Extra forward vision cone distance (electronic eye!)
  visionFovDeltaDeg: number; // Wider peripheral angle
  nightVision?: boolean; // Cuts darkness/fog shroud strongly!
  irLiveRangePx?: number; // Sees WARM-BLOODED living enemies (bandits/snipers/warlord) THROUGH walls & grass! Zombies/hounds stay invisible!
  maxDurability: number;
  helmetColor: string;
  visorColor: string;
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
  attachment?: AttachmentStats;
  armor?: ArmorStats;
  helmet?: HelmetStats;
  boots?: BootsStats;
  gloves?: GlovesStats;
  backpack?: BackpackStats;
  artifact?: ArtifactStats;
  med?: MedStats;
  caliber?: AmmoCaliber;
  ammoTier?: AmmoTierStats;
  alarmLevel?: AlarmLevel; // Revealing/looting this item can trigger an acoustic/tracking alarm!
  keycardTier?: KeycardTier; // Electronic security keycard unlocking matching sealed high-loot vault rooms!
}

export interface WeaponAffix {
  id: string;
  label: string;
  statTag: string;
  tier: 'good' | 'rare' | 'mythic';
  damageMult?: number;
  fireRateMult?: number; // <1 faster
  reloadMult?: number; // <1 faster
  spreadMult?: number; // <1 tighter
  rangeMult?: number;
  noiseMult?: number; // <1 quieter
  magSizeMult?: number;
  armorPenBonus?: number;
  moveSpeedBonus?: number;
  critChanceBonus?: number; // +0.08 = +8% crit chance
  wearMult?: number; // <1 slower durability wear
  valueMult?: number; // e.g. 1.15 = +15% value
}

export interface ItemStack {
  uid: string;
  itemId: string;
  count: number;
  durability?: number; // Numeric durability (0..effectiveMax, e.g. 2000/3500)
  durVersion?: number; // Schema version (2 = numeric durability scale)
  durLv?: number; // Armor / helmet / boots / gloves durability reinforcement level (0..10)!
  artifactLv?: number; // Artifact resonance upgrade level (1..10)
  artifactTier?: ArtifactQualityTier; // 0=神器碎片 .. 3=普通 .. 8=创世神器
  mag?: number; // Loaded ammo inside weapon
  loadedAmmoId?: string; // Currently loaded ammo itemId (supports tiered ammo per caliber!)
  mods?: Partial<Record<ModSlot, string>>; // Installed attachment itemIds!
  modLevels?: Partial<Record<ModSlot, number>>; // Installed attachment enhancement levels (0..10)!
  attachLv?: number; // Attachment enhancement level (0..10) while in inventory!
  gunUpgrades?: Partial<Record<WeaponUpgradeStatKey, number>>; // Per-stat weapon upgrades (0..10 each)!
  affixes?: WeaponAffix[]; // Random rolled weapon affixes (loot/craft/boss)
  inspected?: boolean; // False when unrevealed inside raid loot containers!
  alarmTriggered?: boolean; // True once this stack's security alarm has already fired!
  gridX?: number; // 2D spatial grid column
  gridY?: number; // 2D spatial grid row
  rotated?: boolean; // True when rotated 90 degrees (w <-> h)
}

export type WeaponSlotKey = 'primary' | 'secondary' | 'tertiary';

export interface PlayerLoadout {
  primary: ItemStack | null;
  secondary: ItemStack | null;
  tertiary?: ItemStack | null; // 3rd backup sling weapon slot!
  armor: ItemStack | null;
  helmet?: ItemStack | null;
  boots?: ItemStack | null;
  gloves?: ItemStack | null;
  backpack: ItemStack | null;
  artifact1: ItemStack | null;
  artifact2: ItemStack | null;
}

export interface HideoutState {
  medbayLv: number; // 1..5 (战地医疗站：最大生命上限)
  safeBoxLv: number; // 1..6 (钛合金保险箱：2D网格扩容)
  stashLv: number; // 1..5 (防爆军火库：仓库容量扩容)
  scannerLv: number; // 1..4 (雷达扫描站：神器/保险箱指引)
  generatorLv?: number; // 0..3 (发电机：体力恢复+10%/级，基地产出加速)
  workbenchLv?: number; // 0..3 (军工工作台：强化费用-8%/级，战后产出部件/合金/穿甲弹)
  farmLv?: number; // 0..3 (水培农场：最大生命+10/级，战后产出医疗补给)
  gymLv?: number; // 0..3 (战术靶场：负重+4kg/级，换弹+4%/级，散布-5%/级)
}

export interface QuestDef {
  id: string;
  giverCn: string;
  giverRu: string;
  title: string;
  description: string;
  kind: 'kill_zombies' | 'kill_bandits' | 'hand_in_item' | 'extract_zone';
  targetId?: string;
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
  questProgress: Record<string, number>;
  completedQuests: string[];
  unlockedBlueprints?: string[];
  discoveredTrophies?: string[];
  pendingBaseLoot?: ItemStack[]; // Post-raid auto-produced supplies waiting to be claimed at Base!
  touchMode: 'auto' | 'on' | 'off';
}

export type ZoneId = 'cordon' | 'swamp' | 'depot' | 'pripyat' | 'lab_x4' | 'cnpp';

export type MapTheme = 'grassland' | 'swamp' | 'industrial' | 'urban' | 'laboratory' | 'sarcophagus';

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
  buildingCount: number;
  safeCount: number;
  zombieCount: number;
  houndCount: number;
  banditCount: number;
  bossType: 'none' | 'butcher' | 'warlord' | 'chimera';
  bossNameCn: string;
  anomalyCount: number;
  lootMultiplier: number;
  theme: MapTheme;
  description: string;
}

export type TileKind =
  | 'grass'
  | 'dirt'
  | 'road'
  | 'bridge'
  | 'mud'
  | 'tall_grass'
  | 'rubble'
  | 'barbed_wire'
  | 'toxic_sludge'
  | 'rad_hotspot'
  | 'floor_wood'
  | 'floor_tile'
  | 'wall_brick'
  | 'wall_concrete'
  | 'door_closed'
  | 'door_open'
  | 'door_locked_green'
  | 'door_locked_blue'
  | 'door_locked_red'
  | 'fence'
  | 'water'
  | 'sandbag'
  | 'furniture';

export interface BuildingRoom {
  id: number;
  nameCn: string;
  x: number;
  y: number;
  w: number;
  h: number;
  roofColor: string;
  highValue: boolean;
  lockedCardTier?: KeycardTier; // If set, room is sealed behind an electronic keycard bulkhead!
}

export type WorldPropKind = 'pine_tree' | 'autumn_maple' | 'wrecked_car' | 'street_lamp' | 'ruin_sign';

export interface WorldProp {
  id: string;
  kind: WorldPropKind;
  x: number; // World X of base anchor (trunk / wheels / pole base)
  y: number; // World Y of base anchor (used for true 2.5D Y-sorting!)
  variant: number;
  scale: number;
  lightOn?: boolean;
}

export type ContainerKind = 'wood_crate' | 'military_box' | 'med_cabinet' | 'iron_safe' | 'corpse_bag' | 'artifact_pod';

export type ContainerVisualStyle =
  | 'metal_shelf'
  | 'nurse_desk'
  | 'hospital_bed'
  | 'weapon_rack'
  | 'office_desk'
  | 'waiting_bench';

export interface LootContainer {
  id: string;
  kind: ContainerKind;
  visualStyle?: ContainerVisualStyle;
  nameCn: string;
  x: number;
  y: number;
  items: ItemStack[];
  openedOnce: boolean;
  anomalyKind?: AnomalyKind;
}

export type AnomalyKind = 'electro' | 'acid' | 'vortex';

export interface AnomalyZone {
  id: string;
  kind: AnomalyKind;
  x: number;
  y: number;
  originX: number;
  originY: number;
  vx: number;
  vy: number;
  roamRadius: number;
  speed: number;
  radius: number;
  disabledTimer: number;
  pulsePhase: number;
  hasSpawnedArtifact: boolean;
  trail: Array<{ x: number; y: number; life: number }>;
}

export interface ExtractionPoint {
  id: string;
  nameCn: string;
  ruTag: string;
  x: number;
  y: number;
  radius: number;
  costRubles: number;
}

export type EnemyKind =
  | 'zombie'
  | 'fast_hound'
  | 'armored_zombie'
  | 'spitter_zombie'
  | 'boom_zombie'
  | 'bandit'
  | 'exo_sniper'
  | 'psi_stalker'
  | 'boss_butcher'
  | 'boss_warlord';

export interface RoguelikePerkDef {
  id: string;
  cnName: string;
  icon: string;
  rarity: Rarity;
  maxStacks: number;
  summary: string;
  detail: string;
}

export interface RaidEventModifier {
  id: string;
  cnName: string;
  icon: string;
  color: string;
  description: string;
  lootMultBonus: number;
  xpMultBonus: number;
  visionDeltaPx: number;
  extraSafes: number;
  extraMilBoxes: number;
  extraAnomalies: number;
  extraHounds: number;
  extraBandits: number;
  ambientRadBonus: number;
}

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
  autopilotReport?: import('../game/AutoPilotLogger').AutoPilotRaidReport;
}

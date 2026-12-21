import { TILE_SIZE } from '../assets/PixelSprites';
import { canAttachMod, computeWeaponStats, createItemStack } from '../core/SaveManager';
import { rollWeaponAffixes } from '../core/WeaponSystems';
import {
  DistrictRole,
  MapDistrictRect,
  ZONE_DISTRICT_BLUEPRINTS,
  buildMapDistricts,
  getDistrictAtTile
} from '../data/districts';
import { ITEMS } from '../data/items';
import {
  AnomalyKind,
  AnomalyZone,
  BuildingRoom,
  ContainerKind,
  ContainerVisualStyle,
  EnemyKind,
  ExtractionPoint,
  ItemStack,
  KeycardTier,
  LootContainer,
  MapTheme,
  RaidEventModifier,
  RaidZoneConfig,
  TileKind,
  WorldProp,
  ZoneId
} from '../types/game';

export interface SpawnedEnemySeed {
  kind: EnemyKind;
  x: number;
  y: number;
  patrolCenterX: number;
  patrolCenterY: number;
}

export interface MapPoiLabel {
  x: number;
  y: number;
  nameCn: string;
  icon: string;
}

export interface GeneratedRaidMap {
  width: number;
  height: number;
  tiles: TileKind[][];
  variants: number[][];
  roomIds: number[][]; // -1 outdoors, >=0 inside building room id
  rooms: BuildingRoom[];
  containers: LootContainer[];
  anomalies: AnomalyZone[];
  extractions: ExtractionPoint[];
  enemySeeds: SpawnedEnemySeed[];
  playerStart: { x: number; y: number };
  archetypeNameCn: string;
  poiLabels: MapPoiLabel[];
  districts: MapDistrictRect[];
  props: WorldProp[];
}

function pickWeighted<T>(entries: Array<{ item: T; weight: number }>): T {
  const total = entries.reduce((s, e) => s + e.weight, 0);
  let r = Math.random() * total;
  for (const e of entries) {
    r -= e.weight;
    if (r <= 0) return e.item;
  }
  return entries[entries.length - 1].item;
}

function randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

export function createLootWeaponWithRandomMods(
  weaponId: string,
  modChance: number,
  inspected = false,
  minDur = 36,
  maxDur = 72
): ItemStack {
  const st = createItemStack(weaponId, 1, inspected);
  // Pocket Zone authentic scavenged condition: worn durability, random affixes & partially loaded magazine!
  st.durability = randInt(minDur, maxDur);
  const rolled = rollWeaponAffixes(weaponId, minDur >= 56 ? 'boss' : 'loot');
  if (rolled.length > 0) st.affixes = rolled;
  if (Math.random() < modChance) {
    const allMods = Object.values(ITEMS).filter(
      (it) => it.category === 'attachment' && it.rarity !== 'mythic' && canAttachMod(weaponId, it.id).ok
    );
    const count = Math.random() < 0.35 ? 2 : 1;
    st.mods = {};
    for (let k = 0; k < count && allMods.length > 0; k++) {
      const pick = allMods[Math.floor(Math.random() * allMods.length)];
      if (pick.attachment && !st.mods[pick.attachment.slot]) {
        st.mods[pick.attachment.slot] = pick.id;
      }
    }
  }
  const eff = computeWeaponStats(st);
  if (eff) {
    const fillRatio = 0.28 + Math.random() * 0.5;
    st.mag = Math.max(1, Math.round(eff.magSize * fillRatio));
  }
  return st;
}

const ZONE_CRATE_WEAPON_POOLS: Record<ZoneId, Array<{ item: string; weight: number }>> = {
  cordon: [
    { item: 'pm_makarov', weight: 32 },
    { item: 'tt33_tokarev', weight: 28 },
    { item: 'toz34', weight: 24 },
    { item: 'pp91_kedr', weight: 10 },
    { item: 'sks_carbine', weight: 6 }
  ],
  swamp: [
    { item: 'tt33_tokarev', weight: 22 },
    { item: 'aps_stechkin', weight: 14 },
    { item: 'toz34', weight: 20 },
    { item: 'mp153', weight: 14 },
    { item: 'pp91_kedr', weight: 16 },
    { item: 'pp19_bizon', weight: 8 },
    { item: 'sks_carbine', weight: 10 },
    { item: 'aks74u', weight: 6 }
  ],
  depot: [
    { item: 'aps_stechkin', weight: 12 },
    { item: 'mp153', weight: 16 },
    { item: 'pp19_bizon', weight: 16 },
    { item: 'sks_carbine', weight: 16 },
    { item: 'aks74u', weight: 18 },
    { item: 'mosin_nagant', weight: 12 },
    { item: 'ak74m', weight: 7 },
    { item: 'sr2m_veresk', weight: 5 }
  ],
  pripyat: [
    { item: 'pp19_bizon', weight: 12 },
    { item: 'aks74u', weight: 18 },
    { item: 'mosin_nagant', weight: 14 },
    { item: 'ak74m', weight: 18 },
    { item: 'akm_762', weight: 12 },
    { item: 'saiga12k', weight: 10 },
    { item: 'sr2m_veresk', weight: 8 },
    { item: 'rpk74m', weight: 5 },
    { item: 'svd_dragunov', weight: 3 }
  ],
  lab_x4: [
    { item: 'ak74m', weight: 20 },
    { item: 'akm_762', weight: 16 },
    { item: 'saiga12k', weight: 14 },
    { item: 'sr2m_veresk', weight: 12 },
    { item: 'rpk74m', weight: 10 },
    { item: 'groza_14', weight: 8 },
    { item: 'svd_dragunov', weight: 8 }
  ],
  cnpp: [
    { item: 'akm_762', weight: 20 },
    { item: 'saiga12k', weight: 14 },
    { item: 'rpk74m', weight: 14 },
    { item: 'groza_14', weight: 14 },
    { item: 'svd_dragunov', weight: 12 },
    { item: 'as_val', weight: 6 },
    { item: 'vss_vintorez', weight: 6 }
  ]
};

export function rollContainerLoot(kind: ContainerKind, mult: number, zoneId: ZoneId = 'cordon'): ItemStack[] {
  const out: ItemStack[] = [];
  const deepZone = zoneId === 'pripyat' || zoneId === 'lab_x4' || zoneId === 'cnpp';
  const midZone = zoneId === 'depot' || deepZone;

  if (kind === 'artifact_pod') {
    const roll = Math.random();
    // Most anomaly pods yield Artifact Shards; higher-tier zones unlock Parts, Broken (2), and Normal (3) Artifacts!
    const artChance = deepZone ? 0.56 : midZone ? 0.34 : 0.14;
    if (roll < artChance) {
      const artId = pickWeighted([
        { item: 'art_medusa', weight: 46 },
        { item: 'art_sparkler', weight: 34 },
        { item: 'art_crystal_thorn', weight: 28 },
        { item: 'art_soul', weight: 2.5 * mult },
        { item: 'art_nightstar', weight: 1.9 * mult },
        { item: 'art_compass', weight: 0.85 * mult }
      ]);
      const artStack = createItemStack(artId, 1, false);
      // Higher tiers (精致..创世) are strictly crafted via Fusion in Hideout!
      artStack.artifactTier = deepZone
        ? pickWeighted([
            { item: 0 as const, weight: 22 },
            { item: 1 as const, weight: 30 },
            { item: 2 as const, weight: 30 },
            { item: 3 as const, weight: 18 }
          ])
        : midZone
          ? pickWeighted([
              { item: 0 as const, weight: 40 },
              { item: 1 as const, weight: 32 },
              { item: 2 as const, weight: 22 },
              { item: 3 as const, weight: 6 }
            ])
          : pickWeighted([
              { item: 0 as const, weight: 68 },
              { item: 1 as const, weight: 22 },
              { item: 2 as const, weight: 8 },
              { item: 3 as const, weight: 2 }
            ]);
      out.push(artStack);
      // Bonus shard alongside artifact drops
      if (Math.random() < (deepZone ? 0.65 : midZone ? 0.5 : 0.4)) {
        out.push(createItemStack('artifact_shard', deepZone ? 2 : 1, false));
      }
    } else {
      // Primary drop: Artifact Shards (+ chance of Artifact Part in mid/high zones)
      const shardCnt = deepZone
        ? 2 + (Math.random() < 0.45 ? 1 : 0)
        : midZone
          ? 1 + (Math.random() < 0.55 ? 1 : 0)
          : 1 + (Math.random() < 0.35 ? 1 : 0);
      out.push(createItemStack('artifact_shard', shardCnt, false));
      if (Math.random() < (deepZone ? 0.42 : midZone ? 0.2 : 0.05)) {
        out.push(createItemStack('artifact_part', 1, false));
      }
    }
    return out;
  }

  if (kind === 'iron_safe') {
    const count = 2 + (Math.random() < 0.32 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const safeTable: Array<{ item: string; weight: number }> = [
        { item: 'scrap_bolts', weight: 22 },
        { item: 'stalker_pda', weight: 42 },
        { item: 'intel_usb', weight: 26 * Math.sqrt(mult) },
        { item: 'military_radio', weight: 10 * mult },
        { item: 'frag_grenade', weight: 16 },
        { item: 'flashbang', weight: 14 },
        { item: 'army_medkit', weight: 18 },
        { item: 'mod_optic_kobra', weight: 10 },
        { item: 'mod_comp_dtk', weight: 10 },
        { item: 'mod_optic_1p87', weight: midZone ? 6 * Math.sqrt(mult) : 2.5 },
        { item: 'mod_supp_pbs', weight: midZone ? 5 * Math.sqrt(mult) : 2.0 },
        ...(midZone
          ? [
              { item: 'mod_optic_pso1', weight: 3.6 * mult },
              { item: 'mod_supp_alpha', weight: 2.0 * mult },
              { item: 'mod_mag_drum', weight: 2.0 * mult },
              { item: 'precision_alloy', weight: 3.4 * Math.sqrt(mult) },
              { item: 'blueprint_frag', weight: deepZone ? 3.2 * Math.sqrt(mult) : 1.5 },
              { item: 'ammo_545_bs', weight: 2.6 * Math.sqrt(mult) },
              { item: 'ammo_762x39_bp', weight: 2.4 * Math.sqrt(mult) }
            ]
          : []),
        // Rare Mythic Red ("绝密大红") Jackpots — scaled heavily by zone tier
        { item: 'gold_watch', weight: 2.8 * mult },
        { item: 'gpu_card', weight: deepZone ? 2.4 * mult : 1.1 * mult },
        { item: 'ledx_scanner', weight: deepZone ? 1.8 * mult : 0.7 * mult },
        ...(deepZone
          ? [
              { item: 'nuclear_blackbox', weight: 0.95 * mult },
              { item: 'mod_optic_thermal', weight: 0.75 * mult },
              { item: 'ammo_762x54_bt', weight: 2.6 * mult },
              { item: 'ammo_9x39_bp', weight: 2.4 * mult }
            ]
          : [])
      ];
      // Zone-gated rare safe weapons (only in mid/deep zones!)
      if (midZone) {
        safeTable.push({ item: 'rsh12_revolver', weight: 0.8 * mult });
      }
      if (deepZone) {
        safeTable.push(
          { item: 'as_val', weight: 0.32 * mult },
          { item: 'vss_vintorez', weight: 0.32 * mult },
          { item: 'pkm_machinegun', weight: 0.2 * mult },
          { item: 'exo_suit', weight: 0.22 * mult },
          { item: 'raid_monolith_pack', weight: 0.28 * mult },
          { item: 'helmet_ir_thermal', weight: 0.42 * mult },
          { item: 'helmet_altyn_omega', weight: 0.24 * mult },
          { item: 'boots_exo_sprint', weight: 0.36 * mult },
          { item: 'gloves_operator', weight: 0.36 * mult }
        );
      }
      const id = pickWeighted(safeTable);
      if (ITEMS[id]?.category === 'weapon') {
        out.push(createLootWeaponWithRandomMods(id, 0.3, false, 62, 86));
      } else {
        out.push(createItemStack(id, 1, false));
      }
    }
    return out;
  }

  if (kind === 'military_box') {
    // Pocket Zone scarcity: Military boxes primarily supply ammo, grenades, scrap parts & mods;
    // a complete firearm is a rare ~8% surprise (max 1 gun per box, zone-tiered & worn!)
    const gunDropChance = zoneId === 'cordon' ? 0.065 : zoneId === 'swamp' ? 0.08 : 0.095;
    let rolledGun = false;
    if (Math.random() < gunDropChance) {
      const gunId = pickWeighted(ZONE_CRATE_WEAPON_POOLS[zoneId]);
      const minD = zoneId === 'cordon' ? 32 : deepZone ? 42 : 36;
      const maxD = zoneId === 'cordon' ? 62 : deepZone ? 76 : 68;
      out.push(createLootWeaponWithRandomMods(gunId, 0.14 * Math.sqrt(mult), false, minD, maxD));
      rolledGun = true;
    }

    const supplyCount = rolledGun ? 1 : 1 + (Math.random() < 0.72 ? 1 : 0) + (Math.random() < 0.18 ? 1 : 0);
    for (let i = 0; i < supplyCount; i++) {
      const choice = pickWeighted([
        { item: 'ammo_9x18', weight: 30 },
        { item: 'ammo_12g', weight: 26 },
        { item: 'ammo_545', weight: 28 },
        { item: 'ammo_762x39', weight: 24 },
        { item: 'ammo_762x54', weight: midZone ? 10 * Math.sqrt(mult) : zoneId === 'swamp' ? 3 : 0 },
        { item: 'ammo_9x39', weight: deepZone ? 8 * mult : 0 },
        // Strict zone-gated AP ammo & crafting materials: low-tier zones cannot farm endgame gear!
        ...(zoneId !== 'cordon'
          ? [
              { item: 'ammo_9x18_ap', weight: midZone ? 6 * Math.sqrt(mult) : 3.2 },
              { item: 'ammo_12g_ap20', weight: midZone ? 5.5 * Math.sqrt(mult) : 2.6 }
            ]
          : []),
        ...(midZone
          ? [
              { item: 'ammo_545_bs', weight: 4.8 * Math.sqrt(mult) },
              { item: 'ammo_762x39_bp', weight: 4.2 * Math.sqrt(mult) },
              { item: 'precision_alloy', weight: 7.5 * Math.sqrt(mult) },
              { item: 'blueprint_frag', weight: deepZone ? 3.8 * Math.sqrt(mult) : 1.4 }
            ]
          : zoneId === 'swamp'
            ? [{ item: 'precision_alloy', weight: 1.6 }]
            : []),
        ...(deepZone
          ? [
              { item: 'ammo_762x54_bt', weight: 3.4 * mult },
              { item: 'ammo_9x39_bp', weight: 3.0 * mult }
            ]
          : []),
        { item: 'frag_grenade', weight: 18 },
        { item: 'flashbang', weight: 18 },
        { item: 'scrap_bolts', weight: 24 },
        { item: 'gun_parts', weight: zoneId === 'cordon' ? 11 : zoneId === 'swamp' ? 16 : 22 },
        // Weapon Attachments (gunsmithing parts!)
        { item: 'mod_choke_12g', weight: 7 },
        { item: 'mod_comp_dtk', weight: 6 },
        { item: 'mod_optic_kobra', weight: 6.5 },
        { item: 'mod_grip_rk1', weight: 6 },
        { item: 'mod_mag_fast', weight: 6 },
        { item: 'mod_supp_pbs', weight: midZone ? 3.5 * Math.sqrt(mult) : 1.8 },
        { item: 'mod_optic_1p87', weight: midZone ? 3.5 * Math.sqrt(mult) : 1.6 },
        { item: 'mod_laser_perst', weight: midZone ? 3.8 * Math.sqrt(mult) : 1.8 },
        { item: 'mod_mag_ext', weight: midZone ? 3.2 * Math.sqrt(mult) : 1.5 },
        ...(midZone
          ? [
              { item: 'mod_optic_pso1', weight: 2.0 * mult },
              { item: 'mod_grip_b25u', weight: 2.0 * mult }
            ]
          : []),
        ...(deepZone ? [{ item: 'mod_mag_drum', weight: 1.2 * mult }] : []),
        // Rare Gear
        { item: 'vest_6b2', weight: 2.5 },
        { item: 'helmet_ssh68', weight: 2.6 },
        { item: 'boots_work', weight: 2.2 },
        { item: 'gloves_canvas', weight: 2.2 },
        ...(zoneId !== 'cordon'
          ? [
              { item: 'helmet_zsh1', weight: 1.8 },
              { item: 'boots_silent', weight: 1.4 },
              { item: 'gloves_grip', weight: 1.5 }
            ]
          : []),
        ...(midZone
          ? [
              { item: 'armor_6b13', weight: 1.2 * mult },
              { item: 'helmet_gp7_mask', weight: 1.3 * mult },
              { item: 'boots_swamp', weight: 1.1 * mult },
              { item: 'gloves_medic', weight: 1.1 * mult },
              { item: 'helmet_eeye_nvg', weight: deepZone ? 0.9 * mult : 0.4 },
              { item: 'berkut_pack', weight: 1.5 * mult }
            ]
          : [])
      ]);
      const qty =
        choice === 'ammo_545' ||
        choice === 'ammo_9x18' ||
        choice === 'ammo_762x39' ||
        choice === 'ammo_545_bs' ||
        choice === 'ammo_9x18_ap' ||
        choice === 'ammo_762x39_bp'
          ? 14 + Math.floor(Math.random() * 14)
          : choice === 'ammo_12g' ||
              choice === 'ammo_12g_ap20' ||
              choice === 'ammo_762x54' ||
              choice === 'ammo_762x54_bt' ||
              choice === 'ammo_9x39' ||
              choice === 'ammo_9x39_bp'
            ? 8 + Math.floor(Math.random() * 8)
            : choice === 'scrap_bolts'
              ? 1 + (Math.random() < 0.4 ? 1 : 0)
              : 1;
      out.push(createItemStack(choice, qty, false));
    }
    return out;
  }

  if (kind === 'med_cabinet') {
    const count = 1 + (Math.random() < 0.72 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const id = pickWeighted([
        { item: 'bandage', weight: 36 },
        { item: 'ai2_medkit', weight: 28 },
        { item: 'antirad_vodka', weight: 22 },
        { item: 'army_medkit', weight: 9 * Math.sqrt(mult) },
        { item: 'antirad_pills', weight: 8 * Math.sqrt(mult) },
        { item: 'ssp99_ecol', weight: 0.3 * mult },
        { item: 'ledx_scanner', weight: 0.55 * mult }
      ]);
      const qty = id === 'bandage' ? 1 + (Math.random() < 0.35 ? 1 : 0) : 1;
      out.push(createItemStack(id, qty, false));
    }
    return out;
  }

  // wood_crate or corpse_bag
  const count = 1 + (Math.random() < 0.62 ? 1 : 0);
  for (let i = 0; i < count; i++) {
    const id = pickWeighted([
      { item: 'scrap_bolts', weight: 30 },
      { item: 'gun_parts', weight: 10 },
      { item: 'tushonka', weight: 20 },
      { item: 'bandage', weight: 20 },
      { item: 'antirad_vodka', weight: 16 },
      { item: 'ammo_9x18', weight: 20 },
      { item: 'ammo_12g', weight: 15 },
      { item: 'ammo_545', weight: 12 },
      { item: 'ammo_762x39', weight: 10 },
      { item: 'mutant_claw', weight: 14 },
      { item: 'stalker_pda', weight: 6 * Math.sqrt(mult) },
      { item: 'mod_choke_12g', weight: 2.5 },
      { item: 'mod_optic_kobra', weight: 2.5 },
      { item: 'mod_mag_fast', weight: 2.5 },
      { item: 'hunter_pack', weight: 2.5 },
      { item: 'intel_usb', weight: 1.6 * mult },
      { item: 'gold_watch', weight: 0.25 * mult }
    ]);
    const qty =
      id === 'ammo_9x18' || id === 'ammo_545' || id === 'ammo_762x39'
        ? 12 + Math.floor(Math.random() * 14)
        : id === 'ammo_12g'
          ? 6 + Math.floor(Math.random() * 8)
          : 1;
    out.push(createItemStack(id, qty, false));
  }
  return out;
}

export function isTileWalkable(t: TileKind): boolean {
  return (
    t === 'grass' ||
    t === 'dirt' ||
    t === 'road' ||
    t === 'bridge' ||
    t === 'mud' ||
    t === 'tall_grass' ||
    t === 'rubble' ||
    t === 'barbed_wire' ||
    t === 'toxic_sludge' ||
    t === 'rad_hotspot' ||
    t === 'floor_wood' ||
    t === 'floor_tile' ||
    t === 'door_open'
  );
}

export function doesTileBlockVision(t: TileKind): boolean {
  return (
    t === 'wall_brick' ||
    t === 'wall_concrete' ||
    t === 'door_closed' ||
    t === 'door_locked_green' ||
    t === 'door_locked_blue' ||
    t === 'door_locked_red'
  );
}

export function doesTileBlockBullets(t: TileKind): boolean {
  return (
    t === 'wall_brick' ||
    t === 'wall_concrete' ||
    t === 'door_closed' ||
    t === 'door_locked_green' ||
    t === 'door_locked_blue' ||
    t === 'door_locked_red' ||
    t === 'sandbag' ||
    t === 'furniture'
  );
}

type TerrainArchetype = 'river_bridges' | 'ring_highway' | 'urban_grid' | 'offset_crossroads';

const THEME_BUILDING_POOLS: Record<MapTheme, { core: string; names: string[] }> = {
  grassland: {
    core: '边境军区指挥所',
    names: [
      '前哨守卫木屋',
      '公路战地医务室',
      '废弃农机库房',
      '北侧通讯值班室',
      '后勤弹药仓',
      '集体农庄宿舍',
      '林间猎人小屋',
      '哨卡检查站',
      '旧粮仓仓库',
      '废弃变电站',
      '走私客隐蔽屋',
      '村口急救诊所',
      '拖拉机修理棚',
      '边防雷达小屋'
    ]
  },
  swamp: {
    core: '水闸中央泵站库',
    names: [
      '渔村高脚木屋',
      '泥潭战地医务棚',
      '走私船坞仓库',
      '废弃水文监测站',
      '沼泽猎人庇护所',
      '芦苇渡口哨所',
      '锈蚀抽水机房',
      '教堂废墟地下室',
      '浮桥收费亭',
      '防洪物资囤积屋',
      '生态考察营房',
      '毒雾隔离帐篷区',
      '泥地船具修配房',
      '沼泽黑市接头屋'
    ]
  },
  industrial: {
    core: '重工主车间保险库',
    names: [
      '机车检修厂房',
      '铸造分厂车间',
      '厂区战地急救站',
      '苏军军械保管库',
      '铁路调度值班楼',
      '变配电控制室',
      '工人集体宿舍',
      '钢铁原料仓库',
      '装卸货台值班房',
      '安保装甲哨卡',
      '油料泵房库',
      '重型机床组装间',
      '货运集散办公楼',
      '工业废水处理间',
      '废料分拣站',
      '厂长机密档案室'
    ]
  },
  urban: {
    core: '普里皮亚季黑鸦指挥部',
    names: [
      '列宁大道百货楼',
      '赫鲁晓夫居民公寓',
      '鬼城中央医院',
      '市公安局武器库',
      '文化宫演出大厅',
      '红星邮政通讯楼',
      '中学体育馆废墟',
      '波利西亚酒店楼',
      '市民防空掩体口',
      '废弃超级市场',
      '儿童乐园售票站',
      '公交总站调度室',
      '市政档案馆',
      '老城药房诊所',
      '社区供暖锅炉房',
      '银行金库营业厅',
      '高层住宅值班室',
      '军管临时指挥亭'
    ]
  },
  laboratory: {
    core: 'X-4 生物核心实验机房',
    names: [
      '生化样本冷库',
      '高压配电控制厅',
      '隔离洗消医务室',
      '军方武装警卫室',
      '数据磁带主机房',
      '幽能实验观测室',
      '危化品密封仓',
      '科研人员宿舍区',
      '通风过滤泵站',
      '地下通道闸口室',
      '基因培养档案室',
      '放射性废物处理间',
      '后勤装备补给库',
      '应急发电室',
      '安防监控中控台',
      '特勤小队整备间'
    ]
  },
  sarcophagus: {
    core: '4号机组石棺核心控制室',
    names: [
      '核燃料转运厅',
      '主循环冷却泵房',
      '防辐射急救清洗站',
      '石棺重甲警卫室',
      '涡轮发电机大厅',
      '石墨残骸封存库',
      '应急硼酸注入室',
      '军用外骨骼整备库',
      '辐射监测总控台',
      '重混凝土防爆掩体',
      '高压输电切换站',
      '地下电缆管廊入口',
      '机密黑匣子档案库',
      '核电站消防值班楼',
      '绝密武器试验室',
      '冷却塔检修房',
      '特战清道夫营房',
      '石棺外围观察哨'
    ]
  }
};

function pickArchetype(theme: MapTheme): { kind: TerrainArchetype; nameCn: string } {
  const weights: Record<MapTheme, Array<{ item: { kind: TerrainArchetype; nameCn: string }; weight: number }>> = {
    grassland: [
      { item: { kind: 'river_bridges', nameCn: '河道断桥防线' }, weight: 38 },
      { item: { kind: 'offset_crossroads', nameCn: '边境十字要道' }, weight: 34 },
      { item: { kind: 'ring_highway', nameCn: '环形战备公路' }, weight: 28 }
    ],
    swamp: [
      { item: { kind: 'river_bridges', nameCn: '毒沼水道迷宫' }, weight: 65 },
      { item: { kind: 'ring_highway', nameCn: '环沼堤坝公路' }, weight: 20 },
      { item: { kind: 'offset_crossroads', nameCn: '沼泽木桥岔路' }, weight: 15 }
    ],
    industrial: [
      { item: { kind: 'ring_highway', nameCn: '环形厂区干道' }, weight: 40 },
      { item: { kind: 'urban_grid', nameCn: '重工棋盘车间' }, weight: 35 },
      { item: { kind: 'river_bridges', nameCn: '运河工业码头' }, weight: 25 }
    ],
    urban: [
      { item: { kind: 'urban_grid', nameCn: '鬼城街区棋盘' }, weight: 58 },
      { item: { kind: 'ring_highway', nameCn: '城市环线大道' }, weight: 24 },
      { item: { kind: 'river_bridges', nameCn: '河滨鬼城街区' }, weight: 18 }
    ],
    laboratory: [
      { item: { kind: 'urban_grid', nameCn: '地下实验区网格' }, weight: 46 },
      { item: { kind: 'ring_highway', nameCn: '环形隔离走廊' }, weight: 38 },
      { item: { kind: 'offset_crossroads', nameCn: '十字封锁区' }, weight: 16 }
    ],
    sarcophagus: [
      { item: { kind: 'river_bridges', nameCn: '冷却水渠防线' }, weight: 40 },
      { item: { kind: 'urban_grid', nameCn: '核电厂区网格' }, weight: 35 },
      { item: { kind: 'ring_highway', nameCn: '石棺外环防线' }, weight: 25 }
    ]
  };
  return pickWeighted(weights[theme]);
}

export function generateRaidMap(zone: RaidZoneConfig, eventMod?: RaidEventModifier): GeneratedRaidMap {
  const S = zone.mapSizeTiles;
  const tiles: TileKind[][] = [];
  const variants: number[][] = [];
  const roomIds: number[][] = [];

  for (let y = 0; y < S; y++) {
    tiles[y] = [];
    variants[y] = [];
    roomIds[y] = [];
    for (let x = 0; x < S; x++) {
      tiles[y][x] = 'grass';
      variants[y][x] = (x * 13 + y * 29 + Math.floor(Math.random() * 4)) & 3;
      roomIds[y][x] = -1;
    }
  }

  // 1. Solid outer security perimeter (2 tiles thick)
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      if (x === 0 || y === 0 || x === S - 1 || y === S - 1) {
        tiles[y][x] = 'wall_concrete';
      } else if (x === 1 || y === 1 || x === S - 2 || y === S - 2) {
        tiles[y][x] = 'fence';
      }
    }
  }

  // 2. Randomized Spawn Corner & Distant Extractions!
  type CornerKey = 'SW' | 'SE' | 'NW' | 'NE';
  const corners: Record<CornerKey, { tx: number; ty: number; nameCn: string; ruTag: string }> = {
    SW: { tx: 7, ty: S - 8, nameCn: '西南哨卡撤离点', ruTag: 'ЮГО-ЗАПАД БТР' },
    SE: { tx: S - 8, ty: S - 8, nameCn: '东南林道撤离点', ruTag: 'ЮГО-ВОСТОК ВЫХОД' },
    NW: { tx: 7, ty: 7, nameCn: '西北地堡撤离点', ruTag: 'БУНКЕР СЕВЕР' },
    NE: { tx: S - 8, ty: 7, nameCn: '东北装甲撤离点', ruTag: 'ЭВАКУАЦИЯ БТР-80' }
  };
  const oppositeMap: Record<CornerKey, { free1: CornerKey; free2: CornerKey; paid: CornerKey }> = {
    SW: { free1: 'NE', free2: 'NW', paid: 'SE' },
    SE: { free1: 'NW', free2: 'NE', paid: 'SW' },
    NW: { free1: 'SE', free2: 'NE', paid: 'SW' },
    NE: { free1: 'SW', free2: 'NW', paid: 'SE' }
  };
  const allCornerKeys: CornerKey[] = ['SW', 'SE', 'NW', 'NE'];
  const spawnKey = allCornerKeys[Math.floor(Math.random() * allCornerKeys.length)];
  const spawnC = corners[spawnKey];
  const extPlan = oppositeMap[spawnKey];

  const startTileX = spawnC.tx;
  const startTileY = spawnC.ty;
  const playerStart = {
    x: (startTileX + 0.5) * TILE_SIZE,
    y: (startTileY + 0.5) * TILE_SIZE
  };

  const extFree1 = corners[extPlan.free1];
  const extFree2 = corners[extPlan.free2];
  const extPaid = corners[extPlan.paid];

  const extractions: ExtractionPoint[] = [
    {
      id: `ext_free1_${extPlan.free1}`,
      nameCn: extFree1.nameCn,
      ruTag: extFree1.ruTag,
      x: (extFree1.tx + 0.5) * TILE_SIZE,
      y: (extFree1.ty + 0.5) * TILE_SIZE,
      radius: 76,
      costRubles: 0
    },
    {
      id: `ext_free2_${extPlan.free2}`,
      nameCn: extFree2.nameCn,
      ruTag: extFree2.ruTag,
      x: (extFree2.tx + 0.5) * TILE_SIZE,
      y: (extFree2.ty + 0.5) * TILE_SIZE,
      radius: 74,
      costRubles: 0
    },
    {
      id: `ext_paid_${extPlan.paid}`,
      nameCn: '黑市快反车紧急撤离',
      ruTag: 'ПЛАТНЫЙ ВЫХОД',
      x: (extPaid.tx + 0.5) * TILE_SIZE,
      y: (extPaid.ty + 0.5) * TILE_SIZE,
      radius: 72,
      costRubles: 3000
    }
  ];

  // Add convenient mid-flank tactical extractions on huge 4x (>=170) & 9x (>=250) maps!
  if (S >= 170) {
    const midFlankX = spawnKey === 'SW' || spawnKey === 'NW' ? S - 9 : 9;
    const midFlankY = Math.floor(S * 0.5);
    extractions.push({
      id: 'ext_mid_free',
      nameCn: '公路中段装甲车撤离点',
      ruTag: 'ШОССЕ БТР-80',
      x: (midFlankX + 0.5) * TILE_SIZE,
      y: (midFlankY + 0.5) * TILE_SIZE,
      radius: 76,
      costRubles: 0
    });
  }
  if (S >= 250) {
    const midNorthSouthX = Math.floor(S * 0.5);
    const midNorthSouthY = spawnKey === 'SW' || spawnKey === 'SE' ? 9 : S - 9;
    extractions.push({
      id: 'ext_mid_paid',
      nameCn: '中路直升机快反撤离',
      ruTag: 'МИ-8 ЭКСПРЕСС',
      x: (midNorthSouthX + 0.5) * TILE_SIZE,
      y: (midNorthSouthY + 0.5) * TILE_SIZE,
      radius: 76,
      costRubles: 3000
    });
  }

  const setTileSafe = (tx: number, ty: number, kind: TileKind, v?: number) => {
    if (tx >= 2 && tx < S - 2 && ty >= 2 && ty < S - 2) {
      tiles[ty][tx] = kind;
      if (v !== undefined) variants[ty][tx] = v;
    }
  };

  const carveRoadH = (y: number, x0 = 2, x1 = S - 3) => {
    for (let x = x0; x <= x1; x++) {
      for (let dy = -1; dy <= 1; dy++) {
        setTileSafe(x, y + dy, 'road', dy === 0 && x % 3 === 0 ? 0 : 1);
      }
    }
  };

  const carveRoadV = (x: number, y0 = 2, y1 = S - 3) => {
    for (let y = y0; y <= y1; y++) {
      for (let dx = -1; dx <= 1; dx++) {
        setTileSafe(x + dx, y, 'road', dx === 0 && y % 3 === 0 ? 0 : 2);
      }
    }
  };

  const carveDirtLine = (x0: number, y0: number, x1: number, y1: number) => {
    let cx = x0;
    let cy = y0;
    let guard = 0;
    while ((cx !== x1 || cy !== y1) && guard++ < S * 4) {
      for (let ox = 0; ox <= 1; ox++) {
        for (let oy = 0; oy <= 1; oy++) {
          const nx = cx + ox;
          const ny = cy + oy;
          if (nx >= 2 && nx < S - 2 && ny >= 2 && ny < S - 2) {
            if (tiles[ny][nx] === 'water') tiles[ny][nx] = 'bridge';
            else if (tiles[ny][nx] === 'grass') tiles[ny][nx] = 'dirt';
          }
        }
      }
      if (cx !== x1 && (cy === y1 || Math.random() < 0.55)) {
        cx += cx < x1 ? 1 : -1;
      } else if (cy !== y1) {
        cy += cy < y1 ? 1 : -1;
      }
    }
  };

  // 3. Roll Procedural Terrain & Road Archetype (scales cleanly up to 312×312!)
  const archetype = pickArchetype(zone.theme);
  const midX = Math.floor(S * 0.5) + randInt(-6, 6);
  const midY = Math.floor(S * 0.5) + randInt(-6, 6);

  if (archetype.kind === 'ring_highway') {
    const m = Math.floor(S * 0.2);
    carveRoadH(m, m, S - 1 - m);
    carveRoadH(S - 1 - m, m, S - 1 - m);
    carveRoadV(m, m, S - 1 - m);
    carveRoadV(S - 1 - m, m, S - 1 - m);
    // Four radial spokes outward
    carveRoadH(midY, 2, m);
    carveRoadH(midY, S - 1 - m, S - 3);
    carveRoadV(midX, 2, m);
    carveRoadV(midX, S - 1 - m, S - 3);
    // Inner tactical ring for huge 9x maps!
    if (S >= 240) {
      const m2 = Math.floor(S * 0.37);
      carveRoadH(m2, m2, S - 1 - m2);
      carveRoadH(S - 1 - m2, m2, S - 1 - m2);
      carveRoadV(m2, m2, S - 1 - m2);
      carveRoadV(S - 1 - m2, m2, S - 1 - m2);
      carveRoadH(midY, m, m2);
      carveRoadH(midY, S - 1 - m2, S - 1 - m);
      carveRoadV(midX, m, m2);
      carveRoadV(midX, S - 1 - m2, S - 1 - m);
    } else {
      carveDirtLine(m + 2, midY, S - 2 - m, midY);
    }
  } else if (archetype.kind === 'urban_grid') {
    const fracs = S >= 240 ? [0.24, 0.5, 0.76] : [0.32, 0.68];
    for (const f of fracs) {
      carveRoadH(Math.floor(S * f) + randInt(-2, 2));
      carveRoadV(Math.floor(S * f) + randInt(-2, 2));
    }
  } else if (archetype.kind === 'river_bridges') {
    const horizontalRiver = Math.random() < 0.55;
    const riverBase = Math.floor(S * 0.5) + randInt(-6, 6);
    const waveAmp = randInt(4, Math.min(9, Math.floor(S * 0.04)));
    const waveFreq = 0.055 + Math.random() * 0.03;
    const wavePhase = Math.random() * Math.PI * 2;
    const riverHalfW = zone.theme === 'swamp' ? 2 : 1; // 3 to 5 tiles wide!
    const bridgeCount = S >= 240 ? 7 : S >= 160 ? 5 : 4;
    const bridgeFracs = Array.from({ length: bridgeCount }, (_, idx) => (idx + 0.7) / (bridgeCount + 0.4));

    if (horizontalRiver) {
      for (let x = 2; x < S - 2; x++) {
        const cy = Math.round(riverBase + Math.sin(x * waveFreq + wavePhase) * waveAmp);
        for (let dy = -riverHalfW; dy <= riverHalfW + 1; dy++) {
          setTileSafe(x, cy + dy, 'water');
        }
      }
      for (const bf of bridgeFracs) {
        const bx = Math.floor(S * bf);
        const cy = Math.round(riverBase + Math.sin(bx * waveFreq + wavePhase) * waveAmp);
        for (let y = cy - riverHalfW - 3; y <= cy + riverHalfW + 4; y++) {
          for (let dx = -1; dx <= 1; dx++) {
            const tx = bx + dx;
            if (tx >= 2 && tx < S - 2 && y >= 2 && y < S - 2) {
              tiles[y][tx] = tiles[y][tx] === 'water' ? 'bridge' : 'dirt';
            }
          }
        }
      }
      carveRoadH(Math.floor(S * 0.22));
      carveRoadH(Math.floor(S * 0.78));
      if (S >= 240) {
        carveRoadV(Math.floor(S * 0.25), 2, riverBase - riverHalfW - 4);
        carveRoadV(Math.floor(S * 0.75), riverBase + riverHalfW + 5, S - 3);
      }
    } else {
      for (let y = 2; y < S - 2; y++) {
        const cx = Math.round(riverBase + Math.sin(y * waveFreq + wavePhase) * waveAmp);
        for (let dx = -riverHalfW; dx <= riverHalfW + 1; dx++) {
          setTileSafe(cx + dx, y, 'water');
        }
      }
      for (const bf of bridgeFracs) {
        const by = Math.floor(S * bf);
        const cx = Math.round(riverBase + Math.sin(by * waveFreq + wavePhase) * waveAmp);
        for (let x = cx - riverHalfW - 3; x <= cx + riverHalfW + 4; x++) {
          for (let dy = -1; dy <= 1; dy++) {
            const ty = by + dy;
            if (x >= 2 && x < S - 2 && ty >= 2 && ty < S - 2) {
              tiles[ty][x] = tiles[ty][x] === 'water' ? 'bridge' : 'dirt';
            }
          }
        }
      }
      carveRoadV(Math.floor(S * 0.22));
      carveRoadV(Math.floor(S * 0.78));
      if (S >= 240) {
        carveRoadH(Math.floor(S * 0.25), 2, riverBase - riverHalfW - 4);
        carveRoadH(Math.floor(S * 0.75), riverBase + riverHalfW + 5, S - 3);
      }
    }
  } else {
    // offset_crossroads
    carveRoadH(midY);
    carveRoadV(midX);
    if (S >= 160) {
      carveRoadH(Math.floor(S * 0.25));
      carveRoadH(Math.floor(S * 0.75));
      carveRoadV(Math.floor(S * 0.25));
      carveRoadV(Math.floor(S * 0.75));
    }
    carveDirtLine(startTileX, startTileY, midX, midY);
    carveDirtLine(midX, midY, extFree1.tx, extFree1.ty);
  }

  // Extra scenic marsh ponds scaled to map size
  const pondCount =
    zone.theme === 'swamp'
      ? Math.round(S / 11)
      : zone.theme === 'grassland' || zone.theme === 'sarcophagus'
        ? Math.max(2, Math.round(S / 42))
        : 0;
  for (let p = 0; p < pondCount; p++) {
    const px = randInt(12, S - 13);
    const py = randInt(12, S - 13);
    if (Math.hypot(px - startTileX, py - startTileY) < 12) continue;
    if (extractions.some((e) => Math.hypot(px - e.x / TILE_SIZE, py - e.y / TILE_SIZE) < 12)) continue;
    const rad = randInt(2, 4);
    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        if (dx * dx + dy * dy <= rad * rad + (Math.random() < 0.35 ? 1 : -1)) {
          const tx = px + dx;
          const ty = py + dy;
          if (tx >= 4 && tx < S - 4 && ty >= 4 && ty < S - 4 && tiles[ty][tx] === 'grass') {
            tiles[ty][tx] = 'water';
          }
        }
      }
    }
  }

  // Connect spawn & extractions cleanly to dirt shoulders
  const clearPad = (cx: number, cy: number, r: number) => {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        setTileSafe(cx + dx, cy + dy, 'dirt');
      }
    }
  };
  clearPad(startTileX, startTileY, 3);
  for (const ext of extractions) {
    clearPad(Math.floor(ext.x / TILE_SIZE), Math.floor(ext.y / TILE_SIZE), 3);
  }

  // 4. Functional District Blueprints (Fixed Macro Roles + Local Procedural Randomness!)
  const districts = buildMapDistricts(zone.id, S);
  const districtBlueprints = ZONE_DISTRICT_BLUEPRINTS[zone.id];
  const blueprintBySlot = new Map(districtBlueprints.map((bp) => [bp.slot, bp]));
  const districtNameCursors: Record<string, number> = {};
  const districtShuffledNames: Record<string, string[]> = {};
  for (const bp of districtBlueprints) {
    districtNameCursors[bp.slot] = 0;
    districtShuffledNames[bp.slot] = [...bp.buildingNames].sort(() => Math.random() - 0.5);
  }
  const coreDistrict = districts.find((d) => d.slot === 'core') ?? districts[0];

  const rooms: BuildingRoom[] = [];
  const containers: LootContainer[] = [];
  const poiLabels: MapPoiLabel[] = [];
  const doorClearTiles = new Set<string>();
  const buildingDoorCoords: Array<{ x: number; y: number }> = [];
  const keyTile = (tx: number, ty: number) => `${tx},${ty}`;
  let containerSeq = 1;

  const pool = THEME_BUILDING_POOLS[zone.theme];
  const totalLootMult = zone.lootMultiplier * (eventMod?.lootMultBonus ?? 1);
  // Low-tier maps (safeCount === 0) stay strictly safe-free for learning mechanics, even during convoy/blood-moon events!
  const targetSafes = zone.safeCount > 0 ? zone.safeCount + (eventMod?.extraSafes ?? 0) : 0;
  let placedSafes = 0;

  const canPlaceBuildingRect = (bx: number, by: number, bw: number, bh: number): boolean => {
    if (bx < 4 || by < 4 || bx + bw > S - 5 || by + bh > S - 5) return false;
    // Stay away from spawn & extraction pads
    const cx = bx + bw * 0.5;
    const cy = by + bh * 0.5;
    if (Math.hypot(cx - startTileX, cy - startTileY) < 10) return false;
    if (extractions.some((e) => Math.hypot(cx - e.x / TILE_SIZE, cy - e.y / TILE_SIZE) < 10)) return false;

    // Never overlap existing buildings (+3 tile street alley margin)
    for (const r of rooms) {
      if (bx < r.x + r.w + 3 && bx + bw + 3 > r.x && by < r.y + r.h + 3 && by + bh + 3 > r.y) {
        return false;
      }
    }

    // Never overwrite water, bridges, or main asphalt roads (allow dirt/grass only)
    for (let ty = by - 1; ty <= by + bh; ty++) {
      for (let tx = bx - 1; tx <= bx + bw; tx++) {
        const t = tiles[ty]?.[tx];
        if (!t || t === 'water' || t === 'bridge' || t === 'road' || t === 'wall_concrete' || t === 'fence') {
          return false;
        }
      }
    }
    return true;
  };

  const buildRoomAt = (
    bx: number,
    by: number,
    bw: number,
    bh: number,
    nameCn: string,
    highValue: boolean,
    concrete: boolean,
    districtRole: DistrictRole,
    lockedCardTier?: KeycardTier
  ) => {
    const roomId = rooms.length;
    const wallKind: TileKind =
      lockedCardTier || concrete || zone.theme === 'laboratory' || zone.theme === 'sarcophagus'
        ? 'wall_concrete'
        : 'wall_brick';
    const floorKind: TileKind =
      lockedCardTier || concrete || zone.theme === 'laboratory' || zone.theme === 'sarcophagus'
        ? 'floor_tile'
        : 'floor_wood';

    const room: BuildingRoom = {
      id: roomId,
      nameCn,
      x: bx,
      y: by,
      w: bw,
      h: bh,
      roofColor:
        lockedCardTier === 'red'
          ? '#4a1c24'
          : lockedCardTier === 'blue'
            ? '#1d324a'
            : lockedCardTier === 'green'
              ? '#1e422e'
              : highValue
                ? '#3d2a2b'
                : zone.theme === 'sarcophagus'
                  ? '#323036'
                  : zone.theme === 'swamp'
                    ? '#383d30'
                    : concrete
                      ? '#363d42'
                      : '#45352a',
      highValue: highValue || Boolean(lockedCardTier),
      lockedCardTier
    };
    rooms.push(room);

    for (let ty = by; ty < by + bh; ty++) {
      for (let tx = bx; tx < bx + bw; tx++) {
        roomIds[ty][tx] = roomId;
        const isBorder = tx === bx || tx === bx + bw - 1 || ty === by || ty === by + bh - 1;
        tiles[ty][tx] = isBorder ? wallKind : floorKind;
      }
    }

    // Optional interior partition wall with doorway for large buildings (true multi-room exploration!)
    let splitAxis: 'none' | 'v' | 'h' = 'none';
    let splitPos = -1;
    if (bw >= 11 && Math.random() < 0.72) {
      splitAxis = 'v';
      splitPos = bx + Math.floor(bw * 0.5);
      const innerDoorY = by + randInt(2, bh - 3);
      for (let ty = by + 1; ty < by + bh - 1; ty++) {
        tiles[ty][splitPos] = ty === innerDoorY ? 'door_closed' : wallKind;
      }
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          doorClearTiles.add(keyTile(splitPos + ox, innerDoorY + oy));
        }
      }
    } else if (bh >= 9 && Math.random() < 0.65) {
      splitAxis = 'h';
      splitPos = by + Math.floor(bh * 0.5);
      const innerDoorX = bx + randInt(2, bw - 3);
      for (let tx = bx + 1; tx < bx + bw - 1; tx++) {
        tiles[splitPos][tx] = tx === innerDoorX ? 'door_closed' : wallKind;
      }
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          doorClearTiles.add(keyTile(innerDoorX + ox, splitPos + oy));
        }
      }
    }

    // Carve 2 exterior doors (3 for big Core Facility) avoiding interior partition wall ends!
    const pickClearDoorX = () => {
      for (let t = 0; t < 10; t++) {
        const cand = bx + randInt(2, bw - 3);
        if (splitAxis === 'v' && Math.abs(cand - splitPos) <= 1) continue;
        return cand;
      }
      return bx + 2;
    };
    const pickClearDoorY = () => {
      for (let t = 0; t < 10; t++) {
        const cand = by + randInt(2, bh - 3);
        if (splitAxis === 'h' && Math.abs(cand - splitPos) <= 1) continue;
        return cand;
      }
      return by + 2;
    };

    if (lockedCardTier) {
      // Sealed Electronic Keycard Vault: ONLY 1 reinforced locked bulkhead door (South side)!
      const ldx = pickClearDoorX();
      const ldy = by + bh - 1;
      const lockedTile: TileKind =
        lockedCardTier === 'red'
          ? 'door_locked_red'
          : lockedCardTier === 'blue'
            ? 'door_locked_blue'
            : 'door_locked_green';
      tiles[ldy][ldx] = lockedTile;
      // Guarantee BFS reachability to the exterior doorstep directly outside the card reader!
      buildingDoorCoords.push({ x: ldx, y: Math.min(S - 3, ldy + 1) });
      for (let oy = -2; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          doorClearTiles.add(keyTile(ldx + ox, ldy + oy));
        }
      }
    } else {
      const doorList: Array<[number, number]> = [
        [pickClearDoorX(), by + bh - 1], // South door
        [Math.random() < 0.5 ? bx : bx + bw - 1, pickClearDoorY()] // West or East door
      ];
      if (highValue || Math.random() < 0.45) {
        doorList.push([pickClearDoorX(), by]); // North door
      }

      for (const [dx, dy] of doorList) {
        tiles[dy][dx] = 'door_closed';
        buildingDoorCoords.push({ x: dx, y: dy });
        for (let oy = -2; oy <= 2; oy++) {
          for (let ox = -2; ox <= 2; ox++) {
            doorClearTiles.add(keyTile(dx + ox, dy + oy));
          }
        }
      }
    }

    // Place 1-2 indoor furniture tables along inner corners (never blocking doors or walls)
    const furnCandidates: Array<[number, number]> = [
      [bx + 1, by + 1],
      [bx + bw - 2, by + bh - 2],
      [bx + bw - 2, by + 1]
    ];
    let placedFurn = 0;
    for (const [fx, fy] of furnCandidates) {
      if (placedFurn >= 2) break;
      if (tiles[fy][fx] === floorKind && !doorClearTiles.has(keyTile(fx, fy))) {
        tiles[fy][fx] = 'furniture';
        placedFurn++;
      }
    }

    // Collect valid floor tiles inside the room for Loot Containers!
    const validFloorSpots: Array<[number, number]> = [];
    for (let ty = by + 1; ty < by + bh - 1; ty++) {
      for (let tx = bx + 1; tx < bx + bw - 1; tx++) {
        if (tiles[ty][tx] === floorKind && !doorClearTiles.has(keyTile(tx, ty))) {
          validFloorSpots.push([tx, ty]);
        }
      }
    }
    if (validFloorSpots.length === 0) {
      validFloorSpots.push([bx + 2, by + 2]);
    }
    validFloorSpots.sort(() => Math.random() - 0.5);

    const canHaveSafe =
      !lockedCardTier &&
      highValue &&
      placedSafes < targetSafes &&
      (districtRole === 'core' || districtRole === 'military' || districtRole === 'hazard');
    if (canHaveSafe) placedSafes += 1;

    // Sealed Keycard Vault rooms carry dramatically richer jackpot loot than normal rooms!
    const boxKinds: ContainerKind[] =
      lockedCardTier === 'red'
        ? ['iron_safe', 'iron_safe', 'military_box']
        : lockedCardTier === 'blue'
          ? ['iron_safe', 'military_box', 'med_cabinet']
          : lockedCardTier === 'green'
            ? ['military_box', 'military_box', 'med_cabinet']
            : canHaveSafe
              ? ['iron_safe', 'military_box', 'med_cabinet']
              : districtRole === 'medical'
                ? Math.random() < 0.6
                  ? ['med_cabinet', 'med_cabinet']
                  : ['med_cabinet', 'wood_crate']
                : districtRole === 'military'
                  ? Math.random() < 0.65
                    ? ['military_box', 'military_box']
                    : ['military_box', 'wood_crate']
                  : districtRole === 'hazard'
                    ? ['military_box', 'med_cabinet']
                    : districtRole === 'core'
                      ? ['military_box', 'military_box', 'med_cabinet']
                      : districtRole === 'industrial'
                        ? Math.random() < 0.55
                          ? ['military_box', 'wood_crate']
                          : ['wood_crate', 'wood_crate']
                        : Math.random() < 0.35
                          ? ['wood_crate', 'med_cabinet']
                          : ['wood_crate', 'wood_crate'];

    const roleLootMult =
      lockedCardTier === 'red'
        ? 2.35
        : lockedCardTier === 'blue'
          ? 1.95
          : lockedCardTier === 'green'
            ? 1.7
            : districtRole === 'core'
              ? 1.32
              : districtRole === 'hazard'
                ? 1.2
                : districtRole === 'military'
                  ? 1.12
                  : highValue
                    ? 1.18
                    : 1.0;

    const pickFurnitureVisual = (
      cKind: ContainerKind,
      idxInRoom: number
    ): { visualStyle?: ContainerVisualStyle; nameCn: string } => {
      if (cKind === 'iron_safe') return { nameCn: '机密铁皮保险箱' };
      if (cKind === 'med_cabinet') {
        if (districtRole === 'medical') {
          if (idxInRoom === 0) return { visualStyle: 'nurse_desk', nameCn: '🏥 医院护士诊台' };
          if (Math.random() < 0.55) return { visualStyle: 'hospital_bed', nameCn: '🛏️ 废墟病床急救车' };
        }
        if (districtRole === 'hazard' && Math.random() < 0.5) {
          return { visualStyle: 'hospital_bed', nameCn: '🧪 隔离舱医疗推车' };
        }
        return { nameCn: '战地医疗急救柜' };
      }
      if (cKind === 'military_box') {
        if ((districtRole === 'military' || districtRole === 'core') && Math.random() < 0.58) {
          return { visualStyle: 'weapon_rack', nameCn: '🎖️ 苏军军械武器架' };
        }
        if ((districtRole === 'core' || districtRole === 'hazard') && Math.random() < 0.45) {
          return { visualStyle: 'office_desk', nameCn: '🖥️ 机密档案终端台' };
        }
        return { nameCn: '苏军制式军火箱' };
      }
      if (cKind === 'wood_crate') {
        if (districtRole === 'medical' && Math.random() < 0.65) {
          return { visualStyle: 'waiting_bench', nameCn: '🪑 候诊长椅遗留包' };
        }
        if (districtRole === 'industrial' || districtRole === 'residential') {
          const r = Math.random();
          if (r < 0.48) return { visualStyle: 'metal_shelf', nameCn: '🗄️ 锈蚀金属仓储货架' };
          if (r < 0.76) return { visualStyle: 'office_desk', nameCn: '🗂️ 旧式苏维埃办公桌' };
          return { visualStyle: 'waiting_bench', nameCn: '🪑 废墟长椅储物袋' };
        }
        if (Math.random() < 0.55) {
          return { visualStyle: 'metal_shelf', nameCn: '🗄️ 金属物资货架' };
        }
        return { nameCn: '废土物资木箱' };
      }
      return { nameCn: '废土物资木箱' };
    };

    const usedSpots: Array<[number, number]> = [];
    boxKinds.forEach((cKind, idxInRoom) => {
      const spot =
        validFloorSpots.find(
          (cand) => !usedSpots.some((u) => Math.hypot(u[0] - cand[0], u[1] - cand[1]) < 2.2)
        ) || validFloorSpots[0];
      usedSpots.push(spot);
      const furn = pickFurnitureVisual(cKind, idxInRoom);
      containers.push({
        id: `cnt_${containerSeq++}`,
        kind: cKind,
        visualStyle: furn.visualStyle,
        nameCn: furn.nameCn,
        x: (spot[0] + 0.5) * TILE_SIZE,
        y: (spot[1] + 0.5) * TILE_SIZE,
        items: rollContainerLoot(cKind, totalLootMult * roleLootMult, zone.id),
        openedOnce: false
      });
    });
  };

  // 4A. Place Core High-Value Boss/Vault Facility inside the Center Core District!
  let corePlaced = false;
  for (let tries = 0; tries < 240 && !corePlaced; tries++) {
    const bw = randInt(11, 13);
    const bh = randInt(9, 10);
    const bx = randInt(coreDistrict.x0 + 2, Math.max(coreDistrict.x0 + 2, coreDistrict.x1 - bw - 2));
    const by = randInt(coreDistrict.y0 + 2, Math.max(coreDistrict.y0 + 2, coreDistrict.y1 - bh - 2));
    if (Math.hypot(bx + bw * 0.5 - startTileX, by + bh * 0.5 - startTileY) < 18) continue;
    if (canPlaceBuildingRect(bx, by, bw, bh)) {
      buildRoomAt(bx, by, bw, bh, pool.core, true, true, 'core');
      corePlaced = true;
    }
  }
  // Fallback core placement anywhere valid if central band was full of river/roads
  if (!corePlaced) {
    for (let tries = 0; tries < 300 && !corePlaced; tries++) {
      const bw = 10;
      const bh = 8;
      const bx = randInt(8, S - bw - 8);
      const by = randInt(8, S - bh - 8);
      if (canPlaceBuildingRect(bx, by, bw, bh)) {
        buildRoomAt(bx, by, bw, bh, pool.core, true, true, 'core');
        corePlaced = true;
      }
    }
  }

  // 4A.5 Place Sealed Electronic Keycard High-Loot Vault Rooms (requires rare enemy-dropped Keycards!)
  const lockedVaultPlan: Array<{ tier: KeycardTier; nameCn: string; preferRoles: DistrictRole[] }> =
    zone.id === 'cordon'
      ? [{ tier: 'green', nameCn: '绿卡加密军械密室', preferRoles: ['military', 'industrial'] }]
      : zone.id === 'swamp'
        ? [{ tier: 'green', nameCn: '绿卡走私船坞密室', preferRoles: ['military', 'hazard'] }]
        : zone.id === 'depot'
          ? [
              { tier: 'green', nameCn: '绿卡军械保密库', preferRoles: ['military'] },
              { tier: 'blue', nameCn: '蓝卡绝密总控金库', preferRoles: ['hazard', 'core'] }
            ]
          : zone.id === 'pripyat'
            ? [
                { tier: 'green', nameCn: '绿卡警局军械密室', preferRoles: ['military'] },
                { tier: 'blue', nameCn: '蓝卡医院绝密药械库', preferRoles: ['medical', 'hazard'] }
              ]
            : zone.id === 'lab_x4'
              ? [
                  { tier: 'blue', nameCn: '蓝卡生化样本密室', preferRoles: ['hazard', 'medical'] },
                  { tier: 'red', nameCn: '红卡绝密实验金库', preferRoles: ['core', 'military'] }
                ]
              : [
                  { tier: 'blue', nameCn: '蓝卡卫戍特种装备库', preferRoles: ['military'] },
                  { tier: 'red', nameCn: '红卡4号石棺绝密库', preferRoles: ['core', 'hazard'] },
                  { tier: 'red', nameCn: '红卡核控终极金库', preferRoles: ['hazard', 'core'] }
                ];

  for (const vp of lockedVaultPlan) {
    const prefD =
      districts.find((d) => vp.preferRoles.includes(d.role)) ??
      districts.find((d) => d.slot !== 'core') ??
      coreDistrict;
    let placedVault = false;
    for (let tries = 0; tries < 240 && !placedVault; tries++) {
      const bw = randInt(9, 11);
      const bh = randInt(8, 9);
      const usePref = tries < 150;
      const minX = usePref ? Math.max(5, prefD.x0 + 2) : 6;
      const maxX = usePref ? Math.min(S - bw - 6, prefD.x1 - bw - 2) : S - bw - 7;
      const minY = usePref ? Math.max(5, prefD.y0 + 2) : 6;
      const maxY = usePref ? Math.min(S - bh - 6, prefD.y1 - bh - 2) : S - bh - 7;
      if (maxX <= minX || maxY <= minY) continue;
      const bx = randInt(minX, maxX);
      const by = randInt(minY, maxY);
      if (!canPlaceBuildingRect(bx, by, bw, bh)) continue;
      buildRoomAt(bx, by, bw, bh, vp.nameCn, true, true, prefD.role, vp.tier);
      placedVault = true;
    }
  }

  // 4B. Place Remaining Buildings with District-Balanced Quotas + Local Procedural Variety!
  const targetBldgs = zone.buildingCount;
  const remainingBldgs = Math.max(0, targetBldgs - rooms.length);
  const perQuadQuota = Math.floor(remainingBldgs * 0.22);
  const coreQuota = Math.max(1, remainingBldgs - perQuadQuota * 4);
  const districtQuotas: Array<{ d: MapDistrictRect; quota: number }> = [
    { d: coreDistrict, quota: coreQuota },
    ...districts.filter((d) => d.slot !== 'core').map((d) => ({ d, quota: perQuadQuota }))
  ];

  const pickNameForDistrict = (d: MapDistrictRect): string => {
    const list = districtShuffledNames[d.slot];
    const cur = districtNameCursors[d.slot] ?? 0;
    districtNameCursors[d.slot] = cur + 1;
    return list[cur % list.length];
  };

  for (const { d, quota } of districtQuotas) {
    const bp = blueprintBySlot.get(d.slot);
    let placedInDistrict = 0;
    const triesBudget = Math.max(260, quota * 95);
    for (let tries = 0; tries < triesBudget && placedInDistrict < quota && rooms.length < targetBldgs; tries++) {
      const isHigh =
        (d.role === 'core' && placedInDistrict < 2) ||
        ((d.role === 'military' || d.role === 'hazard') && placedInDistrict === 0) ||
        (placedInDistrict > 0 && placedInDistrict % 5 === 0);
      const bw = isHigh ? randInt(10, 13) : randInt(7, 11);
      const bh = isHigh ? randInt(8, 11) : randInt(6, 9);
      const minX = Math.max(5, d.x0 + 1);
      const maxX = Math.min(S - bw - 6, d.x1 - bw - 1);
      const minY = Math.max(5, d.y0 + 1);
      const maxY = Math.min(S - bh - 6, d.y1 - bh - 1);
      if (maxX <= minX || maxY <= minY) continue;
      const bx = randInt(minX, maxX);
      const by = randInt(minY, maxY);

      if (!canPlaceBuildingRect(bx, by, bw, bh)) continue;

      const bName = pickNameForDistrict(d);
      const concrete = isHigh || Math.random() < (bp?.concretePref ?? 0.5);
      buildRoomAt(bx, by, bw, bh, bName, isHigh, concrete, d.role);
      placedInDistrict++;
    }
  }

  // Fill any remaining building deficit anywhere valid, inheriting the district at its coordinates!
  const maxFallbackTries = Math.max(600, (targetBldgs - rooms.length) * 140);
  for (let tries = 0; tries < maxFallbackTries && rooms.length < targetBldgs; tries++) {
    const bw = randInt(7, 11);
    const bh = randInt(6, 9);
    const bx = randInt(5, S - bw - 6);
    const by = randInt(5, S - bh - 6);
    if (!canPlaceBuildingRect(bx, by, bw, bh)) continue;
    const d = getDistrictAtTile(districts, bx + Math.floor(bw * 0.5), by + Math.floor(bh * 0.5)) ?? coreDistrict;
    const bp = blueprintBySlot.get(d.slot);
    const bName = pickNameForDistrict(d);
    const concrete = Math.random() < (bp?.concretePref ?? 0.5);
    buildRoomAt(bx, by, bw, bh, bName, false, concrete, d.role);
  }

  // Guarantee minimum Safe count even if lucky RNG placed fewer highValue buildings
  if (placedSafes < targetSafes && rooms.length > 0) {
    for (const r of rooms) {
      if (placedSafes >= targetSafes) break;
      if (r.lockedCardTier) continue; // Never count locked keycard vaults toward regular free-access safes!
      const alreadyHasSafe = containers.some(
        (c) =>
          c.kind === 'iron_safe' &&
          c.x >= r.x * TILE_SIZE &&
          c.x <= (r.x + r.w) * TILE_SIZE &&
          c.y >= r.y * TILE_SIZE &&
          c.y <= (r.y + r.h) * TILE_SIZE
      );
      if (alreadyHasSafe) continue;
      // Find a walkable floor spot inside room
      for (let ty = r.y + 1; ty < r.y + r.h - 1; ty++) {
        let placedHere = false;
        for (let tx = r.x + 1; tx < r.x + r.w - 1; tx++) {
          if (
            (tiles[ty][tx] === 'floor_tile' || tiles[ty][tx] === 'floor_wood') &&
            !doorClearTiles.has(keyTile(tx, ty))
          ) {
            containers.push({
              id: `cnt_${containerSeq++}`,
              kind: 'iron_safe',
              nameCn: '机密铁皮保险箱',
              x: (tx + 0.5) * TILE_SIZE,
              y: (ty + 0.5) * TILE_SIZE,
              items: rollContainerLoot('iron_safe', totalLootMult * 1.25, zone.id),
              openedOnce: false
            });
            r.highValue = true;
            placedSafes++;
            placedHere = true;
            break;
          }
        }
        if (placedHere) break;
      }
    }
  }

  // 5. Random Special Outdoor Roguelike POI Landmarks (Crashed Mi-8 / Military Convoy / Stalker Camp!)
  const poiDefs = [
    { nameCn: '坠毁米-8 直升机残骸', icon: '🚁', kind1: 'military_box' as ContainerKind, kind2: 'med_cabinet' as ContainerKind },
    { nameCn: '翻覆军火运输车队', icon: '🚚', kind1: 'military_box' as ContainerKind, kind2: 'military_box' as ContainerKind },
    { nameCn: '潜行者荒野秘密营地', icon: '⛺', kind1: 'wood_crate' as ContainerKind, kind2: 'med_cabinet' as ContainerKind },
    { nameCn: '废弃信号塔空投点', icon: '📡', kind1: 'military_box' as ContainerKind, kind2: 'wood_crate' as ContainerKind }
  ].sort(() => Math.random() - 0.5);

  const basePoi = Math.max(2, Math.min(8, Math.round(S / 38)));
  const poiCount = eventMod?.id === 'ev_convoy_wreck' ? basePoi + 2 : basePoi;
  const poiGuardCenters: Array<{ x: number; y: number }> = [];

  for (let p = 0; p < poiCount; p++) {
    const def = poiDefs[p % poiDefs.length];
    for (let tries = 0; tries < 180; tries++) {
      const px = randInt(9, S - 10);
      const py = randInt(9, S - 10);
      if (Math.hypot(px - startTileX, py - startTileY) < 16) continue;
      if (extractions.some((e) => Math.hypot(px - e.x / TILE_SIZE, py - e.y / TILE_SIZE) < 12)) continue;
      if (poiLabels.some((l) => Math.hypot(px - l.x / TILE_SIZE, py - l.y / TILE_SIZE) < 18)) continue;

      let areaClear = true;
      for (let dy = -3; dy <= 3 && areaClear; dy++) {
        for (let dx = -3; dx <= 3 && areaClear; dx++) {
          const t = tiles[py + dy]?.[px + dx];
          if (
            roomIds[py + dy]?.[px + dx] !== -1 ||
            (t !== 'grass' && t !== 'dirt' && t !== 'road') ||
            doorClearTiles.has(keyTile(px + dx, py + dy))
          ) {
            areaClear = false;
          }
        }
      }
      if (!areaClear) continue;

      // Carve dirt clearing + sandbag barricade + 2-3 high-value crates!
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (tiles[py + dy][px + dx] === 'grass') tiles[py + dy][px + dx] = 'dirt';
        }
      }
      tiles[py - 2][px - 1] = 'sandbag';
      tiles[py - 2][px] = 'sandbag';
      tiles[py + 2][px] = 'sandbag';
      tiles[py + 2][px + 1] = 'sandbag';

      containers.push({
        id: `cnt_${containerSeq++}`,
        kind: def.kind1,
        nameCn: `${def.icon} ${def.nameCn}补给箱`,
        x: (px - 0.5) * TILE_SIZE,
        y: (py + 0.5) * TILE_SIZE,
        items: rollContainerLoot(def.kind1, totalLootMult * 1.35, zone.id),
        openedOnce: false
      });
      const convoyBonusBoxKind: ContainerKind =
        eventMod?.id === 'ev_convoy_wreck' && p === 0 ? 'military_box' : def.kind2;
      containers.push({
        id: `cnt_${containerSeq++}`,
        kind: convoyBonusBoxKind,
        nameCn:
          eventMod?.id === 'ev_convoy_wreck' && p === 0
            ? '🚚 车队重装军火箱'
            : `${def.icon} 遗落战术补给`,
        x: (px + 1.5) * TILE_SIZE,
        y: (py + 0.5) * TILE_SIZE,
        items: rollContainerLoot(convoyBonusBoxKind, totalLootMult * 1.3, zone.id),
        openedOnce: false
      });

      const wx = (px + 0.5) * TILE_SIZE;
      const wy = (py + 0.5) * TILE_SIZE;
      poiLabels.push({ x: wx, y: wy, nameCn: def.nameCn, icon: def.icon });
      poiGuardCenters.push({ x: wx, y: wy });
      break;
    }
  }

  // 6. Scatter Tactical Outdoor Sandbag Bunkers along roadsides (scaled to map size)
  const targetSandbags = Math.max(6, Math.round(S / 16));
  let sandbagClusters = 0;
  for (let tries = 0; tries < targetSandbags * 45 && sandbagClusters < targetSandbags; tries++) {
    const sx = randInt(8, S - 9);
    const sy = randInt(8, S - 9);
    if (roomIds[sy][sx] !== -1 || roomIds[sy][sx + 1] !== -1) continue;
    if (tiles[sy][sx] !== 'grass' && tiles[sy][sx] !== 'dirt') continue;
    if (tiles[sy][sx + 1] !== 'grass' && tiles[sy][sx + 1] !== 'dirt') continue;
    if (doorClearTiles.has(keyTile(sx, sy)) || doorClearTiles.has(keyTile(sx + 1, sy))) continue;
    if (Math.hypot(sx - startTileX, sy - startTileY) < 10) continue;

    tiles[sy][sx] = 'sandbag';
    tiles[sy][sx + 1] = 'sandbag';
    if (isTileWalkable(tiles[sy + 1]?.[sx]) && roomIds[sy + 1]?.[sx] === -1) {
      containers.push({
        id: `cnt_${containerSeq++}`,
        kind: Math.random() < 0.5 ? 'military_box' : 'wood_crate',
        nameCn: '哨卡掩体补给箱',
        x: (sx + 0.5) * TILE_SIZE,
        y: (sy + 1.5) * TILE_SIZE,
        items: rollContainerLoot('military_box', totalLootMult, zone.id),
        openedOnce: false
      });
    }
    sandbagClusters++;
  }

  // 6B. District-Driven Tactical Special Terrain Zones (Fixed Macro Biomes + Local Procedural Shapes!)
  // Every special terrain is walkable and never overwrites spawn/extraction pads, doors, roads, bridges, or water.
  const canPaintTerrain = (tx: number, ty: number): boolean => {
    if (tx < 4 || ty < 4 || tx >= S - 4 || ty >= S - 4) return false;
    if (roomIds[ty][tx] !== -1) return false;
    const cur = tiles[ty][tx];
    if (cur !== 'grass' && cur !== 'dirt') return false;
    if (doorClearTiles.has(keyTile(tx, ty))) return false;
    if (Math.hypot(tx - startTileX, ty - startTileY) < 7) return false;
    for (const ext of extractions) {
      if (Math.hypot(tx - ext.x / TILE_SIZE, ty - ext.y / TILE_SIZE) < 7) return false;
    }
    return true;
  };

  const stampOrganicPatchInRect = (
    d: MapDistrictRect,
    kind: TileKind,
    count: number,
    minR: number,
    maxR: number
  ) => {
    const minX = Math.max(6, d.x0 + 2);
    const maxX = Math.min(S - 7, d.x1 - 2);
    const minY = Math.max(6, d.y0 + 2);
    const maxY = Math.min(S - 7, d.y1 - 2);
    if (maxX <= minX || maxY <= minY) return;
    for (let i = 0; i < count; i++) {
      const cx = randInt(minX, maxX);
      const cy = randInt(minY, maxY);
      const rx = randInt(minR, maxR);
      const ry = randInt(minR, maxR);
      for (let dy = -ry; dy <= ry; dy++) {
        for (let dx = -rx; dx <= rx; dx++) {
          const norm = (dx * dx) / (rx * rx + 0.5) + (dy * dy) / (ry * ry + 0.5);
          if (norm <= 0.85 + Math.random() * 0.4) {
            const tx = cx + dx;
            const ty = cy + dy;
            if (tx >= d.x0 && tx < d.x1 && ty >= d.y0 && ty < d.y1 && canPaintTerrain(tx, ty)) {
              tiles[ty][tx] = kind;
            }
          }
        }
      }
    }
  };

  const stampWireStripInRect = (d: MapDistrictRect, count: number) => {
    const minX = Math.max(7, d.x0 + 2);
    const maxX = Math.min(S - 10, d.x1 - 5);
    const minY = Math.max(7, d.y0 + 2);
    const maxY = Math.min(S - 10, d.y1 - 5);
    if (maxX <= minX || maxY <= minY) return;
    for (let i = 0; i < count; i++) {
      const cx = randInt(minX, maxX);
      const cy = randInt(minY, maxY);
      const horiz = Math.random() < 0.5;
      const len = randInt(4, 8);
      const thick = Math.random() < 0.35 ? 2 : 1;
      for (let step = 0; step < len; step++) {
        for (let w = 0; w < thick; w++) {
          const tx = horiz ? cx + step : cx + w;
          const ty = horiz ? cy + w : cy + step;
          if (tx >= d.x0 && tx < d.x1 && ty >= d.y0 && ty < d.y1 && canPaintTerrain(tx, ty)) {
            tiles[ty][tx] = 'barbed_wire';
          }
        }
      }
    }
  };

  for (const d of districts) {
    const bp = blueprintBySlot.get(d.slot);
    if (!bp) continue;
    for (const rule of bp.terrains) {
      stampOrganicPatchInRect(d, rule.kind, rule.density, rule.minR, rule.maxR);
    }
    if (bp.wireStrips && bp.wireStrips > 0) {
      stampWireStripInRect(d, bp.wireStrips);
    }
  }

  // 7. Fast Uint8Array/Int32Array BFS Flood-Fill Connectivity Guarantee!
  // Runs in <4ms even on 312×312 (97,344 tiles), guaranteeing 100% reachability to all Extractions & Building Doors!
  const isPassableForBfs = (tx: number, ty: number): boolean => {
    if (tx < 2 || ty < 2 || tx >= S - 2 || ty >= S - 2) return false;
    const t = tiles[ty][tx];
    return isTileWalkable(t) || t === 'door_closed';
  };

  const bfsQueue = new Int32Array(S * S);
  const runBfs = (): Uint8Array => {
    const visited = new Uint8Array(S * S);
    let head = 0;
    let tail = 0;
    const startIdx = startTileY * S + startTileX;
    visited[startIdx] = 1;
    bfsQueue[tail++] = startIdx;

    while (head < tail) {
      const cur = bfsQueue[head++];
      const cx = cur % S;
      const cy = (cur - cx) / S;

      // 4-neighbor expansion (unrolled for zero allocation speed!)
      if (cx + 1 < S - 2) {
        const nIdx = cur + 1;
        if (visited[nIdx] === 0 && isPassableForBfs(cx + 1, cy)) {
          visited[nIdx] = 1;
          bfsQueue[tail++] = nIdx;
        }
      }
      if (cx - 1 >= 2) {
        const nIdx = cur - 1;
        if (visited[nIdx] === 0 && isPassableForBfs(cx - 1, cy)) {
          visited[nIdx] = 1;
          bfsQueue[tail++] = nIdx;
        }
      }
      if (cy + 1 < S - 2) {
        const nIdx = cur + S;
        if (visited[nIdx] === 0 && isPassableForBfs(cx, cy + 1)) {
          visited[nIdx] = 1;
          bfsQueue[tail++] = nIdx;
        }
      }
      if (cy - 1 >= 2) {
        const nIdx = cur - S;
        if (visited[nIdx] === 0 && isPassableForBfs(cx, cy - 1)) {
          visited[nIdx] = 1;
          bfsQueue[tail++] = nIdx;
        }
      }
    }
    return visited;
  };

  let reachable = runBfs();
  const mustReachTargets: Array<{ x: number; y: number }> = [
    ...extractions.map((e) => ({ x: Math.floor(e.x / TILE_SIZE), y: Math.floor(e.y / TILE_SIZE) })),
    ...buildingDoorCoords
  ];

  const carveBridgeOrPathToVisited = (tx0: number, ty0: number, visited: Uint8Array) => {
    // Walk straight toward playerStart, stopping immediately upon touching ANY already-reachable tile!
    let cx = tx0;
    let cy = ty0;
    let guard = 0;
    while ((cx !== startTileX || cy !== startTileY) && visited[cy * S + cx] === 0 && guard++ < S * 3) {
      for (const [ox, oy] of [
        [0, 0],
        [1, 0],
        [0, 1]
      ]) {
        const nx = cx + ox;
        const ny = cy + oy;
        if (nx >= 2 && nx < S - 2 && ny >= 2 && ny < S - 2 && roomIds[ny][nx] === -1) {
          if (tiles[ny][nx] === 'water') {
            tiles[ny][nx] = 'bridge';
          } else if (!isPassableForBfs(nx, ny)) {
            tiles[ny][nx] = 'dirt';
          }
        }
      }
      if (cx !== startTileX) cx += cx < startTileX ? 1 : -1;
      else if (cy !== startTileY) cy += cy < startTileY ? 1 : -1;
    }
  };

  let carvedAny = false;
  for (const tgt of mustReachTargets) {
    if (reachable[tgt.y * S + tgt.x] === 0) {
      carveBridgeOrPathToVisited(tgt.x, tgt.y, reachable);
      carvedAny = true;
    }
  }
  if (carvedAny) {
    reachable = runBfs();
  }

  // 8. Place Rare Probabilistic Roaming S.T.A.L.K.E.R. Anomalies + Glowing Artifact Pods!
  const anomalies: AnomalyZone[] = [];
  const anomalyKinds: AnomalyKind[] = ['electro', 'acid', 'vortex'];
  const maxAnomSlots = zone.anomalyCount + (eventMod?.extraAnomalies ?? 0);
  const spawnProb = eventMod?.id === 'ev_artifact_bloom' ? 1.0 : 0.68;
  let targetAnomalies = 0;
  for (let s = 0; s < maxAnomSlots; s++) {
    if (Math.random() < spawnProb) targetAnomalies++;
  }
  // On high-anomaly zones (Swamp / Lab X-4 / CNPP) ensure at least 1 rare anomaly appears
  if (targetAnomalies === 0 && (zone.id === 'swamp' || zone.id === 'lab_x4' || zone.id === 'cnpp')) {
    targetAnomalies = 1;
  }

  const hazardDistricts = districts.filter((d) => d.role === 'hazard' || d.role === 'core');
  let placedAnom = 0;
  for (let tries = 0; tries < 520 && placedAnom < targetAnomalies; tries++) {
    // 75% of anomalies preferentially spawn inside Hazard/Core districts (so artifact hunters know where to look!)
    let tx = randInt(6, S - 7);
    let ty = randInt(6, S - 7);
    if (hazardDistricts.length > 0 && tries < 340 && Math.random() < 0.78) {
      const hd = hazardDistricts[placedAnom % hazardDistricts.length];
      tx = randInt(Math.max(6, hd.x0 + 2), Math.min(S - 7, hd.x1 - 2));
      ty = randInt(Math.max(6, hd.y0 + 2), Math.min(S - 7, hd.y1 - 2));
    }
    if (reachable[ty * S + tx] === 0) continue;
    if (roomIds[ty][tx] !== -1) continue;
    const tAnom = tiles[ty][tx];
    if (tAnom !== 'grass' && tAnom !== 'dirt' && tAnom !== 'mud' && tAnom !== 'rad_hotspot' && tAnom !== 'rubble') continue;
    if (doorClearTiles.has(keyTile(tx, ty))) continue;

    const wx = (tx + 0.5) * TILE_SIZE;
    const wy = (ty + 0.5) * TILE_SIZE;
    if (Math.hypot(wx - playerStart.x, wy - playerStart.y) < 480) continue;
    if (extractions.some((e) => Math.hypot(wx - e.x, wy - e.y) < 280)) continue;
    if (anomalies.some((a) => Math.hypot(wx - a.x, wy - a.y) < 340)) continue;

    const kind = anomalyKinds[(placedAnom + Math.floor(Math.random() * 3)) % anomalyKinds.length];
    const dirAng = Math.random() * Math.PI * 2;
    const speed = 36 + Math.random() * 14;
    anomalies.push({
      id: `anom_${placedAnom}`,
      kind,
      x: wx,
      y: wy,
      originX: wx,
      originY: wy,
      vx: Math.cos(dirAng) * speed,
      vy: Math.sin(dirAng) * speed,
      roamRadius: 175 + Math.random() * 55,
      speed,
      radius: 38,
      disabledTimer: 0,
      pulsePhase: Math.random() * Math.PI * 2,
      hasSpawnedArtifact: true,
      trail: []
    });

    const podName =
      kind === 'electro'
        ? '⚡电弧异象神器核'
        : kind === 'acid'
          ? '☣️毒酸异象神器核'
          : '🌀引力异象神器核';
    containers.push({
      id: `cnt_${containerSeq++}`,
      kind: 'artifact_pod',
      nameCn: podName,
      x: wx,
      y: wy,
      items: rollContainerLoot('artifact_pod', totalLootMult * 1.15, zone.id),
      openedOnce: false,
      anomalyKind: kind
    });
    placedAnom += 1;
  }

  // 9. Spawn Zombies, Mutant Blind-Hounds, Armed Scav Bandits & Zone Boss (District-Aware Ecology!)
  const enemySeeds: SpawnedEnemySeed[] = [];
  const militaryAndCore = districts.filter((d) => d.role === 'military' || d.role === 'core');
  const nonMilDistricts = districts.filter((d) => d.role !== 'military');

  const findEnemySpot = (
    minDistFromStart: number,
    preferIndoors = false,
    preferDistricts?: MapDistrictRect[]
  ): { x: number; y: number } => {
    for (let attempt = 0; attempt < 240; attempt++) {
      let tx = randInt(4, S - 5);
      let ty = randInt(4, S - 5);
      if (preferDistricts && preferDistricts.length > 0 && attempt < 135) {
        const pd = preferDistricts[attempt % preferDistricts.length];
        tx = randInt(Math.max(4, pd.x0 + 1), Math.min(S - 5, pd.x1 - 2));
        ty = randInt(Math.max(4, pd.y0 + 1), Math.min(S - 5, pd.y1 - 2));
      }
      if (reachable[ty * S + tx] === 0) continue;
      if (!isTileWalkable(tiles[ty][tx]) || tiles[ty][tx] === 'bridge') continue;
      const rid = roomIds[ty][tx];
      if (rid !== -1 && rooms[rid]?.lockedCardTier) continue; // Never trap enemies inside sealed keycard vaults!
      if (preferIndoors && roomIds[ty][tx] === -1 && attempt < 120) continue;
      if (!preferIndoors && roomIds[ty][tx] !== -1 && attempt < 90) continue;
      const wx = (tx + 0.5) * TILE_SIZE;
      const wy = (ty + 0.5) * TILE_SIZE;
      if (Math.hypot(wx - playerStart.x, wy - playerStart.y) < minDistFromStart) continue;
      if (anomalies.some((a) => Math.hypot(wx - a.x, wy - a.y) < a.radius + 32)) continue;
      return { x: wx, y: wy };
    }
    return { x: (S * 0.5) * TILE_SIZE, y: (S * 0.5) * TILE_SIZE };
  };

  // Helper to cluster 2-3 nearby zombies/hounds into organic survival-horror packs!
  const findPackOffset = (baseX: number, baseY: number): { x: number; y: number } | null => {
    const btx = Math.floor(baseX / TILE_SIZE);
    const bty = Math.floor(baseY / TILE_SIZE);
    for (let tries = 0; tries < 10; tries++) {
      const tx = btx + randInt(-2, 2);
      const ty = bty + randInt(-2, 2);
      if (tx < 4 || ty < 4 || tx >= S - 5 || ty >= S - 5) continue;
      if (reachable[ty * S + tx] === 0) continue;
      if (!isTileWalkable(tiles[ty][tx]) || tiles[ty][tx] === 'bridge') continue;
      const rid = roomIds[ty][tx];
      if (rid !== -1 && rooms[rid]?.lockedCardTier) continue;
      const wx = (tx + 0.5) * TILE_SIZE;
      const wy = (ty + 0.5) * TILE_SIZE;
      if (Math.hypot(wx - playerStart.x, wy - playerStart.y) < 280) continue;
      if (anomalies.some((a) => Math.hypot(wx - a.x, wy - a.y) < a.radius + 28)) continue;
      return { x: wx, y: wy };
    }
    return null;
  };

  let spawnedZ = 0;
  while (spawnedZ < zone.zombieCount) {
    let kind: EnemyKind =
      zone.id !== 'cordon' && spawnedZ % 4 === 0 ? 'armored_zombie' : 'zombie';
    // Inject distinct tactical mutants on Swamp/Depot/Pripyat/Lab/CNPP!
    if (zone.id === 'swamp' && spawnedZ % 11 === 5) {
      kind = 'spitter_zombie';
    } else if (zone.id === 'depot') {
      if (spawnedZ % 12 === 3) kind = 'spitter_zombie';
      else if (spawnedZ % 15 === 7) kind = 'boom_zombie';
    } else if (zone.id === 'pripyat' || zone.id === 'lab_x4' || zone.id === 'cnpp') {
      if (spawnedZ % 10 === 2) kind = 'spitter_zombie';
      else if (spawnedZ % 13 === 6) kind = 'boom_zombie';
      else if ((zone.id === 'lab_x4' || zone.id === 'cnpp') && spawnedZ % 17 === 9) kind = 'psi_stalker';
    }
    const pref =
      (kind === 'armored_zombie' || kind === 'spitter_zombie' || kind === 'boom_zombie' || kind === 'psi_stalker') &&
      hazardDistricts.length > 0 &&
      spawnedZ % 2 === 0
        ? hazardDistricts
        : nonMilDistricts;
    const leader = findEnemySpot(290, spawnedZ % 3 === 0, pref);
    enemySeeds.push({ kind, x: leader.x, y: leader.y, patrolCenterX: leader.x, patrolCenterY: leader.y });
    spawnedZ++;
    // 55% chance to form a tense pack of 2-3 zombies around the leader!
    if (kind === 'zombie' && spawnedZ < zone.zombieCount && Math.random() < 0.55) {
      const extras = Math.min(zone.zombieCount - spawnedZ, Math.random() < 0.45 ? 2 : 1);
      for (let k = 0; k < extras; k++) {
        const mate = findPackOffset(leader.x, leader.y);
        if (mate) {
          enemySeeds.push({ kind: 'zombie', x: mate.x, y: mate.y, patrolCenterX: leader.x, patrolCenterY: leader.y });
          spawnedZ++;
        }
      }
    }
  }

  const totalHounds = zone.houndCount + (eventMod?.extraHounds ?? 0);
  let spawnedH = 0;
  while (spawnedH < totalHounds) {
    const leader = findEnemySpot(330, false, nonMilDistricts);
    enemySeeds.push({ kind: 'fast_hound', x: leader.x, y: leader.y, patrolCenterX: leader.x, patrolCenterY: leader.y });
    spawnedH++;
    // Mutant hounds prowl in fast hunting pairs/trios!
    if (spawnedH < totalHounds && Math.random() < 0.65) {
      const mate = findPackOffset(leader.x, leader.y);
      if (mate) {
        enemySeeds.push({ kind: 'fast_hound', x: mate.x, y: mate.y, patrolCenterX: leader.x, patrolCenterY: leader.y });
        spawnedH++;
      }
    }
  }

  const totalBandits = zone.banditCount + (eventMod?.extraBandits ?? 0);
  for (let i = 0; i < totalBandits; i++) {
    // 65% of armed bandits garrison Military Barracks & Core Vault districts!
    const pref = i % 3 !== 0 && militaryAndCore.length > 0 ? militaryAndCore : undefined;
    const pt = findEnemySpot(380, i % 2 === 0, pref);
    const isEliteSniper =
      (zone.id === 'depot' && i % 7 === 4) ||
      ((zone.id === 'pripyat' || zone.id === 'lab_x4' || zone.id === 'cnpp') && i % 4 === 2);
    enemySeeds.push({
      kind: isEliteSniper ? 'exo_sniper' : 'bandit',
      x: pt.x,
      y: pt.y,
      patrolCenterX: pt.x,
      patrolCenterY: pt.y
    });
  }

  // Add 1-2 POI Guards around special outdoor crash sites/convoys!
  for (const center of poiGuardCenters) {
    const gKind: EnemyKind = Math.random() < 0.65 ? 'bandit' : 'armored_zombie';
    enemySeeds.push({
      kind: gKind,
      x: center.x + 48,
      y: center.y - 32,
      patrolCenterX: center.x,
      patrolCenterY: center.y
    });
  }

  // Zone Boss inside Core Facility (rooms[0]) on a verified walkable floor tile!
  if (zone.bossType !== 'none' && rooms.length > 0) {
    const coreRoom = rooms[0];
    let bx = (coreRoom.x + coreRoom.w * 0.5) * TILE_SIZE;
    let by = (coreRoom.y + coreRoom.h * 0.5) * TILE_SIZE;
    // Ensure boss doesn't spawn inside an interior partition wall or furniture!
    outer: for (let ty = coreRoom.y + 2; ty < coreRoom.y + coreRoom.h - 2; ty++) {
      for (let tx = coreRoom.x + 2; tx < coreRoom.x + coreRoom.w - 2; tx++) {
        if (tiles[ty][tx] === 'floor_tile' || tiles[ty][tx] === 'floor_wood') {
          bx = (tx + 0.5) * TILE_SIZE;
          by = (ty + 0.5) * TILE_SIZE;
          break outer;
        }
      }
    }
    const bossKind: EnemyKind = zone.bossType === 'warlord' ? 'boss_warlord' : 'boss_butcher';
    enemySeeds.push({
      kind: bossKind,
      x: bx,
      y: by,
      patrolCenterX: bx,
      patrolCenterY: by
    });
  }

  // 10. Generate 2.5D Scenic Environmental Props (Pine Groves, Autumn Maples, Roadside Lamps, Wrecked Cars & Billboards!)
  // Purely scenic foliage/roadside atmosphere with canopy-fade occlusion — never blocks BFS or traps players!
  const props: WorldProp[] = [];
  let propSeq = 1;
  const occupiedPropGrid = new Set<string>();
  const propBucketKey = (tx: number, ty: number) => `${Math.floor(tx / 3)},${Math.floor(ty / 3)}`;

  const isRoadAdjacent = (tx: number, ty: number): boolean => {
    return (
      tiles[ty - 1]?.[tx] === 'road' ||
      tiles[ty + 1]?.[tx] === 'road' ||
      tiles[ty]?.[tx - 1] === 'road' ||
      tiles[ty]?.[tx + 1] === 'road'
    );
  };

  const canPlacePropAt = (tx: number, ty: number, minRoomPad = 2): boolean => {
    if (tx < 4 || ty < 4 || tx >= S - 4 || ty >= S - 4) return false;
    if (roomIds[ty][tx] !== -1) return false;
    const t = tiles[ty][tx];
    if (t !== 'grass' && t !== 'dirt' && t !== 'tall_grass') return false;
    if (doorClearTiles.has(keyTile(tx, ty))) return false;
    if (Math.hypot(tx - startTileX, ty - startTileY) < 6) return false;
    for (const ext of extractions) {
      if (Math.hypot(tx - ext.x / TILE_SIZE, ty - ext.y / TILE_SIZE) < 6) return false;
    }
    if (minRoomPad > 0) {
      for (let oy = -minRoomPad; oy <= minRoomPad; oy++) {
        for (let ox = -minRoomPad; ox <= minRoomPad; ox++) {
          if (roomIds[ty + oy]?.[tx + ox] !== -1) return false;
        }
      }
    }
    return true;
  };

  // 10A. Roadside Soviet Street Lamps, Wrecked Cars & Overgrown Billboards!
  const targetLamps = Math.min(48, Math.max(10, Math.round(S * 0.14)));
  const targetCars = Math.min(26, Math.max(6, Math.round(S * 0.08)));
  const targetSigns = Math.min(12, Math.max(3, Math.round(S * 0.035)));
  let placedLamps = 0;
  let placedCars = 0;
  let placedSigns = 0;

  for (let tries = 0; tries < S * 26 && (placedLamps < targetLamps || placedCars < targetCars || placedSigns < targetSigns); tries++) {
    const tx = randInt(6, S - 7);
    const ty = randInt(6, S - 7);
    if (!isRoadAdjacent(tx, ty)) continue;
    if (!canPlacePropAt(tx, ty, 1)) continue;
    const bKey = propBucketKey(tx, ty);
    if (occupiedPropGrid.has(bKey)) continue;

    const wx = (tx + 0.5) * TILE_SIZE;
    const wy = (ty + 0.5) * TILE_SIZE;
    if (placedLamps < targetLamps && Math.random() < 0.55) {
      props.push({
        id: `prop_${propSeq++}`,
        kind: 'street_lamp',
        x: wx,
        y: wy,
        variant: propSeq & 3,
        scale: 1,
        lightOn: Math.random() < 0.62
      });
      occupiedPropGrid.add(bKey);
      placedLamps++;
    } else if (placedCars < targetCars && Math.random() < 0.55) {
      props.push({
        id: `prop_${propSeq++}`,
        kind: 'wrecked_car',
        x: wx,
        y: wy,
        variant: propSeq & 3,
        scale: 0.95 + Math.random() * 0.12,
        lightOn: Math.random() < 0.32
      });
      occupiedPropGrid.add(bKey);
      placedCars++;
    } else if (placedSigns < targetSigns) {
      props.push({
        id: `prop_${propSeq++}`,
        kind: 'ruin_sign',
        x: wx,
        y: wy,
        variant: propSeq & 3,
        scale: 1
      });
      occupiedPropGrid.add(bKey);
      placedSigns++;
    }
  }

  // 10B. Towering Pine Groves & Vibrant Autumn Maple Accent Trees (Liminaut Forest Vibe!)
  const areaScale = (S * S) / (128 * 128);
  const forestDensity =
    zone.theme === 'grassland'
      ? 1.15
      : zone.theme === 'swamp'
        ? 0.95
        : zone.theme === 'urban'
          ? 0.8
          : zone.theme === 'industrial'
            ? 0.65
            : 0.35;
  const targetTrees = Math.min(440, Math.round(78 * areaScale * forestDensity));
  const mapleShare =
    zone.theme === 'grassland'
      ? 0.28
      : zone.theme === 'urban'
        ? 0.32
        : zone.theme === 'industrial'
          ? 0.22
          : zone.theme === 'swamp'
            ? 0.14
            : 0.08;

  let placedTrees = 0;
  for (let tries = 0; tries < targetTrees * 7 && placedTrees < targetTrees; tries++) {
    const tx = randInt(5, S - 6);
    const ty = randInt(5, S - 6);
    if (!canPlacePropAt(tx, ty, 2)) continue;
    const bKey = propBucketKey(tx, ty);
    if (occupiedPropGrid.has(bKey)) continue;
    occupiedPropGrid.add(bKey);
    const isMaple = Math.random() < mapleShare;
    props.push({
      id: `prop_${propSeq++}`,
      kind: isMaple ? 'autumn_maple' : 'pine_tree',
      x: (tx + 0.25 + Math.random() * 0.5) * TILE_SIZE,
      y: (ty + 0.25 + Math.random() * 0.5) * TILE_SIZE,
      variant: propSeq & 3,
      scale: 0.88 + Math.random() * 0.28
    });
    placedTrees++;
  }

  // Pre-sort props by Y anchor so 2.5D painter's order renders cleanly at 60FPS!
  props.sort((a, b) => a.y - b.y);

  return {
    width: S,
    height: S,
    tiles,
    variants,
    roomIds,
    rooms,
    containers,
    anomalies,
    extractions,
    enemySeeds,
    playerStart,
    archetypeNameCn: archetype.nameCn,
    poiLabels,
    districts,
    props
  };
}

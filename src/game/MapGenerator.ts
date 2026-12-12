import { TILE_SIZE } from '../assets/PixelSprites';
import { canAttachMod, computeWeaponStats, createItemStack } from '../core/SaveManager';
import { ITEMS } from '../data/items';
import {
  AnomalyKind,
  AnomalyZone,
  BuildingRoom,
  ContainerKind,
  EnemyKind,
  ExtractionPoint,
  ItemStack,
  LootContainer,
  RaidZoneConfig,
  TileKind
} from '../types/game';

export interface SpawnedEnemySeed {
  kind: EnemyKind;
  x: number;
  y: number;
  patrolCenterX: number;
  patrolCenterY: number;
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

export function createLootWeaponWithRandomMods(weaponId: string, modChance: number, inspected = false): ItemStack {
  const st = createItemStack(weaponId, 1, inspected);
  if (Math.random() < modChance) {
    const allMods = Object.values(ITEMS).filter(
      (it) => it.category === 'attachment' && it.rarity !== 'mythic' && canAttachMod(weaponId, it.id).ok
    );
    const count = Math.random() < 0.45 ? 2 : 1;
    st.mods = {};
    for (let k = 0; k < count && allMods.length > 0; k++) {
      const pick = allMods[Math.floor(Math.random() * allMods.length)];
      if (pick.attachment && !st.mods[pick.attachment.slot]) {
        st.mods[pick.attachment.slot] = pick.id;
      }
    }
    const eff = computeWeaponStats(st);
    if (eff) st.mag = eff.magSize;
  }
  return st;
}

export function rollContainerLoot(kind: ContainerKind, mult: number): ItemStack[] {
  const out: ItemStack[] = [];

  if (kind === 'artifact_pod') {
    const artId = pickWeighted([
      { item: 'art_medusa', weight: 46 },
      { item: 'art_sparkler', weight: 34 },
      { item: 'art_crystal_thorn', weight: 28 },
      { item: 'art_soul', weight: 2.5 * mult },
      { item: 'art_nightstar', weight: 1.9 * mult },
      { item: 'art_compass', weight: 0.85 * mult }
    ]);
    out.push(createItemStack(artId, 1, false));
    return out;
  }

  if (kind === 'iron_safe') {
    const count = 2 + (Math.random() < 0.32 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const id = pickWeighted([
        { item: 'scrap_bolts', weight: 20 },
        { item: 'stalker_pda', weight: 42 },
        { item: 'intel_usb', weight: 26 * Math.sqrt(mult) },
        { item: 'military_radio', weight: 10 * mult },
        { item: 'frag_grenade', weight: 16 },
        { item: 'army_medkit', weight: 18 },
        { item: 'mod_optic_kobra', weight: 10 },
        { item: 'mod_comp_dtk', weight: 10 },
        { item: 'mod_optic_1p87', weight: 6 * Math.sqrt(mult) },
        { item: 'mod_supp_pbs', weight: 5 * Math.sqrt(mult) },
        { item: 'mod_optic_pso1', weight: 3.6 * mult },
        { item: 'mod_supp_alpha', weight: 2.0 * mult },
        { item: 'mod_mag_drum', weight: 2.0 * mult },
        { item: 'rsh12_revolver', weight: 1.1 * mult },
        // Rare Mythic Red ("绝密大红") Jackpots (~4% per slot on Cordon, ~7% Depot, ~10% Lab X-4!)
        { item: 'gold_watch', weight: 2.8 * mult },
        { item: 'gpu_card', weight: 2.2 * mult },
        { item: 'ledx_scanner', weight: 1.5 * mult },
        { item: 'nuclear_blackbox', weight: 0.85 * mult },
        { item: 'mod_optic_thermal', weight: 0.65 * mult },
        { item: 'as_val', weight: 0.4 * mult },
        { item: 'vss_vintorez', weight: 0.4 * mult },
        { item: 'pkm_machinegun', weight: 0.25 * mult },
        { item: 'exo_suit', weight: 0.25 * mult }
      ]);
      if (ITEMS[id]?.category === 'weapon') {
        out.push(createLootWeaponWithRandomMods(id, 0.35, false));
      } else {
        out.push(createItemStack(id, 1, false));
      }
    }
    return out;
  }

  if (kind === 'military_box') {
    const count = 1 + (Math.random() < 0.72 ? 1 : 0) + (Math.random() < 0.2 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const choice = pickWeighted([
        { item: 'ammo_9x18', weight: 26 },
        { item: 'ammo_12g', weight: 24 },
        { item: 'ammo_545', weight: 26 },
        { item: 'ammo_762x39', weight: 22 },
        { item: 'ammo_762x54', weight: 10 * Math.sqrt(mult) },
        { item: 'ammo_9x39', weight: 7 * mult },
        { item: 'frag_grenade', weight: 18 },
        { item: 'scrap_bolts', weight: 14 },
        // Firearms (rarer, rewarding finds)
        { item: 'tt33_tokarev', weight: 5 },
        { item: 'aps_stechkin', weight: 3.5 },
        { item: 'pp91_kedr', weight: 5 },
        { item: 'pp19_bizon', weight: 4.5 },
        { item: 'sr2m_veresk', weight: 1.6 * mult },
        { item: 'toz34', weight: 5 },
        { item: 'mp153', weight: 3.2 * Math.sqrt(mult) },
        { item: 'saiga12k', weight: 1.8 * mult },
        { item: 'aks74u', weight: 4.8 },
        { item: 'sks_carbine', weight: 4.5 },
        { item: 'mosin_nagant', weight: 3.2 * Math.sqrt(mult) },
        { item: 'ak74m', weight: 2.8 * Math.sqrt(mult) },
        { item: 'akm_762', weight: 2.2 * mult },
        { item: 'rpk74m', weight: 1.2 * mult },
        { item: 'groza_14', weight: 0.9 * mult },
        { item: 'svd_dragunov', weight: 0.85 * mult },
        // Weapon Attachments
        { item: 'mod_choke_12g', weight: 7 },
        { item: 'mod_comp_dtk', weight: 6 },
        { item: 'mod_optic_kobra', weight: 6.5 },
        { item: 'mod_grip_rk1', weight: 6 },
        { item: 'mod_mag_fast', weight: 6 },
        { item: 'mod_supp_pbs', weight: 3.2 * Math.sqrt(mult) },
        { item: 'mod_optic_1p87', weight: 3.2 * Math.sqrt(mult) },
        { item: 'mod_laser_perst', weight: 3.8 * Math.sqrt(mult) },
        { item: 'mod_mag_ext', weight: 3.2 * Math.sqrt(mult) },
        { item: 'mod_optic_pso1', weight: 1.8 * mult },
        { item: 'mod_grip_b25u', weight: 1.8 * mult },
        { item: 'mod_mag_drum', weight: 1.0 * mult },
        // Gear
        { item: 'vest_6b2', weight: 4 },
        { item: 'armor_6b13', weight: 1.8 * mult },
        { item: 'berkut_pack', weight: 2.2 * mult }
      ]);
      if (ITEMS[choice]?.category === 'weapon') {
        out.push(createLootWeaponWithRandomMods(choice, 0.18 * Math.sqrt(mult), false));
      } else {
        const qty =
          choice === 'ammo_545' || choice === 'ammo_9x18' || choice === 'ammo_762x39'
            ? 18 + Math.floor(Math.random() * 18)
            : choice === 'ammo_12g' || choice === 'ammo_762x54' || choice === 'ammo_9x39'
              ? 8 + Math.floor(Math.random() * 10)
              : choice === 'frag_grenade'
                ? 1
                : 1;
        out.push(createItemStack(choice, qty, false));
      }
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

  // wood_crate or corpse_bag (common wasteland supplies, no easy free GPUs)
  const count = 1 + (Math.random() < 0.62 ? 1 : 0);
  for (let i = 0; i < count; i++) {
    const id = pickWeighted([
      { item: 'scrap_bolts', weight: 30 },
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
    t === 'floor_wood' ||
    t === 'floor_tile' ||
    t === 'door_open'
  );
}

export function doesTileBlockVision(t: TileKind): boolean {
  return t === 'wall_brick' || t === 'wall_concrete' || t === 'door_closed';
}

export function doesTileBlockBullets(t: TileKind): boolean {
  return (
    t === 'wall_brick' ||
    t === 'wall_concrete' ||
    t === 'door_closed' ||
    t === 'sandbag' ||
    t === 'furniture'
  );
}

export function generateRaidMap(zone: RaidZoneConfig): GeneratedRaidMap {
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

  // 2. Main Soviet asphalt crossroads & dirt shoulders
  const midX = Math.floor(S * 0.5);
  const midY = Math.floor(S * 0.52);
  for (let x = 2; x < S - 2; x++) {
    for (let dy = -1; dy <= 1; dy++) {
      tiles[midY + dy][x] = 'road';
      variants[midY + dy][x] = dy === 0 && x % 3 === 0 ? 0 : 1;
    }
  }
  for (let y = 2; y < S - 2; y++) {
    for (let dx = -1; dx <= 1; dx++) {
      tiles[y][midX + dx] = 'road';
      variants[y][midX + dx] = dx === 0 && y % 3 === 0 ? 0 : 2;
    }
  }

  // Diagonal dirt trail connecting SW player spawn to main road & NE extraction
  const startTileX = 6;
  const startTileY = S - 7;
  for (let x = startTileX; x <= midX; x++) {
    tiles[startTileY][x] = 'dirt';
    tiles[startTileY - 1][x] = 'dirt';
  }
  for (let y = midY; y <= startTileY; y++) {
    tiles[y][startTileX + 4] = 'dirt';
    tiles[y][startTileX + 5] = 'dirt';
  }

  // 3. Place 8 structured non-overlapping compound buildings across the 4 quadrants + Core Boss Building!
  const rooms: BuildingRoom[] = [];
  const doorClearTiles = new Set<string>();
  const keyTile = (tx: number, ty: number) => `${tx},${ty}`;

  const buildingTemplates: Array<{
    nameCn: string;
    qx: number;
    qy: number;
    w: number;
    h: number;
    highValue: boolean;
    concrete: boolean;
  }> = [
    // Central High-Value Core Facility (right near crossroads!)
    {
      nameCn: zone.theme === 'laboratory' ? 'X-4 核心实验机房' : '军区指挥部保险库',
      qx: midX + 4,
      qy: midY - 11,
      w: 10,
      h: 9,
      highValue: true,
      concrete: true
    },
    // SW Quadrant (Beginner friendly buildings near spawn)
    {
      nameCn: '前哨守卫木屋',
      qx: 7,
      qy: midY + 5,
      w: 8,
      h: 7,
      highValue: false,
      concrete: false
    },
    {
      nameCn: '公路战地医务室',
      qx: midX - 11,
      qy: midY + 5,
      w: 8,
      h: 7,
      highValue: false,
      concrete: zone.theme !== 'grassland'
    },
    // NW Quadrant
    {
      nameCn: '废弃农机库房',
      qx: 7,
      qy: 7,
      w: 9,
      h: 8,
      highValue: false,
      concrete: false
    },
    {
      nameCn: '北西通讯值班室',
      qx: midX - 11,
      qy: 10,
      w: 8,
      h: 7,
      highValue: true,
      concrete: true
    },
    // SE Quadrant
    {
      nameCn: '东侧后勤军火库',
      qx: midX + 6,
      qy: midY + 5,
      w: 9,
      h: 8,
      highValue: true,
      concrete: true
    },
    {
      nameCn: '废弃集体宿舍',
      qx: S - 15,
      qy: midY + 7,
      w: 8,
      h: 8,
      highValue: false,
      concrete: false
    },
    // NE Quadrant (Near main extraction)
    {
      nameCn: '北东装甲哨卡站',
      qx: S - 17,
      qy: 13,
      w: 9,
      h: 7,
      highValue: false,
      concrete: true
    }
  ];

  const containers: LootContainer[] = [];
  let containerSeq = 1;
  const maxSafes = zone.id === 'cordon' ? 1 : zone.id === 'depot' ? 2 : 3;
  let placedSafes = 0;

  for (const tpl of buildingTemplates) {
    const bx = Math.max(4, Math.min(S - tpl.w - 5, tpl.qx));
    const by = Math.max(4, Math.min(S - tpl.h - 5, tpl.qy));
    // Verify no overlap with existing rooms (+2 tile margin) or central roads
    const overlapsExisting = rooms.some(
      (r) =>
        bx < r.x + r.w + 3 &&
        bx + tpl.w + 3 > r.x &&
        by < r.y + r.h + 3 &&
        by + tpl.h + 3 > r.y
    );
    if (overlapsExisting) continue;

    const roomId = rooms.length;
    const wallKind: TileKind = tpl.concrete || zone.theme === 'laboratory' ? 'wall_concrete' : 'wall_brick';
    const floorKind: TileKind = tpl.concrete || zone.theme === 'laboratory' ? 'floor_tile' : 'floor_wood';

    const room: BuildingRoom = {
      id: roomId,
      nameCn: tpl.nameCn,
      x: bx,
      y: by,
      w: tpl.w,
      h: tpl.h,
      roofColor: tpl.highValue ? '#3a2c2b' : tpl.concrete ? '#363d42' : '#45352a',
      highValue: tpl.highValue
    };
    rooms.push(room);

    for (let ty = by; ty < by + tpl.h; ty++) {
      for (let tx = bx; tx < bx + tpl.w; tx++) {
        roomIds[ty][tx] = roomId;
        const isBorder = tx === bx || tx === bx + tpl.w - 1 || ty === by || ty === by + tpl.h - 1;
        tiles[ty][tx] = isBorder ? wallKind : floorKind;
      }
    }

    // Carve 2 doors on opposite walls facing roads (South/North & West/East)
    const door1X = bx + Math.floor(tpl.w / 2);
    const door1Y = by < midY ? by + tpl.h - 1 : by;
    const door2X = bx < midX ? bx + tpl.w - 1 : bx;
    const door2Y = by + Math.floor(tpl.h / 2);

    for (const [dx, dy] of [
      [door1X, door1Y],
      [door2X, door2Y]
    ]) {
      tiles[dy][dx] = 'door_closed';
      for (let oy = -2; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          doorClearTiles.add(keyTile(dx + ox, dy + oy));
        }
      }
    }

    // Place 1-2 indoor furniture tables along inner corners (never blocking doors!)
    for (const [fx, fy] of [
      [bx + 1, by + 1],
      [bx + tpl.w - 2, by + tpl.h - 2]
    ]) {
      if (!doorClearTiles.has(keyTile(fx, fy))) {
        tiles[fy][fx] = 'furniture';
      }
    }

    // Place 2-3 high-reward Loot Containers inside each building!
    const candSpots: Array<[number, number]> = [
      [bx + 2, by + 2],
      [bx + tpl.w - 3, by + 2],
      [bx + 2, by + tpl.h - 3],
      [bx + tpl.w - 3, by + tpl.h - 3]
    ];

    const canHaveSafe = tpl.highValue && placedSafes < maxSafes;
    if (canHaveSafe) placedSafes += 1;
    const boxKinds: ContainerKind[] = canHaveSafe
      ? ['iron_safe', 'military_box', 'med_cabinet']
      : tpl.highValue
        ? ['military_box', 'wood_crate']
        : tpl.nameCn.includes('医')
          ? ['med_cabinet', 'wood_crate']
          : ['military_box', 'wood_crate'];

    boxKinds.forEach((cKind, idx) => {
      const spot = candSpots[idx % candSpots.length];
      const cx = (spot[0] + 0.5) * TILE_SIZE;
      const cy = (spot[1] + 0.5) * TILE_SIZE;
      const nameMap: Record<ContainerKind, string> = {
        iron_safe: '机密铁皮保险箱',
        military_box: '苏军制式军火箱',
        med_cabinet: '战地医疗急救柜',
        wood_crate: '废土物资木箱',
        corpse_bag: '潜行者遗落背包',
        artifact_pod: '禁区异象神器核'
      };
      containers.push({
        id: `cnt_${containerSeq++}`,
        kind: cKind,
        nameCn: nameMap[cKind],
        x: cx,
        y: cy,
        items: rollContainerLoot(cKind, zone.lootMultiplier * (tpl.highValue ? 1.35 : 1.0)),
        openedOnce: false
      });
    });
  }

  // 4. Add tactical sandbag cover clusters along crossroads & outdoor supply crates
  for (const [sx, sy] of [
    [midX - 4, midY - 3],
    [midX + 3, midY + 3],
    [midX - 14, midY - 2],
    [midX + 14, midY + 2]
  ]) {
    if (sx > 4 && sx < S - 5 && sy > 4 && sy < S - 5 && roomIds[sy][sx] === -1 && !doorClearTiles.has(keyTile(sx, sy))) {
      tiles[sy][sx] = 'sandbag';
      if (roomIds[sy][sx + 1] === -1 && !doorClearTiles.has(keyTile(sx + 1, sy))) {
        tiles[sy][sx + 1] = 'sandbag';
      }
      const crateTy = sy + (sy < midY ? -1 : 1);
      if (isTileWalkable(tiles[crateTy]?.[sx]) && roomIds[crateTy]?.[sx] === -1) {
        containers.push({
          id: `cnt_${containerSeq++}`,
          kind: Math.random() < 0.5 ? 'military_box' : 'wood_crate',
          nameCn: '哨卡掩体补给箱',
          x: (sx + 0.5) * TILE_SIZE,
          y: (crateTy + 0.5) * TILE_SIZE,
          items: rollContainerLoot('military_box', zone.lootMultiplier),
          openedOnce: false
        });
      }
    }
  }

  const playerStart = {
    x: (startTileX + 0.5) * TILE_SIZE,
    y: (startTileY + 0.5) * TILE_SIZE
  };

  // 5. Extraction Points (2 Free Far Diagonal Extracts + 1 Mid-Map Paid Fast Extract!)
  const extractions: ExtractionPoint[] = [
    {
      id: 'ext_btr_ne',
      nameCn: '北东装甲车撤离点',
      ruTag: 'ЭВАКУАЦИЯ БТР-80',
      x: (S - 6.5) * TILE_SIZE,
      y: 6.5 * TILE_SIZE,
      radius: 76,
      costRubles: 0
    },
    {
      id: 'ext_bunker_nw',
      nameCn: '北西林间地堡撤离点',
      ruTag: 'БУНКЕР СЕВЕР',
      x: 6.5 * TILE_SIZE,
      y: 5.5 * TILE_SIZE,
      radius: 74,
      costRubles: 0
    },
    {
      id: 'ext_paid_se',
      nameCn: '黑市快反车紧急撤离',
      ruTag: 'ПЛАТНЫЙ ВЫХОД',
      x: (S - 6.5) * TILE_SIZE,
      y: (midY + 1.5) * TILE_SIZE,
      radius: 72,
      costRubles: 3000
    }
  ];

  // Clear tiles inside extraction zones so BTR is always cleanly accessible!
  for (const ext of extractions) {
    const etx = Math.floor(ext.x / TILE_SIZE);
    const ety = Math.floor(ext.y / TILE_SIZE);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const tx = etx + dx;
        const ty = ety + dy;
        if (tx >= 2 && tx < S - 2 && ty >= 2 && ty < S - 2 && roomIds[ty][tx] === -1) {
          tiles[ty][tx] = 'dirt';
        }
      }
    }
  }

  // 6. Place Rare Roaming/Moving S.T.A.L.K.E.R. Anomalies + Glowing Artifact Pods!
  const anomalies: AnomalyZone[] = [];
  const anomalyKinds: AnomalyKind[] = ['electro', 'acid', 'vortex'];
  let placedAnom = 0;
  for (let tries = 0; tries < 300 && placedAnom < zone.anomalyCount; tries++) {
    const tx = 6 + Math.floor(Math.random() * (S - 12));
    const ty = 6 + Math.floor(Math.random() * (S - 12));
    if (roomIds[ty][tx] !== -1) continue;
    if (tiles[ty][tx] !== 'grass' && tiles[ty][tx] !== 'dirt') continue;
    if (doorClearTiles.has(keyTile(tx, ty))) continue;

    const wx = (tx + 0.5) * TILE_SIZE;
    const wy = (ty + 0.5) * TILE_SIZE;
    if (Math.hypot(wx - playerStart.x, wy - playerStart.y) < 460) continue;
    if (extractions.some((e) => Math.hypot(wx - e.x, wy - e.y) < 280)) continue;
    if (anomalies.some((a) => Math.hypot(wx - a.x, wy - a.y) < 360)) continue;

    const kind = anomalyKinds[placedAnom % anomalyKinds.length];
    const dirAng = Math.random() * Math.PI * 2;
    const speed = 38 + Math.random() * 12;
    anomalies.push({
      id: `anom_${placedAnom}`,
      kind,
      x: wx,
      y: wy,
      originX: wx,
      originY: wy,
      vx: Math.cos(dirAng) * speed,
      vy: Math.sin(dirAng) * speed,
      roamRadius: 165 + Math.random() * 45,
      speed,
      radius: 38,
      disabledTimer: 0,
      pulsePhase: Math.random() * Math.PI * 2,
      hasSpawnedArtifact: true,
      trail: []
    });

    containers.push({
      id: `cnt_${containerSeq++}`,
      kind: 'artifact_pod',
      nameCn: '异象神器结晶核',
      x: wx,
      y: wy,
      items: rollContainerLoot('artifact_pod', zone.lootMultiplier),
      openedOnce: false
    });
    placedAnom += 1;
  }

  // 7. Spawn Zombies, Mutant Blind-Hounds, Armed Scav Bandits & Core Zone Boss!
  const enemySeeds: SpawnedEnemySeed[] = [];
  const findEnemySpot = (minDistFromStart: number, preferIndoors = false): { x: number; y: number } => {
    for (let attempt = 0; attempt < 150; attempt++) {
      const tx = 4 + Math.floor(Math.random() * (S - 8));
      const ty = 4 + Math.floor(Math.random() * (S - 8));
      if (!isTileWalkable(tiles[ty][tx])) continue;
      if (preferIndoors && roomIds[ty][tx] === -1 && attempt < 90) continue;
      if (!preferIndoors && roomIds[ty][tx] !== -1 && attempt < 70) continue;
      const wx = (tx + 0.5) * TILE_SIZE;
      const wy = (ty + 0.5) * TILE_SIZE;
      if (Math.hypot(wx - playerStart.x, wy - playerStart.y) < minDistFromStart) continue;
      if (anomalies.some((a) => Math.hypot(wx - a.x, wy - a.y) < a.radius + 25)) continue;
      return { x: wx, y: wy };
    }
    return { x: midX * TILE_SIZE, y: midY * TILE_SIZE };
  };

  for (let i = 0; i < zone.zombieCount; i++) {
    const pt = findEnemySpot(380, i % 4 === 0);
    const kind: EnemyKind =
      zone.id !== 'cordon' && i % 4 === 0 ? 'armored_zombie' : 'zombie';
    enemySeeds.push({ kind, x: pt.x, y: pt.y, patrolCenterX: pt.x, patrolCenterY: pt.y });
  }

  for (let i = 0; i < zone.houndCount; i++) {
    const pt = findEnemySpot(440, false);
    enemySeeds.push({ kind: 'fast_hound', x: pt.x, y: pt.y, patrolCenterX: pt.x, patrolCenterY: pt.y });
  }

  for (let i = 0; i < zone.banditCount; i++) {
    const pt = findEnemySpot(500, i % 2 === 0);
    enemySeeds.push({ kind: 'bandit', x: pt.x, y: pt.y, patrolCenterX: pt.x, patrolCenterY: pt.y });
  }

  if (zone.bossType !== 'none' && rooms.length > 0) {
    const coreRoom = rooms[0];
    const bx = (coreRoom.x + coreRoom.w * 0.5) * TILE_SIZE;
    const by = (coreRoom.y + coreRoom.h * 0.5) * TILE_SIZE;
    enemySeeds.push({
      kind: 'boss_butcher',
      x: bx,
      y: by,
      patrolCenterX: bx,
      patrolCenterY: by
    });
  }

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
    playerStart
  };
}

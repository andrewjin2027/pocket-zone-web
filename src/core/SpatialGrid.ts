import { ITEMS } from '../data/items';
import { ContainerKind, ItemStack, PlayerSave } from '../types/game';

export interface GridDims {
  cols: number;
  rows: number;
}

/**
 * Returns realistic Tarkov / Pocket Zone multi-cell 2D footprint (width × height) for any item!
 */
export function getItemBaseGridSize(itemId: string): { w: number; h: number } {
  const explicit: Record<string, { w: number; h: number }> = {
    // High-value Valuables ("大红 / 机密战利品")
    gold_watch: { w: 1, h: 1 },
    intel_usb: { w: 1, h: 1 },
    ledx_scanner: { w: 1, h: 1 },
    scrap_bolts: { w: 1, h: 1 },
    gun_parts: { w: 1, h: 1 },
    precision_alloy: { w: 1, h: 1 },
    blueprint_frag: { w: 1, h: 1 },
    mutant_claw: { w: 1, h: 1 },
    stalker_pda: { w: 1, h: 2 },
    gpu_card: { w: 2, h: 1 },
    military_radio: { w: 2, h: 2 },
    nuclear_blackbox: { w: 2, h: 2 },

    // Artifacts
    art_medusa: { w: 1, h: 1 },
    art_sparkler: { w: 1, h: 1 },
    art_crystal_thorn: { w: 1, h: 1 },
    art_soul: { w: 1, h: 2 },
    art_nightstar: { w: 2, h: 1 },
    art_compass: { w: 2, h: 1 },

    // Meds & Survival
    bandage: { w: 1, h: 1 },
    ai2_medkit: { w: 1, h: 1 },
    antirad_pills: { w: 1, h: 1 },
    tushonka: { w: 1, h: 1 },
    frag_grenade: { w: 1, h: 1 },
    flashbang: { w: 1, h: 1 },
    keycard_green: { w: 1, h: 1 },
    keycard_blue: { w: 1, h: 1 },
    keycard_red: { w: 1, h: 1 },
    antirad_vodka: { w: 1, h: 2 },
    army_medkit: { w: 2, h: 1 },

    // Attachments
    mod_choke_12g: { w: 1, h: 1 },
    mod_comp_dtk: { w: 1, h: 1 },
    mod_optic_kobra: { w: 1, h: 1 },
    mod_grip_rk1: { w: 1, h: 1 },
    mod_mag_fast: { w: 1, h: 1 },
    mod_laser_perst: { w: 1, h: 1 },
    mod_supp_pbs: { w: 2, h: 1 },
    mod_supp_alpha: { w: 2, h: 1 },
    mod_optic_1p87: { w: 2, h: 1 },
    mod_optic_pso1: { w: 2, h: 1 },
    mod_optic_thermal: { w: 2, h: 1 },
    mod_grip_b25u: { w: 2, h: 1 },
    mod_mag_ext: { w: 1, h: 2 },
    mod_mag_drum: { w: 2, h: 2 }
  };

  if (explicit[itemId]) return explicit[itemId];

  const def = ITEMS[itemId];
  if (!def) return { w: 1, h: 1 };

  if (def.weapon) {
    switch (def.weapon.weaponClass) {
      case 'pistol':
        return { w: 2, h: 1 };
      case 'smg':
        return { w: 3, h: 1 };
      case 'shotgun':
      case 'ar':
        return { w: 3, h: 2 };
      case 'sniper':
      case 'lmg':
        return { w: 4, h: 2 };
    }
  }
  if (def.armor) {
    return def.armor.maxDurability >= 110 ? { w: 3, h: 2 } : { w: 2, h: 2 };
  }
  if (def.helmet) {
    return { w: 2, h: 2 };
  }
  if (def.boots) {
    return { w: 2, h: 2 };
  }
  if (def.gloves) {
    return { w: 1, h: 1 };
  }
  if (def.backpack) {
    return def.backpack.slots >= 16 ? { w: 3, h: 2 } : { w: 2, h: 2 };
  }
  if (def.category === 'ammo') return { w: 1, h: 1 };
  return { w: 1, h: 1 };
}

export function getItemGridSize(itemId: string, rotated?: boolean): { w: number; h: number } {
  const base = getItemBaseGridSize(itemId);
  return rotated ? { w: base.h, h: base.w } : { w: base.w, h: base.h };
}

/**
 * Titanium Safe Box 2D Grid Dimensions by Hideout Upgrade Level (Lv.1..6):
 * Lv.1 = 2×2 (4格), Lv.2 = 3×2 (6格), Lv.3 = 3×3 (9格), Lv.4 = 4×3 (12格), Lv.5 = 4×4 (16格), Lv.6 = 5×4 (20格)
 */
export function getSafeBoxGridDims(save: PlayerSave): GridDims {
  const table: GridDims[] = [
    { cols: 2, rows: 2 },
    { cols: 3, rows: 2 },
    { cols: 3, rows: 3 },
    { cols: 4, rows: 3 },
    { cols: 4, rows: 4 },
    { cols: 5, rows: 4 }
  ];
  const idx = Math.max(0, Math.min(table.length - 1, save.hideout.safeBoxLv - 1));
  return table[idx];
}

/**
 * Backpack 2D Grid Dimensions by equipped backpack item!
 */
export function getBackpackGridDims(save: PlayerSave): GridDims {
  const bpId = save.loadout.backpack?.itemId;
  if (bpId === 'raid_monolith_pack') return { cols: 6, rows: 8 }; // 48 cells — mythic red giant expedition pack!
  if (bpId === 'raid_6sh118') return { cols: 5, rows: 7 }; // 35 cells — portrait 5×7 fits cleanly with zero horizontal scroll!
  if (bpId === 'berkut_pack') return { cols: 6, rows: 4 }; // 24 cells
  if (bpId === 'hunter_pack') return { cols: 5, rows: 4 }; // 20 cells
  if (bpId === 'sling_bag') return { cols: 5, rows: 3 }; // 15 cells
  return { cols: 4, rows: 3 }; // 12 cells base
}

/**
 * 2D Spatial Grid dimensions for every Raid Loot Container!
 * Unsearched mystery silhouettes & revealed items occupy their real w×h cells inside this grid.
 */
export function getContainerGridDims(kind: ContainerKind): GridDims {
  switch (kind) {
    case 'iron_safe':
      return { cols: 5, rows: 4 }; // 20格保险箱（可容纳外骨骼/机枪/黑匣子绝密连出）
    case 'military_box':
      return { cols: 6, rows: 4 }; // 24格军火箱（可装4×2长枪/机枪）
    case 'corpse_bag':
      return { cols: 5, rows: 4 }; // 20格强盗/潜行者背包
    case 'med_cabinet':
      return { cols: 4, rows: 3 }; // 12格医疗急救柜
    case 'artifact_pod':
      return { cols: 3, rows: 2 }; // 6格异象神器核
    case 'wood_crate':
    default:
      return { cols: 4, rows: 3 }; // 12格废土物资箱
  }
}

/**
 * Lays out loot container items onto non-overlapping cells inside `cols × rows`
 * with slight natural scatter (so items sit organically across the crate's cells instead of clumping at 0,0).
 */
export function layoutContainerGridRandomly(list: ItemStack[], cols: number, rows: number): void {
  const placed: ItemStack[] = [];
  const needsPlacement: ItemStack[] = [];

  for (const st of list) {
    if (st.gridX !== undefined && st.gridY !== undefined) {
      const { w, h } = getItemGridSize(st.itemId, st.rotated);
      if (canPlaceInGrid(placed, cols, rows, st.gridX, st.gridY, w, h)) {
        placed.push(st);
        continue;
      }
    }
    needsPlacement.push(st);
  }

  // Place larger items first so big rifles/blackboxes never get boxed out!
  needsPlacement.sort((a, b) => {
    const sa = getItemBaseGridSize(a.itemId);
    const sb = getItemBaseGridSize(b.itemId);
    return sb.w * sb.h - sa.w * sa.h;
  });

  for (const st of needsPlacement) {
    const base = getItemBaseGridSize(st.itemId);
    let placedOk = false;

    // Try 24 natural scattered positions inside the container grid first
    for (let attempt = 0; attempt < 24; attempt++) {
      const rot = base.w !== base.h && base.w <= rows && base.h <= cols ? Math.random() < 0.25 : false;
      const w = rot ? base.h : base.w;
      const h = rot ? base.w : base.h;
      if (w > cols || h > rows) continue;
      const rx = Math.floor(Math.random() * (cols - w + 1));
      const ry = Math.floor(Math.random() * (rows - h + 1));
      if (canPlaceInGrid(placed, cols, rows, rx, ry, w, h)) {
        st.gridX = rx;
        st.gridY = ry;
        st.rotated = rot;
        placed.push(st);
        placedOk = true;
        break;
      }
    }

    if (!placedOk) {
      const spot = findFreeGridSpot(placed, cols, rows, st.itemId);
      if (spot) {
        st.gridX = spot.x;
        st.gridY = spot.y;
        st.rotated = spot.rotated;
        placed.push(st);
      } else {
        // Fragmentation prevented fitting an item -> cleanly tight-pack the whole container with zero overlap!
        for (const it of list) {
          it.gridX = undefined;
          it.gridY = undefined;
          it.rotated = false;
        }
        autoPackSpatialGrid(list, cols, rows);
        return;
      }
    }
  }
}

export function buildOccupancyMatrix(
  list: ItemStack[],
  cols: number,
  rows: number,
  ignoreUid?: string
): (string | null)[][] {
  const grid: (string | null)[][] = Array.from({ length: rows }, () => Array(cols).fill(null));
  for (const st of list) {
    if (st.uid === ignoreUid) continue;
    if (st.gridX === undefined || st.gridY === undefined) continue;
    const { w, h } = getItemGridSize(st.itemId, st.rotated);
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const gx = st.gridX + dx;
        const gy = st.gridY + dy;
        if (gx >= 0 && gx < cols && gy >= 0 && gy < rows) {
          grid[gy][gx] = st.uid;
        }
      }
    }
  }
  return grid;
}

export function canPlaceInGrid(
  list: ItemStack[],
  cols: number,
  rows: number,
  x: number,
  y: number,
  w: number,
  h: number,
  ignoreUid?: string
): boolean {
  if (x < 0 || y < 0 || x + w > cols || y + h > rows) return false;
  const mat = buildOccupancyMatrix(list, cols, rows, ignoreUid);
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      if (mat[y + dy][x + dx] !== null) return false;
    }
  }
  return true;
}

export function findFreeGridSpot(
  list: ItemStack[],
  cols: number,
  rows: number,
  itemId: string,
  ignoreUid?: string,
  preferRotated = false
): { x: number; y: number; rotated: boolean } | null {
  const base = getItemBaseGridSize(itemId);
  const orientations =
    base.w === base.h
      ? [false]
      : preferRotated
        ? [true, false]
        : [false, true];

  const mat = buildOccupancyMatrix(list, cols, rows, ignoreUid);

  for (const rot of orientations) {
    const w = rot ? base.h : base.w;
    const h = rot ? base.w : base.h;
    for (let y = 0; y <= rows - h; y++) {
      for (let x = 0; x <= cols - w; x++) {
        let fits = true;
        for (let dy = 0; dy < h && fits; dy++) {
          for (let dx = 0; dx < w; dx++) {
            if (mat[y + dy][x + dx] !== null) {
              fits = false;
              break;
            }
          }
        }
        if (fits) return { x, y, rotated: rot };
      }
    }
  }
  return null;
}

/**
 * Ensures every item in `list` has a valid non-overlapping `(gridX, gridY, rotated)` coordinate.
 * Preserves existing manual player placements whenever they are still valid!
 */
export function ensureGridLayout(list: ItemStack[], cols: number, rows: number): void {
  const placed: ItemStack[] = [];
  const needsPlacement: ItemStack[] = [];

  for (const st of list) {
    if (st.gridX !== undefined && st.gridY !== undefined) {
      const { w, h } = getItemGridSize(st.itemId, st.rotated);
      if (canPlaceInGrid(placed, cols, rows, st.gridX, st.gridY, w, h)) {
        placed.push(st);
        continue;
      }
    }
    needsPlacement.push(st);
  }

  for (const st of needsPlacement) {
    const spot = findFreeGridSpot(placed, cols, rows, st.itemId);
    if (spot) {
      st.gridX = spot.x;
      st.gridY = spot.y;
      st.rotated = spot.rotated;
      placed.push(st);
    } else {
      // Fallback for legacy oversubscribed saves: place at (0,0) without crashing
      st.gridX = 0;
      st.gridY = 0;
      st.rotated = false;
      placed.push(st);
    }
  }
}

export function moveItemInSpatialGrid(
  list: ItemStack[],
  cols: number,
  rows: number,
  uid: string,
  targetX: number,
  targetY: number,
  targetRotated?: boolean
): boolean {
  const st = list.find((i) => i.uid === uid);
  if (!st) return false;
  const rot = targetRotated ?? Boolean(st.rotated);
  const { w, h } = getItemGridSize(st.itemId, rot);
  if (!canPlaceInGrid(list, cols, rows, targetX, targetY, w, h, uid)) {
    return false;
  }
  st.gridX = targetX;
  st.gridY = targetY;
  st.rotated = rot;
  return true;
}

/**
 * Rotates an item 90° inside the grid, nudging 1 cell left/up if it's up against a border!
 */
export function rotateItemInSpatialGrid(
  list: ItemStack[],
  cols: number,
  rows: number,
  uid: string
): boolean {
  const st = list.find((i) => i.uid === uid);
  if (!st) return false;
  const base = getItemBaseGridSize(st.itemId);
  if (base.w === base.h) return false; // Square item doesn't change footprint

  ensureGridLayout(list, cols, rows);
  const nextRot = !st.rotated;
  const { w, h } = getItemGridSize(st.itemId, nextRot);
  const ox = st.gridX ?? 0;
  const oy = st.gridY ?? 0;

  // Try exact position first, then gentle border nudges
  const offsets: Array<[number, number]> = [
    [0, 0],
    [-1, 0],
    [0, -1],
    [-1, -1],
    [1, 0],
    [0, 1],
    [-2, 0],
    [0, -2]
  ];
  for (const [dx, dy] of offsets) {
    const nx = ox + dx;
    const ny = oy + dy;
    if (canPlaceInGrid(list, cols, rows, nx, ny, w, h, uid)) {
      st.gridX = nx;
      st.gridY = ny;
      st.rotated = nextRot;
      return true;
    }
  }
  return false;
}

/**
 * Auto-packs all items in a grid (largest footprint first) for players who click "🧩 一键紧缩整理".
 */
export function autoPackSpatialGrid(list: ItemStack[], cols: number, rows: number): void {
  // First merge stackable items
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    const def = ITEMS[a.itemId];
    if (!def || def.maxStack <= 1) continue;
    for (let j = list.length - 1; j > i; j--) {
      const b = list[j];
      if (b.itemId === a.itemId && a.count < def.maxStack) {
        const move = Math.min(def.maxStack - a.count, b.count);
        a.count += move;
        b.count -= move;
        if (b.count <= 0) list.splice(j, 1);
      }
    }
  }

  // Clear coords and pack largest area first (also check rotation cleanly!)
  for (const st of list) {
    st.gridX = undefined;
    st.gridY = undefined;
    st.rotated = false;
  }
  const ordered = [...list].sort((a, b) => {
    const sa = getItemBaseGridSize(a.itemId);
    const sb = getItemBaseGridSize(b.itemId);
    return sb.w * sb.h - sa.w * sa.h;
  });

  const placed: ItemStack[] = [];
  for (const st of ordered) {
    const spot = findFreeGridSpot(placed, cols, rows, st.itemId);
    if (spot) {
      st.gridX = spot.x;
      st.gridY = spot.y;
      st.rotated = spot.rotated;
      placed.push(st);
    }
  }
}

export function countOccupiedGridCells(list: ItemStack[]): number {
  let sum = 0;
  for (const st of list) {
    const { w, h } = getItemBaseGridSize(st.itemId);
    sum += w * h;
  }
  return sum;
}

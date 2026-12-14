import {
  TILE_SIZE,
  drawPixelContainer,
  drawPixelEnemy,
  drawPixelExtractionZone,
  drawPixelStalker,
  getTileSprite
} from '../assets/PixelSprites';
import { SoundManager } from '../audio/SoundManager';
import { RaidInput } from '../core/RaidInput';
import {
  EffectiveWeaponStats,
  addPlayerXp,
  applyRaidDeathPenalty,
  autoPackSpatialGrid,
  canPlaceInGrid,
  computeWeaponStats,
  consumeReserveAmmo,
  countReserveAmmo,
  createItemStack,
  ensureGridLayout,
  getBackpackGridDims,
  getCombinedArtifactBonuses,
  getContainerGridDims,
  getCurrentCarryWeightKg,
  getItemGridSize,
  getMaxCarryWeightKg,
  getMaxPlayerHp,
  getSafeBoxGridDims,
  getStackValueRubles,
  getWeaponCondition,
  layoutContainerGridRandomly,
  moveItemInSpatialGrid,
  persistSave,
  rotateItemInSpatialGrid,
  tryStoreInList,
  tryStoreInSpatialGrid
} from '../core/SaveManager';
import { getDistrictAtTile } from '../data/districts';
import { ITEMS, QUESTS, RARITY_META } from '../data/items';
import { RAID_EVENT_MODIFIERS, ROGUELIKE_PERKS, rollRoguelikePerkChoices } from '../data/roguelike';
import {
  GeneratedRaidMap,
  createLootWeaponWithRandomMods,
  doesTileBlockBullets,
  doesTileBlockVision,
  generateRaidMap,
  isTileWalkable,
  rollContainerLoot
} from './MapGenerator';
import {
  ContainerKind,
  EnemyKind,
  ExtractionPoint,
  ItemStack,
  LootContainer,
  PlayerSave,
  RaidEventModifier,
  RaidSummary,
  RaidZoneConfig,
  RoguelikePerkDef,
  TileKind
} from '../types/game';

interface ActiveEnemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  attackRange: number;
  attackCooldown: number;
  aimWindupTimer: number;
  firingRevealTimer: number;
  muzzleTimer: number;
  hitFlash: number;
  walkPhase: number;
  alertTimer: number;
  targetX: number;
  targetY: number;
  patrolX: number;
  patrolY: number;
  groanTimer: number;
  slowTimer: number;
  burstLeft: number;
}

interface Bullet {
  fromPlayer: boolean;
  fromBandit: boolean;
  x: number;
  y: number;
  startX: number;
  startY: number;
  vx: number;
  vy: number;
  damage: number;
  effectiveRangePx: number;
  falloffMinRatio: number;
  armorPen: number;
  life: number;
  color: string;
}

interface ThrownObject {
  kind: 'bolt' | 'grenade';
  x: number;
  y: number;
  vx: number;
  vy: number;
  timer: number;
  maxTime: number;
}

interface FxParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface BloodDecal {
  x: number;
  y: number;
  r: number;
  color: string;
}

interface SoundBlip {
  angle: number;
  color: string;
  life: number;
}

interface FloatingPopup {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface BulletWake {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface RaidHudState {
  hp: number;
  maxHp: number;
  stamina: number;
  radiation: number;
  bleeding: boolean;
  poisoned: boolean;
  armorDurability: number;
  armorMax: number;
  armorRadPct: number;
  armorBleedPct: number;
  armorPoisonPct: number;
  weightKg: number;
  maxWeightKg: number;
  raidTimeLeft: number;
  rubles: number;
  activeSlot: 'primary' | 'secondary';
  weaponName: string;
  weaponDurability: number;
  weaponJammed: boolean;
  mag: number;
  magMax: number;
  reserveAmmo: number;
  reloadingProgress: number; // 0..1
  medUseProgress: number; // 0..1
  medUseLabel: string;
  smartMedLabel: string;
  smartMedTouchLabel: string;
  smartMedIntent: 'bleed' | 'poison' | 'rad' | 'heal' | 'idle';
  medTotalCount: number;
  bandageCount: number;
  healHpCount: number;
  antiradCount: number;
  grenadeCount: number;
  nearbyPrompt: string | null;
  extractName: string | null;
  extractProgress: number; // 0..1
  openContainer: LootContainer | null;
  searchingSlotIndex: number; // index of item currently being revealed, -1 if none
  searchSlotProgress: number; // 0..1
  bagOpen: boolean;
  bigMapOpen: boolean;
  toasts: string[];
  nearestExtractInfo: { name: string; distMeters: number; angle: number } | null;
  zoneNameCn: string;
  mapArchetype: string;
  activeEvent: RaidEventModifier | null;
  activePerks: Array<{ def: RoguelikePerkDef; stacks: number }>;
  perkCharge: number;
  perkChargeMax: number;
  perksPickedCount: number;
  pendingPerkChoices: RoguelikePerkDef[];
  shieldHp: number;
  shieldMax: number;
  terrainInfo: { icon: string; name: string; effect: string; color: string } | null;
  districtInfo: { icon: string; name: string; shortTag: string; color: string } | null;
}

export class RaidEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private input: RaidInput;
  private sound: SoundManager;
  private save: PlayerSave;

  private zone: RaidZoneConfig | null = null;
  private map: GeneratedRaidMap | null = null;
  private minimapTerrainCanvas: HTMLCanvasElement | null = null;
  private exploredTiles: Uint8Array = new Uint8Array(0);
  private roomRoofAlpha: number[] = [];

  private running = false;
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private raidTimeLeft = 360;

  // Player state
  private px = 0;
  private py = 0;
  private aimAngle = 0;
  private hp = 100;
  private maxHp = 100;
  private stamina = 100;
  private radiation = 0;
  private bleeding = false;
  private bleedTickTimer = 0;
  private poisonTimer = 0;
  private poisonTickTimer = 0;
  private geigerTimer = 0;
  private radSicknessWarned = false;
  private radPopupTimer = 0;
  private anomTrailTick = 0;
  private currentFootTile: TileKind = 'grass';
  private terrainHazardTimer = 0;
  private rubbleNoiseCooldown = 0;
  private lastShotTime = -10;
  private activeWeaponSlot: 'primary' | 'secondary' = 'primary';
  private fireCooldown = 0;
  private reloadTimer = 0;
  private reloadDuration = 1.5;
  private weaponJammed = false;
  private clearingJam = false;
  private medTimer = 0;
  private medDuration = 1.2;
  private medTargetUid: string | null = null;
  private medLabel = '';
  private muzzleFlashTimer = 0;
  private hurtFlashTimer = 0;
  private walkPhase = 0;
  private stepTimer = 0;
  private boltCooldown = 0;
  private camX = 0;
  private camY = 0;
  private camShake = 0;
  private cursorScreenX = 0;
  private cursorScreenY = 0;

  // Raid entities & UI modal state
  private enemies: ActiveEnemy[] = [];
  private bullets: Bullet[] = [];
  private thrown: ThrownObject[] = [];
  private particles: FxParticle[] = [];
  private decals: BloodDecal[] = [];
  private soundBlips: SoundBlip[] = [];
  private popups: FloatingPopup[] = [];
  private bulletWakes: BulletWake[] = [];
  private nextEnemyId = 1;

  private openContainer: LootContainer | null = null;
  private searchProgressTimer = 0;
  private bagOpen = false;
  private bigMapOpen = false;

  // Roguelike per-raid state
  private activeEvent: RaidEventModifier | null = null;
  private perkStacks: Record<string, number> = {};
  private perkCharge = 0;
  private perkChargeMax = 150;
  private perksPickedCount = 0;
  private readonly MAX_RAID_PERKS = 4;
  private pendingPerkChoices: RoguelikePerkDef[] = [];
  private shieldHp = 0;
  private shieldRegenTimer = 0;

  // Extraction state
  private activeExtract: ExtractionPoint | null = null;
  private extractTimer = 0;
  private readonly EXTRACT_HOLD_SEC = 5.5;
  private extractBeaconTick = 0;

  // Raid telemetry
  private startLootValue = 0;
  private killsZombies = 0;
  private killsBandits = 0;
  private killsBoss = 0;
  private toasts: Array<{ text: string; timer: number }> = [];

  private onHudSync: (hud: RaidHudState) => void;
  private onRaidFinish: (summary: RaidSummary) => void;

  constructor(
    canvas: HTMLCanvasElement,
    input: RaidInput,
    sound: SoundManager,
    save: PlayerSave,
    callbacks: {
      onHudSync: (hud: RaidHudState) => void;
      onRaidFinish: (summary: RaidSummary) => void;
    }
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.input = input;
    this.sound = sound;
    this.save = save;
    this.onHudSync = callbacks.onHudSync;
    this.onRaidFinish = callbacks.onRaidFinish;

    this.resizeCanvas();
    window.addEventListener('resize', this.resizeCanvas);
  }

  private resizeCanvas = (): void => {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
    this.ctx.imageSmoothingEnabled = false;
  };

  public isRunning(): boolean {
    return this.running;
  }

  public startRaid(zone: RaidZoneConfig): void {
    this.zone = zone;
    this.activeEvent =
      RAID_EVENT_MODIFIERS[Math.floor(Math.random() * RAID_EVENT_MODIFIERS.length)];
    this.map = generateRaidMap(zone, this.activeEvent);
    this.buildMinimapTerrainCache();
    this.exploredTiles = new Uint8Array(this.map.width * this.map.height);
    this.roomRoofAlpha = this.map.rooms.map(() => 1.0);

    // Reset Roguelike run state & roll opening 3-choose-1 perk!
    this.perkStacks = {};
    this.perkCharge = 0;
    this.perkChargeMax = 150;
    this.perksPickedCount = 0;
    this.shieldHp = 0;
    this.shieldRegenTimer = 0;
    this.pendingPerkChoices = rollRoguelikePerkChoices(this.perkStacks, 3);

    this.px = this.map.playerStart.x;
    this.py = this.map.playerStart.y;
    this.camX = this.px;
    this.camY = this.py;
    this.aimAngle = -Math.PI * 0.25;

    this.maxHp = getMaxPlayerHp(this.save);
    this.hp = this.maxHp;
    this.stamina = 100;
    this.radiation = 0;
    this.bleeding = false;
    this.poisonTimer = 0;
    this.poisonTickTimer = 0;
    this.radSicknessWarned = false;
    this.radPopupTimer = 0;
    this.currentFootTile = 'grass';
    this.terrainHazardTimer = 0;
    this.rubbleNoiseCooldown = 0;
    this.lastShotTime = -10;
    this.activeWeaponSlot = this.save.loadout.primary ? 'primary' : 'secondary';
    this.fireCooldown = 0;
    this.reloadTimer = 0;
    this.weaponJammed = false;
    this.clearingJam = false;
    this.medTimer = 0;
    this.medTargetUid = null;
    this.muzzleFlashTimer = 0;
    this.hurtFlashTimer = 0;
    this.camShake = 0;

    this.elapsed = 0;
    this.raidTimeLeft = zone.raidDurationSec;
    this.openContainer = null;
    this.searchProgressTimer = 0;
    this.bagOpen = false;
    this.bigMapOpen = false;
    this.activeExtract = null;
    this.extractTimer = 0;

    this.killsZombies = 0;
    this.killsBandits = 0;
    this.killsBoss = 0;
    this.startLootValue = this.computeCarriedLootValue();
    this.toasts = [];

    this.bullets = [];
    this.thrown = [];
    this.particles = [];
    this.decals = [];
    this.soundBlips = [];
    this.popups = [];
    this.bulletWakes = [];
    this.enemies = [];
    this.spawnInitialEnemies();

    this.save.raidsPlayed += 1;
    persistSave(this.save);

    this.pushToast(
      `📡 进入【${zone.cnName} · ${this.map.archetypeNameCn}】| ${this.activeEvent.icon} ${this.activeEvent.cnName}`
    );
    this.sound.startAmbient();
    this.running = true;
    this.input.setActive(true);
    this.lastTime = performance.now();
    cancelAnimationFrame(this.rafId);
    this.loop(this.lastTime);
  }

  public stop(): void {
    this.running = false;
    this.input.setActive(false);
    this.sound.stopAmbient();
    cancelAnimationFrame(this.rafId);
  }

  public closeOverlays(): void {
    this.openContainer = null;
    this.bagOpen = false;
    this.bigMapOpen = false;
  }

  public toggleBag(): void {
    this.openContainer = null;
    this.bigMapOpen = false;
    this.bagOpen = !this.bagOpen;
    this.sound.playUiClick();
  }

  public toggleBigMap(): void {
    this.openContainer = null;
    this.bagOpen = false;
    this.bigMapOpen = !this.bigMapOpen;
    this.sound.playUiClick();
  }

  public swapWeaponSlot(target?: 'primary' | 'secondary'): void {
    const next =
      target ?? (this.activeWeaponSlot === 'primary' ? 'secondary' : 'primary');
    if (next === 'primary' && !this.save.loadout.primary && this.save.loadout.secondary) return;
    if (next === 'secondary' && !this.save.loadout.secondary && this.save.loadout.primary) return;
    this.activeWeaponSlot = next;
    this.reloadTimer = 0;
    this.weaponJammed = false;
    this.clearingJam = false;
    this.sound.playUiClick();
  }

  /**
   * Looting UI callback: transfers an inspected item from the open container into SafeBox, Pockets, Equip Slot, or Backpack!
   */
  public lootContainerItem(itemUid: string, preferSafeBox = false): void {
    if (!this.openContainer) return;
    const idx = this.openContainer.items.findIndex((i) => i.uid === itemUid);
    if (idx === -1) return;
    const stack = this.openContainer.items[idx];
    if (!stack.inspected) {
      this.sound.playError();
      this.pushToast('🔍 正在鉴定该物品，请稍候...');
      return;
    }

    const def = ITEMS[stack.itemId];
    if (!def) return;

    const safeD = getSafeBoxGridDims(this.save);
    const bpD = getBackpackGridDims(this.save);

    // 1. Try Safe Box first if requested OR if it's a Mythic Red Item and Safe Box has spatial room!
    if ((preferSafeBox || def.rarity === 'mythic') && def.category !== 'backpack') {
      if (tryStoreInSpatialGrid(this.save.safeBoxItems, safeD.cols, safeD.rows, stack)) {
        this.openContainer.items.splice(idx, 1);
        this.sound.playPickup(false);
        this.pushToast(`🔒 已放入安全箱格子（阵亡不掉）：${def.cnName}`);
        return;
      } else if (preferSafeBox) {
        this.sound.playError();
        this.pushToast('⚠️ 安全箱空间不足！可旋转或调整安全箱格子腾出空位');
        return;
      }
    }

    // 2. Auto-equip directly if player has an empty gear slot!
    if (def.category === 'weapon' && !this.save.loadout.primary) {
      this.save.loadout.primary = { ...stack, inspected: true };
      this.openContainer.items.splice(idx, 1);
      this.activeWeaponSlot = 'primary';
      this.sound.playPickup(false);
      this.pushToast(`🔫 已直接装备主武器：${def.cnName}`);
      return;
    }
    if (def.category === 'armor' && !this.save.loadout.armor) {
      this.save.loadout.armor = { ...stack, inspected: true };
      this.openContainer.items.splice(idx, 1);
      this.sound.playPickup(false);
      this.pushToast(`🦺 已穿戴护甲：${def.cnName}`);
      return;
    }
    if (def.category === 'backpack' && !this.save.loadout.backpack) {
      this.save.loadout.backpack = { ...stack, inspected: true };
      this.openContainer.items.splice(idx, 1);
      this.sound.playPickup(false);
      this.pushToast(`🎒 已背上背包：${def.cnName}`);
      return;
    }
    if (def.category === 'artifact' && !this.save.loadout.artifact1) {
      this.save.loadout.artifact1 = { ...stack, inspected: true };
      this.openContainer.items.splice(idx, 1);
      this.sound.playPickup(false);
      this.pushToast(`✨ 已佩戴禁区神器：${def.cnName}`);
      return;
    }

    // 3. Meds & Throwables prefer Tactical Pockets (4 slots), then Spatial Backpack Grid
    if (def.category === 'med' || def.category === 'throwable') {
      if (tryStoreInList(this.save.pocketSlots, 4, stack)) {
        this.openContainer.items.splice(idx, 1);
        this.sound.playPickup(false);
        return;
      }
    }

    if (tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, stack)) {
      this.openContainer.items.splice(idx, 1);
      this.sound.playPickup(def.category === 'ammo');
      return;
    }

    if (tryStoreInList(this.save.pocketSlots, 4, stack)) {
      this.openContainer.items.splice(idx, 1);
      this.sound.playPickup(def.category === 'ammo');
      return;
    }

    this.sound.playError();
    this.pushToast('⚠️ 背包格子空间不足！可手动旋转/调整格子或丢弃低价物品腾位');
  }

  /**
   * Manually drops a looted container item onto an exact (gx, gy) cell inside SafeBox or Backpack!
   */
  public lootContainerItemToCell(
    itemUid: string,
    target: 'safebox' | 'backpack',
    gx: number,
    gy: number,
    rotated = false
  ): boolean {
    if (!this.openContainer) return false;
    const idx = this.openContainer.items.findIndex((i) => i.uid === itemUid);
    if (idx === -1) return false;
    const stack = this.openContainer.items[idx];
    if (!stack.inspected) {
      this.sound.playError();
      return false;
    }
    const def = ITEMS[stack.itemId];
    if (!def) return false;
    if (target === 'safebox' && def.category === 'backpack') {
      this.sound.playError();
      this.pushToast('⚠️ 背囊无法套娃放进安全箱');
      return false;
    }

    const list = target === 'safebox' ? this.save.safeBoxItems : this.save.backpackItems;
    const dims = target === 'safebox' ? getSafeBoxGridDims(this.save) : getBackpackGridDims(this.save);
    if (tryStoreInSpatialGrid(list, dims.cols, dims.rows, stack, gx, gy, rotated)) {
      this.openContainer.items.splice(idx, 1);
      this.sound.playPickup(false);
      return true;
    }
    this.sound.playError();
    this.pushToast('⚠️ 该网格位置放不下此物品（可按 R 旋转方向或换空位）');
    return false;
  }

  /**
   * Moves an item within or across Container <-> SafeBox <-> Backpack spatial 2D grids at exact (gx, gy)!
   */
  public moveGridItem(
    from: 'container' | 'safebox' | 'backpack',
    uid: string,
    to: 'container' | 'safebox' | 'backpack',
    gx: number,
    gy: number,
    rotated?: boolean
  ): boolean {
    if (from === 'container' && to !== 'container') {
      return this.lootContainerItemToCell(uid, to, gx, gy, Boolean(rotated));
    }
    const getZoneInfo = (z: 'container' | 'safebox' | 'backpack') => {
      if (z === 'container') {
        if (!this.openContainer) return null;
        return { list: this.openContainer.items, dims: getContainerGridDims(this.openContainer.kind) };
      }
      return z === 'safebox'
        ? { list: this.save.safeBoxItems, dims: getSafeBoxGridDims(this.save) }
        : { list: this.save.backpackItems, dims: getBackpackGridDims(this.save) };
    };

    const srcInfo = getZoneInfo(from);
    const dstInfo = getZoneInfo(to);
    if (!srcInfo || !dstInfo) return false;
    const srcList = srcInfo.list;
    const dstList = dstInfo.list;
    const dstDims = dstInfo.dims;
    ensureGridLayout(dstList, dstDims.cols, dstDims.rows);

    if (from === to) {
      const targetItem = srcList.find((i) => i.uid === uid);
      if (from === 'container' && targetItem && !targetItem.inspected) {
        this.sound.playError();
        return false;
      }
      const ok = moveItemInSpatialGrid(srcList, dstDims.cols, dstDims.rows, uid, gx, gy, rotated);
      if (ok) {
        this.sound.playUiClick();
      } else {
        this.sound.playError();
        this.pushToast('⚠️ 该格子位置冲突，试试按 [R] 旋转物品方向！');
      }
      return ok;
    }

    const idx = srcList.findIndex((i) => i.uid === uid);
    if (idx === -1) return false;
    const item = srcList[idx];
    const def = ITEMS[item.itemId];
    if (!def) return false;
    if (to === 'safebox' && def.category === 'backpack') {
      this.sound.playError();
      this.pushToast('⚠️ 背囊无法放入安全箱');
      return false;
    }

    const rot = rotated ?? Boolean(item.rotated);
    const { w, h } = getItemGridSize(item.itemId, rot);
    if (!canPlaceInGrid(dstList, dstDims.cols, dstDims.rows, gx, gy, w, h)) {
      this.sound.playError();
      this.pushToast('⚠️ 目标格子放不下该物品，可先旋转或挪动其他物品腾位！');
      return false;
    }
    srcList.splice(idx, 1);
    item.gridX = gx;
    item.gridY = gy;
    item.rotated = rot;
    item.inspected = true;
    dstList.push(item);
    this.sound.playPickup(false);
    return true;
  }

  public rotateGridItem(zone: 'container' | 'safebox' | 'backpack', uid: string): boolean {
    if (zone === 'container') {
      if (!this.openContainer) return false;
      const st = this.openContainer.items.find((i) => i.uid === uid);
      if (!st || !st.inspected) return false;
      const dims = getContainerGridDims(this.openContainer.kind);
      const ok = rotateItemInSpatialGrid(this.openContainer.items, dims.cols, dims.rows, uid);
      if (ok) this.sound.playUiClick();
      else this.sound.playError();
      return ok;
    }
    const list = zone === 'safebox' ? this.save.safeBoxItems : this.save.backpackItems;
    const dims = zone === 'safebox' ? getSafeBoxGridDims(this.save) : getBackpackGridDims(this.save);
    const ok = rotateItemInSpatialGrid(list, dims.cols, dims.rows, uid);
    if (ok) {
      this.sound.playUiClick();
    } else {
      this.sound.playError();
      this.pushToast('⚠️ 当前周围格子受阻无法原地旋转，请先挪到空旷格子再旋转！');
    }
    return ok;
  }

  public autoPackGrid(zone: 'safebox' | 'backpack'): void {
    const list = zone === 'safebox' ? this.save.safeBoxItems : this.save.backpackItems;
    const dims = zone === 'safebox' ? getSafeBoxGridDims(this.save) : getBackpackGridDims(this.save);
    autoPackSpatialGrid(list, dims.cols, dims.rows);
    this.sound.playPickup(false);
    this.pushToast(zone === 'safebox' ? '🧩 安全箱已紧缩整理排列！' : '🧩 随身背包已紧缩整理排列！');
  }

  /**
   * Quick-transfers an item between Backpack/Pockets <-> Safe Box (auto-finding a valid spatial grid slot)!
   */
  public moveCarryItemToSafeBox(uid: string, from: 'backpack' | 'pockets' | 'safebox'): void {
    const safeD = getSafeBoxGridDims(this.save);
    const bpD = getBackpackGridDims(this.save);

    if (from === 'safebox') {
      const idx = this.save.safeBoxItems.findIndex((i) => i.uid === uid);
      if (idx === -1) return;
      const item = this.save.safeBoxItems[idx];
      if (tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, { ...item })) {
        this.save.safeBoxItems.splice(idx, 1);
        this.sound.playUiClick();
      } else {
        this.sound.playError();
        this.pushToast('⚠️ 背包没有足够的连续空位，请先整理背包格子');
      }
      return;
    }

    const srcList = from === 'pockets' ? this.save.pocketSlots : this.save.backpackItems;
    const idx = srcList.findIndex((i) => i.uid === uid);
    if (idx === -1) return;
    const item = srcList[idx];
    const def = ITEMS[item.itemId];
    if (!def || def.category === 'backpack') {
      this.sound.playError();
      this.pushToast('⚠️ 背囊无法放入安全箱');
      return;
    }
    if (tryStoreInSpatialGrid(this.save.safeBoxItems, safeD.cols, safeD.rows, { ...item })) {
      srcList.splice(idx, 1);
      this.sound.playPickup(false);
      this.pushToast(`🔒 已锁入安全箱格子：${def.cnName}`);
    } else {
      this.sound.playError();
      this.pushToast('⚠️ 安全箱没有足够的连续格子！试试手动旋转/挪动安全箱里的物品腾空位！');
    }
  }

  /**
   * Drops an unwanted item from Backpack/Pockets into a nearby ground bag (or open container) to make room for high-value loot!
   */
  public discardCarryItem(uid: string, from: 'backpack' | 'pockets'): void {
    const list = from === 'pockets' ? this.save.pocketSlots : this.save.backpackItems;
    const idx = list.findIndex((i) => i.uid === uid);
    if (idx === -1) return;
    const [removed] = list.splice(idx, 1);
    if (this.openContainer) {
      const cDims = getContainerGridDims(this.openContainer.kind);
      const dropCopy = { ...removed, inspected: true, gridX: undefined, gridY: undefined };
      if (!tryStoreInSpatialGrid(this.openContainer.items, cDims.cols, cDims.rows, dropCopy) && this.map) {
        this.map.containers.push({
          id: `drop_${Date.now()}`,
          kind: 'corpse_bag',
          nameCn: '丢弃的物资袋',
          x: this.px + 14,
          y: this.py + 14,
          items: [{ ...removed, inspected: true, gridX: 0, gridY: 0 }],
          openedOnce: true
        });
      }
    } else if (this.map) {
      this.map.containers.push({
        id: `drop_${Date.now()}`,
        kind: 'corpse_bag',
        nameCn: '丢弃的物资袋',
        x: this.px + 14,
        y: this.py + 14,
        items: [{ ...removed, inspected: true, gridX: 0, gridY: 0 }],
        openedOnce: true
      });
    }
    this.sound.playUiClick();
  }

  /**
   * Equips a Weapon, Armor, Backpack, or Artifact directly during a Raid (from Container, SafeBox, or Backpack)!
   * Swapped-out gear is safely returned to Backpack / Container or dropped in a ground bag at player's feet.
   */
  public equipItemInRaid(
    zone: 'container' | 'safebox' | 'backpack',
    uid: string,
    preferWeaponSlot?: 'primary' | 'secondary'
  ): boolean {
    const srcList =
      zone === 'container'
        ? (this.openContainer?.items ?? null)
        : zone === 'safebox'
          ? this.save.safeBoxItems
          : this.save.backpackItems;
    if (!srcList) return false;
    const idx = srcList.findIndex((i) => i.uid === uid);
    if (idx === -1) return false;
    const st = srcList[idx];
    if (zone === 'container' && !st.inspected) {
      this.sound.playError();
      this.pushToast('🔍 请等待该物品鉴定完成后再装备！');
      return false;
    }
    const def = ITEMS[st.itemId];
    if (!def) return false;

    let slotKey: keyof PlayerSave['loadout'] | null = null;
    if (def.category === 'weapon') {
      if (preferWeaponSlot) {
        slotKey = preferWeaponSlot;
      } else if (def.weapon?.weaponClass === 'pistol' && (!this.save.loadout.secondary || this.save.loadout.primary)) {
        slotKey = 'secondary';
      } else if (!this.save.loadout.primary) {
        slotKey = 'primary';
      } else if (!this.save.loadout.secondary) {
        slotKey = 'secondary';
      } else {
        slotKey = this.activeWeaponSlot;
      }
    } else if (def.category === 'armor') {
      slotKey = 'armor';
    } else if (def.category === 'backpack') {
      slotKey = 'backpack';
    } else if (def.category === 'artifact') {
      slotKey = !this.save.loadout.artifact1
        ? 'artifact1'
        : !this.save.loadout.artifact2
          ? 'artifact2'
          : 'artifact1';
    } else {
      return false;
    }

    const old = this.save.loadout[slotKey];
    srcList.splice(idx, 1);
    const equippedItem: ItemStack = { ...st, inspected: true, gridX: undefined, gridY: undefined, rotated: false };
    this.save.loadout[slotKey] = equippedItem;

    if (slotKey === 'primary' || slotKey === 'secondary') {
      this.activeWeaponSlot = slotKey;
      this.reloadTimer = 0;
      this.weaponJammed = false;
      this.clearingJam = false;
    }
    if (slotKey === 'backpack') {
      const bpD = getBackpackGridDims(this.save);
      ensureGridLayout(this.save.backpackItems, bpD.cols, bpD.rows);
    }

    // Safely store replaced old item back into Container / Backpack, or drop neatly at feet!
    if (old) {
      const oldClean: ItemStack = { ...old, inspected: true, gridX: undefined, gridY: undefined, rotated: false };
      let storedOld = false;
      const bpD = getBackpackGridDims(this.save);
      if (zone === 'container' && this.openContainer) {
        const cD = getContainerGridDims(this.openContainer.kind);
        storedOld =
          tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, { ...oldClean }) ||
          tryStoreInSpatialGrid(this.openContainer.items, cD.cols, cD.rows, { ...oldClean });
      } else {
        storedOld = tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, { ...oldClean });
        if (!storedOld && this.openContainer) {
          const cD = getContainerGridDims(this.openContainer.kind);
          storedOld = tryStoreInSpatialGrid(this.openContainer.items, cD.cols, cD.rows, { ...oldClean });
        }
      }
      if (!storedOld && this.map) {
        this.map.containers.push({
          id: `swap_drop_${Date.now()}`,
          kind: 'corpse_bag',
          nameCn: '替换卸下的装备袋',
          x: this.px + 14,
          y: this.py + 14,
          items: [{ ...oldClean, gridX: 0, gridY: 0 }],
          openedOnce: true
        });
        this.pushToast(`📦 背包空间不足，替换下的【${ITEMS[old.itemId]?.cnName ?? '旧装备'}】已放在脚下装备袋中`);
      }
    }

    this.sound.playPickup(false);
    const slotCn =
      slotKey === 'primary'
        ? '主武器'
        : slotKey === 'secondary'
          ? '副武器'
          : slotKey === 'armor'
            ? '护甲'
            : slotKey === 'backpack'
              ? '背囊'
              : '神器槽';
    this.pushToast(`✅ 已现场装备【${def.cnName}】至${slotCn}！`);
    return true;
  }

  public unequipLoadoutInRaid(slotKey: keyof PlayerSave['loadout']): boolean {
    const old = this.save.loadout[slotKey];
    if (!old) return false;
    const bpD = getBackpackGridDims(this.save);
    const clean: ItemStack = { ...old, inspected: true, gridX: undefined, gridY: undefined, rotated: false };
    if (tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, clean)) {
      this.save.loadout[slotKey] = null;
      this.sound.playUiClick();
      this.pushToast(`🎒 已卸下【${ITEMS[old.itemId]?.cnName ?? '装备'}】并收入随身背包`);
      return true;
    }
    this.sound.playError();
    this.pushToast('⚠️ 背包没有足够的连续空格容纳该装备！');
    return false;
  }

  public useSpecificMedItem(uid: string): void {
    for (const list of [this.save.pocketSlots, this.save.backpackItems, this.save.safeBoxItems]) {
      const found = list.find((i) => i.uid === uid);
      if (found && ITEMS[found.itemId]?.med) {
        this.beginMedUse(found);
        this.bagOpen = false;
        this.openContainer = null;
        return;
      }
    }
  }

  public abortRaidToBunker(): void {
    if (!this.zone) return;
    const zone = this.zone;
    this.stop();
    const relief = applyRaidDeathPenalty(this.save);
    this.onRaidFinish({
      extracted: false,
      extractName: '中途放弃撤离（失踪 MIA）',
      zone,
      durationSec: this.elapsed,
      killsZombies: this.killsZombies,
      killsBandits: this.killsBandits,
      killsBoss: this.killsBoss,
      lootedValue: 0,
      safeBoxValue: this.computeSafeBoxValue(),
      xpEarned: Math.round(this.killsZombies * 4 + this.killsBandits * 8),
      highlightItems: this.collectSafeBoxHighlights(),
      deathReason: relief
        ? '你在禁区迷失，随身装备遗失（安全箱已保留，酒保为你发放了保底手枪补给）'
        : '中途放弃任务，仅安全箱内物资带回地堡'
    });
  }

  public chooseRoguelikePerk(perkId: string): void {
    const picked = this.pendingPerkChoices.find((p) => p.id === perkId);
    if (!picked) return;
    this.perkStacks[perkId] = (this.perkStacks[perkId] ?? 0) + 1;
    this.perksPickedCount += 1;
    this.pendingPerkChoices = [];
    this.sound.playQuestComplete();

    // Instant on-pick triggers
    if (perkId === 'perk_reactive_shield') {
      this.shieldHp = this.getShieldMax();
      this.shieldRegenTimer = 0;
    } else if (perkId === 'perk_anomaly_attune') {
      this.radiation = Math.max(0, this.radiation - 20);
    } else if (perkId === 'perk_demo_expert') {
      const nadeStack = createItemStack('frag_grenade', 1, true);
      if (!tryStoreInList(this.save.pocketSlots, 4, nadeStack)) {
        const bpD = getBackpackGridDims(this.save);
        tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, nadeStack);
      }
    } else if (perkId === 'perk_golden_eye' && this.map && this.zone) {
      const bonusMult = this.zone.lootMultiplier * (this.activeEvent?.lootMultBonus ?? 1);
      for (const c of this.map.containers) {
        if (!c.openedOnce && c.kind === 'iron_safe') {
          const extra = rollContainerLoot(c.kind, bonusMult, this.zone.id);
          if (extra.length > 0) c.items.push(extra[0]);
        }
      }
    }

    this.pushToast(`⚡ 激活肉鸽天赋：【${picked.icon} ${picked.cnName}】(${picked.summary})`);
  }

  private perkCount(id: string): number {
    return this.perkStacks[id] ?? 0;
  }

  private getShieldMax(): number {
    return this.perkCount('perk_reactive_shield') * 16;
  }

  private addPerkCharge(amount: number): void {
    if (this.perksPickedCount >= this.MAX_RAID_PERKS) return;
    if (this.pendingPerkChoices.length > 0) return;
    this.perkCharge += amount;
    if (this.perkCharge >= this.perkChargeMax) {
      this.perkCharge = 0;
      this.perkChargeMax += 80;
      const excludePerks = this.zone && this.zone.safeCount <= 0 ? ['perk_golden_eye'] : [];
      this.pendingPerkChoices = rollRoguelikePerkChoices(this.perkStacks, 3, excludePerks);
      if (this.pendingPerkChoices.length > 0) {
        this.openContainer = null;
        this.bagOpen = false;
        this.bigMapOpen = false;
        this.sound.playQuestComplete();
        this.pushToast('☢️ 肉鸽突变充能已满！请选择 1 项局内战术强化！');
      }
    }
  }

  private spawnInitialEnemies(): void {
    if (!this.map || !this.zone) return;
    const isCnpp = this.zone.id === 'cnpp';
    const isLab = this.zone.id === 'lab_x4';
    const spdMult = this.activeEvent?.id === 'ev_blood_moon' ? 1.1 : 1.0;
    const dmgMult = this.activeEvent?.id === 'ev_blood_moon' ? 1.15 : 1.0;

    const statsTable: Record<
      EnemyKind,
      { hp: number; speed: number; dmg: number; range: number }
    > = {
      zombie: { hp: 68, speed: 66, dmg: 16, range: 28 },
      armored_zombie: { hp: 128, speed: 58, dmg: 22, range: 29 },
      fast_hound: { hp: 52, speed: 128, dmg: 14, range: 26 },
      bandit: { hp: 96, speed: 82, dmg: 14, range: 290 },
      boss_butcher: { hp: isLab ? 620 : 520, speed: 78, dmg: 34, range: 38 },
      boss_warlord: { hp: isCnpp ? 780 : 640, speed: 86, dmg: isCnpp ? 20 : 17, range: 325 }
    };

    for (const seed of this.map.enemySeeds) {
      const st = statsTable[seed.kind];
      this.enemies.push({
        id: this.nextEnemyId++,
        kind: seed.kind,
        x: seed.x,
        y: seed.y,
        vx: 0,
        vy: 0,
        angle: Math.random() * Math.PI * 2,
        hp: st.hp,
        maxHp: st.hp,
        speed: Math.round(st.speed * spdMult),
        damage: Math.round(st.dmg * dmgMult),
        attackRange: st.range,
        attackCooldown: 0.55 + Math.random() * 0.6,
        aimWindupTimer: 0,
        firingRevealTimer: 0,
        muzzleTimer: 0,
        hitFlash: 0,
        walkPhase: Math.random() * Math.PI * 2,
        alertTimer: 0,
        targetX: seed.x,
        targetY: seed.y,
        patrolX: seed.patrolCenterX,
        patrolY: seed.patrolCenterY,
        groanTimer: 2 + Math.random() * 5,
        slowTimer: 0,
        burstLeft: 0
      });
    }
  }

  private pushToast(text: string): void {
    this.toasts.unshift({ text, timer: 3.6 });
    if (this.toasts.length > 4) this.toasts.pop();
  }

  private loop = (now: number): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.loop);

    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    this.update(dt);
    this.render();
  };

  private update(dt: number): void {
    if (!this.map || !this.zone) return;
    const inp = this.input.poll();

    // Pause combat & raid timer safely while the player picks a Roguelike 3-Choose-1 Perk!
    if (this.pendingPerkChoices.length > 0) {
      this.emitHudSnapshot(null, -1, 0);
      return;
    }

    this.elapsed += dt;
    this.raidTimeLeft -= dt;
    if (this.raidTimeLeft <= 0) {
      this.raidTimeLeft = 0;
      this.handlePlayerDeath('禁区风暴降临，超出撤离时限（MIA）');
      return;
    }

    // Reactive Kinetic Shield regen (Roguelike Perk: 16 shield every 26s)
    const maxShield = this.getShieldMax();
    if (maxShield > 0 && this.shieldHp < maxShield) {
      this.shieldRegenTimer += dt;
      if (this.shieldRegenTimer >= 26) {
        this.shieldHp = maxShield;
        this.shieldRegenTimer = 0;
        this.spawnFloatingPopup(this.px, this.py - 24, `🛡️ 护盾充能 +${maxShield}`, '#5cf2ff');
      }
    }

    for (let i = this.toasts.length - 1; i >= 0; i--) {
      this.toasts[i].timer -= dt;
      if (this.toasts[i].timer <= 0) this.toasts.splice(i, 1);
    }
    for (let i = this.soundBlips.length - 1; i >= 0; i--) {
      this.soundBlips[i].life -= dt;
      if (this.soundBlips[i].life <= 0) this.soundBlips.splice(i, 1);
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.life -= dt;
      p.y += p.vy * dt;
      if (p.life <= 0) this.popups.splice(i, 1);
    }
    for (let i = this.bulletWakes.length - 1; i >= 0; i--) {
      this.bulletWakes[i].life -= dt;
      if (this.bulletWakes[i].life <= 0) this.bulletWakes.splice(i, 1);
    }

    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.muzzleFlashTimer > 0) this.muzzleFlashTimer -= dt;
    if (this.hurtFlashTimer > 0) this.hurtFlashTimer -= dt;
    if (this.boltCooldown > 0) this.boltCooldown -= dt;
    if (this.camShake > 0) this.camShake = Math.max(0, this.camShake - dt * 18);

    if (inp.escapeJustPressed) {
      if (this.openContainer || this.bagOpen || this.bigMapOpen) {
        this.closeOverlays();
      }
    }
    if (inp.bagJustPressed) this.toggleBag();
    if (inp.mapJustPressed) this.toggleBigMap();
    if (inp.swapWeaponJustPressed) this.swapWeaponSlot();
    if (inp.smartMedJustPressed) this.triggerSmartHeal();
    if (inp.bandageJustPressed) this.triggerDedicatedBandage();
    if (inp.healHpJustPressed) this.triggerDedicatedHealHp();
    if (inp.antiradJustPressed) this.triggerSmartAntirad();
    if (inp.grenadeJustPressed) this.throwFragGrenade();
    if (inp.boltJustPressed) this.throwStalkerBolt();

    // Update Magnifying-Glass Search Reveal when a Loot Container is open!
    let searchingIdx = -1;
    let searchRatio = 0;
    if (this.openContainer) {
      // Auto-close if player walked too far from container
      if (Math.hypot(this.openContainer.x - this.px, this.openContainer.y - this.py) > 95) {
        this.openContainer = null;
      } else {
        searchingIdx = this.openContainer.items.findIndex((it) => !it.inspected);
        if (searchingIdx !== -1) {
          const targetStack = this.openContainer.items[searchingIdx];
          const def = ITEMS[targetStack.itemId];
          const searchSpeedMult =
            Math.pow(0.84, this.perkCount('perk_fast_hands')) *
            Math.pow(0.78, this.perkCount('perk_golden_eye'));
          const needSec = Math.max(0.08, (def ? def.searchSec : 0.4) * searchSpeedMult);
          const prevTick = Math.floor(this.searchProgressTimer * 4);
          this.searchProgressTimer += dt;
          if (Math.floor(this.searchProgressTimer * 4) !== prevTick) {
            this.sound.playSearchTick();
          }
          searchRatio = Math.min(1, this.searchProgressTimer / needSec);
          if (this.searchProgressTimer >= needSec) {
            targetStack.inspected = true;
            this.searchProgressTimer = 0;
            if (def) {
              this.sound.playLootReveal(def.rarity);
              if (def.rarity === 'mythic') {
                this.pushToast(`🔴 摸出绝密大红：【${def.cnName}】(估值 ₽${def.price.toLocaleString()})！快塞进安全箱！`);
              } else if (def.rarity === 'legendary') {
                this.pushToast(`🟡 发现传说物资：【${def.cnName}】(₽${def.price.toLocaleString()})！`);
              }
            }
          }
        }
      }
    }

    // Artifact passive bonuses & Radiation / Bleeding survival ticks
    const artBonuses = getCombinedArtifactBonuses(this.save);
    if (artBonuses.hpRegenPerSec > 0 && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + artBonuses.hpRegenPerSec * dt);
    }
    this.radiation = Math.max(0, Math.min(100, this.radiation + artBonuses.radPerSec * dt));

    // Sample current foot terrain for special biome & hazard effects!
    const footTx = Math.floor(this.px / TILE_SIZE);
    const footTy = Math.floor(this.py / TILE_SIZE);
    const footTile: TileKind = this.map.tiles[footTy]?.[footTx] ?? 'grass';
    this.currentFootTile = footTile;
    if (this.rubbleNoiseCooldown > 0) this.rubbleNoiseCooldown -= dt;

    // Ambient radiation in high-tier zones, Rad Fog event, Radioactive Hotspots, or near active anomalies
    let envRadRate =
      (this.zone.id === 'cnpp' ? 0.55 : this.zone.id === 'lab_x4' ? 0.45 : this.zone.id === 'swamp' ? 0.14 : 0) +
      (this.activeEvent?.ambientRadBonus ?? 0) +
      (footTile === 'rad_hotspot' ? 4.2 : 0);
    for (const anom of this.map.anomalies) {
      if (anom.disabledTimer > 0) continue;
      const d = Math.hypot(anom.x - this.px, anom.y - this.py);
      if (d < anom.radius * 1.28) {
        envRadRate += (1 - d / (anom.radius * 1.28)) * 3.4;
      }
    }
    if (envRadRate > 0) {
      const armorDef = this.save.loadout.armor ? ITEMS[this.save.loadout.armor.itemId]?.armor : undefined;
      const radProt = armorDef ? armorDef.radProtection : 0;
      const perkRadMult = Math.pow(0.75, this.perkCount('perk_anomaly_attune'));
      this.radiation = Math.min(100, this.radiation + envRadRate * (1 - radProt) * perkRadMult * dt);
      this.geigerTimer -= dt * (1 + envRadRate * 0.8);
      if (this.geigerTimer <= 0) {
        this.sound.playGeigerClick();
        this.geigerTimer = 0.28 + Math.random() * 0.2;
      }
    } else if (artBonuses.radPerSec <= 0 && this.radiation > 0 && this.radiation < 55) {
      // Gentle natural radiation decay when out of radiation hotspots
      this.radiation = Math.max(0, this.radiation - 0.3 * dt);
    }

    if (this.radiation >= 55) {
      if (!this.radSicknessWarned) {
        this.radSicknessWarned = true;
        this.pushToast('☢️ 警告：辐射超标 (≥55) 正在持续掉血！按 [3] 智能消辐或按 [6] 使用抗辐药！');
      }
      const radDps = ((this.radiation - 50) / 50) * 3.2;
      this.hp -= radDps * dt;
      this.radPopupTimer -= dt;
      if (this.radPopupTimer <= 0) {
        this.radPopupTimer = 1.4;
        this.spawnFloatingPopup(
          this.px,
          this.py - 20,
          `-${Math.max(1, Math.round(radDps * 1.4))} ☢️辐射超标[按3/6]`,
          '#d4ff4d'
        );
      }
      if (this.hp <= 0) {
        this.handlePlayerDeath('死于急性核辐射病（辐射≥55时按 [3] 智能急救或 [6] 喝伏特加/抗辐针！）');
        return;
      }
    } else if (this.radiation < 50) {
      this.radSicknessWarned = false;
    }

    if (this.bleeding) {
      this.bleedTickTimer -= dt;
      this.hp -= 2.6 * dt;
      if (this.bleedTickTimer <= 0) {
        this.bleedTickTimer = 1.0;
        this.decals.push({ x: this.px, y: this.py, r: 4 + Math.random() * 3, color: 'rgba(135, 16, 22, 0.55)' });
        this.spawnFloatingPopup(this.px, this.py - 18, '-3 🩸流血[按3/4止血]', '#ff5263');
      }
      if (this.hp <= 0) {
        this.handlePlayerDeath('失血过多倒在禁区（流血时请及时按 [3] 智能急救或 [4] 打绷带！）');
        return;
      }
    }

    if (this.poisonTimer > 0) {
      const res = this.getActiveArmorResists();
      this.poisonTimer = Math.max(0, this.poisonTimer - dt);
      const poisDps = 3.2 * (1 - res.poison * 0.65);
      this.hp -= poisDps * dt;
      this.poisonTickTimer -= dt;
      if (this.poisonTickTimer <= 0) {
        this.poisonTickTimer = 1.1;
        this.spawnFloatingPopup(
          this.px,
          this.py - 22,
          `-${Math.max(1, Math.round(poisDps * 1.1))} ☠️中毒[按3/6解毒]`,
          '#a6ff4d'
        );
      }
      if (this.hp <= 0) {
        this.handlePlayerDeath('死于异象化学酸雾中毒（中毒时按 [3] 或 [6] 喝伏特加/打抗辐针解毒！）');
        return;
      }
    }

    // Active Medkit / Bandage channel
    if (this.medTimer > 0) {
      this.medTimer -= dt;
      if (this.medTimer <= 0) {
        this.completeMedUse();
      }
    }

    // Active Weapon Reload channel (uses dynamically modded weapon stats!)
    const activeWeaponStack = this.getActiveWeaponStack();
    const activeEff = activeWeaponStack ? computeWeaponStats(activeWeaponStack) : null;
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0 && activeWeaponStack && activeEff) {
        if (this.clearingJam) {
          this.clearingJam = false;
          this.weaponJammed = false;
          this.pushToast('🔧 拉栓排障完毕，枪械已恢复击发！');
        } else {
          const currentMag = activeWeaponStack.mag ?? 0;
          const needed = activeEff.magSize - currentMag;
          if (needed > 0) {
            const loaded = consumeReserveAmmo(this.save, activeEff.caliber, needed);
            activeWeaponStack.mag = currentMag + loaded;
          }
        }
      }
    } else if (
      inp.reloadJustPressed &&
      !this.openContainer &&
      !this.bagOpen &&
      !this.bigMapOpen &&
      activeWeaponStack &&
      activeEff
    ) {
      this.startReload();
    }

    // Aiming (Mouse world position OR Twin-Stick Right Touch Joystick + Smart Auto-Target on Tap!)
    if (inp.usingTouchAim) {
      this.aimAngle = inp.touchAimAngle;
    } else if (!this.openContainer && !this.bagOpen && !this.bigMapOpen) {
      this.cursorScreenX = inp.mouseScreenX;
      this.cursorScreenY = inp.mouseScreenY;
      const worldMouseX = this.camX - this.canvas.width * 0.5 + inp.mouseScreenX;
      const worldMouseY = this.camY - this.canvas.height * 0.5 + inp.mouseScreenY;
      this.aimAngle = Math.atan2(worldMouseY - this.py, worldMouseX - this.px);
    }

    // Player Movement & Weight Encumbrance
    const curWeight = getCurrentCarryWeightKg(this.save);
    const maxWeight = getMaxCarryWeightKg(this.save);
    const overWeightPenalty =
      curWeight > maxWeight ? Math.max(0.52, 1 - (curWeight - maxWeight) * 0.03) : 1.0;

    const isMoving = Math.hypot(inp.moveX, inp.moveY) > 0.05;
    const ghostStacks = this.perkCount('perk_ghost_step');
    const wantsSprint = inp.sprint && isMoving && this.stamina > 6 && this.medTimer <= 0;

    // Terrain speed & sprint stamina modifiers
    const terrainSpeedMult =
      footTile === 'road'
        ? 1.1
        : footTile === 'tall_grass'
          ? 0.9
          : footTile === 'rubble'
            ? 0.82
            : footTile === 'toxic_sludge'
              ? 0.8
              : footTile === 'mud'
                ? 0.7
                : footTile === 'barbed_wire'
                  ? 0.55
                  : 1.0;
    const terrainStaminaMult =
      footTile === 'road' ? 0.85 : footTile === 'mud' ? 1.35 : footTile === 'barbed_wire' ? 1.25 : 1.0;

    if (wantsSprint) {
      const drainRate = 22 * Math.pow(0.82, ghostStacks) * terrainStaminaMult;
      this.stamina = Math.max(0, this.stamina - drainRate * dt);
    } else {
      this.stamina = Math.min(100, this.stamina + 18 * dt);
    }

    // Active terrain hazards (Barbed Wire tearing, Toxic Sludge corrosion/poison, Rubble sprint noise)
    if (footTile === 'barbed_wire' && isMoving) {
      this.terrainHazardTimer -= dt;
      if (this.terrainHazardTimer <= 0) {
        const res = this.getActiveArmorResists();
        if (wantsSprint) {
          this.terrainHazardTimer = 0.65;
          const wireDmg = Math.max(1, Math.round(7 * (1 - res.bleed * 0.7 - res.dmg * 0.25)));
          this.applyPlayerDamage(
            wireDmg,
            false,
            '强行冲刺铁丝网被尖刺划伤失血（经过铁丝网请松开 Shift 慢走或绕行！）',
            '⛓️铁丝网刮伤[请慢走]',
            this.px,
            this.py
          );
          if (Math.random() < (1 - res.bleed) * 0.45) {
            this.bleeding = true;
          }
        } else {
          this.terrainHazardTimer = 1.15;
          const gentleDmg = Math.max(0, Math.round(2 * (1 - res.bleed * 0.85 - res.dmg * 0.25)));
          if (gentleDmg > 0) {
            this.applyPlayerDamage(
              gentleDmg,
              false,
              '穿过铁丝网被锈刺划伤',
              '⛓️铁丝网轻刮',
              this.px,
              this.py
            );
          }
        }
        if (this.hp <= 0) return;
      }
    } else if (footTile === 'toxic_sludge') {
      this.terrainHazardTimer -= dt;
      if (this.terrainHazardTimer <= 0) {
        this.terrainHazardTimer = 0.85;
        const res = this.getActiveArmorResists();
        const perkAttune = this.perkCount('perk_anomaly_attune');
        const acidMit = Math.min(0.92, res.poison * 0.82 + res.rad * 0.15 + perkAttune * 0.15);
        const dmg = Math.round(6 * (1 - acidMit));
        this.spawnBurst(this.px, this.py, '#b8ff47', 4);
        if (dmg > 0) {
          this.applyPlayerDamage(
            dmg,
            false,
            '涉过化学毒液泄区被强酸腐蚀（穿防化服可强效减免，或绕行！）',
            '☣️毒泥腐蚀',
            this.px,
            this.py
          );
          if (this.hp <= 0) return;
        }
        if (Math.random() > res.poison + 0.35) {
          this.poisonTimer = Math.max(this.poisonTimer, 4.5);
        }
      }
    } else {
      this.terrainHazardTimer = Math.min(this.terrainHazardTimer, 0.2);
    }

    if (footTile === 'rubble' && wantsSprint && isMoving && this.rubbleNoiseCooldown <= 0) {
      this.rubbleNoiseCooldown = 1.05;
      this.alertEnemiesBySound(this.px, this.py, 210);
      this.spawnFloatingPopup(this.px, this.py - 20, '🪨碎石响动[惊动近敌]', '#d9e0e3');
    }

    const weaponMobility = activeEff ? activeEff.moveSpeedMult : 1.0;
    const baseSpeed =
      148 *
      weaponMobility *
      terrainSpeedMult *
      (1 + artBonuses.speedBonus + ghostStacks * 0.06) *
      overWeightPenalty;
    const moveSpeed = (wantsSprint ? baseSpeed * 1.38 : this.medTimer > 0 ? baseSpeed * 0.65 : baseSpeed);

    if (isMoving) {
      if (this.openContainer && Math.hypot(inp.moveX, inp.moveY) > 0.45) {
        this.openContainer = null; // Moving away smoothly closes loot panel
      }
      this.moveEntityWithSlide(this.px, this.py, inp.moveX * moveSpeed * dt, inp.moveY * moveSpeed * dt, 12, true);
      this.walkPhase += dt * (wantsSprint ? 15 : 10);
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        const ptx = Math.floor(this.px / TILE_SIZE);
        const pty = Math.floor(this.py / TILE_SIZE);
        const indoors = this.map.roomIds[pty]?.[ptx] !== -1;
        this.sound.playFootstep(indoors);
        this.stepTimer = wantsSprint ? 0.27 : 0.4;
      }
    }

    // Smooth camera follow
    this.camX += (this.px - this.camX) * Math.min(1, dt * 10);
    this.camY += (this.py - this.camY) * Math.min(1, dt * 10);

    // Update Explored Fog-of-War & Building Roof Cutaway Alphas
    this.updateVisionAndRoofs(dt);

    // Nearby Door / Loot Container Interaction
    const nearbyAction = this.findNearestInteractTarget();
    if (inp.interactJustPressed) {
      if (this.openContainer) {
        this.openContainer = null;
        this.sound.playUiClick();
      } else if (nearbyAction?.type === 'door') {
        this.toggleDoorTile(nearbyAction.tx, nearbyAction.ty);
      } else if (nearbyAction?.type === 'container') {
        const cont = nearbyAction.container;
        const wasFresh = !cont.openedOnce;
        // Artifact Pods require Stamina + Protective Armor Resistances (or Bolt weakening) to endure the anomaly field!
        if (wasFresh && cont.kind === 'artifact_pod' && cont.items.length > 0) {
          if (!this.attemptHarvestArtifactPod(cont)) {
            this.emitHudSnapshot(nearbyAction, searchingIdx, searchRatio);
            return;
          }
        }
        this.openContainer = cont;
        this.openContainer.openedOnce = true;
        const cDims = getContainerGridDims(cont.kind);
        layoutContainerGridRandomly(cont.items, cDims.cols, cDims.rows);
        this.searchProgressTimer = 0;
        this.bagOpen = false;
        this.bigMapOpen = false;
        this.sound.playUiClick();
        if (wasFresh && cont.items.length > 0) {
          this.addPerkCharge(cont.kind === 'iron_safe' ? 18 : cont.kind === 'artifact_pod' ? 18 : 8);
        }
      }
    }

    // Shooting (blocked while inventory/container modal is open on PC)
    if (!this.openContainer && !this.bagOpen && !this.bigMapOpen && activeWeaponStack && activeEff) {
      const wantsFire = activeEff.automatic
        ? inp.firingHeld || inp.fireJustPressed
        : inp.fireJustPressed || (inp.usingTouchAim && inp.firingHeld);
      if (wantsFire && this.fireCooldown <= 0 && this.reloadTimer <= 0 && this.medTimer <= 0) {
        this.fireActiveWeapon(activeWeaponStack, activeEff);
      }
    }

    // Update Anomalies, Thrown Bolts/Grenades, Bullets, Enemies, Particles & Extraction!
    this.updateAnomalies(dt);
    this.updateThrownObjects(dt);
    this.updateBullets(dt);
    this.updateEnemies(dt);
    this.updateParticles(dt);
    this.updateExtraction(dt);

    this.emitHudSnapshot(nearbyAction, searchingIdx, searchRatio);
  }

  public snapTouchAimToNearestEnemy(): void {
    let bestAngle = this.aimAngle;
    let bestDist = 420;
    for (const e of this.enemies) {
      const d = Math.hypot(e.x - this.px, e.y - this.py);
      if (d < bestDist && this.hasLineOfSight(this.px, this.py, e.x, e.y)) {
        bestDist = d;
        bestAngle = Math.atan2(e.y - this.py, e.x - this.px);
      }
    }
    this.aimAngle = bestAngle;
    this.input.touchAimAngle = bestAngle;
    this.input.touchAimActive = true;
  }

  private getActiveWeaponStack(): ItemStack | null {
    const preferred =
      this.activeWeaponSlot === 'primary' ? this.save.loadout.primary : this.save.loadout.secondary;
    if (preferred) return preferred;
    return this.save.loadout.primary ?? this.save.loadout.secondary;
  }

  private startReload(): void {
    const st = this.getActiveWeaponStack();
    const eff = st ? computeWeaponStats(st) : null;
    if (!st || !eff) return;
    if (this.weaponJammed) {
      this.clearingJam = true;
      this.reloadDuration = 0.85;
      this.reloadTimer = 0.85;
      this.sound.playReload(eff.soundKind);
      this.pushToast('🔧 正在拉栓排除卡壳故障...');
      return;
    }
    if ((st.mag ?? 0) >= eff.magSize) return;
    if (countReserveAmmo(this.save, eff.caliber) <= 0) {
      this.sound.playEmptyClick();
      this.pushToast(`⚠️ 没有剩余的 ${eff.caliber} 弹药了！`);
      return;
    }
    this.clearingJam = false;
    const fastHands = this.perkCount('perk_fast_hands');
    const adjReload = Math.max(0.5, eff.reloadTime * Math.pow(0.86, fastHands));
    this.reloadDuration = adjReload;
    this.reloadTimer = adjReload;
    this.sound.playReload(eff.soundKind);
  }

  private fireActiveWeapon(st: ItemStack, eff: EffectiveWeaponStats): void {
    if (this.weaponJammed) {
      this.sound.playEmptyClick();
      this.fireCooldown = 0.25;
      this.spawnFloatingPopup(this.px, this.py - 26, '⚠️ 卡壳! 按[R]排障', '#ff5c66');
      this.pushToast('⚠️ 枪械因磨损严重卡壳！按 [R] 拉栓排障（回地堡改枪台可修复耐久）！');
      return;
    }

    const curMag = st.mag ?? 0;
    if (curMag <= 0) {
      this.sound.playEmptyClick();
      this.fireCooldown = 0.25;
      if (countReserveAmmo(this.save, eff.caliber) > 0) {
        this.startReload();
      }
      return;
    }

    // Pocket Zone Weapon Wear & Low-Durability Jamming!
    const curDur = st.durability ?? 100;
    const wearPerShot =
      eff.soundKind === 'heavy'
        ? 0.28
        : eff.soundKind === 'shotgun'
          ? 0.26
          : eff.automatic
            ? 0.14
            : 0.2;
    st.durability = Math.max(0, +(curDur - wearPerShot).toFixed(2));
    if (curDur < 35) {
      const jamProb = Math.min(0.18, (35 - curDur) * 0.0045);
      if (Math.random() < jamProb) {
        this.weaponJammed = true;
        this.fireCooldown = 0.3;
        this.sound.playEmptyClick();
        this.spawnFloatingPopup(this.px, this.py - 26, '⚠️ 卡壳! [R]排障', '#ff5c66');
        this.pushToast('⚠️ 破损枪械发生卡壳！按 [R] 迅速拉栓排障！');
        return;
      }
    }

    const saverStacks = this.perkCount('perk_ammo_saver');
    const freeShotChance = saverStacks > 0 ? 0.12 : 0;
    if (Math.random() >= freeShotChance) {
      st.mag = curMag - 1;
    }

    const rapidStacks = this.perkCount('perk_rapid_fire');
    const hollowStacks = this.perkCount('perk_hollow_point');
    const apStacks = this.perkCount('perk_ap_rounds');
    const berserkStacks = this.perkCount('perk_berserker');
    const missingHpRatio = Math.max(0, 1 - this.hp / Math.max(1, this.maxHp));
    const dmgMult = (1 + hollowStacks * 0.08) * (1 + berserkStacks * 0.22 * missingHpRatio);
    const effRange = eff.rangePx * (1 + apStacks * 0.1);
    const wearSpreadMult = curDur < 45 ? 1 + ((45 - curDur) / 45) * 0.45 : 1.0;
    const effSpread = eff.spreadDeg * Math.pow(0.93, rapidStacks) * wearSpreadMult;

    this.fireCooldown = Math.max(0.055, eff.fireRate * Math.pow(0.92, rapidStacks));
    this.muzzleFlashTimer = 0.055;
    this.camShake = Math.min(
      7.5,
      this.camShake + (eff.soundKind === 'shotgun' || eff.soundKind === 'heavy' ? 4.5 : eff.silenced ? 1.0 : 1.8)
    );
    this.sound.playGunshot(eff.soundKind, eff.silenced, 1.0);

    const muzzleX = this.px + Math.cos(this.aimAngle) * 20;
    const muzzleY = this.py + Math.sin(this.aimAngle) * 20;

    // Eject bouncing brass casing particle
    const sideAng = this.aimAngle + Math.PI * 0.55;
    this.particles.push({
      x: this.px + Math.cos(this.aimAngle) * 10,
      y: this.py + Math.sin(this.aimAngle) * 10,
      vx: Math.cos(sideAng) * (45 + Math.random() * 30),
      vy: Math.sin(sideAng) * (45 + Math.random() * 30),
      size: 3,
      color: eff.caliber === '12g' ? '#d93838' : '#f0c441',
      life: 0.45,
      maxLife: 0.45
    });

    const frostActive = this.perkCount('perk_frost_ammo') > 0;
    const expActive = this.perkCount('perk_explosive_tip') > 0;
    for (let p = 0; p < eff.pellets; p++) {
      const spreadRad = ((Math.random() - 0.5) * effSpread * Math.PI) / 180;
      const ang = this.aimAngle + spreadRad;
      this.bullets.push({
        fromPlayer: true,
        fromBandit: false,
        x: muzzleX,
        y: muzzleY,
        startX: muzzleX,
        startY: muzzleY,
        vx: Math.cos(ang) * eff.projectileSpeed,
        vy: Math.sin(ang) * eff.projectileSpeed,
        damage: Math.round(eff.damage * dmgMult),
        effectiveRangePx: effRange,
        falloffMinRatio: eff.falloffMinRatio,
        armorPen: eff.armorPen + apStacks,
        life: (effRange * 1.35) / eff.projectileSpeed,
        color: frostActive ? '#7cf7ff' : expActive ? '#ff9838' : eff.silenced ? '#9ef5ff' : '#ffe27a'
      });
    }

    // Gunfire noise alerts nearby zombies & bandits (suppressors shrink noise radius drastically!)
    this.lastShotTime = this.elapsed;
    this.alertEnemiesBySound(this.px, this.py, eff.noiseRadiusPx);
  }

  private alertEnemiesBySound(sx: number, sy: number, radius: number): void {
    for (const e of this.enemies) {
      if (Math.hypot(e.x - sx, e.y - sy) <= radius) {
        e.alertTimer = Math.max(e.alertTimer, 6.5);
        e.targetX = sx;
        e.targetY = sy;
      }
    }
  }

  private getAllCarryMeds(): ItemStack[] {
    return [...this.save.pocketSlots, ...this.save.backpackItems, ...this.save.safeBoxItems];
  }

  private pickBestHealItem(allCarry: ItemStack[], missingHp: number): ItemStack | undefined {
    const healers = allCarry.filter((i) => (ITEMS[i.itemId]?.med?.healHp ?? 0) >= 15);
    if (healers.length === 0) return allCarry.find((i) => (ITEMS[i.itemId]?.med?.healHp ?? 0) > 0);
    // Avoid wasting big 95-HP Army Medkits on minor scratches when AI-2 or Tushonka fits better!
    if (missingHp >= 65) {
      return [...healers].sort((a, b) => (ITEMS[b.itemId]?.med?.healHp ?? 0) - (ITEMS[a.itemId]?.med?.healHp ?? 0))[0];
    }
    const moderate = healers.find((i) => i.itemId === 'ai2_medkit');
    if (moderate && missingHp >= 18) return moderate;
    const light = healers.find((i) => i.itemId === 'tushonka');
    if (light && missingHp < 28) return light;
    return [...healers].sort((a, b) => (ITEMS[a.itemId]?.med?.healHp ?? 0) - (ITEMS[b.itemId]?.med?.healHp ?? 0))[0];
  }

  private pickBestAntiradItem(allCarry: ItemStack[]): ItemStack | undefined {
    const radMeds = allCarry.filter((i) => (ITEMS[i.itemId]?.med?.clearsRad ?? 0) >= 25);
    if (radMeds.length === 0) return undefined;
    if (this.radiation >= 65) {
      return radMeds.find((i) => i.itemId === 'antirad_pills') ?? radMeds[0];
    }
    return radMeds.find((i) => i.itemId === 'antirad_vodka') ?? radMeds[0];
  }

  private pickBestBandageItem(allCarry: ItemStack[], preferComboHeal: boolean): ItemStack | undefined {
    const bleedMeds = allCarry.filter((i) => ITEMS[i.itemId]?.med?.curesBleed);
    if (bleedMeds.length === 0) return undefined;
    if (preferComboHeal) {
      // When both bleeding AND low HP, Army Medkit cures both at once!
      const combo = bleedMeds.find((i) => (ITEMS[i.itemId]?.med?.healHp ?? 0) >= 50);
      if (combo) return combo;
    }
    // Otherwise prefer fast cheap Bandage instead of burning Army Medkit!
    return bleedMeds.find((i) => i.itemId === 'bandage') ?? bleedMeds[0];
  }

  private getActiveArmorResists(): {
    dur: number;
    dmg: number;
    rad: number;
    bleed: number;
    poison: number;
  } {
    const st = this.save.loadout.armor;
    const def = st ? ITEMS[st.itemId]?.armor : undefined;
    const dur = st?.durability ?? 0;
    if (!st || !def || dur <= 0) {
      return { dur: 0, dmg: 0, rad: 0, bleed: 0, poison: 0 };
    }
    return {
      dur,
      dmg: def.damageReduction,
      rad: def.radProtection,
      bleed: def.bleedProtection,
      poison: def.poisonProtection
    };
  }

  private attemptHarvestArtifactPod(pod: LootContainer): boolean {
    const kind = pod.anomalyKind ?? 'electro';
    const res = this.getActiveArmorResists();
    const boltWeakened = Boolean(
      this.map?.anomalies.some(
        (a) => Math.hypot(a.x - pod.x, a.y - pod.y) < 230 && a.disabledTimer > 0
      )
    );
    const needStamina = boltWeakened ? 25 : 35;

    if (this.stamina < needStamina) {
      this.sound.playError();
      this.pushToast(
        `⚡ 体力不足（当前 ${Math.round(this.stamina)}/${needStamina}）！需留足体力才能顶住异象力场强行采摘神器！`
      );
      return false;
    }

    if (res.dur < 12 && !boltWeakened) {
      this.sound.playError();
      this.pushToast(
        '🛡️ 护甲耐久不足（需有效护甲耐久 ≥12）！徒手摸取神器会被异象重创，请穿戴防护服或先按 [B] 扔螺母削弱力场！'
      );
      return false;
    }

    // Consume stamina to brace against the anomaly pull!
    this.stamina = Math.max(0, this.stamina - needStamina);

    // Compute resistance specific to this anomaly type (抗辐射 / 抗中毒 / 抗流血)
    const perkAttune = this.perkCount('perk_anomaly_attune');
    const specificResist =
      kind === 'electro'
        ? res.rad * 0.65 + res.dmg * 0.35
        : kind === 'acid'
          ? res.poison * 0.72 + res.rad * 0.28
          : res.bleed * 0.68 + res.dmg * 0.32;
    const totalResist = Math.min(0.88, specificResist + perkAttune * 0.22);

    const baseBacklash = boltWeakened ? 18 : 42;
    const mitigatedDmg = Math.max(4, Math.round(baseBacklash * (1 - totalResist)));

    // Apply residual armor wear & hazard feedback
    if (this.save.loadout.armor && (this.save.loadout.armor.durability ?? 0) > 0) {
      const wear = Math.max(3, Math.round((boltWeakened ? 6 : 14) * (1 - totalResist * 0.65)));
      this.save.loadout.armor.durability = Math.max(0, (this.save.loadout.armor.durability ?? 0) - wear);
    }

    const fxColor = kind === 'electro' ? '#63f5ff' : kind === 'acid' ? '#b8ff47' : '#e09eff';
    this.spawnBurst(pod.x, pod.y, fxColor, 16);
    this.sound.playAnomalyZap();

    if (kind === 'electro') {
      const radAdd = Math.round((boltWeakened ? 8 : 22) * (1 - res.rad) * Math.pow(0.55, perkAttune));
      if (radAdd > 0) this.radiation = Math.min(100, this.radiation + radAdd);
    } else if (kind === 'acid') {
      const radAdd = Math.round((boltWeakened ? 5 : 14) * (1 - res.rad) * Math.pow(0.55, perkAttune));
      if (radAdd > 0) this.radiation = Math.min(100, this.radiation + radAdd);
      if (Math.random() >= res.poison + (boltWeakened ? 0.3 : 0)) {
        this.poisonTimer = Math.max(this.poisonTimer, 8.5);
        this.pushToast('☠️ 强酸雾气渗入护甲导致【中毒】！按 [3] 或 [6] 解毒！');
      }
    } else if (kind === 'vortex') {
      if (Math.random() >= res.bleed + (boltWeakened ? 0.3 : 0)) {
        this.bleeding = true;
        this.pushToast('🩸 引力碎石撕裂护甲导致【流血】！按 [3] 或 [4] 止血！');
      }
    }

    const resistPct = Math.round(totalResist * 100);
    this.applyPlayerDamage(
      mitigatedDmg,
      false,
      `强采【${pod.nameCn}】时被异象力场反噬（需更高抗辐射/防毒/防裂护甲或先扔螺母削弱！）`,
      `☢️异象反噬(抗性减免${resistPct}%)`,
      pod.x,
      pod.y
    );

    if (this.hp <= 0) return false;
    this.pushToast(
      `✨ 消耗 ${needStamina} 体力扛住异象反噬（护甲抵消 ${resistPct}%），成功打开神器结晶核！`
    );
    return true;
  }

  private resolveSmartMedChoice(): {
    stack: ItemStack | null;
    intent: 'bleed' | 'poison' | 'rad' | 'heal' | 'idle';
    shortLabel: string;
    touchLabel: string;
  } {
    const allCarry = this.getAllCarryMeds();
    const missingHp = Math.max(0, this.maxHp - this.hp);
    const hpRatio = this.hp / Math.max(1, this.maxHp);

    const shortName = (st: ItemStack): string => {
      if (st.itemId === 'bandage') return '绷带';
      if (st.itemId === 'ai2_medkit') return 'AI-2';
      if (st.itemId === 'army_medkit') return '军用急救';
      if (st.itemId === 'antirad_vodka') return '伏特加';
      if (st.itemId === 'antirad_pills') return '抗辐针';
      if (st.itemId === 'tushonka') return '罐头';
      return ITEMS[st.itemId]?.cnName.slice(0, 4) ?? '药剂';
    };

    // 1. Bleeding (if also low HP <55%, prefer Army Medkit combo; else fast Bandage)
    if (this.bleeding) {
      const b = this.pickBestBandageItem(allCarry, hpRatio < 0.55);
      if (b) {
        return {
          stack: b,
          intent: 'bleed',
          shortLabel: `🩸 止血·${shortName(b)}`,
          touchLabel: `止血(${shortName(b)})`
        };
      }
    }

    // 1.5 Active Chemical Poisoning!
    if (this.poisonTimer > 0) {
      const pMed =
        allCarry.find((i) => ITEMS[i.itemId]?.med?.curesPoison && i.itemId === 'antirad_vodka') ??
        allCarry.find((i) => ITEMS[i.itemId]?.med?.curesPoison);
      if (pMed) {
        return {
          stack: pMed,
          intent: 'poison',
          shortLabel: `☠️ 解毒·${shortName(pMed)}`,
          touchLabel: `解毒(${shortName(pMed)})`
        };
      }
    }

    // 2. Critical Low HP (< 60%)
    if (hpRatio < 0.6) {
      const h = this.pickBestHealItem(allCarry, missingHp);
      if (h) {
        return {
          stack: h,
          intent: 'heal',
          shortLabel: `➕ 急救·${shortName(h)}`,
          touchLabel: `回血(${shortName(h)})`
        };
      }
    }

    // 3. Active Radiation Sickness (>= 55, draining HP!)
    if (this.radiation >= 55) {
      const r = this.pickBestAntiradItem(allCarry);
      if (r) {
        return {
          stack: r,
          intent: 'rad',
          shortLabel: `☢️ 消辐·${shortName(r)}`,
          touchLabel: `消辐(${shortName(r)})`
        };
      }
    }

    // 4. Normal Missing HP
    if (missingHp >= 4) {
      const h = this.pickBestHealItem(allCarry, missingHp);
      if (h) {
        return {
          stack: h,
          intent: 'heal',
          shortLabel: `➕ 回血·${shortName(h)}`,
          touchLabel: `回血(${shortName(h)})`
        };
      }
    }

    // 5. Mild/Moderate Radiation (>= 15)
    if (this.radiation >= 15) {
      const r = this.pickBestAntiradItem(allCarry);
      if (r) {
        return {
          stack: r,
          intent: 'rad',
          shortLabel: `☢️ 消辐·${shortName(r)}`,
          touchLabel: `消辐(${shortName(r)})`
        };
      }
    }

    return {
      stack: null,
      intent: 'idle',
      shortLabel: '🩹 智能急救',
      touchLabel: '智能药'
    };
  }

  private triggerSmartHeal(): void {
    if (this.medTimer > 0) return;
    const choice = this.resolveSmartMedChoice();
    if (!choice.stack) {
      if (this.hp >= this.maxHp - 3 && !this.bleeding && this.poisonTimer <= 0 && this.radiation < 15) {
        this.pushToast('✓ 当前生命、止血、中毒与辐射状态均良好，无需用药');
      } else {
        this.sound.playError();
        this.pushToast('⚠️ 缺少应对当前状态的绷带、急救包或抗辐解毒药剂！');
      }
      return;
    }
    this.beginMedUse(choice.stack);
  }

  private triggerDedicatedBandage(): void {
    if (this.medTimer > 0) return;
    if (!this.bleeding) {
      this.pushToast('✓ 当前未流血，无需使用止血绷带');
      return;
    }
    const best = this.pickBestBandageItem(this.getAllCarryMeds(), this.hp / Math.max(1, this.maxHp) < 0.45);
    if (!best) {
      this.sound.playError();
      this.pushToast('⚠️ 没有可用的止血绷带或军用急救箱！');
      return;
    }
    this.beginMedUse(best);
  }

  private triggerDedicatedHealHp(): void {
    if (this.medTimer > 0) return;
    const missingHp = Math.max(0, this.maxHp - this.hp);
    if (missingHp < 2) {
      this.pushToast('✓ 当前生命值已满，无需治疗');
      return;
    }
    const best = this.pickBestHealItem(this.getAllCarryMeds(), missingHp);
    if (!best) {
      this.sound.playError();
      this.pushToast('⚠️ 没有可用的急救包或恢复类药品！');
      return;
    }
    this.beginMedUse(best);
  }

  private triggerSmartAntirad(): void {
    if (this.medTimer > 0) return;
    if (this.radiation < 5 && this.poisonTimer <= 0) {
      this.pushToast('✓ 当前无辐射或化学中毒，无需使用抗辐解毒药');
      return;
    }
    const allCarry = this.getAllCarryMeds();
    const best =
      this.poisonTimer > 0
        ? allCarry.find((i) => ITEMS[i.itemId]?.med?.curesPoison) ?? this.pickBestAntiradItem(allCarry)
        : this.pickBestAntiradItem(allCarry);
    if (!best) {
      this.sound.playError();
      this.pushToast('⚠️ 没有伏特加、抗辐针或军用急救箱！');
      return;
    }
    this.beginMedUse(best);
  }

  private beginMedUse(stack: ItemStack): void {
    const def = ITEMS[stack.itemId];
    if (!def?.med) return;
    this.medTargetUid = stack.uid;
    this.medDuration = def.med.useTimeSec;
    this.medTimer = def.med.useTimeSec;
    this.medLabel = `使用 ${def.cnName}...`;
    this.reloadTimer = 0;
    this.sound.playUiClick();
  }

  private completeMedUse(): void {
    if (!this.medTargetUid) return;
    for (const list of [this.save.pocketSlots, this.save.backpackItems, this.save.safeBoxItems]) {
      const idx = list.findIndex((i) => i.uid === this.medTargetUid);
      if (idx !== -1) {
        const st = list[idx];
        const def = ITEMS[st.itemId];
        if (def?.med) {
          this.hp = Math.min(this.maxHp, this.hp + def.med.healHp);
          if (def.med.curesBleed) this.bleeding = false;
          if (def.med.curesPoison) this.poisonTimer = 0;
          if (def.med.clearsRad > 0) this.radiation = Math.max(0, this.radiation - def.med.clearsRad);
          if (def.med.restoresEnergy > 0) this.stamina = Math.min(100, this.stamina + def.med.restoresEnergy);
          this.sound.playHeal();
          this.pushToast(`💊 已使用 ${def.cnName}`);
        }
        st.count -= 1;
        if (st.count <= 0) list.splice(idx, 1);
        break;
      }
    }
    this.medTargetUid = null;
  }

  public throwStalkerBolt(): void {
    if (this.boltCooldown > 0) return;
    this.boltCooldown = 0.65;
    this.sound.playUiClick();
    this.thrown.push({
      kind: 'bolt',
      x: this.px + Math.cos(this.aimAngle) * 14,
      y: this.py + Math.sin(this.aimAngle) * 14,
      vx: Math.cos(this.aimAngle) * 320,
      vy: Math.sin(this.aimAngle) * 320,
      timer: 0.55,
      maxTime: 0.55
    });
  }

  public throwFragGrenade(): void {
    for (const list of [this.save.pocketSlots, this.save.backpackItems]) {
      const idx = list.findIndex((i) => i.itemId === 'frag_grenade');
      if (idx !== -1) {
        list[idx].count -= 1;
        if (list[idx].count <= 0) list.splice(idx, 1);
        this.sound.playUiClick();
        this.pushToast('💣 投掷 F-1 破片手雷！');
        this.thrown.push({
          kind: 'grenade',
          x: this.px + Math.cos(this.aimAngle) * 16,
          y: this.py + Math.sin(this.aimAngle) * 16,
          vx: Math.cos(this.aimAngle) * 280,
          vy: Math.sin(this.aimAngle) * 280,
          timer: 1.15,
          maxTime: 1.15
        });
        return;
      }
    }
    this.sound.playError();
    this.pushToast('⚠️ 没有携带 F-1 破片手雷！');
  }

  private moveEntityWithSlide(
    cx: number,
    cy: number,
    dx: number,
    dy: number,
    radius: number,
    isPlayer: boolean
  ): { x: number; y: number } {
    const r = isPlayer ? Math.min(radius, 11) : radius;
    let nx = cx;
    let ny = cy;

    // 1. Auto-open any closed door the player is bumping into FIRST (before testing wall collisions!)
    if (isPlayer) {
      this.autoOpenBumpedDoors(cx + dx, cy + dy, r + 2);
    }

    // 2. Smoothly push out if entity is somehow already clipping a solid corner
    const unstuck = this.resolveSolidOverlap(nx, ny, r);
    nx = unstuck.x;
    ny = unstuck.y;

    // 3. Move along X with smooth doorway corner-slide assist
    if (dx !== 0) {
      if (!this.collidesWorld(nx + dx, ny, r)) {
        nx += dx;
      } else if (isPlayer && Math.abs(dy) < 0.01) {
        // Gentle vertical corner funneling into horizontal doorways
        const nudge = Math.min(Math.abs(dx) * 0.85, 2.8);
        const upClear = !this.collidesWorld(nx + dx, ny - 14, r);
        const downClear = !this.collidesWorld(nx + dx, ny + 14, r);
        if (upClear && !downClear && !this.collidesWorld(nx, ny - nudge, r)) {
          ny -= nudge;
        } else if (downClear && !upClear && !this.collidesWorld(nx, ny + nudge, r)) {
          ny += nudge;
        }
      }
    }

    // 4. Move along Y with smooth doorway corner-slide assist
    if (dy !== 0) {
      if (!this.collidesWorld(nx, ny + dy, r)) {
        ny += dy;
      } else if (isPlayer && Math.abs(dx) < 0.01) {
        // Gentle horizontal corner funneling into vertical doorways
        const nudge = Math.min(Math.abs(dy) * 0.85, 2.8);
        const leftClear = !this.collidesWorld(nx - 14, ny + dy, r);
        const rightClear = !this.collidesWorld(nx + 14, ny + dy, r);
        if (leftClear && !rightClear && !this.collidesWorld(nx - nudge, ny, r)) {
          nx -= nudge;
        } else if (rightClear && !leftClear && !this.collidesWorld(nx + nudge, ny, r)) {
          nx += nudge;
        }
      }
    }

    // 5. Final safety penetration push-out so entity never remains stuck in any tile edge
    const finalPos = this.resolveSolidOverlap(nx, ny, r);
    nx = finalPos.x;
    ny = finalPos.y;

    if (isPlayer) {
      this.px = nx;
      this.py = ny;
    }
    return { x: nx, y: ny };
  }

  private autoOpenBumpedDoors(wx: number, wy: number, r: number): void {
    if (!this.map) return;
    const minTx = Math.floor((wx - r) / TILE_SIZE);
    const maxTx = Math.floor((wx + r) / TILE_SIZE);
    const minTy = Math.floor((wy - r) / TILE_SIZE);
    const maxTy = Math.floor((wy + r) / TILE_SIZE);
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (this.map.tiles[ty]?.[tx] === 'door_closed') {
          const closestX = Math.max(tx * TILE_SIZE, Math.min(wx, (tx + 1) * TILE_SIZE));
          const closestY = Math.max(ty * TILE_SIZE, Math.min(wy, (ty + 1) * TILE_SIZE));
          const ddx = wx - closestX;
          const ddy = wy - closestY;
          if (ddx * ddx + ddy * ddy < r * r) {
            this.toggleDoorTile(tx, ty);
          }
        }
      }
    }
  }

  private resolveSolidOverlap(wx: number, wy: number, r: number): { x: number; y: number } {
    if (!this.map) return { x: wx, y: wy };
    let x = wx;
    let y = wy;
    for (let iter = 0; iter < 3; iter++) {
      let pushed = false;
      const minTx = Math.floor((x - r) / TILE_SIZE);
      const maxTx = Math.floor((x + r) / TILE_SIZE);
      const minTy = Math.floor((y - r) / TILE_SIZE);
      const maxTy = Math.floor((y + r) / TILE_SIZE);
      for (let ty = minTy; ty <= maxTy; ty++) {
        for (let tx = minTx; tx <= maxTx; tx++) {
          const t = this.map.tiles[ty]?.[tx];
          if (t && isTileWalkable(t)) continue;
          const left = tx * TILE_SIZE;
          const right = left + TILE_SIZE;
          const top = ty * TILE_SIZE;
          const bottom = top + TILE_SIZE;
          const closestX = Math.max(left, Math.min(x, right));
          const closestY = Math.max(top, Math.min(y, bottom));
          const ddx = x - closestX;
          const ddy = y - closestY;
          const distSq = ddx * ddx + ddy * ddy;
          if (distSq < r * r - 0.01) {
            if (distSq > 0.0001) {
              const dist = Math.sqrt(distSq);
              const push = r - dist + 0.05;
              x += (ddx / dist) * push;
              y += (ddy / dist) * push;
            } else {
              // Center somehow inside tile: push out along nearest tile face
              const toL = Math.abs(x - left);
              const toR = Math.abs(right - x);
              const toT = Math.abs(y - top);
              const toB = Math.abs(bottom - y);
              const m = Math.min(toL, toR, toT, toB);
              if (m === toL) x = left - r - 0.05;
              else if (m === toR) x = right + r + 0.05;
              else if (m === toT) y = top - r - 0.05;
              else y = bottom + r + 0.05;
            }
            pushed = true;
          }
        }
      }
      if (!pushed) break;
    }
    return { x, y };
  }

  private collidesWorld(wx: number, wy: number, r: number): boolean {
    if (!this.map) return true;
    const minTx = Math.floor((wx - r) / TILE_SIZE);
    const maxTx = Math.floor((wx + r) / TILE_SIZE);
    const minTy = Math.floor((wy - r) / TILE_SIZE);
    const maxTy = Math.floor((wy + r) / TILE_SIZE);

    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (tx < 0 || ty < 0 || tx >= this.map.width || ty >= this.map.height) return true;
        const t = this.map.tiles[ty][tx];
        if (!isTileWalkable(t)) {
          // True Circle-vs-Tile-AABB collision (never snags on corners or freezes lateral movement!)
          const closestX = Math.max(tx * TILE_SIZE, Math.min(wx, (tx + 1) * TILE_SIZE));
          const closestY = Math.max(ty * TILE_SIZE, Math.min(wy, (ty + 1) * TILE_SIZE));
          const ddx = wx - closestX;
          const ddy = wy - closestY;
          if (ddx * ddx + ddy * ddy < r * r - 0.01) {
            return true;
          }
        }
      }
    }
    return false;
  }

  private toggleDoorTile(tx: number, ty: number): void {
    if (!this.map) return;
    const cur = this.map.tiles[ty]?.[tx];
    if (cur === 'door_closed') {
      this.map.tiles[ty][tx] = 'door_open';
      this.sound.playDoor();
    } else if (cur === 'door_open') {
      this.map.tiles[ty][tx] = 'door_closed';
      this.sound.playDoor();
    }
  }

  private findNearestInteractTarget():
    | { type: 'container'; container: LootContainer; label: string }
    | { type: 'door'; tx: number; ty: number; label: string }
    | null {
    if (!this.map) return null;

    let bestCont: LootContainer | null = null;
    let bestD = 58;
    for (const c of this.map.containers) {
      if (c.items.length === 0 && c.openedOnce) continue;
      const d = Math.hypot(c.x - this.px, c.y - this.py);
      if (d < bestD && this.hasLineOfSight(this.px, this.py, c.x, c.y)) {
        bestD = d;
        bestCont = c;
      }
    }
    if (bestCont) {
      const unsearched = bestCont.items.filter((i) => !i.inspected).length;
      if (bestCont.kind === 'artifact_pod' && !bestCont.openedOnce && bestCont.items.length > 0) {
        const ak = bestCont.anomalyKind ?? 'electro';
        const needTag = ak === 'acid' ? '抗毒/防辐' : ak === 'vortex' ? '抗流血/防裂' : '抗辐射/护甲';
        return {
          type: 'container',
          container: bestCont,
          label: `强采 ${bestCont.nameCn} (耗35体力 · 需${needTag}护甲)`
        };
      }
      const suffix =
        bestCont.items.length === 0
          ? '(空)'
          : unsearched > 0
            ? `(🔍 ${bestCont.items.length}件待搜)`
            : `(${bestCont.items.length}件)`;
      return {
        type: 'container',
        container: bestCont,
        label: `搜刮 ${bestCont.nameCn} ${suffix}`
      };
    }

    const ptx = Math.floor(this.px / TILE_SIZE);
    const pty = Math.floor(this.py / TILE_SIZE);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const tx = ptx + dx;
        const ty = pty + dy;
        const t = this.map.tiles[ty]?.[tx];
        if (t === 'door_closed' || t === 'door_open') {
          const cx = (tx + 0.5) * TILE_SIZE;
          const cy = (ty + 0.5) * TILE_SIZE;
          if (Math.hypot(cx - this.px, cy - this.py) < 56) {
            return {
              type: 'door',
              tx,
              ty,
              label: t === 'door_closed' ? '推开房门' : '关闭房门'
            };
          }
        }
      }
    }
    return null;
  }

  private hasLineOfSight(x0: number, y0: number, x1: number, y1: number): boolean {
    if (!this.map) return false;
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.ceil(dist / 14);
    if (steps <= 1) return true;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const tx = Math.floor((x0 + (x1 - x0) * t) / TILE_SIZE);
      const ty = Math.floor((y0 + (y1 - y0) * t) / TILE_SIZE);
      const tile = this.map.tiles[ty]?.[tx];
      if (!tile || doesTileBlockVision(tile)) return false;
    }
    return true;
  }

  private castVisionRay(angle: number, maxDist: number): { x: number; y: number } {
    if (!this.map) return { x: this.px, y: this.py };
    const step = 10;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    for (let d = step; d <= maxDist; d += step) {
      const rx = this.px + dx * d;
      const ry = this.py + dy * d;
      const tx = Math.floor(rx / TILE_SIZE);
      const ty = Math.floor(ry / TILE_SIZE);
      if (tx < 0 || ty < 0 || tx >= this.map.width || ty >= this.map.height) {
        return { x: rx, y: ry };
      }
      this.exploredTiles[ty * this.map.width + tx] = 1;
      if (doesTileBlockVision(this.map.tiles[ty][tx])) {
        return { x: rx, y: ry };
      }
    }
    return { x: this.px + dx * maxDist, y: this.py + dy * maxDist };
  }

  private updateVisionAndRoofs(dt: number): void {
    if (!this.map) return;
    const ptx = Math.floor(this.px / TILE_SIZE);
    const pty = Math.floor(this.py / TILE_SIZE);
    const playerRoom = this.map.roomIds[pty]?.[ptx] ?? -1;

    // Mark close 360° circle explored
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const tx = ptx + dx;
        const ty = pty + dy;
        if (tx >= 0 && ty >= 0 && tx < this.map.width && ty < this.map.height) {
          if (this.hasLineOfSight(this.px, this.py, (tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE)) {
            this.exploredTiles[ty * this.map.width + tx] = 1;
          }
        }
      }
    }

    for (let i = 0; i < this.map.rooms.length; i++) {
      const r = this.map.rooms[i];
      // Fade roof away when player is inside, peeking near an open doorway, OR an indoor enemy is actively shooting out!
      let peekOpenDoor = false;
      if (
        playerRoom !== i &&
        Math.abs(this.px - (r.x + r.w * 0.5) * TILE_SIZE) < (r.w * 0.5 + 2.4) * TILE_SIZE &&
        Math.abs(this.py - (r.y + r.h * 0.5) * TILE_SIZE) < (r.h * 0.5 + 2.4) * TILE_SIZE
      ) {
        for (let ty = r.y; ty < r.y + r.h && !peekOpenDoor; ty++) {
          for (let tx = r.x; tx < r.x + r.w; tx++) {
            if (this.map.tiles[ty]?.[tx] === 'door_open') {
              const dcx = (tx + 0.5) * TILE_SIZE;
              const dcy = (ty + 0.5) * TILE_SIZE;
              if (Math.hypot(dcx - this.px, dcy - this.py) < 96) {
                peekOpenDoor = true;
                break;
              }
            }
          }
        }
      }

      const shooterInside =
        playerRoom !== i &&
        this.enemies.some((e) => {
          if (e.firingRevealTimer <= 0) return false;
          const etx = Math.floor(e.x / TILE_SIZE);
          const ety = Math.floor(e.y / TILE_SIZE);
          return this.map?.roomIds[ety]?.[etx] === i && this.hasLineOfSight(e.x, e.y, this.px, this.py);
        });

      const targetAlpha = playerRoom === i ? 0.0 : peekOpenDoor || shooterInside ? 0.12 : 1.0;
      this.roomRoofAlpha[i] += (targetAlpha - this.roomRoofAlpha[i]) * Math.min(1, dt * 11);
    }
  }

  private spawnFloatingPopup(x: number, y: number, text: string, color: string): void {
    this.popups.push({
      x: x + (Math.random() - 0.5) * 10,
      y,
      vy: -24,
      text,
      color,
      life: 1.05,
      maxLife: 1.05
    });
  }

  private isAnomalyPositionAllowed(wx: number, wy: number): boolean {
    if (!this.map) return false;
    const tx = Math.floor(wx / TILE_SIZE);
    const ty = Math.floor(wy / TILE_SIZE);
    if (tx < 4 || ty < 4 || tx >= this.map.width - 4 || ty >= this.map.height - 4) return false;
    // Keep moving anomalies strictly outdoors and away from walls/doorways!
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const ntx = tx + ox;
        const nty = ty + oy;
        if (this.map.roomIds[nty]?.[ntx] !== -1) return false;
        const t = this.map.tiles[nty]?.[ntx];
        if (t !== 'grass' && t !== 'dirt' && t !== 'road') return false;
      }
    }
    if (Math.hypot(wx - this.map.playerStart.x, wy - this.map.playerStart.y) < 260) return false;
    if (this.map.extractions.some((e) => Math.hypot(wx - e.x, wy - e.y) < 195)) return false;
    return true;
  }

  private updateAnomalies(dt: number): void {
    if (!this.map) return;
    this.anomTrailTick -= dt;
    const recordTrail = this.anomTrailTick <= 0;
    if (recordTrail) this.anomTrailTick = 0.14;

    for (const a of this.map.anomalies) {
      a.pulsePhase += dt * 3.2;
      for (let i = a.trail.length - 1; i >= 0; i--) {
        a.trail[i].life -= dt;
        if (a.trail[i].life <= 0) a.trail.splice(i, 1);
      }

      if (a.disabledTimer > 0) {
        a.disabledTimer = Math.max(0, a.disabledTimer - dt);
        continue;
      }

      // Smooth roaming movement for mobile anomalies!
      const curveTurn = Math.sin(a.pulsePhase * 0.35) * 0.45 * dt;
      const curAng = Math.atan2(a.vy, a.vx) + curveTurn;
      a.vx = Math.cos(curAng) * a.speed;
      a.vy = Math.sin(curAng) * a.speed;

      const nx = a.x + a.vx * dt;
      const ny = a.y + a.vy * dt;
      const distFromOrigin = Math.hypot(nx - a.originX, ny - a.originY);
      if (distFromOrigin <= a.roamRadius && this.isAnomalyPositionAllowed(nx, ny)) {
        if (recordTrail) {
          a.trail.push({ x: a.x, y: a.y, life: 0.95 });
          if (a.trail.length > 8) a.trail.shift();
        }
        a.x = nx;
        a.y = ny;
      } else {
        // Smoothly steer back toward roam origin with slight angle deflection
        const backAng = Math.atan2(a.originY - a.y, a.originX - a.x) + (Math.random() - 0.5) * 1.1;
        a.vx = Math.cos(backAng) * a.speed;
        a.vy = Math.sin(backAng) * a.speed;
      }

      // Trigger on player ONLY strictly inside the visible hazard ring!
      if (Math.hypot(a.x - this.px, a.y - this.py) < a.radius - 6) {
        a.disabledTimer = 2.6;
        this.sound.playAnomalyZap();
        this.camShake = 9;
        const fxColor = a.kind === 'electro' ? '#63f5ff' : a.kind === 'acid' ? '#b8ff47' : '#e09eff';
        const label = a.kind === 'electro' ? '⚡移动电弧异象' : a.kind === 'acid' ? '☣️移动强酸异象' : '🌀移动引力异象';
        this.spawnBurst(a.x, a.y, fxColor, 18);

        const res = this.getActiveArmorResists();
        const perkAttune = this.perkCount('perk_anomaly_attune');
        const resist =
          a.kind === 'electro'
            ? res.rad * 0.6 + res.dmg * 0.4
            : a.kind === 'acid'
              ? res.poison * 0.72 + res.rad * 0.28
              : res.bleed * 0.65 + res.dmg * 0.35;
        const baseDmg = a.kind === 'vortex' ? 34 : a.kind === 'electro' ? 32 : 30;
        const anomDmg = Math.max(
          5,
          Math.round(baseDmg * (1 - Math.min(0.84, resist)) * (perkAttune > 0 ? 0.75 : 1))
        );

        if (a.kind === 'electro') {
          this.radiation = Math.min(100, this.radiation + Math.round(16 * (1 - res.rad) * Math.pow(0.75, perkAttune)));
        } else if (a.kind === 'acid') {
          this.radiation = Math.min(100, this.radiation + Math.round(10 * (1 - res.rad) * Math.pow(0.75, perkAttune)));
          if (Math.random() >= res.poison) {
            this.poisonTimer = Math.max(this.poisonTimer, 9.0);
            this.pushToast('☠️ 触碰强酸异象导致【化学中毒】！按 [3] 或 [6] 解毒！');
          }
        }

        this.pushToast(`⚠️ 触碰【${label}】！穿高抗性护甲可大幅减伤，或按 [B] 扔螺母定住 7 秒！`);
        this.applyPlayerDamage(
          anomDmg,
          a.kind === 'vortex',
          `误触【${label}】（穿抗辐/防毒/防裂护甲或按 [B/螺母] 排雷！）`,
          label,
          a.x,
          a.y
        );
      }

      // Only zap enemies when the player actively lures an alerted enemy into the anomaly in view (never off-screen!)
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        if (e.kind === 'boss_butcher' || e.kind === 'boss_warlord') continue;
        if (
          e.alertTimer > 0 &&
          Math.hypot(e.x - this.px, e.y - this.py) < 330 &&
          Math.hypot(a.x - e.x, a.y - e.y) < a.radius - 7
        ) {
          a.disabledTimer = 3.0;
          this.sound.playAnomalyZap();
          this.spawnBurst(e.x, e.y, '#63f5ff', 14);
          this.spawnFloatingPopup(e.x, e.y - 16, '-55 ⚡异象轰击', '#63f5ff');
          this.damageEnemy(e, 55, false);
          break;
        }
      }
    }
  }

  private updateThrownObjects(dt: number): void {
    if (!this.map) return;
    for (let i = this.thrown.length - 1; i >= 0; i--) {
      const obj = this.thrown[i];
      obj.timer -= dt;
      const nx = obj.x + obj.vx * dt;
      const ny = obj.y + obj.vy * dt;
      const tx = Math.floor(nx / TILE_SIZE);
      const ty = Math.floor(ny / TILE_SIZE);
      const hitWall = !this.map.tiles[ty]?.[tx] || doesTileBlockBullets(this.map.tiles[ty][tx]);
      if (hitWall) {
        obj.vx *= -0.35;
        obj.vy *= -0.35;
      } else {
        obj.x = nx;
        obj.y = ny;
      }
      obj.vx *= Math.pow(0.25, dt);
      obj.vy *= Math.pow(0.25, dt);

      if (obj.kind === 'bolt') {
        // Check if bolt entered an anomaly -> freezes & disables the moving anomaly for 7.0s!
        for (const a of this.map.anomalies) {
          if (a.disabledTimer <= 0 && Math.hypot(obj.x - a.x, obj.y - a.y) < a.radius + 12) {
            a.disabledTimer = 7.0;
            this.sound.playAnomalyZap();
            this.spawnBurst(a.x, a.y, '#63f5ff', 16);
            this.spawnFloatingPopup(a.x, a.y - 16, '🔩 已冻结 7.0s', '#7df7ff');
            this.pushToast('🔩 螺母引爆并定住移动异象！7秒安全窗口可通行或摸取神器！');
            obj.timer = 0;
            break;
          }
        }
        if (obj.timer <= 0) {
          this.sound.playBoltClink();
          this.spawnBurst(obj.x, obj.y, '#cfd8dc', 4);
          this.alertEnemiesBySound(obj.x, obj.y, 170);
          this.thrown.splice(i, 1);
        }
      } else if (obj.kind === 'grenade' && obj.timer <= 0) {
        // F-1 Frag Grenade detonation!
        this.sound.playExplosion();
        this.camShake = 14;
        this.spawnBurst(obj.x, obj.y, '#ff8c2e', 32);
        this.spawnBurst(obj.x, obj.y, '#ffe66d', 16);
        this.alertEnemiesBySound(obj.x, obj.y, 520);
        const demoStacks = this.perkCount('perk_demo_expert');
        const blastR = 145 * (1 + demoStacks * 0.15);
        const blastDmg = 210 * (1 + demoStacks * 0.2);
        for (const e of [...this.enemies]) {
          const d = Math.hypot(e.x - obj.x, e.y - obj.y);
          if (d < blastR) {
            this.damageEnemy(e, Math.round(blastDmg * (1 - d / (blastR + 25))), true);
          }
        }
        const pd = Math.hypot(this.px - obj.x, this.py - obj.y);
        if (pd < blastR * 0.75) {
          this.applyPlayerDamage(
            Math.round(55 * (1 - pd / blastR)),
            true,
            '被破片手雷波及炸死',
            '💣手雷波及',
            obj.x,
            obj.y
          );
        }
        this.thrown.splice(i, 1);
      }
    }
  }

  private updateBullets(dt: number): void {
    if (!this.map) return;
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.bullets.splice(i, 1);
        continue;
      }

      const nx = b.x + b.vx * dt;
      const ny = b.y + b.vy * dt;
      const tx = Math.floor(nx / TILE_SIZE);
      const ty = Math.floor(ny / TILE_SIZE);
      const tile = this.map.tiles[ty]?.[tx];
      if (!tile || doesTileBlockBullets(tile)) {
        this.spawnBurst(b.x, b.y, '#c8bfa8', 4);
        this.bullets.splice(i, 1);
        continue;
      }

      b.x = nx;
      b.y = ny;

      if (b.fromPlayer) {
        let hit = false;
        for (const e of [...this.enemies]) {
          const hitR = e.kind === 'boss_butcher' || e.kind === 'boss_warlord' ? 21 : 14;
          if (Math.hypot(e.x - b.x, e.y - b.y) <= hitR) {
            // 1. Realistic Distance Damage Falloff past effective range
            const distTraveled = Math.hypot(b.x - b.startX, b.y - b.startY);
            let distMult = 1.0;
            if (distTraveled > b.effectiveRangePx * 0.78) {
              const overRatio = Math.min(
                1,
                (distTraveled - b.effectiveRangePx * 0.78) / Math.max(1, b.effectiveRangePx * 0.57)
              );
              distMult = 1 - overRatio * (1 - b.falloffMinRatio);
            }

            // 2. Armor Penetration vs Target Armor Class (Lv.1..5)
            const targetArmor =
              e.kind === 'boss_butcher' || e.kind === 'boss_warlord'
                ? 5
                : e.kind === 'armored_zombie'
                  ? 4
                  : e.kind === 'bandit'
                    ? 3
                    : 1;
            let penMult = 1.0;
            if (b.armorPen < targetArmor) {
              penMult = Math.max(0.55, 1 - (targetArmor - b.armorPen) * 0.14);
              this.spawnBurst(b.x, b.y, '#ffd97a', 3); // armor deflection spark!
            } else if (b.armorPen > targetArmor && targetArmor >= 3) {
              penMult = 1.08;
            }

            // 3. Roguelike Crit (Hollow Point), Frost Slow & Explosive Tip AoE!
            const critChance = this.perkCount('perk_hollow_point') * 0.07;
            const isCrit = critChance > 0 && Math.random() < critChance;
            const finalDmg = Math.max(
              2,
              Math.round(b.damage * distMult * penMult * (isCrit ? 1.4 : 1.0))
            );
            if (this.perkCount('perk_frost_ammo') > 0) {
              e.slowTimer = Math.max(e.slowTimer, 1.5);
            }

            const expStacks = this.perkCount('perk_explosive_tip');
            const expChance = expStacks > 0 ? 0.12 : 0;
            if (expChance > 0 && Math.random() < expChance) {
              this.spawnBurst(b.x, b.y, '#ff9c38', 9);
              const splashDmg = Math.max(4, Math.round(finalDmg * 0.28));
              for (const other of [...this.enemies]) {
                if (other.id !== e.id && Math.hypot(other.x - b.x, other.y - b.y) <= 55) {
                  this.damageEnemy(other, splashDmg, true);
                  this.spawnFloatingPopup(other.x, other.y - 14, `-${splashDmg} 💥`, '#ff9c38');
                }
              }
            }

            this.damageEnemy(e, finalDmg, true);
            const popColor = isCrit
              ? '#ffe14d'
              : penMult < 0.95
                ? '#b8c4cc'
                : penMult > 1.02
                  ? '#ffd24c'
                  : '#ffffff';
            const popSuffix = isCrit ? '💥暴击' : penMult < 0.85 ? '🛡️' : '';
            this.spawnFloatingPopup(e.x, e.y - 16, `-${finalDmg}${popSuffix}`, popColor);
            this.spawnBurst(b.x, b.y, this.perkCount('perk_frost_ammo') > 0 ? '#7cf7ff' : '#b81822', 6);
            hit = true;
            break;
          }
        }
        if (hit) {
          this.bullets.splice(i, 1);
          continue;
        }
      } else if (b.fromBandit) {
        // Bandit bullets only damage the Player (no off-screen AI-vs-AI pre-damaging!)
        if (Math.hypot(this.px - b.x, this.py - b.y) <= 13) {
          // Leave a crisp lingering ballistic tracer line from shooter barrel to hit point so player ALWAYS sees where the shot came from!
          this.bulletWakes.push({
            x0: b.startX,
            y0: b.startY,
            x1: b.x,
            y1: b.y,
            color: '#ff6b3d',
            life: 0.52,
            maxLife: 0.52
          });
          this.applyPlayerDamage(
            b.damage,
            Math.random() < 0.25,
            '在交火中被废土武装强盗击毙',
            '🔫强盗射击',
            b.startX,
            b.startY
          );
          this.spawnBurst(b.x, b.y, '#ff4d4d', 8);
          this.bullets.splice(i, 1);
          continue;
        }
      }
    }
  }

  private damageEnemy(e: ActiveEnemy, dmg: number, byPlayer: boolean): void {
    e.hp -= dmg;
    e.hitFlash = 0.14;
    e.alertTimer = 8.0;
    if (byPlayer) {
      e.targetX = this.px;
      e.targetY = this.py;
      this.sound.playHitFlesh();
    }
    if (e.hp <= 0) {
      this.killEnemy(e, byPlayer);
    }
  }

  private killEnemy(e: ActiveEnemy, byPlayer: boolean): void {
    const idx = this.enemies.indexOf(e);
    if (idx === -1) return;
    this.enemies.splice(idx, 1);

    const isBoss = e.kind === 'boss_butcher' || e.kind === 'boss_warlord';
    this.decals.push({
      x: e.x,
      y: e.y,
      r: isBoss ? 20 : 12,
      color: 'rgba(115, 14, 20, 0.72)'
    });
    this.spawnBurst(e.x, e.y, '#9e141c', 12);

    if (byPlayer) {
      this.save.totalKills += 1;
      const vampStacks = this.perkCount('perk_vampire');
      if (vampStacks > 0) {
        const healAmt = vampStacks * 4;
        this.hp = Math.min(this.maxHp, this.hp + healAmt);
        this.spawnFloatingPopup(this.px, this.py - 26, `+${healAmt} 💉回血`, '#6bff95');
      }

      if (e.kind === 'bandit') {
        this.killsBandits += 1;
        this.incrementQuestProgress('kill_bandits', 1);
        this.addPerkCharge(20);
      } else if (isBoss) {
        this.killsBoss += 1;
        if (e.kind === 'boss_warlord') {
          this.killsBandits += 1;
          this.incrementQuestProgress('kill_bandits', 1);
        } else {
          this.killsZombies += 1;
          this.incrementQuestProgress('kill_zombies', 1);
        }
        this.addPerkCharge(75);
        this.pushToast(`🏆 击毙禁区首领【${this.zone?.bossNameCn}】！快搜刮首领遗物箱！`);
      } else {
        this.killsZombies += 1;
        this.incrementQuestProgress('kill_zombies', 1);
        this.addPerkCharge(e.kind === 'armored_zombie' ? 16 : 12);
      }
    }

    // Drop lootable Corpse Backpack for Bandits, Bosses & Armored Zombies
    if (!this.map || !this.zone) return;
    if (isBoss) {
      const bossGunPool = ['groza_14', 'rpk74m', 'svd_dragunov', 'as_val', 'vss_vintorez', 'pkm_machinegun'];
      const pickedBossGun = bossGunPool[Math.floor(Math.random() * bossGunPool.length)];
      const epicPool = ['military_radio', 'intel_usb', 'mod_supp_alpha', 'mod_mag_drum'];
      const bossDrops: ItemStack[] = [
        createItemStack(epicPool[Math.floor(Math.random() * epicPool.length)], 1, false),
        createItemStack('army_medkit', 2, false)
      ];
      const redChance =
        this.zone.id === 'cnpp'
          ? 0.72
          : this.zone.id === 'lab_x4'
            ? 0.56
            : this.zone.id === 'pripyat'
              ? 0.45
              : 0.32;
      if (Math.random() < redChance) {
        const reds = ['gold_watch', 'gpu_card', 'ledx_scanner', 'nuclear_blackbox', 'mod_optic_thermal'];
        bossDrops.unshift(createItemStack(reds[Math.floor(Math.random() * reds.length)], 1, false));
      }
      if (Math.random() < 0.32) {
        bossDrops.push(createLootWeaponWithRandomMods(pickedBossGun, 0.45, false, 58, 82));
      }
      this.map.containers.push({
        id: `boss_loot_${e.id}`,
        kind: this.zone.safeCount > 0 ? 'iron_safe' : 'military_box',
        nameCn: '首领重装战利品箱',
        x: e.x,
        y: e.y,
        items: bossDrops,
        openedOnce: false
      });
    } else if (e.kind === 'bandit') {
      // Pocket Zone authentic scarcity: only ~16% of bandits drop a recoverable worn gun (24-54% condition);
      // otherwise their rifle is ruined in combat and yields ammo / scrap parts / supplies!
      const gunPool =
        this.zone.id === 'cordon'
          ? ['pm_makarov', 'tt33_tokarev', 'toz34', 'pp91_kedr']
          : this.zone.id === 'swamp'
            ? ['tt33_tokarev', 'aps_stechkin', 'toz34', 'mp153', 'pp91_kedr', 'sks_carbine']
            : this.zone.id === 'depot'
              ? ['mp153', 'pp19_bizon', 'sks_carbine', 'aks74u', 'mosin_nagant']
              : ['aks74u', 'ak74m', 'akm_762', 'saiga12k', 'mosin_nagant', 'sr2m_veresk'];
      const items: ItemStack[] = [...rollContainerLoot('corpse_bag', this.zone.lootMultiplier, this.zone.id)];
      if (Math.random() < 0.16) {
        const pickedGun = gunPool[Math.floor(Math.random() * gunPool.length)];
        const modChance = this.zone.id === 'cordon' ? 0.08 : this.zone.id === 'lab_x4' || this.zone.id === 'cnpp' ? 0.3 : 0.18;
        items.unshift(createLootWeaponWithRandomMods(pickedGun, modChance, false, 24, 54));
      } else if (Math.random() < 0.4) {
        items.push(createItemStack('scrap_bolts', 1, false));
      }
      this.map.containers.push({
        id: `bandit_bag_${e.id}`,
        kind: 'corpse_bag',
        nameCn: '武装强盗战术背包',
        x: e.x,
        y: e.y,
        items,
        openedOnce: false
      });
    } else if ((e.kind === 'armored_zombie' && Math.random() < 0.55) || Math.random() < 0.18) {
      this.map.containers.push({
        id: `zom_bag_${e.id}`,
        kind: 'corpse_bag',
        nameCn: '遇难潜行者挎包',
        x: e.x,
        y: e.y,
        items: rollContainerLoot('corpse_bag', this.zone.lootMultiplier * 0.85, this.zone.id),
        openedOnce: false
      });
    }
  }

  private incrementQuestProgress(kind: 'kill_zombies' | 'kill_bandits' | 'extract_zone', add: number): void {
    for (const q of QUESTS) {
      if (this.save.completedQuests.includes(q.id)) continue;
      if (q.kind === kind) {
        const prev = this.save.questProgress[q.id] ?? 0;
        const next = Math.min(q.targetCount, prev + add);
        this.save.questProgress[q.id] = next;
        if (prev < q.targetCount && next >= q.targetCount) {
          this.sound.playQuestComplete();
          this.pushToast(`✅ 悬赏达成：【${q.title}】撤离回地堡即可领取丰厚奖励！`);
        }
      }
    }
  }

  private updateEnemies(dt: number): void {
    for (const e of this.enemies) {
      if (e.hitFlash > 0) e.hitFlash -= dt;
      if (e.muzzleTimer > 0) e.muzzleTimer -= dt;
      if (e.firingRevealTimer > 0) e.firingRevealTimer -= dt;
      if (e.attackCooldown > 0) e.attackCooldown -= dt;
      if (e.alertTimer > 0) e.alertTimer -= dt;
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);

      const distToPlayer = Math.hypot(this.px - e.x, e.y - this.py);
      // 60FPS mega-map optimization: sleep distant unalerted enemies (>1150px away) until player approaches!
      if (distToPlayer > 1150 && e.alertTimer <= 0) continue;

      const eTile = this.map?.tiles[Math.floor(e.y / TILE_SIZE)]?.[Math.floor(e.x / TILE_SIZE)];
      const eTerrainSlow = eTile === 'barbed_wire' ? 0.6 : eTile === 'mud' ? 0.78 : 1.0;
      const slowMult = (e.slowTimer > 0 ? 0.78 : 1.0) * eTerrainSlow;
      const isRangedEnemy = e.kind === 'bandit' || e.kind === 'boss_warlord';
      const angFromPlayer = Math.abs(
        this.normalizeAngle(Math.atan2(e.y - this.py, e.x - this.px) - this.aimAngle)
      );
      // Tall-grass stealth concealment (-42% enemy sight distance while player hasn't fired recently!)
      const playerConcealed =
        this.currentFootTile === 'tall_grass' && this.elapsed - this.lastShotTime > 2.2;
      // Ranged enemies outside player's vision cone have shorter awareness so they don't snipe from deep off-cone fog!
      const baseSightLimit = isRangedEnemy && angFromPlayer >= 1.15 ? 245 : 355;
      const sightLimit = playerConcealed ? baseSightLimit * 0.58 : baseSightLimit;
      const seesPlayer = distToPlayer < sightLimit && this.hasLineOfSight(e.x, e.y, this.px, this.py);

      // Enemies focus strictly on the Player (no off-screen AI-vs-AI skirmishes leaving mysterious half-HP enemies!)
      let targetX = this.px;
      let targetY = this.py;
      const hasActiveTarget = seesPlayer || e.alertTimer > 0;

      if (seesPlayer) {
        e.targetX = this.px;
        e.targetY = this.py;
        e.alertTimer = 4.5;
      } else if (e.alertTimer > 0) {
        targetX = e.targetX;
        targetY = e.targetY;
      } else {
        // Gentle idle patrol wander around spawn anchor (avoiding nearby anomalies)
        if (Math.hypot(e.targetX - e.x, e.targetY - e.y) < 18 || Math.random() < 0.012) {
          const ang = Math.random() * Math.PI * 2;
          const r = 40 + Math.random() * 70;
          e.targetX = e.patrolX + Math.cos(ang) * r;
          e.targetY = e.patrolY + Math.sin(ang) * r;
        }
        targetX = e.targetX;
        targetY = e.targetY;
      }

      // Periodic zombie groans + Directional Sound Radar Blips!
      e.groanTimer -= dt;
      if (e.groanTimer <= 0) {
        e.groanTimer = 3.5 + Math.random() * 5.0;
        if (distToPlayer < 430) {
          if (!isRangedEnemy) {
            this.sound.playZombieGroan(Math.max(0.2, 1 - distToPlayer / 450));
          }
          if (!seesPlayer) {
            this.addSoundBlip(e.x, e.y, isRangedEnemy ? '#ffd24c' : '#ff5c66');
          }
        }
      }

      let dx = targetX - e.x;
      let dy = targetY - e.y;
      // Unalerted patrol enemies steer around anomalies so they stay at 100% full HP until engaging player!
      if (!hasActiveTarget && this.map) {
        for (const a of this.map.anomalies) {
          const ad = Math.hypot(e.x - a.x, e.y - a.y);
          if (ad < a.radius + 36 && ad > 1) {
            dx += ((e.x - a.x) / ad) * 90;
            dy += ((e.y - a.y) / ad) * 90;
          }
        }
      }
      const d = Math.hypot(dx, dy) || 1;
      e.angle = Math.atan2(dy, dx);

      if (isRangedEnemy && seesPlayer) {
        // Bandit & Exo-Warlord Boss ranged gunfight AI with visible red aiming telegraph!
        if (d > (e.kind === 'boss_warlord' ? 195 : 170) && e.aimWindupTimer <= 0 && e.burstLeft <= 0) {
          const spd = e.speed * slowMult * dt;
          const res = this.moveEntityWithSlide(e.x, e.y, (dx / d) * spd, (dy / d) * spd, 11, false);
          e.x = res.x;
          e.y = res.y;
          e.walkPhase += dt * 8 * slowMult;
        }
        const fireEnemyShot = () => {
          e.muzzleTimer = 0.14;
          e.firingRevealTimer = 1.2;
          if (distToPlayer < 600) {
            this.sound.playGunshot(
              e.kind === 'boss_warlord' ? 'heavy' : 'rifle',
              false,
              Math.max(0.24, 1 - distToPlayer / 640)
            );
            this.addSoundBlip(e.x, e.y, '#ff5e36');
          }
          const spread = (Math.random() - 0.5) * (e.kind === 'boss_warlord' ? 0.16 : 0.13);
          const shotAng = e.angle + spread;
          const bx = e.x + Math.cos(shotAng) * (e.kind === 'boss_warlord' ? 24 : 18);
          const by = e.y + Math.sin(shotAng) * (e.kind === 'boss_warlord' ? 24 : 18);
          const bSpd = e.kind === 'boss_warlord' ? 470 : 430;
          this.bullets.push({
            fromPlayer: false,
            fromBandit: true,
            x: bx,
            y: by,
            startX: bx,
            startY: by,
            vx: Math.cos(shotAng) * bSpd,
            vy: Math.sin(shotAng) * bSpd,
            damage: e.damage,
            effectiveRangePx: e.kind === 'boss_warlord' ? 350 : 320,
            falloffMinRatio: 0.75,
            armorPen: e.kind === 'boss_warlord' ? 3 : 2,
            life: 0.82,
            color: e.kind === 'boss_warlord' ? '#ff2a38' : '#ff5238'
          });
          this.bulletWakes.push({
            x0: bx,
            y0: by,
            x1: bx + Math.cos(shotAng) * Math.min(distToPlayer, 120),
            y1: by + Math.sin(shotAng) * Math.min(distToPlayer, 120),
            color: 'rgba(255, 165, 90, 0.55)',
            life: 0.28,
            maxLife: 0.28
          });
        };

        if (e.burstLeft > 0 && e.attackCooldown <= 0) {
          fireEnemyShot();
          e.burstLeft -= 1;
          e.attackCooldown = e.burstLeft > 0 ? 0.14 : 1.05 + Math.random() * 0.4;
        } else if (e.aimWindupTimer > 0) {
          e.aimWindupTimer -= dt;
          e.firingRevealTimer = Math.max(e.firingRevealTimer, 0.55);
          if (e.aimWindupTimer <= 0) {
            fireEnemyShot();
            if (e.kind === 'boss_warlord') {
              e.burstLeft = 2; // 3-round LMG burst!
              e.attackCooldown = 0.14;
            } else {
              e.attackCooldown = 0.85 + Math.random() * 0.45;
            }
          }
        } else if (d < e.attackRange && e.attackCooldown <= 0) {
          e.aimWindupTimer = e.kind === 'boss_warlord' ? 0.48 : 0.42;
          e.firingRevealTimer = 0.9;
          this.addSoundBlip(e.x, e.y, '#ffae38');
        }
      } else {
        e.aimWindupTimer = 0;
        e.burstLeft = 0;
        // Melee chase (Zombies, Mutant Hounds, Boss Butcher) or ranged enemies repositioning toward last heard sound
        const activeSpd = (hasActiveTarget ? e.speed : e.speed * 0.38) * slowMult;
        const stopDist = isRangedEnemy ? 70 : e.attackRange * 0.8;
        if (d > stopDist) {
          const step = activeSpd * dt;
          const prevX = e.x;
          const prevY = e.y;
          const res = this.moveEntityWithSlide(e.x, e.y, (dx / d) * step, (dy / d) * step, 11, false);
          e.x = res.x;
          e.y = res.y;
          // Simple wall/corner slide assist
          if (hasActiveTarget && Math.hypot(e.x - prevX, e.y - prevY) < step * 0.2) {
            const perp = e.id % 2 === 0 ? 1 : -1;
            const alt = this.moveEntityWithSlide(
              prevX,
              prevY,
              (-dy / d) * perp * step,
              (dx / d) * perp * step,
              11,
              false
            );
            e.x = alt.x;
            e.y = alt.y;
            // Enemies banging on a closed door eventually bash it open!
            const ftx = Math.floor((prevX + (dx / d) * 22) / TILE_SIZE);
            const fty = Math.floor((prevY + (dy / d) * 22) / TILE_SIZE);
            if (this.map?.tiles[fty]?.[ftx] === 'door_closed' && Math.random() < 0.04) {
              this.toggleDoorTile(ftx, fty);
            }
          }
          e.walkPhase += dt * (activeSpd * 0.12);
        }

        // Strict Melee strike against Player: ONLY true melee enemies, within real melee reach AND unobstructed line of sight!
        if (
          !isRangedEnemy &&
          distToPlayer <= e.attackRange + 5 &&
          e.attackCooldown <= 0 &&
          this.hasLineOfSight(e.x, e.y, this.px, this.py)
        ) {
          e.attackCooldown = e.kind === 'fast_hound' ? 0.85 : 1.1;
          const causesBleed = e.kind === 'fast_hound' ? Math.random() < 0.45 : Math.random() < 0.22;
          const deathLabel =
            e.kind === 'boss_butcher'
              ? `惨遭【${this.zone?.bossNameCn}】撕碎`
              : e.kind === 'fast_hound'
                ? '被变异盲犬扑倒撕咬致死'
                : '被禁区尸群围攻吞噬';
          const hitSource =
            e.kind === 'boss_butcher'
              ? '🪓首领重击'
              : e.kind === 'fast_hound'
                ? '🐕变异犬撕咬'
                : e.kind === 'armored_zombie'
                  ? '🧟重甲尸攻击'
                  : '🧟丧尸抓伤';
          this.applyPlayerDamage(e.damage, causesBleed, deathLabel, hitSource, e.x, e.y);
        }
      }
    }
  }

  private addSoundBlip(wx: number, wy: number, color: string): void {
    const ang = Math.atan2(wy - this.py, wx - this.px);
    if (this.soundBlips.some((b) => Math.abs(b.angle - ang) < 0.35 && b.life > 0.45)) return;
    this.soundBlips.push({ angle: ang, color, life: 0.85 });
  }

  private applyPlayerDamage(
    rawDmg: number,
    inflictBleed: boolean,
    deathReason: string,
    sourceLabel = '受伤',
    sourceX?: number,
    sourceY?: number
  ): void {
    // Interrupt open loot modal on hit so player can fight back immediately!
    if (this.openContainer) {
      this.openContainer = null;
      this.pushToast('⚠️ 遭受袭击！已自动退出搜刮状态！');
    }

    let reduction = getCombinedArtifactBonuses(this.save).damageReductionBonus;
    const armorStack = this.save.loadout.armor;
    const armorDef = armorStack ? ITEMS[armorStack.itemId]?.armor : undefined;
    if (armorStack && armorDef && (armorStack.durability ?? 0) > 0) {
      reduction += armorDef.damageReduction;
      armorStack.durability = Math.max(0, (armorStack.durability ?? armorDef.maxDurability) - Math.ceil(rawDmg * 0.35));
    }
    reduction = Math.min(0.78, reduction);

    const finalDmg = Math.max(3, Math.round(rawDmg * (1 - reduction)));
    let hpDmg = finalDmg;
    if (this.shieldHp > 0) {
      const absorbed = Math.min(this.shieldHp, hpDmg);
      this.shieldHp -= absorbed;
      this.shieldRegenTimer = 0;
      hpDmg -= absorbed;
      this.spawnFloatingPopup(this.px, this.py - 30, `-${absorbed} 🛡️护盾吸收`, '#5cf2ff');
      if (hpDmg <= 0) {
        this.camShake = Math.max(this.camShake, 4);
        this.sound.playUiClick();
        if (sourceX !== undefined && sourceY !== undefined) {
          this.addSoundBlip(sourceX, sourceY, '#5cf2ff');
        }
        return;
      }
    }

    this.hp -= hpDmg;
    this.hurtFlashTimer = 0.22;
    this.camShake = Math.max(this.camShake, 7);
    this.sound.playPlayerHurt();

    // Always show floating cause & damage number + directional threat indicator so no hit is ever mysterious!
    this.spawnFloatingPopup(this.px, this.py - 22, `-${hpDmg} ${sourceLabel}`, '#ff5c66');
    if (sourceX !== undefined && sourceY !== undefined) {
      this.addSoundBlip(sourceX, sourceY, '#ff2e3d');
    }

    if (inflictBleed && !this.bleeding) {
      const bleedProt = this.getActiveArmorResists().bleed;
      if (Math.random() >= bleedProt) {
        this.bleeding = true;
        this.pushToast('🩸 伤口正在流血！按 [3] 或 [4] 使用绷带快速止血！');
      } else {
        this.spawnFloatingPopup(this.px, this.py - 34, '🛡️ 护甲抵御流血', '#7df7ff');
      }
    }

    if (this.hp <= 0) {
      this.hp = 0;
      this.handlePlayerDeath(deathReason);
    }
  }

  private updateExtraction(dt: number): void {
    if (!this.map || !this.zone) return;
    let inside: ExtractionPoint | null = null;
    for (const ext of this.map.extractions) {
      if (Math.hypot(ext.x - this.px, ext.y - this.py) <= ext.radius) {
        inside = ext;
        break;
      }
    }

    if (!inside) {
      this.activeExtract = null;
      this.extractTimer = 0;
      return;
    }

    if (inside.costRubles > 0 && this.save.rubles < inside.costRubles) {
      if (this.activeExtract !== inside) {
        this.activeExtract = inside;
        this.pushToast(`⚠️ 付费撤离点需要 ₽${inside.costRubles}（当前余额不足，请前往北侧免费撤离点！）`);
      }
      this.extractTimer = 0;
      return;
    }

    if (this.activeExtract !== inside) {
      this.activeExtract = inside;
      this.extractTimer = 0;
      this.extractBeaconTick = 0;
      this.pushToast(`🟢 已进入【${inside.nameCn}】！坚守 ${this.EXTRACT_HOLD_SEC} 秒撤离信号区！`);
      // Extraction flare attracts nearby zombies for a tense finale!
      this.alertEnemiesBySound(inside.x, inside.y, 320);
    }

    this.extractTimer += dt;
    this.extractBeaconTick -= dt;
    if (this.extractBeaconTick <= 0) {
      this.extractBeaconTick = 1.0;
      this.sound.playExtractBeacon();
    }

    if (this.extractTimer >= this.EXTRACT_HOLD_SEC) {
      if (inside.costRubles > 0) {
        this.save.rubles -= inside.costRubles;
      }
      this.handleSuccessfulExtraction(inside);
    }
  }

  private handleSuccessfulExtraction(ext: ExtractionPoint): void {
    if (!this.zone) return;
    const zone = this.zone;
    this.stop();

    this.save.raidsExtracted += 1;
    this.incrementQuestProgress('extract_zone', 1);

    const endValue = this.computeCarriedLootValue();
    let netLootedValue = Math.max(0, endValue - this.startLootValue);
    const bountyStacks = this.perkCount('perk_smuggler_bounty');
    if (bountyStacks > 0 && netLootedValue > 0) {
      const bonusRubles = Math.round(netLootedValue * 0.1 * bountyStacks);
      this.save.rubles += bonusRubles;
      netLootedValue += bonusRubles;
    }
    if (netLootedValue > this.save.bestRaidValue) {
      this.save.bestRaidValue = netLootedValue;
    }

    const xpMult = this.activeEvent?.xpMultBonus ?? 1.0;
    const xpEarned = Math.round(
      (45 +
        this.killsZombies * 9 +
        this.killsBandits * 18 +
        this.killsBoss * 95 +
        Math.min(120, Math.round(netLootedValue / 2500))) *
        xpMult
    );
    addPlayerXp(this.save, xpEarned);
    persistSave(this.save);

    this.sound.playQuestComplete();
    this.onRaidFinish({
      extracted: true,
      extractName: ext.nameCn,
      zone,
      durationSec: this.elapsed,
      killsZombies: this.killsZombies,
      killsBandits: this.killsBandits,
      killsBoss: this.killsBoss,
      lootedValue: netLootedValue,
      safeBoxValue: this.computeSafeBoxValue(),
      xpEarned,
      highlightItems: this.collectAllCarriedHighlights()
    });
  }

  private handlePlayerDeath(reason: string): void {
    if (!this.zone) return;
    const zone = this.zone;
    this.stop();

    const safeValue = this.computeSafeBoxValue();
    const safeHighlights = this.collectSafeBoxHighlights();
    const xpEarned = Math.round(this.killsZombies * 4 + this.killsBandits * 8);
    addPlayerXp(this.save, xpEarned);
    const grantedRelief = applyRaidDeathPenalty(this.save);

    this.onRaidFinish({
      extracted: false,
      extractName: '撤离失败 (KIA)',
      zone,
      durationSec: this.elapsed,
      killsZombies: this.killsZombies,
      killsBandits: this.killsBandits,
      killsBoss: this.killsBoss,
      lootedValue: safeValue,
      safeBoxValue: safeValue,
      xpEarned,
      highlightItems: safeHighlights,
      deathReason: grantedRelief
        ? `${reason}（🔒 安全箱物资已成功带回，酒保为你补充了免费保底手枪套装）`
        : `${reason}（随身装备遗失在禁区，🔒 安全箱内物资已 100% 保留！）`
    });
  }

  private computeCarriedLootValue(): number {
    let v = 0;
    for (const s of this.save.pocketSlots) v += getStackValueRubles(s);
    for (const s of this.save.backpackItems) v += getStackValueRubles(s);
    for (const s of this.save.safeBoxItems) v += getStackValueRubles(s);
    for (const eq of [
      this.save.loadout.primary,
      this.save.loadout.secondary,
      this.save.loadout.armor,
      this.save.loadout.backpack,
      this.save.loadout.artifact1,
      this.save.loadout.artifact2
    ]) {
      v += getStackValueRubles(eq);
    }
    return v;
  }

  private computeSafeBoxValue(): number {
    return this.save.safeBoxItems.reduce((sum, s) => sum + getStackValueRubles(s), 0);
  }

  private collectSafeBoxHighlights(): Array<{ itemId: string; count: number; inSafeBox: boolean }> {
    return this.save.safeBoxItems.map((s) => ({ itemId: s.itemId, count: s.count, inSafeBox: true }));
  }

  private collectAllCarriedHighlights(): Array<{ itemId: string; count: number; inSafeBox: boolean }> {
    const list: Array<{ itemId: string; count: number; inSafeBox: boolean; val: number }> = [];
    for (const s of this.save.safeBoxItems) {
      list.push({ itemId: s.itemId, count: s.count, inSafeBox: true, val: getStackValueRubles(s) });
    }
    for (const s of [...this.save.backpackItems, ...this.save.pocketSlots]) {
      list.push({ itemId: s.itemId, count: s.count, inSafeBox: false, val: getStackValueRubles(s) });
    }
    list.sort((a, b) => b.val - a.val);
    return list.slice(0, 10);
  }

  private spawnBurst(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 30 + Math.random() * 140;
      const life = 0.25 + Math.random() * 0.35;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2 + Math.floor(Math.random() * 4),
        color,
        life,
        maxLife: life
      });
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.15, dt);
      p.vy *= Math.pow(0.15, dt);
    }
  }

  private emitHudSnapshot(
    nearby: ReturnType<RaidEngine['findNearestInteractTarget']>,
    searchingIdx: number,
    searchRatio: number
  ): void {
    const wStack = this.getActiveWeaponStack();
    const wDef = wStack ? ITEMS[wStack.itemId] : undefined;
    const eff = wStack ? computeWeaponStats(wStack) : null;
    const modBadges = eff
      ? [
          eff.silenced ? '🔇' : '',
          eff.hasThermal ? '🌡️' : eff.hasOpticVisual && wStack?.mods?.optic ? '🎯' : '',
          eff.hasLaser ? '🟢' : '',
          wStack?.mods?.mag ? '🔋' : ''
        ]
          .filter(Boolean)
          .join('')
      : '';
    const armorSt = this.save.loadout.armor;
    const armorDef = armorSt ? ITEMS[armorSt.itemId]?.armor : undefined;

    const allCarry = this.getAllCarryMeds();
    const bandageCount = allCarry
      .filter((i) => ITEMS[i.itemId]?.med?.curesBleed)
      .reduce((s, i) => s + i.count, 0);
    const healHpCount = allCarry
      .filter((i) => (ITEMS[i.itemId]?.med?.healHp ?? 0) >= 15)
      .reduce((s, i) => s + i.count, 0);
    const antiradCount = allCarry
      .filter((i) => (ITEMS[i.itemId]?.med?.clearsRad ?? 0) >= 25)
      .reduce((s, i) => s + i.count, 0);
    const medTotalCount = allCarry
      .filter((i) => Boolean(ITEMS[i.itemId]?.med))
      .reduce((s, i) => s + i.count, 0);
    const smartChoice = this.resolveSmartMedChoice();
    const grenadeCount = [...this.save.pocketSlots, ...this.save.backpackItems]
      .filter((i) => i.itemId === 'frag_grenade')
      .reduce((s, i) => s + i.count, 0);

    let nearestExt: RaidHudState['nearestExtractInfo'] = null;
    if (this.map) {
      let bestD = Infinity;
      for (const ext of this.map.extractions) {
        if (ext.costRubles > 0 && this.save.rubles < ext.costRubles) continue;
        const d = Math.hypot(ext.x - this.px, ext.y - this.py);
        if (d < bestD) {
          bestD = d;
          nearestExt = {
            name: ext.nameCn,
            distMeters: Math.round(d / 18),
            angle: Math.atan2(ext.y - this.py, ext.x - this.px)
          };
        }
      }
    }

    this.onHudSync({
      hp: Math.ceil(this.hp),
      maxHp: this.maxHp,
      stamina: Math.round(this.stamina),
      radiation: Math.round(this.radiation),
      bleeding: this.bleeding,
      poisoned: this.poisonTimer > 0,
      armorDurability: armorSt?.durability ?? 0,
      armorMax: armorDef?.maxDurability ?? 0,
      armorRadPct: armorDef && (armorSt?.durability ?? 0) > 0 ? Math.round(armorDef.radProtection * 100) : 0,
      armorBleedPct: armorDef && (armorSt?.durability ?? 0) > 0 ? Math.round(armorDef.bleedProtection * 100) : 0,
      armorPoisonPct: armorDef && (armorSt?.durability ?? 0) > 0 ? Math.round(armorDef.poisonProtection * 100) : 0,
      weightKg: getCurrentCarryWeightKg(this.save),
      maxWeightKg: getMaxCarryWeightKg(this.save),
      raidTimeLeft: Math.ceil(this.raidTimeLeft),
      rubles: this.save.rubles,
      activeSlot: this.activeWeaponSlot,
      weaponName: wDef ? `${wDef.cnName}${modBadges ? ` ${modBadges}` : ''}` : '未装备武器',
      weaponDurability: getWeaponCondition(wStack),
      weaponJammed: this.weaponJammed,
      mag: wStack?.mag ?? 0,
      magMax: eff?.magSize ?? 0,
      reserveAmmo: eff ? countReserveAmmo(this.save, eff.caliber) : 0,
      reloadingProgress:
        this.reloadTimer > 0 ? 1 - this.reloadTimer / Math.max(0.1, this.reloadDuration) : 0,
      medUseProgress: this.medTimer > 0 ? 1 - this.medTimer / Math.max(0.1, this.medDuration) : 0,
      medUseLabel: this.medLabel,
      smartMedLabel: smartChoice.shortLabel,
      smartMedTouchLabel: smartChoice.touchLabel,
      smartMedIntent: smartChoice.intent,
      medTotalCount,
      bandageCount,
      healHpCount,
      antiradCount,
      grenadeCount,
      nearbyPrompt: nearby ? nearby.label : null,
      extractName: this.activeExtract ? this.activeExtract.nameCn : null,
      extractProgress: this.activeExtract ? Math.min(1, this.extractTimer / this.EXTRACT_HOLD_SEC) : 0,
      openContainer: this.openContainer,
      searchingSlotIndex: searchingIdx,
      searchSlotProgress: searchRatio,
      bagOpen: this.bagOpen,
      bigMapOpen: this.bigMapOpen,
      toasts: this.toasts.map((t) => t.text),
      nearestExtractInfo: nearestExt,
      zoneNameCn: this.zone?.cnName ?? '',
      mapArchetype: this.map?.archetypeNameCn ?? '',
      activeEvent: this.activeEvent,
      activePerks: Object.entries(this.perkStacks)
        .filter(([, stacks]) => stacks > 0)
        .map(([id, stacks]) => ({
          def: ROGUELIKE_PERKS.find((p) => p.id === id)!,
          stacks
        }))
        .filter((x) => Boolean(x.def)),
      perkCharge: this.perkCharge,
      perkChargeMax: this.perkChargeMax,
      perksPickedCount: this.perksPickedCount,
      pendingPerkChoices: this.pendingPerkChoices,
      shieldHp: Math.ceil(this.shieldHp),
      shieldMax: this.getShieldMax(),
      terrainInfo: this.getTerrainHudInfo(this.currentFootTile),
      districtInfo: (() => {
        if (!this.map) return null;
        const d = getDistrictAtTile(
          this.map.districts,
          Math.floor(this.px / TILE_SIZE),
          Math.floor(this.py / TILE_SIZE)
        );
        return d ? { icon: d.icon, name: d.nameCn, shortTag: d.shortTag, color: d.accentColor } : null;
      })()
    });
  }

  private getTerrainHudInfo(tile: TileKind): RaidHudState['terrainInfo'] {
    if (tile === 'road') {
      return { icon: '🛣️', name: '柏油公路', effect: '移速+10% · 冲刺省力', color: '#8ad8ff' };
    }
    if (tile === 'tall_grass') {
      const hidden = this.elapsed - this.lastShotTime > 2.2;
      return {
        icon: '🌿',
        name: hidden ? '隐蔽灌木(潜行中)' : '隐蔽灌木(开枪暴露)',
        effect: hidden ? '敌侦测-42% · 移速-10%' : '刚开枪暂暴露 · 移速-10%',
        color: hidden ? '#6bf29c' : '#ffd24c'
      };
    }
    if (tile === 'mud') {
      return { icon: '🥾', name: '泥泞浅滩', effect: '移速-30% · 冲刺耗力+35% (可减速敌人)', color: '#d4a674' };
    }
    if (tile === 'rubble') {
      return { icon: '🪨', name: '碎石瓦砾', effect: '移速-18% · 冲刺惊动近敌(慢走无声)', color: '#c4d0d4' };
    }
    if (tile === 'barbed_wire') {
      return { icon: '⛓️', name: '铁丝网阵', effect: '移速-45% · 冲刺刮伤流血(可绊住敌人)', color: '#ff9452' };
    }
    if (tile === 'toxic_sludge') {
      return { icon: '☣️', name: '毒液泄区', effect: '移速-20% · 腐蚀中毒(防毒护甲减免)', color: '#b8ff47' };
    }
    if (tile === 'rad_hotspot') {
      return { icon: '☢️', name: '核尘热斑', effect: '强辐射+4.2/s(抗辐护甲减免)', color: '#ffd24c' };
    }
    return null;
  }

  // ===================== 2D TOP-DOWN PIXEL RENDERER =====================
  private render(): void {
    if (!this.map || !this.zone) return;
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;

    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0d100e';
    ctx.fillRect(0, 0, W, H);

    const shakeX = (Math.random() - 0.5) * this.camShake;
    const shakeY = (Math.random() - 0.5) * this.camShake;
    const viewLeft = Math.round(this.camX - W * 0.5 + shakeX);
    const viewTop = Math.round(this.camY - H * 0.5 + shakeY);

    ctx.save();
    ctx.translate(-viewLeft, -viewTop);

    // 1. Visible Tile Bounds
    const minTx = Math.max(0, Math.floor(viewLeft / TILE_SIZE) - 1);
    const maxTx = Math.min(this.map.width - 1, Math.ceil((viewLeft + W) / TILE_SIZE) + 1);
    const minTy = Math.max(0, Math.floor(viewTop / TILE_SIZE) - 1);
    const maxTy = Math.min(this.map.height - 1, Math.ceil((viewTop + H) / TILE_SIZE) + 1);

    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const sprite = getTileSprite(
          this.map.tiles[ty][tx],
          this.zone.theme,
          this.map.variants[ty][tx]
        );
        ctx.drawImage(sprite, tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      }
    }

    // 2. Blood Decals (viewport culled)
    for (const d of this.decals) {
      if (Math.abs(d.x - this.camX) > W * 0.65 || Math.abs(d.y - this.camY) > H * 0.65) continue;
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Extraction Zones & Soviet BTR-80 Armored Vehicles (viewport culled)
    for (const ext of this.map.extractions) {
      if (Math.abs(ext.x - this.camX) > W * 0.75 || Math.abs(ext.y - this.camY) > H * 0.75) continue;
      const prog = this.activeExtract === ext ? this.extractTimer / this.EXTRACT_HOLD_SEC : 0;
      drawPixelExtractionZone(ctx, ext.x, ext.y, ext.radius, ext.nameCn, ext.costRubles, this.elapsed, prog);
    }

    // 4. S.T.A.L.K.E.R. / Pocket Zone Anomalies (viewport culled)
    for (const a of this.map.anomalies) {
      if (Math.abs(a.x - this.camX) > W * 0.7 || Math.abs(a.y - this.camY) > H * 0.7) continue;
      this.drawAnomaly(ctx, a);
    }

    // 5. Loot Containers (only draw indoor containers when roof is faded OR in line of sight)
    const nearby = this.findNearestInteractTarget();
    for (const c of this.map.containers) {
      if (c.items.length === 0 && c.openedOnce) continue;
      if (Math.abs(c.x - this.camX) > W * 0.65 || Math.abs(c.y - this.camY) > H * 0.65) continue;
      const ctxTile = Math.floor(c.x / TILE_SIZE);
      const ctyTile = Math.floor(c.y / TILE_SIZE);
      const rid = this.map.roomIds[ctyTile]?.[ctxTile] ?? -1;
      if (rid !== -1 && this.roomRoofAlpha[rid] > 0.85 && !this.hasLineOfSight(this.px, this.py, c.x, c.y)) {
        continue;
      }
      const hasUninspected = c.items.some((it) => !it.inspected);
      const isHi = nearby?.type === 'container' && nearby.container.id === c.id;
      drawPixelContainer(ctx, c.kind, c.x, c.y, hasUninspected, isHi, this.elapsed);
    }

    // Active weapon tactical attachment effects + Roguelike Eagle Eye & Raid Event Fog!
    const wStack = this.getActiveWeaponStack();
    const activeEff = wStack ? computeWeaponStats(wStack) : null;
    const eagleStacks = this.perkCount('perk_eagle_eye');
    const eventVisionDelta = this.activeEvent?.visionDeltaPx ?? 0;
    const visionBonus = (activeEff?.visionBonusPx ?? 0) + eagleStacks * 65 + eventVisionDelta;
    const coneMaxDist = Math.max(300, Math.round(490 + visionBonus));
    const closeSenseDist = 135 + eagleStacks * 20;

    // 6. Enemies (visible inside vision cone / close sense, OR when actively aiming/firing gunfire at the player!)
    for (const e of this.enemies) {
      if (Math.abs(e.x - this.camX) > W * 0.65 || Math.abs(e.y - this.camY) > H * 0.65) continue;
      const d = Math.hypot(e.x - this.px, e.y - this.py);
      if (d > coneMaxDist + 40) continue;
      const angDiff = Math.abs(this.normalizeAngle(Math.atan2(e.y - this.py, e.x - this.px) - this.aimAngle));
      const inCloseSense = d < closeSenseDist;
      const inCone = angDiff < 1.15 && d < coneMaxDist;
      const revealedByGunfire = e.firingRevealTimer > 0 && d < 370;
      if ((inCloseSense || inCone || revealedByGunfire) && this.hasLineOfSight(this.px, this.py, e.x, e.y)) {
        drawPixelEnemy(
          ctx,
          e.kind,
          e.x,
          e.y,
          e.angle,
          e.walkPhase,
          e.hitFlash > 0,
          Math.max(0, e.hp / e.maxHp),
          e.muzzleTimer > 0,
          e.slowTimer > 0
        );

        // T-12W Thermal Imaging Scope Overlay: glowing FLIR heat-signature target brackets!
        if (activeEff?.hasThermal) {
          const br = e.kind === 'boss_butcher' || e.kind === 'boss_warlord' ? 22 : 15;
          const pulse = 0.72 + 0.28 * Math.sin(this.elapsed * 8);
          ctx.save();
          ctx.strokeStyle = `rgba(255, 94, 54, ${pulse})`;
          ctx.lineWidth = 2;
          const x0 = Math.round(e.x - br);
          const y0 = Math.round(e.y - br);
          const s = br * 2;
          const cLen = 6;
          ctx.beginPath();
          // 4 tactical FLIR corner brackets
          ctx.moveTo(x0, y0 + cLen);
          ctx.lineTo(x0, y0);
          ctx.lineTo(x0 + cLen, y0);
          ctx.moveTo(x0 + s - cLen, y0);
          ctx.lineTo(x0 + s, y0);
          ctx.lineTo(x0 + s, y0 + cLen);
          ctx.moveTo(x0, y0 + s - cLen);
          ctx.lineTo(x0, y0 + s);
          ctx.lineTo(x0 + cLen, y0 + s);
          ctx.moveTo(x0 + s - cLen, y0 + s);
          ctx.lineTo(x0 + s, y0 + s);
          ctx.lineTo(x0 + s, y0 + s - cLen);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 6.5 Tactical Green Laser Sight Beam (Perst-4 Laser Underbarrel Attachment!)
    if (activeEff?.hasLaser && !this.openContainer && !this.bagOpen && !this.bigMapOpen) {
      this.drawTacticalLaserBeam(ctx, activeEff.rangePx);
    }

    // 7. Thrown Bolts & F-1 Grenades + Player Tracer Bullets
    for (const t of this.thrown) {
      ctx.fillStyle = t.kind === 'grenade' ? '#4f6b3a' : '#cfd8dc';
      ctx.fillRect(Math.round(t.x - 3), Math.round(t.y - 3), 6, 6);
      if (t.kind === 'grenade' && Math.floor(t.timer * 10) % 2 === 0) {
        ctx.fillStyle = '#ff3b47';
        ctx.fillRect(Math.round(t.x - 1), Math.round(t.y - 5), 3, 3);
      }
    }

    for (const b of this.bullets) {
      if (b.fromBandit) continue; // Enemy tracers are rendered above darkness shroud so they are NEVER hidden!
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * 0.03, b.y - b.vy * 0.03);
      ctx.stroke();
    }

    // 8. Stalker Player Character (with live weapon attachment pixel visuals!)
    const armorDef = this.save.loadout.armor ? ITEMS[this.save.loadout.armor.itemId]?.armor : undefined;
    const wStyle = activeEff?.spriteStyle ?? 'pistol';
    drawPixelStalker(
      ctx,
      this.px,
      this.py,
      this.aimAngle,
      this.walkPhase,
      Math.abs(this.walkPhase) > 0.01,
      armorDef?.suitColor ?? '#555b49',
      armorDef?.accentColor ?? '#373d30',
      wStyle,
      this.muzzleFlashTimer > 0,
      this.hurtFlashTimer > 0,
      {
        silenced: activeEff?.silenced,
        optic: activeEff?.hasOpticVisual,
        laser: activeEff?.hasLaser,
        drum: wStack?.mods?.mag === 'mod_mag_drum'
      }
    );

    // Reactive Kinetic Shield visual ring around player!
    if (this.shieldHp > 0) {
      ctx.save();
      ctx.strokeStyle = `rgba(92, 242, 255, ${0.5 + 0.25 * Math.sin(this.elapsed * 6)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(this.px, this.py, 19, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 9. Particles (drawn above characters so hit sparks & blood splashes are crisp!)
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x - p.size * 0.5), Math.round(p.y - p.size * 0.5), p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // 10. Building Roof Cutaways (viewport culled for 60FPS on 66-building mega-maps!)
    for (let i = 0; i < this.map.rooms.length; i++) {
      const alpha = this.roomRoofAlpha[i];
      if (alpha <= 0.02) continue;
      const r = this.map.rooms[i];
      const rx = (r.x + 1) * TILE_SIZE;
      const ry = (r.y + 1) * TILE_SIZE;
      const rw = (r.w - 2) * TILE_SIZE;
      const rh = (r.h - 2) * TILE_SIZE;
      if (rx + rw < viewLeft - 40 || rx > viewLeft + W + 40 || ry + rh < viewTop - 40 || ry > viewTop + H + 40) {
        continue;
      }

      ctx.save();
      ctx.globalAlpha = alpha * 0.94;
      ctx.fillStyle = r.roofColor;
      ctx.fillRect(rx, ry, rw, rh);
      // Sloped Soviet corrugated roof ridges
      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.lineWidth = 2;
      for (let sx = rx + 16; sx < rx + rw; sx += 20) {
        ctx.beginPath();
        ctx.moveTo(sx, ry);
        ctx.lineTo(sx, ry + rh);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(rx, ry, rw, rh * 0.45);

      // Building stencil sign
      ctx.fillStyle = r.highValue ? '#ffd24c' : '#c8cec4';
      ctx.font = 'bold 12px "Segoe UI", "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(r.highValue ? `★ ${r.nameCn}` : r.nameCn, rx + rw * 0.5, ry + rh * 0.5 + 4);
      ctx.restore();
    }

    // 11. Tactical Raycast Flashlight Cone & Fog-of-War Shroud
    this.renderTacticalVisionOverlay(
      ctx,
      viewLeft,
      viewTop,
      W,
      H,
      Math.max(280, Math.round(470 + visionBonus)),
      Boolean(activeEff?.hasThermal)
    );

    // 11.5 Self-Illuminating Roaming Anomaly Glow (never invisible in peripheral darkness!)
    for (const a of this.map.anomalies) {
      if (a.disabledTimer > 0) continue;
      const dist = Math.hypot(a.x - this.px, a.y - this.py);
      if (dist < 380 && this.hasLineOfSight(this.px, this.py, a.x, a.y)) {
        const pulse = 0.5 + 0.5 * Math.sin(a.pulsePhase);
        const col =
          a.kind === 'electro'
            ? '92, 242, 255'
            : a.kind === 'acid'
              ? '184, 255, 64'
              : '220, 140, 255';
        ctx.save();
        ctx.strokeStyle = `rgba(${col}, ${0.42 + pulse * 0.3})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.radius - 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = `rgba(${col}, 0.22)`;
        ctx.beginPath();
        ctx.arc(a.x, a.y, 10 + pulse * 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 11.6 Enemy Aiming Telegraph Sightlines, High-Visibility Incoming Tracers & Lingering Ballistic Trails!
    for (const e of this.enemies) {
      if (
        (e.kind === 'bandit' || e.kind === 'boss_warlord') &&
        e.aimWindupTimer > 0 &&
        this.hasLineOfSight(e.x, e.y, this.px, this.py)
      ) {
        ctx.save();
        const ux = Math.cos(e.angle);
        const uy = Math.sin(e.angle);
        ctx.strokeStyle = 'rgba(255, 62, 62, 0.55)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.moveTo(e.x + ux * 16, e.y + uy * 16);
        ctx.lineTo(this.px, this.py);
        ctx.stroke();
        ctx.setLineDash([]);
        // Bright red muzzle glint on aiming bandit
        ctx.fillStyle = '#ff4242';
        ctx.beginPath();
        ctx.arc(e.x + ux * 17, e.y + uy * 17, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    for (const w of this.bulletWakes) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, w.life / w.maxLife) * 0.78;
      ctx.strokeStyle = w.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(w.x0, w.y0);
      ctx.lineTo(w.x1, w.y1);
      ctx.stroke();
      ctx.restore();
    }

    for (const b of this.bullets) {
      if (!b.fromBandit) continue;
      if (Math.hypot(b.x - this.px, b.y - this.py) > 460) continue;
      ctx.save();
      // Outer bright red-orange tracer glow
      ctx.strokeStyle = 'rgba(255, 68, 42, 0.92)';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * 0.075, b.y - b.vy * 0.075);
      ctx.stroke();
      // Inner hot yellow-white core + bullet head
      ctx.strokeStyle = '#fff3b0';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * 0.05, b.y - b.vy * 0.05);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(b.x, b.y, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 12. Delta Force / Duckov Directional Sound Radar Arcs around Player!
    for (const blip of this.soundBlips) {
      ctx.save();
      ctx.translate(this.px, this.py);
      ctx.strokeStyle = blip.color;
      ctx.globalAlpha = Math.min(1, blip.life * 0.85);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 44 + (1 - blip.life) * 14, blip.angle - 0.26, blip.angle + 0.26);
      ctx.stroke();
      ctx.restore();
    }

    // 12.5 Floating Combat & Hazard Damage Callouts (always crisp & legible!)
    for (const p of this.popups) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (p.life / p.maxLife) * 1.3);
      ctx.font = 'bold 12px "Segoe UI", "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
      ctx.fillText(p.text, Math.round(p.x) + 1, Math.round(p.y) + 1);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, Math.round(p.x), Math.round(p.y));
      ctx.restore();
    }

    // 13. Scanner Lv.2 (Artifact pulse) / Lv.3+ (Iron Safe pulse); Eagle Eye grants Lv.2 Artifact sense only
    const effectiveScanLv = Math.max(this.save.hideout.scannerLv, eagleStacks > 0 ? 2 : 0);
    if (effectiveScanLv >= 2) {
      for (const c of this.map.containers) {
        const showArt = c.kind === 'artifact_pod' && effectiveScanLv >= 2;
        const showSafe = c.kind === 'iron_safe' && effectiveScanLv >= 3;
        if ((showArt || showSafe) && c.items.length > 0) {
          const d = Math.hypot(c.x - this.px, c.y - this.py);
          if (d < 460 && d > 55) {
            const ang = Math.atan2(c.y - this.py, c.x - this.px);
            ctx.save();
            ctx.translate(this.px + Math.cos(ang) * 34, this.py + Math.sin(ang) * 34);
            ctx.fillStyle = c.kind === 'artifact_pod' ? '#5cf2ff' : '#ffd24c';
            ctx.beginPath();
            ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      }
    }

    ctx.restore();

    // 14. Top-Right PDA Tactical Minimap (always crisp & clickable to expand!)
    this.renderMinimap(ctx, W);

    // 15. PC Tactical Crosshair (when not on touch or modal)
    if (
      !this.openContainer &&
      !this.bagOpen &&
      !this.bigMapOpen &&
      this.pendingPerkChoices.length === 0 &&
      !this.input.touchAimActive
    ) {
      this.renderCrosshair(ctx);
    }

    // 16. Hurt / Blood Moon / Radiation Screen Vignette
    if (
      this.hurtFlashTimer > 0 ||
      this.bleeding ||
      this.radiation > 45 ||
      this.activeEvent?.id === 'ev_blood_moon'
    ) {
      const alpha = Math.max(
        this.hurtFlashTimer * 1.4,
        this.bleeding ? 0.14 + Math.sin(this.elapsed * 6) * 0.06 : 0,
        this.activeEvent?.id === 'ev_blood_moon' ? 0.14 : 0
      );
      if (alpha > 0) {
        const grad = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.25, W * 0.5, H * 0.5, W * 0.65);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, `rgba(180, 18, 28, ${Math.min(0.45, alpha)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
      }
    }
  }

  private drawAnomaly(ctx: CanvasRenderingContext2D, a: GeneratedRaidMap['anomalies'][number]): void {
    const disabled = a.disabledTimer > 0;
    const pulse = 0.5 + 0.5 * Math.sin(a.pulsePhase);
    const themeRgb =
      a.kind === 'electro'
        ? '92, 242, 255'
        : a.kind === 'acid'
          ? '190, 255, 58'
          : '216, 132, 255';

    // 1. Draw roaming movement wake/trail in world coordinates!
    if (!disabled && a.trail.length > 0) {
      ctx.save();
      for (let i = 0; i < a.trail.length; i++) {
        const tr = a.trail[i];
        const ratio = Math.max(0, tr.life / 0.95);
        ctx.fillStyle = `rgba(${themeRgb}, ${ratio * 0.28})`;
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, 4 + ratio * 7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(Math.round(a.x), Math.round(a.y));

    // 2. Crisp dashed outer hazard perimeter matching actual trigger zone!
    ctx.strokeStyle = disabled ? 'rgba(120, 150, 160, 0.28)' : `rgba(${themeRgb}, ${0.55 + pulse * 0.35})`;
    ctx.lineWidth = disabled ? 1 : 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, a.radius - 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (a.kind === 'electro') {
      ctx.fillStyle = disabled ? 'rgba(40, 80, 95, 0.16)' : `rgba(36, 175, 225, ${0.24 + pulse * 0.16})`;
      ctx.beginPath();
      ctx.arc(0, 0, a.radius - 7, 0, Math.PI * 2);
      ctx.fill();

      if (!disabled) {
        // Bright glowing plasma core + crackling pixel lightning arcs
        ctx.fillStyle = '#e3fdff';
        ctx.beginPath();
        ctx.arc(0, 0, 6 + pulse * 3, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-16, -6);
        ctx.lineTo(-4, -15 + pulse * 9);
        ctx.lineTo(5, 5);
        ctx.lineTo(17, -9);
        ctx.stroke();
      }
    } else if (a.kind === 'acid') {
      // High-contrast dark toxic core + neon yellow-lime bubbling rim (never blends into grass!)
      ctx.fillStyle = disabled ? 'rgba(35, 50, 32, 0.25)' : 'rgba(18, 36, 14, 0.68)';
      ctx.beginPath();
      ctx.arc(0, 0, a.radius - 7, 0, Math.PI * 2);
      ctx.fill();

      if (!disabled) {
        ctx.fillStyle = `rgba(195, 255, 56, ${0.42 + pulse * 0.25})`;
        ctx.beginPath();
        ctx.arc(0, 0, (a.radius - 13) * (0.85 + pulse * 0.15), 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#f2ff80';
        ctx.fillRect(Math.round(Math.cos(a.pulsePhase) * 14) - 2, Math.round(Math.sin(a.pulsePhase * 1.3) * 12) - 2, 5, 5);
        ctx.fillRect(Math.round(Math.cos(a.pulsePhase + 2.2) * 17) - 2, Math.round(Math.sin(a.pulsePhase + 1.1) * 15) - 2, 4, 4);
      }
    } else {
      // Gravitational Vortex: dark singularity core + double swirling violet-gold rings
      ctx.fillStyle = disabled ? 'rgba(45, 35, 55, 0.22)' : 'rgba(18, 10, 28, 0.65)';
      ctx.beginPath();
      ctx.arc(0, 0, a.radius - 8, 0, Math.PI * 2);
      ctx.fill();

      if (!disabled) {
        ctx.strokeStyle = '#e59eff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, (a.radius - 12) * (0.75 + pulse * 0.2), a.pulsePhase, a.pulsePhase + Math.PI * 1.35);
        ctx.stroke();

        ctx.strokeStyle = '#ffd266';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, 10 + pulse * 4, -a.pulsePhase * 1.3, -a.pulsePhase * 1.3 + Math.PI * 1.2);
        ctx.stroke();
      }
    }

    if (disabled) {
      ctx.fillStyle = '#9ee8ff';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`冻结 ${a.disabledTimer.toFixed(1)}s`, 0, 4);
    }
    ctx.restore();
  }

  private drawTacticalLaserBeam(ctx: CanvasRenderingContext2D, maxRangePx: number): void {
    if (!this.map) return;
    const dx = Math.cos(this.aimAngle);
    const dy = Math.sin(this.aimAngle);
    const startX = this.px + dx * 18 - dy * 3;
    const startY = this.py + dy * 18 + dx * 3;
    let endX = startX + dx * maxRangePx;
    let endY = startY + dy * maxRangePx;

    const step = 6;
    for (let d = step; d <= maxRangePx; d += step) {
      const rx = startX + dx * d;
      const ry = startY + dy * d;
      const tx = Math.floor(rx / TILE_SIZE);
      const ty = Math.floor(ry / TILE_SIZE);
      const tile = this.map.tiles[ty]?.[tx];
      if (!tile || doesTileBlockBullets(tile)) {
        endX = rx;
        endY = ry;
        break;
      }
      let hitEnemy = false;
      for (const e of this.enemies) {
        const hr = e.kind === 'boss_butcher' || e.kind === 'boss_warlord' ? 20 : 13;
        if (Math.hypot(e.x - rx, e.y - ry) <= hr) {
          endX = rx;
          endY = ry;
          hitEnemy = true;
          break;
        }
      }
      if (hitEnemy) break;
    }

    ctx.save();
    ctx.strokeStyle = 'rgba(72, 255, 128, 0.52)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    // Glowing green laser dot at impact point
    ctx.fillStyle = '#7dffab';
    ctx.beginPath();
    ctx.arc(endX, endY, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private renderTacticalVisionOverlay(
    ctx: CanvasRenderingContext2D,
    viewLeft: number,
    viewTop: number,
    W: number,
    H: number,
    maxDist = 470,
    hasThermal = false
  ): void {
    // Subtle tactical darkness outside raycasted vision cone (readable on mobile screens, never pitch-black!)
    const rayCount = 68;
    const halfFov = 1.04; // ~120 degrees wide tactical cone

    const poly: Array<{ x: number; y: number }> = [];
    // Rear 360° close awareness perimeter (118px)
    const rearSteps = 18;
    for (let i = 0; i <= rearSteps; i++) {
      const ang =
        this.aimAngle + halfFov + ((Math.PI * 2 - halfFov * 2) * i) / rearSteps;
      poly.push(this.castVisionRay(ang, 118));
    }
    // Forward raycasted tactical flashlight cone!
    for (let i = 0; i <= rayCount; i++) {
      const ang = this.aimAngle - halfFov + (halfFov * 2 * i) / rayCount;
      poly.push(this.castVisionRay(ang, maxDist));
    }

    ctx.save();
    ctx.fillStyle = 'rgba(6, 10, 8, 0.56)';
    ctx.beginPath();
    ctx.rect(viewLeft, viewTop, W, H);
    if (poly.length > 2) {
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) {
        ctx.lineTo(poly[i].x, poly[i].y);
      }
      ctx.closePath();
    }
    ctx.fill('evenodd');

    // Warm subtle flashlight beam tint inside vision cone (or cool FLIR tint with thermal optic!)
    const beamGrad = ctx.createRadialGradient(this.px, this.py, 20, this.px, this.py, maxDist);
    beamGrad.addColorStop(0, hasThermal ? 'rgba(120, 235, 255, 0.11)' : 'rgba(255, 244, 205, 0.09)');
    beamGrad.addColorStop(1, 'rgba(255, 244, 205, 0.0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    if (poly.length > 2) {
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
      ctx.closePath();
    }
    ctx.fill();
    ctx.restore();
  }

  private buildMinimapTerrainCache(): void {
    if (!this.map) return;
    const S = this.map.width;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const g = c.getContext('2d')!;
    const img = g.createImageData(S, S);
    const data = img.data;

    for (let y = 0; y < S; y++) {
      const row = this.map.tiles[y];
      for (let x = 0; x < S; x++) {
        const t = row[x];
        let r = 18;
        let gr = 26;
        let b = 21;
        if (t === 'water') {
          r = 30;
          gr = 74;
          b = 87;
        } else if (t === 'bridge') {
          r = 168;
          gr = 125;
          b = 75;
        } else if (t === 'road') {
          r = 72;
          gr = 78;
          b = 82;
        } else if (t === 'dirt') {
          r = 66;
          gr = 56;
          b = 43;
        } else if (t === 'mud') {
          r = 76;
          gr = 58;
          b = 38;
        } else if (t === 'tall_grass') {
          r = 40;
          gr = 92;
          b = 46;
        } else if (t === 'rubble') {
          r = 98;
          gr = 104;
          b = 108;
        } else if (t === 'barbed_wire') {
          r = 152;
          gr = 112;
          b = 76;
        } else if (t === 'toxic_sludge') {
          r = 122;
          gr = 194;
          b = 42;
        } else if (t === 'rad_hotspot') {
          r = 196;
          gr = 154;
          b = 44;
        } else if (t === 'wall_brick' || t === 'wall_concrete') {
          r = 154;
          gr = 168;
          b = 158;
        } else if (t === 'floor_wood' || t === 'floor_tile') {
          r = 45;
          gr = 56;
          b = 48;
        } else if (t === 'fence') {
          r = 90;
          gr = 102;
          b = 96;
        }
        const idx = (y * S + x) * 4;
        data[idx] = r;
        data[idx + 1] = gr;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    this.minimapTerrainCanvas = c;
  }

  private renderMinimap(ctx: CanvasRenderingContext2D, screenW: number): void {
    if (!this.map || !this.minimapTerrainCanvas) return;
    const size = screenW < 640 ? 104 : 136;
    const mx = screenW - size - 12;
    const my = 54;
    const S = this.map.width;

    // Local zoomed tactical radar viewport (96×96 tiles around player on huge 184~312 maps, full map if <=96!)
    const viewTiles = Math.min(S, 96);
    const ptx = this.px / TILE_SIZE;
    const pty = this.py / TILE_SIZE;
    const srcX = Math.max(0, Math.min(S - viewTiles, ptx - viewTiles * 0.5));
    const srcY = Math.max(0, Math.min(S - viewTiles, pty - viewTiles * 0.5));
    const scale = size / viewTiles;

    ctx.save();
    ctx.fillStyle = 'rgba(10, 16, 13, 0.9)';
    ctx.strokeStyle = '#4c6652';
    ctx.lineWidth = 2;
    ctx.fillRect(mx, my, size, size);

    // Single blazing-fast cached terrain blit (<0.1ms even on 312×312!)
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.minimapTerrainCanvas, srcX, srcY, viewTiles, viewTiles, mx, my, size, size);
    ctx.strokeRect(mx, my, size, size);

    // Extraction markers (clamped to radar edge if outside local 96-tile window so direction is ALWAYS visible!)
    for (const ext of this.map.extractions) {
      const rawX = mx + (ext.x / TILE_SIZE - srcX) * scale;
      const rawY = my + (ext.y / TILE_SIZE - srcY) * scale;
      const clampedX = Math.max(mx + 4, Math.min(mx + size - 4, rawX));
      const clampedY = Math.max(my + 4, Math.min(my + size - 4, rawY));
      const isEdge = rawX !== clampedX || rawY !== clampedY;
      ctx.fillStyle = ext.costRubles > 0 ? '#ffd24c' : '#4dff88';
      ctx.beginPath();
      ctx.arc(clampedX, clampedY, isEdge ? 3.2 : 4.2, 0, Math.PI * 2);
      ctx.fill();
      if (isEdge) {
        ctx.strokeStyle = '#0a100d';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Roaming Anomalies inside local radar window
    for (const a of this.map.anomalies) {
      const atx = a.x / TILE_SIZE;
      const aty = a.y / TILE_SIZE;
      if (atx < srcX || atx > srcX + viewTiles || aty < srcY || aty > srcY + viewTiles) continue;
      const seen =
        Math.hypot(a.x - this.px, a.y - this.py) < 520 ||
        this.exploredTiles[Math.floor(aty) * S + Math.floor(atx)] === 1;
      if (seen) {
        ctx.strokeStyle = a.kind === 'acid' ? '#c6ff47' : a.kind === 'vortex' ? '#e09eff' : '#5cf2ff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(mx + (atx - srcX) * scale, my + (aty - srcY) * scale, 3.2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Scanner Lv.4 shows unopened Iron Safes inside local radar window!
    if (this.save.hideout.scannerLv >= 4) {
      for (const c of this.map.containers) {
        if (c.kind === 'iron_safe' && c.items.length > 0) {
          const ctxT = c.x / TILE_SIZE;
          const ctyT = c.y / TILE_SIZE;
          if (ctxT < srcX || ctxT > srcX + viewTiles || ctyT < srcY || ctyT > srcY + viewTiles) continue;
          ctx.fillStyle = '#ff5c66';
          ctx.fillRect(mx + (ctxT - srcX) * scale - 2, my + (ctyT - srcY) * scale - 2, 4, 4);
        }
      }
    }

    // Player dot & aim direction tick
    const pmx = mx + (ptx - srcX) * scale;
    const pmy = my + (pty - srcY) * scale;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pmx, pmy);
    ctx.lineTo(pmx + Math.cos(this.aimAngle) * 8, pmy + Math.sin(this.aimAngle) * 8);
    ctx.stroke();

    ctx.fillStyle = '#3bf0ff';
    ctx.beginPath();
    ctx.arc(pmx, pmy, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#9bb5a0';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`КПК · 雷达 ${S}×${S} [M]`, mx + 2, my + size + 12);
    ctx.restore();
  }

  private renderCrosshair(ctx: CanvasRenderingContext2D): void {
    const cx = Math.round(this.cursorScreenX);
    const cy = Math.round(this.cursorScreenY);
    if (cx <= 0 && cy <= 0) return;
    const gap = this.muzzleFlashTimer > 0 ? 9 : 5;
    ctx.save();
    ctx.strokeStyle = '#7dff9e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - gap - 6, cy);
    ctx.lineTo(cx - gap, cy);
    ctx.moveTo(cx + gap, cy);
    ctx.lineTo(cx + gap + 6, cy);
    ctx.moveTo(cx, cy - gap - 6);
    ctx.lineTo(cx, cy - gap);
    ctx.moveTo(cx, cy + gap);
    ctx.lineTo(cx, cy + gap + 6);
    ctx.stroke();
    ctx.fillStyle = '#ff5c66';
    ctx.fillRect(cx - 1, cy - 1, 2, 2);
    ctx.restore();
  }

  private normalizeAngle(a: number): number {
    let r = a;
    while (r > Math.PI) r -= Math.PI * 2;
    while (r < -Math.PI) r += Math.PI * 2;
    return r;
  }

  public getMapForBigOverlay(): {
    map: GeneratedRaidMap | null;
    terrainCanvas: HTMLCanvasElement | null;
    px: number;
    py: number;
    explored: Uint8Array;
  } {
    return {
      map: this.map,
      terrainCanvas: this.minimapTerrainCanvas,
      px: this.px,
      py: this.py,
      explored: this.exploredTiles
    };
  }
}

export { RARITY_META };

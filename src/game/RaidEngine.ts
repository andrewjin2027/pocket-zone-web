import {
  TILE_SIZE,
  drawPixelContainer,
  drawPixelEnemy,
  drawPixelExtractionZone,
  drawPixelStalker,
  getPropSprite,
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
  consumeReserveAmmoByPreference,
  countReserveAmmo,
  createItemStack,
  ensureGridLayout,
  getAvailableAmmoIdsForCaliber,
  getBackpackGridDims,
  getCombinedArtifactBonuses,
  getContainerGridDims,
  getCurrentCarryWeightKg,
  getDefaultAmmoIdForCaliber,
  getItemDurabilityNums,
  getItemGridSize,
  getMaxCarryWeightKg,
  getMaxPlayerHp,
  getSafeBoxGridDims,
  getStackValueRubles,
  getWeaponCondition,
  layoutContainerGridRandomly,
  moveItemInSpatialGrid,
  persistSave,
  refundAmmoToInventory,
  rotateItemInSpatialGrid,
  syncDiscoveredTrophies,
  tryStoreInList,
  tryStoreInSpatialGrid
} from '../core/SaveManager';
import { getDistrictAtTile } from '../data/districts';
import { ITEMS, QUESTS, RARITY_META } from '../data/items';
import { RAID_EVENT_MODIFIERS, ROGUELIKE_PERKS, rollRoguelikePerkChoices } from '../data/roguelike';
import { AUTOPILOT_MODE_META, AutoPilotMode, RaidAutoPilot } from './AutoPilot';
import { AutoPilotRaidReport, saveAutoPilotReport } from './AutoPilotLogger';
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
  AlarmLevel,
  ContainerKind,
  EnemyKind,
  ExtractionPoint,
  ItemStack,
  KeycardTier,
  LootContainer,
  PlayerSave,
  RaidEventModifier,
  RaidSummary,
  RaidZoneConfig,
  RoguelikePerkDef,
  TileKind,
  WeaponClass,
  WeaponSlotKey,
  WorldProp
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
  blindTimer: number;
  flashCooldown: number;
  radarPingAlpha: number;
  lastSeenByPlayerSec: number;
  lastSeenX: number;
  lastSeenY: number;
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
  weaponClass?: WeaponClass;
  pierceLeft?: number;
  piercedEnemyIds?: number[];
  knockbackPx?: number;
  suppressSec?: number;
  isSteadyShot?: boolean;
  critChanceBonus?: number;
  specialKind?: 'acid' | 'sniper';
  tracerLen?: number;
  tracerWidth?: number;
  silenced?: boolean;
}

interface ThrownObject {
  kind: 'bolt' | 'grenade' | 'flashbang';
  fromEnemy?: boolean;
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
  isDowned: boolean;
  fakeHp: number;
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
  activeSlot: WeaponSlotKey;
  weaponName: string;
  weaponClass: WeaponClass | null;
  weaponDurability: number;
  weaponDurCur?: number;
  weaponDurMax?: number;
  weaponJammed: boolean;
  steadyAimLocked: boolean;
  weaponBurstTag: string;
  mag: number;
  magMax: number;
  reserveAmmo: number;
  loadedAmmoTag: string;
  loadedAmmoColor: string;
  hasAltAmmo: boolean;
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
  flashbangCount: number;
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
  threatLevel: number;
  enemyHpMult: number;
  enemyDmgMult: number;
  effectiveLootMult: number;
  lootMultCap: number;
  pendingPerkChoices: RoguelikePerkDef[];
  shieldHp: number;
  shieldMax: number;
  terrainInfo: { icon: string; name: string; effect: string; color: string } | null;
  districtInfo: { icon: string; name: string; shortTag: string; color: string } | null;
  activeAlarm: { level: AlarmLevel; label: string; timeLeft: number } | null;
  radarJammed: boolean;
  weatherClock: { timeStr: string; icon: string; label: string; tempC: number };
  autopilotActive: boolean;
  autopilotMode: AutoPilotMode;
  autopilotStatus: string;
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
  private sprintExhausted = false;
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
  private bootsDistAccumPx = 0;
  private rubbleNoiseCooldown = 0;
  private lastShotTime = -10;
  // Tactile weapon-class gunfeel & dynamic pixel crosshair state
  private recoilHeat = 0; // 0..1 sustained fire bloom
  private continuousShots = 0;
  private lastFireElapsed = -10;
  private playerIsMoving = false;
  private playerIsSprinting = false;
  private stillTimer = 0;
  private currentDynamicSpreadDeg = 3.5;
  private hitmarkerTimer = 0;
  private hitmarkerMax = 0.14;
  private hitmarkerKind: 'hit' | 'armor' | 'crit' | 'kill' = 'hit';
  private steadyLockSoundPlayed = false;
  // Security Alarm, Flashbang Blind/Ghosting, and Circular Sweep Radar state
  private activeAlarm: { level: AlarmLevel; label: string; timer: number } | null = null;
  private flashBlindTimer = 0;
  private flashBlindMax = 1;
  private flashGhostTimer = 0;
  private flashGhostMax = 1;
  private flashGhostCanvas: HTMLCanvasElement | null = null;
  private radarSweepAngle = 0;
  private radarJamStrength = 0;
  private radarJamSoundTimer = 0;
  // Liminaut-inspired Atmospheric Lighting, Volumetric Fog & Ambient Life (leaves + flying crows!)
  private raidStartMinutes = 8 * 60 + 15; // In-raid starting clock minutes (0..1440)
  private fogTileCanvas: HTMLCanvasElement | null = null;
  private ambientMotes: Array<{ x: number; y: number; vx: number; vy: number; size: number; color: string; phase: number; kind: 'leaf' | 'dust' }> = [];
  private ambientCrows: Array<{ x: number; y: number; vx: number; vy: number; flapPhase: number; size: number }> = [];
  private crowSpawnTimer = 14;
  // Built-in 60 FPS Tactical AI Autopilot Script ([P] or HUD toggle!)
  private autoPilot = new RaidAutoPilot();
  private autopilotActive = false;
  // Performance caches: spatial prop buckets, pre-rendered glow sprites, weapon stats memo, zero-alloc vision poly & 15Hz HUD throttle
  private propBuckets: WorldProp[][] = [];
  private propBucketCols = 0;
  private propBucketRows = 0;
  private readonly PROP_BUCKET_TILES = 16;
  private visBehindProps: WorldProp[] = [];
  private visFrontProps: WorldProp[] = [];
  private visLightProps: WorldProp[] = [];
  private lampGlowCanvas: HTMLCanvasElement | null = null;
  private headlampGlowCanvas: HTMLCanvasElement | null = null;
  private radarGlowGreenCanvas: HTMLCanvasElement | null = null;
  private radarGlowRedCanvas: HTMLCanvasElement | null = null;
  private beamWarmCanvas: HTMLCanvasElement | null = null;
  private beamThermalCanvas: HTMLCanvasElement | null = null;
  private hurtVignetteCanvas: HTMLCanvasElement | null = null;
  private alarmVignetteCanvas: HTMLCanvasElement | null = null;
  // Static 16x16 terrain chunk cache (turns ~1400 tile draws/frame into 4-9 chunk blits!)
  private readonly TERRAIN_CHUNK_TILES = 16;
  private terrainChunks = new Map<number, HTMLCanvasElement>();
  // Cached 20Hz offscreen circular radar (removes ctx.clip & ~150 vector calls/frame from main canvas!)
  private radarCacheCanvas: HTMLCanvasElement | null = null;
  private radarCacheRadius = 0;
  private lastRadarRenderSec = -10;
  private radarDirty = true;
  // Vision polygon memoization (skips 66 raycasts when player hasn't moved/turned!)
  private visionPolyCount = 0;
  private visionCachePx = -99999;
  private visionCachePy = -99999;
  private visionCacheAng = -999;
  private visionCacheMaxDist = -1;
  private visionCacheFov = -1;
  private visionCacheNight = -1;
  private visionDirty = true;
  private lastExploredTx = -999;
  private lastExploredTy = -999;
  // Smooth dt low-pass filter & optional F3 performance telemetry
  private smoothDt = 1 / 60;
  private showPerfHud = false;
  private perfFps = 60;
  private perfUpdateMs = 0;
  private perfRenderMs = 0;
  private perfFrameCount = 0;
  private perfAccumSec = 0;
  private cachedWStatsKey = '';
  private cachedWStats: EffectiveWeaponStats | null = null;
  private visionPolyX = new Float32Array(128);
  private visionPolyY = new Float32Array(128);
  private visionRayOutX = 0;
  private visionRayOutY = 0;
  private hudSyncAccum = 0;
  private forceHudEmit = true;
  private activeWeaponSlot: WeaponSlotKey = 'primary';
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
  private isDowned = false;
  private fakeHp = 0;
  private pendingDeathReason = '';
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
  private respawnQueue: Array<{
    kind: EnemyKind;
    x: number;
    y: number;
    patrolCenterX: number;
    patrolCenterY: number;
    timer: number;
  }> = [];
  private initialEnemyCount = 0;
  private darkSpawnTimer = 32;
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
  private perkChargeMax = 120;
  private perksPickedCount = 0;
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
    this.ctx = (canvas.getContext('2d', { alpha: false }) ?? canvas.getContext('2d'))!;
    this.input = input;
    this.sound = sound;
    this.save = save;
    this.onHudSync = callbacks.onHudSync;
    this.onRaidFinish = callbacks.onRaidFinish;

    this.resizeCanvas();
    window.addEventListener('resize', this.resizeCanvas);
    window.addEventListener('keydown', this.handlePerfHotkey);
  }

  private handlePerfHotkey = (e: KeyboardEvent): void => {
    if (e.code === 'F3' && this.running) {
      e.preventDefault();
      this.showPerfHud = !this.showPerfHud;
    }
  };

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
    this.buildPropBuckets();
    this.initGlowSpriteCaches();
    this.terrainChunks.clear();
    this.radarDirty = true;
    this.lastRadarRenderSec = -10;
    this.visionDirty = true;
    this.visionPolyCount = 0;
    this.lastExploredTx = -999;
    this.lastExploredTy = -999;
    this.smoothDt = 1 / 60;
    this.perfFrameCount = 0;
    this.perfAccumSec = 0;
    this.cachedWStatsKey = '';
    this.cachedWStats = null;
    this.hudSyncAccum = 0;
    this.forceHudEmit = true;
    this.exploredTiles = new Uint8Array(this.map.width * this.map.height);
    this.roomRoofAlpha = this.map.rooms.map(() => 1.0);

    // Reset Roguelike run state & roll opening 3-choose-1 perk!
    this.perkStacks = {};
    this.perkCharge = 0;
    this.perkChargeMax = 120;
    this.perksPickedCount = 0;
    this.shieldHp = 0;
    this.shieldRegenTimer = 0;
    this.pendingPerkChoices = rollRoguelikePerkChoices(this.perkStacks, 3);

    this.px = this.map.playerStart.x;
    this.py = this.map.playerStart.y;
    this.camX = this.px;
    this.camY = this.py;
    this.prebakeInitialTerrainChunks();
    this.aimAngle = -Math.PI * 0.25;

    this.maxHp = getMaxPlayerHp(this.save);
    this.hp = this.maxHp;
    this.stamina = 100;
    this.sprintExhausted = false;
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
    this.activeAlarm = null;
    this.flashBlindTimer = 0;
    this.flashBlindMax = 1;
    this.flashGhostTimer = 0;
    this.flashGhostMax = 1;
    this.radarSweepAngle = 0;
    this.radarJamStrength = 0;
    this.radarJamSoundTimer = 0;

    // Roll atmospheric starting time-of-day (Overcast Morning / Misty Dusk / Deep Atmospheric Night!)
    if (this.activeEvent?.id === 'ev_clear_patrol') {
      this.raidStartMinutes = 7 * 60 + 45; // Crisp morning overcast 07:45
    } else if (this.activeEvent?.id === 'ev_rad_fog') {
      this.raidStartMinutes = 17 * 60 + 15; // Eerie misty dusk 17:15
    } else if (this.activeEvent?.id === 'ev_blood_moon') {
      this.raidStartMinutes = 20 * 60 + 30; // Deep atmospheric night 20:30
    } else {
      const presets = [8 * 60 + 10, 16 * 60 + 45, 20 * 60 + 10];
      this.raidStartMinutes = presets[Math.floor(Math.random() * presets.length)];
    }
    this.initAmbientLife();
    this.ensureFogTexture();
    this.autoPilot.reset();
    this.autopilotActive = false;
    this.activeWeaponSlot = this.save.loadout.primary
      ? 'primary'
      : this.save.loadout.secondary
        ? 'secondary'
        : 'tertiary';
    this.fireCooldown = 0;
    this.reloadTimer = 0;
    this.weaponJammed = false;
    this.clearingJam = false;
    this.medTimer = 0;
    this.medTargetUid = null;
    this.muzzleFlashTimer = 0;
    this.hurtFlashTimer = 0;
    this.isDowned = false;
    this.fakeHp = 0;
    this.pendingDeathReason = '';
    this.camShake = 0;

    this.elapsed = 0;
    this.raidTimeLeft = zone.raidDurationSec;
    this.openContainer = null;
    this.searchProgressTimer = 0;
    this.bagOpen = false;
    this.bigMapOpen = false;
    this.activeExtract = null;
    this.extractTimer = 0;
    this.recoilHeat = 0;
    this.continuousShots = 0;
    this.lastFireElapsed = -10;
    this.playerIsMoving = false;
    this.playerIsSprinting = false;
    this.stillTimer = 0;
    this.currentDynamicSpreadDeg = 3.5;
    this.hitmarkerTimer = 0;
    this.hitmarkerKind = 'hit';
    this.steadyLockSoundPlayed = false;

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
    this.respawnQueue = [];
    this.initialEnemyCount = this.map.enemySeeds.length;
    this.darkSpawnTimer = (zone.id === 'cordon' ? 40 : 30) + Math.random() * 14;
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
    this.terrainChunks.clear();
    cancelAnimationFrame(this.rafId);
  }

  public closeOverlays(): void {
    this.openContainer = null;
    this.bagOpen = false;
    this.bigMapOpen = false;
    this.forceHudEmit = true;
  }

  public toggleBag(): void {
    this.openContainer = null;
    this.bigMapOpen = false;
    this.bagOpen = !this.bagOpen;
    this.forceHudEmit = true;
    this.sound.playUiClick();
  }

  public toggleBigMap(): void {
    this.openContainer = null;
    this.bagOpen = false;
    this.bigMapOpen = !this.bigMapOpen;
    this.forceHudEmit = true;
    this.sound.playUiClick();
  }

  public getAutoPilotMode(): AutoPilotMode {
    return this.autoPilot.mode;
  }

  public setAutoPilotMode(mode: AutoPilotMode): void {
    this.autoPilot.setMode(mode);
    const meta = AUTOPILOT_MODE_META[mode];
    if (this.autoPilot.logger.activeInRaid) {
      this.autoPilot.logger.log(this.elapsed, 'state', `切换AI模式 → ${meta.label}`, { hp: this.hp });
    }
    this.pushToast(`🤖 AI代打模式已切换为【${meta.label}】：${meta.desc}`);
    this.forceHudEmit = true;
    this.sound.playUiClick();
  }

  public toggleAutopilot(): void {
    this.autopilotActive = !this.autopilotActive;
    this.forceHudEmit = true;
    if (this.autopilotActive) {
      if (!this.autoPilot.logger.activeInRaid) {
        this.autoPilot.reset();
      }
      const meta = AUTOPILOT_MODE_META[this.autoPilot.mode];
      this.autoPilot.logger.activeInRaid = true;
      this.autoPilot.logger.log(this.elapsed, 'state', `开启 AI 战术代打 (${meta.label})`, {
        hp: this.hp,
        x: this.px,
        y: this.py
      });
      this.bagOpen = false;
      this.bigMapOpen = false;
      this.pushToast(`🤖 已开启【AI战术代打 · ${meta.label}】！按 [P] 或点右上角随时停止！`);
    } else {
      if (this.autoPilot.logger.activeInRaid) {
        this.autoPilot.logger.log(this.elapsed, 'state', '切回手动控制', { hp: this.hp, x: this.px, y: this.py });
      }
      this.pushToast('🎮 已切回手动控制！');
    }
    this.sound.playUiClick();
  }

  public swapWeaponSlot(target?: WeaponSlotKey): void {
    const order: WeaponSlotKey[] = ['primary', 'secondary', 'tertiary'];
    const occupied = order.filter((k) => Boolean(this.save.loadout[k]));
    if (occupied.length <= 1) {
      if (occupied.length === 1) this.activeWeaponSlot = occupied[0];
      return;
    }
    let next: WeaponSlotKey;
    if (target && this.save.loadout[target]) {
      next = target;
    } else {
      const curIdx = occupied.indexOf(this.activeWeaponSlot);
      next = occupied[(curIdx + 1) % occupied.length];
    }
    if (next === this.activeWeaponSlot) return;
    this.activeWeaponSlot = next;
    this.reloadTimer = 0;
    this.weaponJammed = false;
    this.clearingJam = false;
    this.forceHudEmit = true;
    this.sound.playUiClick();
  }

  private findUsableBagWeapons(): Array<{
    list: ItemStack[];
    index: number;
    stack: ItemStack;
    score: number;
    source: 'backpack' | 'pockets';
  }> {
    const out: Array<{
      list: ItemStack[];
      index: number;
      stack: ItemStack;
      score: number;
      source: 'backpack' | 'pockets';
    }> = [];
    const scan = (list: ItemStack[], source: 'backpack' | 'pockets') => {
      for (let i = 0; i < list.length; i++) {
        const st = list[i];
        const def = ITEMS[st.itemId];
        if (!def?.weapon) continue;
        const eff = computeWeaponStats(st);
        if (!eff) continue;
        const mag = st.mag ?? 0;
        const res = countReserveAmmo(this.save, eff.caliber);
        if (mag <= 0 && res <= 0) continue;
        const score = (mag > 0 ? 1000 : 0) + def.price * 0.02 + mag * 4 + Math.min(res, 120);
        out.push({ list, index: i, stack: st, score, source });
      }
    };
    scan(this.save.backpackItems, 'backpack');
    scan(this.save.pocketSlots, 'pockets');
    out.sort((a, b) => b.score - a.score);
    return out;
  }

  public equipBackupWeaponFromBag(): boolean {
    const candidates = this.findUsableBagWeapons();
    if (candidates.length === 0) return false;
    const pick = candidates[0];
    const pickedStack = pick.list.splice(pick.index, 1)[0];
    const pickedDef = ITEMS[pickedStack.itemId];
    const slotKey: WeaponSlotKey =
      !this.save.loadout.primary
        ? 'primary'
        : !this.save.loadout.secondary
          ? 'secondary'
          : !this.save.loadout.tertiary
            ? 'tertiary'
            : this.activeWeaponSlot;
    const displaced = this.save.loadout[slotKey];

    // Equip usable weapon cleanly (clear stale grid coords)
    pickedStack.gridX = undefined;
    pickedStack.gridY = undefined;
    pickedStack.rotated = false;
    this.save.loadout[slotKey] = pickedStack;
    this.activeWeaponSlot = slotKey;

    // Safely store the dry displaced weapon in another empty loadout slot, pocket, or backpack!
    if (displaced) {
      const emptySlot = (['primary', 'secondary', 'tertiary'] as WeaponSlotKey[]).find(
        (k) => k !== slotKey && !this.save.loadout[k]
      );
      if (emptySlot) {
        this.save.loadout[emptySlot] = displaced;
      } else {
        const bpD = getBackpackGridDims(this.save);
        const putBack =
          pick.source === 'pockets' && this.save.pocketSlots.length < 4
            ? (this.save.pocketSlots.push(displaced), true)
            : tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, displaced);
        if (!putBack) {
          // Force repack so the dry weapon is NEVER lost on swap!
          this.save.backpackItems.push(displaced);
          autoPackSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows);
        }
      }
    }

    this.reloadTimer = 0;
    this.weaponJammed = false;
    this.clearingJam = false;
    this.cachedWStatsKey = '';
    this.forceHudEmit = true;
    this.sound.playUiClick();
    this.pushToast(`🎒 弹药耗尽，自动换装背包武器【${pickedDef?.cnName ?? '备用枪械'}】！`);
    return true;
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
   * [F] Quick Loot-All inside an open container: grabs all currently revealed items that fit,
   * and auto-closes the container if completely emptied!
   */
  public lootAllInspectedFromOpenContainer(): void {
    this.forceHudEmit = true;
    if (!this.openContainer) return;
    const inspectedUids = this.openContainer.items.filter((i) => i.inspected).map((i) => i.uid);
    if (inspectedUids.length === 0) {
      if (this.openContainer.items.length === 0) {
        this.openContainer = null;
        this.sound.playUiClick();
      } else {
        this.sound.playUiClick();
        this.pushToast('🔍 物资正在鉴定中，鉴定显现后按 [F] 一键全拿！');
      }
      return;
    }

    let pickedCount = 0;
    let skippedFull = 0;
    const bpD = getBackpackGridDims(this.save);

    for (const uid of inspectedUids) {
      if (!this.openContainer) break;
      const idx = this.openContainer.items.findIndex((i) => i.uid === uid);
      if (idx === -1) continue;
      const stack = this.openContainer.items[idx];
      const def = ITEMS[stack.itemId];
      if (!def) continue;

      // Auto-equip useful armor / backpack / artifact if that loadout slot is currently empty!
      if (def.category === 'armor' && !this.save.loadout.armor) {
        this.save.loadout.armor = { ...stack, inspected: true };
        this.openContainer.items.splice(idx, 1);
        pickedCount++;
        this.pushToast(`🦺 已自动穿戴护甲：${def.cnName}`);
        continue;
      }
      if (def.category === 'helmet' && !this.save.loadout.helmet) {
        this.save.loadout.helmet = { ...stack, inspected: true };
        this.openContainer.items.splice(idx, 1);
        pickedCount++;
        this.pushToast(`🪖 已自动佩戴头盔：${def.cnName}`);
        continue;
      }
      if (def.category === 'boots' && !this.save.loadout.boots) {
        this.save.loadout.boots = { ...stack, inspected: true };
        this.openContainer.items.splice(idx, 1);
        pickedCount++;
        this.pushToast(`🥾 已自动穿戴战靴：${def.cnName}`);
        continue;
      }
      if (def.category === 'gloves' && !this.save.loadout.gloves) {
        this.save.loadout.gloves = { ...stack, inspected: true };
        this.openContainer.items.splice(idx, 1);
        pickedCount++;
        this.pushToast(`🧤 已自动佩戴手套：${def.cnName}`);
        continue;
      }
      if (def.category === 'backpack' && !this.save.loadout.backpack) {
        this.save.loadout.backpack = { ...stack, inspected: true };
        this.openContainer.items.splice(idx, 1);
        pickedCount++;
        this.pushToast(`🎒 已自动背上背包：${def.cnName}`);
        continue;
      }
      if (def.category === 'artifact' && !this.save.loadout.artifact1) {
        this.save.loadout.artifact1 = { ...stack, inspected: true };
        this.openContainer.items.splice(idx, 1);
        pickedCount++;
        this.pushToast(`✨ 已自动佩戴神器：${def.cnName}`);
        continue;
      }

      if (tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, stack)) {
        this.openContainer.items.splice(idx, 1);
        pickedCount++;
      } else if (tryStoreInList(this.save.pocketSlots, 4, stack)) {
        this.openContainer.items.splice(idx, 1);
        pickedCount++;
      } else {
        skippedFull++;
      }
    }

    if (pickedCount > 0) {
      this.sound.playPickup(false);
    }
    if (skippedFull > 0) {
      this.sound.playError();
      this.pushToast(
        pickedCount > 0
          ? `🎒 已拾取 ${pickedCount} 件，剩余 ${skippedFull} 件因背包空间不足留在箱内`
          : '⚠️ 背包格子空间不足！可旋转腾位或先拖入安全箱'
      );
    }

    if (this.openContainer && this.openContainer.items.length === 0) {
      this.openContainer = null;
    }
  }

  /**
   * AutoPilot smart loot triage considering exact 2D grid footprints (w × h):
   * 1. Packs Safe Box & Backpack and prioritizes highest value-per-cell items first.
   * 2. If the backpack is full, safely swaps out lower-value / bulky unused items
   *    (placing them back into the container so nothing vanishes!) to secure high-value finds.
   * Never drops keycards, artifacts, mythic/legendary loot, blueprints, active-gun ammo, or essential meds.
   */
  public smartLootAndTriageOpenContainer(): number {
    if (!this.openContainer) return 0;
    const bpD = getBackpackGridDims(this.save);
    const activeCalibers = new Set<string>();
    for (const eq of [this.save.loadout.primary, this.save.loadout.secondary, this.save.loadout.tertiary]) {
      const cal = eq ? ITEMS[eq.itemId]?.weapon?.caliber : undefined;
      if (cal) activeCalibers.add(cal);
    }

    const totalCarriedMeds = () =>
      [...this.save.pocketSlots, ...this.save.backpackItems]
        .filter((st) => ITEMS[st.itemId]?.category === 'med')
        .reduce((sum, st) => sum + st.count, 0);

    const scoreLootValuePerCell = (st: ItemStack, isInBag: boolean): number => {
      const def = ITEMS[st.itemId];
      if (!def) return -1;
      const sz = getItemGridSize(st.itemId, false);
      const cells = Math.max(1, sz.w * sz.h);
      const unitVal = getStackValueRubles(st) / cells;

      if (def.category === 'keycard') return 1_000_000 + unitVal;
      if (def.rarity === 'mythic') return 500_000 + unitVal;
      if (def.category === 'artifact') return 300_000 + unitVal;
      if (def.rarity === 'legendary') return 160_000 + unitVal;
      if (def.id === 'blueprint_frag') return 130_000 + unitVal;
      if (def.id === 'precision_alloy') return 45_000 + unitVal;
      if (def.rarity === 'epic') return 40_000 + unitVal;
      if (def.category === 'ammo' && def.caliber && activeCalibers.has(def.caliber)) {
        // Protect ammo matching equipped weapons!
        return 22_000 + unitVal;
      }
      if (def.category === 'med') {
        // Protect essential meds when running low; excess cheap meds can be traded for high-value loot
        if (isInBag && totalCarriedMeds() <= 2) return 28_000 + unitVal;
        return (def.rarity === 'rare' ? 14_000 : 3_200) + unitVal;
      }
      if (def.id === 'gun_parts') return 9_500 + unitVal;
      if (def.category === 'attachment') return (def.rarity === 'rare' ? 16_000 : 7_500) + unitVal;
      if (def.category === 'valuable') return (def.rarity === 'rare' ? 9_000 : 2_000) + unitVal;
      if (def.category === 'weapon') return unitVal; // Bulky guns evaluated strictly by ₽/cell!
      if (def.category === 'ammo') return unitVal * 0.75; // Unused caliber ammo is easy swap fodder
      return unitVal;
    };

    const isProtectedItem = (st: ItemStack): boolean => {
      const def = ITEMS[st.itemId];
      if (!def) return true;
      if (
        def.category === 'keycard' ||
        def.category === 'artifact' ||
        def.rarity === 'mythic' ||
        def.rarity === 'legendary' ||
        def.id === 'blueprint_frag'
      ) {
        return true;
      }
      if (def.category === 'ammo' && def.caliber && activeCalibers.has(def.caliber)) return true;
      if (def.category === 'med' && totalCarriedMeds() <= 2) return true;
      return false;
    };

    // 1. Pre-sort open container so highest value-per-cell items are grabbed first when space is tight
    this.openContainer.items.sort((a, b) => scoreLootValuePerCell(b, false) - scoreLootValuePerCell(a, false));

    // Grab everything that fits naturally (auto-equips empty armor/backpack/artifact slots too)
    this.lootAllInspectedFromOpenContainer();
    this.optimizeSafeBoxAndBackpack(false);

    if (!this.openContainer || this.openContainer.items.length === 0) return 0;

    // 2. Value-per-cell Swap / Drop Triage for remaining revealed items that didn't fit!
    let swappedCount = 0;
    const remaining = [...this.openContainer.items]
      .filter((st) => st.inspected)
      .sort((a, b) => scoreLootValuePerCell(b, false) - scoreLootValuePerCell(a, false));

    for (const cand of remaining) {
      if (!this.openContainer) break;
      const candIdx = this.openContainer.items.findIndex((x) => x.uid === cand.uid);
      if (candIdx === -1) continue;
      const candDef = ITEMS[cand.itemId];
      if (!candDef) continue;

      const candClone: ItemStack = { ...cand, gridX: undefined, gridY: undefined, rotated: false };
      if (tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, candClone)) {
        this.openContainer.items.splice(candIdx, 1);
        this.optimizeSafeBoxAndBackpack(false);
        continue;
      }

      const candScore = scoreLootValuePerCell(cand, false);
      const candVal = getStackValueRubles(cand);
      const isMustHave =
        candDef.category === 'keycard' ||
        candDef.category === 'artifact' ||
        candDef.rarity === 'mythic' ||
        candDef.rarity === 'legendary' ||
        candDef.id === 'blueprint_frag';

      // Build droppable backpack candidates sorted from LOWEST value-per-cell first
      const droppables = this.save.backpackItems
        .filter((st) => !isProtectedItem(st))
        .map((st) => ({
          st,
          score: scoreLootValuePerCell(st, true),
          val: getStackValueRubles(st),
          cells: Math.max(1, getItemGridSize(st.itemId, false).w * getItemGridSize(st.itemId, false).h)
        }))
        .filter((d) => isMustHave || d.score * 1.15 < candScore)
        .sort((a, b) => a.score - b.score);

      if (droppables.length === 0) continue;

      // Simulate dropping the lowest-value items until cand ACTUALLY fits the 2D grid after packing!
      const dropUids = new Set<string>();
      const dropNames: string[] = [];
      let droppedVal = 0;
      let canFit = false;

      for (const d of droppables) {
        dropUids.add(d.st.uid);
        dropNames.push(ITEMS[d.st.itemId]?.cnName ?? d.st.itemId);
        droppedVal += d.val;

        const simBag = this.save.backpackItems
          .filter((x) => !dropUids.has(x.uid))
          .map((x) => ({ ...x }));
        autoPackSpatialGrid(simBag, bpD.cols, bpD.rows);
        const simCand: ItemStack = { ...cand, gridX: undefined, gridY: undefined, rotated: false };
        if (tryStoreInSpatialGrid(simBag, bpD.cols, bpD.rows, simCand)) {
          canFit = true;
          break;
        }
        // Avoid gutting half the backpack for a mediocre item
        if (dropUids.size >= 4 && !isMustHave) break;
      }

      if (!canFit) continue;
      if (!isMustHave && candVal <= droppedVal) continue;

      // Commit the real swap: return dropped low-value items into the open container (never deleted!)
      for (let i = this.save.backpackItems.length - 1; i >= 0; i--) {
        if (dropUids.has(this.save.backpackItems[i].uid)) {
          const [removed] = this.save.backpackItems.splice(i, 1);
          this.openContainer.items.push({ ...removed, inspected: true, gridX: undefined, gridY: undefined, rotated: false });
        }
      }
      autoPackSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows);
      const placed: ItemStack = { ...cand, gridX: undefined, gridY: undefined, rotated: false };
      if (tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, placed)) {
        const rmIdx = this.openContainer.items.findIndex((x) => x.uid === cand.uid);
        if (rmIdx !== -1) this.openContainer.items.splice(rmIdx, 1);
        swappedCount++;
        this.sound.playPickup(false);
        this.pushToast(
          `♻️ 腾格换装：丢弃【${dropNames.slice(0, 2).join('、')}${dropNames.length > 2 ? '等' : ''}】→ 拿下【${candDef.cnName}】！`
        );
        this.optimizeSafeBoxAndBackpack(false);
      }
    }

    if (this.openContainer && this.openContainer.items.length === 0) {
      this.openContainer = null;
    }
    return swappedCount;
  }

  /**
   * Smartly packs both Safe Box & Backpack grids (merging duplicate stacks & closing holes),
   * then fills empty Safe Box cells with highest value-per-cell non-ammo items and swaps out
   * cheaper items whenever a higher-value find is sitting in the backpack!
   */
  public optimizeSafeBoxAndBackpack(announce = true): { moved: number; swapped: number } {
    const bpD = getBackpackGridDims(this.save);
    const safeD = getSafeBoxGridDims(this.save);
    autoPackSpatialGrid(this.save.safeBoxItems, safeD.cols, safeD.rows);
    autoPackSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows);

    const safePriorityScore = (st: ItemStack): number => {
      const def = ITEMS[st.itemId];
      if (!def) return -1;
      // Never auto-hide usable ammo or throwables inside Safe Box (consumeReserveAmmo reads pocket/backpack!)
      if (def.category === 'ammo' || def.category === 'throwable') return -1;
      const sz = getItemGridSize(st.itemId, false);
      const cells = Math.max(1, sz.w * sz.h);
      const unitVal = getStackValueRubles(st) / cells;
      let bonus = 0;
      if (def.category === 'keycard') bonus = 1_000_000;
      else if (def.rarity === 'mythic') bonus = 500_000;
      else if (def.category === 'artifact') bonus = 300_000;
      else if (def.rarity === 'legendary') bonus = 100_000;
      else if (def.rarity === 'epic') bonus = 40_000;
      else if (def.category === 'valuable') bonus = 12_000;
      else if (def.category === 'attachment') bonus = 6_000;
      return bonus + unitVal;
    };

    let moved = 0;
    let swapped = 0;

    // 1. Move highest value-per-cell items from Backpack into ANY free Safe Box slots!
    const bpCandidates = [...this.save.backpackItems]
      .filter((st) => safePriorityScore(st) > 0)
      .sort((a, b) => safePriorityScore(b) - safePriorityScore(a));

    for (const st of bpCandidates) {
      const idx = this.save.backpackItems.findIndex((x) => x.uid === st.uid);
      if (idx === -1) continue;
      const clone: ItemStack = { ...st, gridX: undefined, gridY: undefined, rotated: false };
      if (tryStoreInSpatialGrid(this.save.safeBoxItems, safeD.cols, safeD.rows, clone)) {
        this.save.backpackItems.splice(idx, 1);
        moved++;
      }
    }

    // 2. Smart Swap: replace lowest-value Safe Box item if Backpack holds something strictly more valuable!
    for (let guard = 0; guard < 4; guard++) {
      const bestBp = [...this.save.backpackItems]
        .filter((st) => safePriorityScore(st) > 0)
        .sort((a, b) => safePriorityScore(b) - safePriorityScore(a))[0];
      const worstSafe = [...this.save.safeBoxItems].sort(
        (a, b) => safePriorityScore(a) - safePriorityScore(b)
      )[0];
      if (!bestBp || !worstSafe) break;
      if (safePriorityScore(bestBp) <= safePriorityScore(worstSafe) * 1.15) break;

      const bpSz = getItemGridSize(bestBp.itemId, false);
      const safeSz = getItemGridSize(worstSafe.itemId, false);
      if (bpSz.w * bpSz.h > safeD.cols * safeD.rows) break;
      // Only perform clean swap if footprints match or replacement isn't larger than evicted item
      if (bpSz.w * bpSz.h > safeSz.w * safeSz.h) break;

      const bIdx = this.save.backpackItems.findIndex((x) => x.uid === bestBp.uid);
      const sIdx = this.save.safeBoxItems.findIndex((x) => x.uid === worstSafe.uid);
      if (bIdx === -1 || sIdx === -1) break;

      const bpCopy: ItemStack = { ...bestBp, gridX: undefined, gridY: undefined, rotated: false };
      const safeCopy: ItemStack = { ...worstSafe, gridX: undefined, gridY: undefined, rotated: false };
      this.save.backpackItems.splice(bIdx, 1);
      this.save.safeBoxItems.splice(sIdx, 1);

      const safeOk = tryStoreInSpatialGrid(this.save.safeBoxItems, safeD.cols, safeD.rows, bpCopy);
      const bpOk = tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, safeCopy);
      if (!safeOk || !bpOk) {
        // Roll back cleanly if geometry prevented swapping
        if (safeOk) {
          const ri = this.save.safeBoxItems.findIndex((x) => x.uid === bpCopy.uid);
          if (ri !== -1) this.save.safeBoxItems.splice(ri, 1);
        }
        if (bpOk) {
          const ri = this.save.backpackItems.findIndex((x) => x.uid === safeCopy.uid);
          if (ri !== -1) this.save.backpackItems.splice(ri, 1);
        }
        this.save.backpackItems.push(bestBp);
        this.save.safeBoxItems.push(worstSafe);
        break;
      }
      swapped++;
    }

    autoPackSpatialGrid(this.save.safeBoxItems, safeD.cols, safeD.rows);
    autoPackSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows);

    if (announce && (moved > 0 || swapped > 0)) {
      this.pushToast(
        `🔒 智能整包：移入安全箱 ${moved} 件${swapped > 0 ? ` · 置换更高价 ${swapped} 件` : ''}，已紧缩整理网格`
      );
    }
    return { moved, swapped };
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
    this.forceHudEmit = true;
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
    preferWeaponSlot?: WeaponSlotKey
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
      } else if (!this.save.loadout.primary) {
        slotKey = 'primary';
      } else if (!this.save.loadout.secondary) {
        slotKey = 'secondary';
      } else if (!this.save.loadout.tertiary) {
        slotKey = 'tertiary';
      } else {
        slotKey = this.activeWeaponSlot;
      }
    } else if (def.category === 'armor') {
      slotKey = 'armor';
    } else if (def.category === 'helmet') {
      slotKey = 'helmet';
    } else if (def.category === 'boots') {
      slotKey = 'boots';
    } else if (def.category === 'gloves') {
      slotKey = 'gloves';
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

    if (slotKey === 'primary' || slotKey === 'secondary' || slotKey === 'tertiary') {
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
    this.forceHudEmit = true;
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
    this.forceHudEmit = true;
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

  private buildAndSaveAutoPilotReport(
    zone: RaidZoneConfig,
    outcome: 'extracted' | 'kia' | 'mia',
    outcomeReason: string
  ): AutoPilotRaidReport | undefined {
    if (!this.autoPilot.logger.activeInRaid) return undefined;
    const report = this.autoPilot.buildRaidReport({
      zoneId: zone.id,
      zoneName: zone.cnName,
      outcome,
      outcomeReason,
      durationSec: this.elapsed,
      killsZombies: this.killsZombies,
      killsBandits: this.killsBandits,
      killsBoss: this.killsBoss
    });
    saveAutoPilotReport(report);
    return report;
  }

  public abortRaidToBunker(): void {
    if (!this.zone) return;
    const zone = this.zone;
    const autopilotReport = this.buildAndSaveAutoPilotReport(zone, 'mia', '中途放弃撤离');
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
        : '中途放弃任务，仅安全箱内物资带回地堡',
      autopilotReport
    });
  }

  public chooseRoguelikePerk(perkId: string): void {
    const picked = this.pendingPerkChoices.find((p) => p.id === perkId);
    if (!picked) return;
    this.forceHudEmit = true;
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
      const bonusMult = this.getEffectiveLootMult();
      for (const c of this.map.containers) {
        if (!c.openedOnce && c.kind === 'iron_safe') {
          const extra = rollContainerLoot(c.kind, bonusMult, this.zone.id);
          if (extra.length > 0) c.items.push(extra[0]);
        }
      }
    }

    // Infinite Mutation Escalation (starting from Lv.2 / threat >= 1):
    // Each extra mutation strengthens enemies, adds a dark-edge surge, and boosts zone-capped loot!
    const threat = this.getMutationThreatLevel();
    if (threat >= 1 && this.map && this.zone) {
      this.applyMutationEscalation(threat);
      const mult = this.getEffectiveLootMult();
      const cap = this.getZoneLootMultCap();
      const atCap = mult >= cap - 0.01;
      const eMult = this.getMutationEnemyMultipliers();
      this.pushToast(
        `⚡ 突变 Lv.${this.perksPickedCount}【${picked.icon} ${picked.cnName}】｜ 威胁+${threat} (敌HP×${eMult.hp.toFixed(2)}/伤×${eMult.dmg.toFixed(2)}) · 掉率×${mult.toFixed(2)}${atCap ? '(已达本图上限)' : ''}`
      );
    } else {
      this.pushToast(`⚡ 激活肉鸽天赋：【${picked.icon} ${picked.cnName}】(${picked.summary})`);
    }
  }

  private getMutationThreatLevel(): number {
    return Math.max(0, this.perksPickedCount - 1);
  }

  private getMutationEnemyMultipliers(): { hp: number; dmg: number; spd: number } {
    const t = this.getMutationThreatLevel();
    return {
      hp: 1 + t * 0.1,
      dmg: Math.min(2.2, 1 + t * 0.05),
      spd: Math.min(1.35, 1 + t * 0.02)
    };
  }

  private getZoneLootMultCap(): number {
    const base = this.zone?.lootMultiplier ?? 1;
    switch (this.zone?.id) {
      case 'cordon':
        return 1.3;
      case 'swamp':
        return 1.65;
      case 'depot':
        return 2.3;
      case 'pripyat':
        return 3.1;
      case 'lab_x4':
        return 3.85;
      case 'cnpp':
        return 4.8;
      default:
        return +(base * 1.5).toFixed(2);
    }
  }

  private getEffectiveLootMult(): number {
    if (!this.zone) return 1;
    const t = this.getMutationThreatLevel();
    const step =
      this.zone.id === 'cordon'
        ? 0.1
        : this.zone.id === 'swamp'
          ? 0.12
          : this.zone.id === 'depot'
            ? 0.14
            : this.zone.id === 'pripyat'
              ? 0.16
              : this.zone.id === 'lab_x4'
                ? 0.18
                : 0.2;
    const raw = (this.zone.lootMultiplier + t * step) * (this.activeEvent?.lootMultBonus ?? 1);
    const cap = this.getZoneLootMultCap() * (this.activeEvent?.lootMultBonus ?? 1);
    return +Math.min(cap, raw).toFixed(2);
  }

  private applyMutationEscalation(threat: number): void {
    if (!this.map || !this.zone) return;

    // 1. Gently strengthen unalerted distant living enemies so old sectors scale up smoothly
    for (const e of this.enemies) {
      const isBoss = e.kind === 'boss_butcher' || e.kind === 'boss_warlord';
      if (isBoss) continue;
      if (Math.hypot(e.x - this.px, e.y - this.py) > 360) {
        const hpBoost = Math.round(e.maxHp * 0.06);
        e.maxHp += hpBoost;
        e.hp = Math.min(e.maxHp, e.hp + hpBoost);
        e.damage = Math.max(e.damage + 1, Math.round(e.damage * 1.03));
      }
    }

    // 2. Spawn an immediate dark-edge reinforcement surge outside player LOS
    const surgeCount = Math.min(4, 2 + Math.floor(threat / 3));
    this.spawnDarkEdgePack(surgeCount, threat);

    // 3. Upgrade up to 2 unopened containers with an extra zone-gated loot roll!
    const effMult = this.getEffectiveLootMult();
    const unopened = this.map.containers.filter((c) => !c.openedOnce && c.items.length < 7);
    for (let k = 0; k < Math.min(2, unopened.length); k++) {
      const target = unopened[Math.floor(Math.random() * unopened.length)];
      const bonus = rollContainerLoot(target.kind, effMult, this.zone.id);
      if (bonus.length > 0) target.items.push(bonus[0]);
    }
  }

  private perkCount(id: string): number {
    return this.perkStacks[id] ?? 0;
  }

  private getShieldMax(): number {
    return this.perkCount('perk_reactive_shield') * 16;
  }

  private addPerkCharge(amount: number): void {
    if (this.pendingPerkChoices.length > 0) return;
    this.perkCharge += amount;
    if (this.perkCharge >= this.perkChargeMax) {
      this.perkCharge = 0;
      this.perkChargeMax = Math.min(420, this.perkChargeMax + 45);
      const excludePerks = this.zone && this.zone.safeCount <= 0 ? ['perk_golden_eye'] : [];
      this.pendingPerkChoices = rollRoguelikePerkChoices(this.perkStacks, 3, excludePerks);
      if (this.pendingPerkChoices.length > 0) {
        this.openContainer = null;
        this.bagOpen = false;
        this.bigMapOpen = false;
        this.sound.playQuestComplete();
        this.pushToast(`☢️ 突变 Lv.${this.perksPickedCount + 1} 充能已满！（威胁将上升，奖励同步提升至本图上限）`);
      }
    }
  }

  private createEnemyInstance(
    kind: EnemyKind,
    x: number,
    y: number,
    patrolX = x,
    patrolY = y
  ): ActiveEnemy {
    const isCnpp = this.zone?.id === 'cnpp';
    const isLab = this.zone?.id === 'lab_x4';
    const mMult = this.getMutationEnemyMultipliers();
    const spdMult = (this.activeEvent?.id === 'ev_blood_moon' ? 1.1 : 1.0) * mMult.spd;
    const dmgMult = (this.activeEvent?.id === 'ev_blood_moon' ? 1.15 : 1.0) * mMult.dmg;
    const hpMult = mMult.hp;

    const statsTable: Record<
      EnemyKind,
      { hp: number; speed: number; dmg: number; range: number }
    > = {
      zombie: { hp: 68, speed: 66, dmg: 16, range: 28 },
      armored_zombie: { hp: 128, speed: 58, dmg: 22, range: 29 },
      spitter_zombie: { hp: 92, speed: 64, dmg: 13, range: 265 },
      boom_zombie: { hp: 82, speed: 94, dmg: 38, range: 52 },
      fast_hound: { hp: 52, speed: 128, dmg: 14, range: 26 },
      bandit: { hp: 96, speed: 82, dmg: 14, range: 290 },
      exo_sniper: { hp: 118, speed: 70, dmg: isCnpp ? 34 : 28, range: 420 },
      psi_stalker: { hp: isCnpp ? 175 : 145, speed: 102, dmg: 20, range: 36 },
      boss_butcher: { hp: isLab ? 620 : 520, speed: 78, dmg: 34, range: 38 },
      boss_warlord: { hp: isCnpp ? 780 : 640, speed: 86, dmg: isCnpp ? 20 : 17, range: 325 }
    };
    const st = statsTable[kind];
    return {
      id: this.nextEnemyId++,
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      angle: Math.random() * Math.PI * 2,
      hp: Math.round(st.hp * hpMult),
      maxHp: Math.round(st.hp * hpMult),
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
      targetX: patrolX,
      targetY: patrolY,
      patrolX,
      patrolY,
      groanTimer: 2 + Math.random() * 5,
      slowTimer: 0,
      blindTimer: 0,
      flashCooldown: 7 + Math.random() * 9,
      radarPingAlpha: 0,
      lastSeenByPlayerSec: -99,
      lastSeenX: x,
      lastSeenY: y,
      burstLeft: 0
    };
  }

  private spawnInitialEnemies(): void {
    if (!this.map || !this.zone) return;
    for (const seed of this.map.enemySeeds) {
      this.enemies.push(
        this.createEnemyInstance(seed.kind, seed.x, seed.y, seed.patrolCenterX, seed.patrolCenterY)
      );
    }
  }

  private triggerLootAlarm(level: AlarmLevel, sourceName: string): void {
    if (!this.map || !this.zone) return;
    this.sound.playAlarm(level);
    this.camShake = Math.max(this.camShake, level === 'lockdown' ? 7 : 4);

    const dur = level === 'lockdown' ? 12 : level === 'security' ? 8.5 : 5.0;
    const bannerLabel =
      level === 'lockdown'
        ? `☢️ 三级绝密封锁警报 · 【${sourceName}】引来精英追兵与首领猎杀！`
        : level === 'security'
          ? `🚨 二级军区安防警铃 · 【${sourceName}】已招来武装增援小队！`
          : `⚠️ 一级防盗蜂鸣 · 【${sourceName}】惊动了周边游荡敌人！`;

    this.activeAlarm = { level, label: bannerLabel, timer: dur };
    this.pushToast(bannerLabel);
    this.spawnFloatingPopup(
      this.px,
      this.py - 32,
      level === 'lockdown' ? '☢️ 触发封锁警报!' : level === 'security' ? '🚨 触发安防警铃!' : '⚠️ 触发防盗蜂鸣!',
      level === 'lockdown' ? '#ff3850' : level === 'security' ? '#ff8b3d' : '#ffd24c'
    );

    // 1. Alert existing enemies within level radius
    const alertRadius = level === 'lockdown' ? 1150 : level === 'security' ? 780 : 460;
    this.alertEnemiesBySound(this.px, this.py, alertRadius);

    // 2. Spawn Reinforcement Hunters on nearby walkable streets (340-520px away, outside immediate room)
    if (level === 'security' || level === 'lockdown') {
      const reinforceCount = level === 'lockdown' ? 4 : 2;
      const S = this.map.width;
      const ptx = Math.floor(this.px / TILE_SIZE);
      const pty = Math.floor(this.py / TILE_SIZE);
      for (let r = 0; r < reinforceCount; r++) {
        let sx = -1;
        let sy = -1;
        for (let tries = 0; tries < 90; tries++) {
          const ang = Math.random() * Math.PI * 2;
          const distTiles = 9 + Math.floor(Math.random() * 6);
          const tx = Math.max(4, Math.min(S - 5, Math.round(ptx + Math.cos(ang) * distTiles)));
          const ty = Math.max(4, Math.min(S - 5, Math.round(pty + Math.sin(ang) * distTiles)));
          if (this.map.roomIds[ty]?.[tx] !== -1) continue;
          const t = this.map.tiles[ty]?.[tx];
          if (!t || !isTileWalkable(t) || t === 'bridge') continue;
          sx = (tx + 0.5) * TILE_SIZE;
          sy = (ty + 0.5) * TILE_SIZE;
          break;
        }
        if (sx > 0 && sy > 0) {
          const rKind: EnemyKind =
            level === 'lockdown'
              ? r % 2 === 0
                ? 'bandit'
                : 'armored_zombie'
              : r === 0
                ? 'bandit'
                : 'armored_zombie';
          const hunter = this.createEnemyInstance(rKind, sx, sy, this.px, this.py);
          hunter.alertTimer = 26;
          hunter.targetX = this.px;
          hunter.targetY = this.py;
          hunter.radarPingAlpha = 1.0;
          this.enemies.push(hunter);
        }
      }
    }

    // 3. Lockdown (Level 3): Alert the living Zone Boss to actively hunt the player's alarm coordinates!
    if (level === 'lockdown') {
      const boss = this.enemies.find((e) => e.kind === 'boss_butcher' || e.kind === 'boss_warlord');
      if (boss) {
        boss.alertTimer = 45;
        boss.targetX = this.px;
        boss.targetY = this.py;
        boss.radarPingAlpha = 1.0;
        this.pushToast('☠️ 极度危险：区域首领已截获绝密追踪信号，正在全速赶来！');
      }
    }
  }

  private pushToast(text: string): void {
    this.toasts.unshift({ text, timer: 3.6 });
    if (this.toasts.length > 4) this.toasts.pop();
  }

  private loop = (now: number): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = Math.max(0.001, (now - this.lastTime) / 1000);
    this.lastTime = now;
    // Smooth browser rAF scheduling jitter while staying 100% locked to real time (eliminates "忽快忽慢"!)
    if (rawDt > 0.075) {
      this.smoothDt = 1 / 60;
    } else {
      const clamped = Math.min(0.036, rawDt);
      this.smoothDt = this.smoothDt * 0.65 + clamped * 0.35;
    }
    const dt = this.smoothDt;

    const t0 = performance.now();
    this.update(dt);
    const t1 = performance.now();
    this.render();
    const t2 = performance.now();

    this.perfUpdateMs = this.perfUpdateMs * 0.9 + (t1 - t0) * 0.1;
    this.perfRenderMs = this.perfRenderMs * 0.9 + (t2 - t1) * 0.1;
    this.perfFrameCount++;
    this.perfAccumSec += rawDt;
    if (this.perfAccumSec >= 0.4) {
      this.perfFps = Math.round(this.perfFrameCount / this.perfAccumSec);
      this.perfFrameCount = 0;
      this.perfAccumSec = 0;
    }
  };

  private update(dt: number): void {
    if (!this.map || !this.zone) return;
    let inp = this.input.poll();

    if (inp.autopilotToggleJustPressed) {
      this.toggleAutopilot();
    }

    // Pause combat & raid timer safely while the player picks a Roguelike 3-Choose-1 Perk!
    if (this.pendingPerkChoices.length > 0) {
      if (this.autopilotActive) {
        this.autoPilot.step(
          {
            dt,
            elapsed: this.elapsed,
            px: this.px,
            py: this.py,
            aimAngle: this.aimAngle,
            hp: this.hp,
            maxHp: this.maxHp,
            stamina: this.stamina,
            radiation: this.radiation,
            bleeding: this.bleeding,
            poisoned: this.poisonTimer > 0,
            medTimer: this.medTimer,
            reloadTimer: this.reloadTimer,
            weaponJammed: this.weaponJammed,
            raidTimeLeft: this.raidTimeLeft,
            activeMag: 0,
            activeEff: null,
            hasBackupWeaponWithAmmo: false,
            hasLongRangeBackup: false,
            hasBagWeaponWithAmmo: false,
            medTotalCount: 0,
            hpMedCount: 0,
            armorDur: 0,
            isDowned: this.isDowned,
            flashbangCount: 0,
            grenadeCount: 0,
            openContainer: null,
            pendingPerkChoices: this.pendingPerkChoices,
            map: this.map,
            save: this.save,
            enemies: [],
            thrown: [],
            hasLineOfSight: (x0, y0, x1, y1) => this.hasLineOfSight(x0, y0, x1, y1),
            canUnlockDoorTile: () => false,
            lootSafeItem: () => {},
            lootAllContainer: () => {},
            autoPackBackpack: () => {},
            closeOverlays: () => this.closeOverlays(),
            choosePerk: (id) => this.chooseRoguelikePerk(id),
            equipBackupWeaponFromBag: () => false
          },
          inp
        );
      }
      this.emitHudSnapshot(null, -1, 0);
      return;
    }

    // 60 FPS Native Tactical AI Autopilot Override (real-time dodging, aiming, furniture looting & extraction!)
    let botControlledAim = false;
    if (this.autopilotActive) {
      const botGun = this.getActiveWeaponStack();
      const botEff = this.getCachedWeaponStats(botGun);
      const activeKey: WeaponSlotKey = this.save.loadout[this.activeWeaponSlot]
        ? this.activeWeaponSlot
        : this.save.loadout.primary
          ? 'primary'
          : this.save.loadout.secondary
            ? 'secondary'
            : 'tertiary';
      const hasBackupWeaponWithAmmo = (['primary', 'secondary', 'tertiary'] as WeaponSlotKey[]).some((k) => {
        if (k === activeKey) return false;
        const sl = this.save.loadout[k];
        const slEff = sl ? computeWeaponStats(sl) : null;
        return Boolean(sl && slEff && ((sl.mag ?? 0) > 0 || countReserveAmmo(this.save, slEff.caliber) > 0));
      });
      let bestLongRangeSlot: WeaponSlotKey | null = null;
      let bestLongRangeScore = -1;
      for (const k of ['primary', 'secondary', 'tertiary'] as WeaponSlotKey[]) {
        if (k === activeKey) continue;
        const sl = this.save.loadout[k];
        const slEff = sl ? computeWeaponStats(sl) : null;
        if (!sl || !slEff) continue;
        if ((sl.mag ?? 0) <= 0 && countReserveAmmo(this.save, slEff.caliber) <= 0) continue;
        if (slEff.weaponClass === 'shotgun' && slEff.rangePx < 260) continue;
        const clsScore =
          slEff.weaponClass === 'ar'
            ? 500
            : slEff.weaponClass === 'lmg'
              ? 460
              : slEff.weaponClass === 'sniper'
                ? 420
                : slEff.weaponClass === 'smg'
                  ? 300
                  : slEff.weaponClass === 'pistol'
                    ? 180
                    : 240;
        const score = clsScore + slEff.rangePx * 0.5 + (sl.mag ?? 0) * 2;
        if (score > bestLongRangeScore) {
          bestLongRangeScore = score;
          bestLongRangeSlot = k;
        }
      }
      const hasBagWeaponWithAmmo = this.findUsableBagWeapons().length > 0;
      const medList = this.getAllCarryMeds();
      const medTotalCount = medList.reduce((s, i) => s + i.count, 0);
      const hpMedCount = medList
        .filter((i) => (ITEMS[i.itemId]?.med?.healHp ?? 0) > 0)
        .reduce((s, i) => s + i.count, 0);
      const flashbangCount = [...this.save.pocketSlots, ...this.save.backpackItems]
        .filter((i) => i.itemId === 'flashbang')
        .reduce((s, i) => s + i.count, 0);
      const grenadeCount = [...this.save.pocketSlots, ...this.save.backpackItems]
        .filter((i) => i.itemId === 'frag_grenade')
        .reduce((s, i) => s + i.count, 0);
      const hasThermal = Boolean(botEff?.hasThermal);
      const maxSeeDist = (botEff?.visionRangePx ?? 440) + 40;

      const botDecision = this.autoPilot.step(
        {
          dt,
          elapsed: this.elapsed,
          px: this.px,
          py: this.py,
          aimAngle: this.aimAngle,
          hp: this.hp,
          maxHp: this.maxHp,
          stamina: this.stamina,
          radiation: this.radiation,
          bleeding: this.bleeding,
          poisoned: this.poisonTimer > 0,
          medTimer: this.medTimer,
          reloadTimer: this.reloadTimer,
          weaponJammed: this.weaponJammed,
          raidTimeLeft: this.raidTimeLeft,
          activeMag: botGun?.mag ?? 0,
          activeEff: botEff,
          loadedAmmoId: botGun?.loadedAmmoId,
          hasBackupWeaponWithAmmo,
          hasLongRangeBackup: bestLongRangeSlot !== null,
          hasBagWeaponWithAmmo,
          medTotalCount,
          hpMedCount,
          armorDur: this.getActiveArmorResists().dur,
          isDowned: this.isDowned,
          flashbangCount,
          grenadeCount,
          openContainer: this.openContainer,
          pendingPerkChoices: this.pendingPerkChoices,
          map: this.map,
          save: this.save,
          enemies: this.enemies.map((e) => ({
            id: e.id,
            kind: e.kind,
            x: e.x,
            y: e.y,
            vx: e.vx,
            vy: e.vy,
            angle: e.angle,
            aimWindupTimer: e.aimWindupTimer,
            hp: e.hp,
            maxHp: e.maxHp,
            blindTimer: e.blindTimer,
            visible:
              Math.hypot(e.x - this.px, e.y - this.py) < maxSeeDist &&
              !this.isEnemyHiddenInGrassFromPlayer(e, hasThermal) &&
              this.hasLineOfSight(this.px, this.py, e.x, e.y)
          })),
          enemyBullets: this.bullets
            .filter((b) => b.fromBandit && Math.hypot(b.x - this.px, b.y - this.py) < 420)
            .map((b) => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, fromBandit: true })),
          thrown: this.thrown.map((t) => ({
            kind: t.kind,
            x: t.x,
            y: t.y,
            timer: t.timer,
            fromEnemy: t.fromEnemy
          })),
          hasLineOfSight: (x0, y0, x1, y1) => this.hasLineOfSight(x0, y0, x1, y1),
          canUnlockDoorTile: (tx, ty) => {
            const tier = this.getLockedDoorTier(this.map?.tiles[ty]?.[tx]);
            return Boolean(tier && this.findCarriedKeycard(tier));
          },
          lootSafeItem: (uid) => this.lootContainerItem(uid, true),
          lootAllContainer: () => {
            this.smartLootAndTriageOpenContainer();
          },
          autoPackBackpack: () => {
            this.optimizeSafeBoxAndBackpack(true);
          },
          closeOverlays: () => this.closeOverlays(),
          choosePerk: (id) => this.chooseRoguelikePerk(id),
          equipBackupWeaponFromBag: () => this.equipBackupWeaponFromBag(),
          swapToLongRangeWeapon: () => {
            if (!bestLongRangeSlot) return false;
            this.swapWeaponSlot(bestLongRangeSlot);
            return true;
          }
        },
        inp
      );
      inp = botDecision.input;
      // Smooth angular turn for natural aiming feel
      const diff = this.normalizeAngle(botDecision.aimAngle - this.aimAngle);
      this.aimAngle = this.normalizeAngle(this.aimAngle + diff * Math.min(1, dt * 14));
      botControlledAim = true;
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
    // Last-Stand Downed Fake-HP Bleedout: drains 10% of maxHp per second until healed back or killed!
    if (this.isDowned) {
      this.fakeHp -= this.maxHp * 0.1 * dt;
      if (this.fakeHp <= 0) {
        this.fakeHp = 0;
        this.handlePlayerDeath(this.pendingDeathReason || '濒死假血耗尽阵亡');
        return;
      }
    }
    if (this.boltCooldown > 0) this.boltCooldown -= dt;
    if (this.hitmarkerTimer > 0) this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - dt);
    if (this.camShake > 0) this.camShake = Math.max(0, this.camShake - dt * 18);

    // Per-class recoil heat decay & burst tracking (so pistols snap back instantly while AR/LMG feel weightier!)
    const activeStForFeel = this.getActiveWeaponStack();
    const activeEffForFeel = this.getCachedWeaponStats(activeStForFeel);
    const feelCls = activeEffForFeel?.weaponClass ?? 'pistol';
    const decayRate =
      feelCls === 'pistol' ? 3.2 : feelCls === 'smg' ? 2.1 : feelCls === 'sniper' ? 2.4 : feelCls === 'shotgun' ? 1.9 : feelCls === 'lmg' ? 1.15 : 1.7;
    if (this.recoilHeat > 0) {
      this.recoilHeat = Math.max(0, this.recoilHeat - dt * decayRate);
    }
    if (this.elapsed - this.lastFireElapsed > (feelCls === 'lmg' ? 0.42 : 0.28)) {
      this.continuousShots = 0;
    }
    if (activeEffForFeel) {
      this.currentDynamicSpreadDeg = this.computeEffectiveSpreadDeg(activeEffForFeel, getWeaponCondition(activeStForFeel));
    }
    if (this.activeAlarm) {
      this.activeAlarm.timer -= dt;
      if (this.activeAlarm.timer <= 0) this.activeAlarm = null;
    }
    if (this.flashBlindTimer > 0) {
      this.flashBlindTimer = Math.max(0, this.flashBlindTimer - dt);
    } else if (this.flashGhostTimer > 0) {
      // Double-vision ghosting decays AFTER the peak whiteout fades!
      this.flashGhostTimer = Math.max(0, this.flashGhostTimer - dt);
    }

    // Rotate Phosphor Green Radar Sweep Beam & Compute Boss EMP Radar Jamming!
    const prevSweep = this.radarSweepAngle;
    this.radarSweepAngle = (this.radarSweepAngle + dt * 1.9) % (Math.PI * 2);
    let maxJam = 0;
    for (const e of this.enemies) {
      const dToP = Math.hypot(e.x - this.px, e.y - this.py);
      if (e.kind === 'boss_butcher' || e.kind === 'boss_warlord') {
        const jamRange = e.alertTimer > 0 ? 680 : 520;
        if (dToP < jamRange) {
          maxJam = Math.max(maxJam, Math.min(1, 0.25 + (1 - dToP / jamRange) * 1.35));
        }
      } else if (e.kind === 'psi_stalker' && dToP < 280) {
        maxJam = Math.max(maxJam, Math.min(0.85, (1 - dToP / 280) * 1.05));
      }
      // Update phosphor radar ping fade & trigger bright ping when green sweep line passes over enemy!
      if (e.radarPingAlpha > 0) {
        e.radarPingAlpha = Math.max(0, e.radarPingAlpha - dt * 0.36);
      }
      if (dToP < 48 * TILE_SIZE) {
        const ang = (Math.atan2(e.y - this.py, e.x - this.px) + Math.PI * 2) % (Math.PI * 2);
        const swept =
          prevSweep <= this.radarSweepAngle
            ? ang >= prevSweep && ang <= this.radarSweepAngle
            : ang >= prevSweep || ang <= this.radarSweepAngle;
        if (swept) {
          e.radarPingAlpha = 1.0;
        }
      }
    }
    this.radarJamStrength += (maxJam - this.radarJamStrength) * Math.min(1, dt * 4);
    if (this.radarJamStrength > 0.15) {
      this.radarJamSoundTimer -= dt;
      if (this.radarJamSoundTimer <= 0) {
        this.sound.playRadarJamStatic();
        this.radarJamSoundTimer = 0.9 + Math.random() * 0.9;
      }
    }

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
    if (inp.flashbangJustPressed) this.throwFlashbang();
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
          this.searchProgressTimer += dt * (1 + (this.getActiveGlovesDef()?.searchSpeedBonus ?? 0));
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
              // Trigger Item Anti-Theft / Tracking Security Alarm when revealing sensitive loot!
              if (def.alarmLevel && !targetStack.alarmTriggered) {
                targetStack.alarmTriggered = true;
                const chance = def.alarmLevel === 'minor' ? 0.65 : 1.0;
                if (Math.random() < chance) {
                  this.triggerLootAlarm(def.alarmLevel, def.cnName);
                }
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
    const activeEff = this.getCachedWeaponStats(activeWeaponStack);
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
            const res = consumeReserveAmmoByPreference(
              this.save,
              activeEff.caliber,
              activeWeaponStack.loadedAmmoId,
              needed
            );
            activeWeaponStack.mag = currentMag + res.taken;
            activeWeaponStack.loadedAmmoId = res.usedAmmoId;
            if (res.switched) {
              const aDef = ITEMS[res.usedAmmoId];
              this.pushToast(`🔄 原弹种已打空，自动装填【${aDef?.cnName ?? res.usedAmmoId}】！`);
            }
          }
        }
      }
    } else if (
      inp.ammoCycleJustPressed &&
      !this.openContainer &&
      !this.bagOpen &&
      !this.bigMapOpen &&
      activeWeaponStack &&
      activeEff
    ) {
      this.cycleActiveWeaponAmmo();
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

    // Aiming (Autopilot AI OR Twin-Stick Right Touch Joystick OR Mouse world position!)
    if (botControlledAim) {
      // Aim angle already smoothly updated by 60 FPS RaidAutoPilot!
    } else if (inp.usingTouchAim) {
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
    // Stamina exhaustion hysteresis: prevents 0 <-> 6.1 rapid sprint-walk bouncing ("一会快一会儿慢")!
    if (this.sprintExhausted && this.stamina >= 24) {
      this.sprintExhausted = false;
    }
    const wantsSprint =
      !this.isDowned && inp.sprint && isMoving && !this.sprintExhausted && this.stamina > 0.5 && this.medTimer <= 0;

    const activeBoots = this.getActiveBootsDef();
    const rawTerrainSpeedMult =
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
    const terrainSpeedMult =
      rawTerrainSpeedMult < 1
        ? 1 - (1 - rawTerrainSpeedMult) * (1 - (activeBoots?.terrainPenaltyResist ?? 0))
        : rawTerrainSpeedMult;
    const terrainStaminaMult =
      footTile === 'road' ? 0.85 : footTile === 'mud' ? 1.35 : footTile === 'barbed_wire' ? 1.25 : 1.0;

    if (wantsSprint) {
      const drainRate =
        22 * Math.pow(0.82, ghostStacks) * terrainStaminaMult * (activeBoots?.staminaDrainMult ?? 1);
      this.stamina = Math.max(0, this.stamina - drainRate * dt);
      if (this.stamina <= 0.5) {
        this.sprintExhausted = true;
      }
    } else {
      const genRegenMult = 1 + (this.save.hideout.generatorLv ?? 0) * 0.1;
      this.stamina = Math.min(100, this.stamina + 18 * genRegenMult * dt);
    }

    // Active terrain hazards (Barbed Wire tearing, Toxic Sludge corrosion/poison, Rubble sprint noise)
    if (footTile === 'barbed_wire' && isMoving) {
      this.terrainHazardTimer -= dt;
      if (this.terrainHazardTimer <= 0) {
        const res = this.getActiveArmorResists();
        if (wantsSprint) {
          this.terrainHazardTimer = 0.65;
          const wireDmg = Math.max(
            1,
            Math.round(
              7 *
                (1 - res.bleed * 0.7 - res.dmg * 0.25) *
                (1 - (activeBoots?.hazardDmgResist ?? 0))
            )
          );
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
        const acidMit = Math.min(
          0.94,
          res.poison * 0.82 + res.rad * 0.15 + perkAttune * 0.15 + (activeBoots?.hazardDmgResist ?? 0) * 0.45
        );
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
      (1 + artBonuses.speedBonus + (activeBoots?.speedBonus ?? 0) + ghostStacks * 0.06) *
      (this.isDowned ? 0.65 : 1.0) *
      overWeightPenalty;
    const moveSpeed = (wantsSprint ? baseSpeed * 1.38 : this.medTimer > 0 ? baseSpeed * 0.65 : baseSpeed);
    // Boots numeric durability wear based on traveled distance (sprinting wears faster!)
    if (isMoving && this.save.loadout.boots && activeBoots) {
      const bStack = this.save.loadout.boots;
      const bDur = getItemDurabilityNums(bStack);
      if (bDur.cur > 0) {
        const approxPx = moveSpeed * dt * (wantsSprint ? 1.65 : 0.75);
        this.bootsDistAccumPx += approxPx;
        if (this.bootsDistAccumPx >= 480) {
          this.bootsDistAccumPx -= 480;
          const bWearMult = Math.max(0.5, 1 - (bStack.durLv ?? 0) * 0.05);
          if (Math.random() < bWearMult) {
            const next = Math.max(0, bDur.cur - 1);
            bStack.durability = next;
            if (next === 0) {
              this.pushToast(`⚠️ 【${ITEMS[bStack.itemId]?.cnName ?? '战靴'}】鞋底磨穿耐久归零，机动加成失效！`);
            }
          }
        }
      }
    }
    this.playerIsMoving = isMoving;
    this.playerIsSprinting = wantsSprint;
    this.stillTimer = isMoving ? 0 : Math.min(2.0, this.stillTimer + dt);
    if (activeEff?.weaponClass === 'sniper' && this.stillTimer >= 0.35) {
      if (!this.steadyLockSoundPlayed) {
        this.steadyLockSoundPlayed = true;
        this.sound.playSteadyLock();
      }
    } else {
      this.steadyLockSoundPlayed = false;
    }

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
        if (wantsSprint && (activeBoots?.noiseMult ?? 1) < 0.9) {
          // Quiet boots sharply shrink sprint footsteps alert distance
          this.alertEnemiesBySound(this.px, this.py, Math.round(135 * (activeBoots?.noiseMult ?? 1)));
        }
        this.stepTimer = wantsSprint ? 0.27 : 0.4;
      }
    }

    // Smooth, subtle mouse-proportional camera look-ahead (48px deadzone prevents aim-fighting whip near player!)
    const modalBlockingCam = Boolean(
      this.openContainer || this.bagOpen || this.bigMapOpen || this.pendingPerkChoices.length > 0
    );
    const maxLead = modalBlockingCam ? 0 : activeEff ? activeEff.camLeadPx : 12;
    let leadFactor = 0.65;
    if (!modalBlockingCam && !botControlledAim && !inp.usingTouchAim) {
      const mDx = inp.mouseScreenX - this.canvas.width * 0.5;
      const mDy = inp.mouseScreenY - this.canvas.height * 0.5;
      const mDist = Math.hypot(mDx, mDy);
      leadFactor = Math.max(0, Math.min(1, (mDist - 48) / 280));
    }
    const camLead = maxLead * leadFactor;
    const desiredCamX = this.px + Math.cos(this.aimAngle) * camLead;
    const desiredCamY = this.py + Math.sin(this.aimAngle) * camLead;
    // Frame-rate-independent exponential damping (consistent smoothness at 60Hz, 120Hz, 144Hz!)
    const camLerp = 1 - Math.exp(-5.4 * dt);
    this.camX += (desiredCamX - this.camX) * camLerp;
    this.camY += (desiredCamY - this.camY) * camLerp;

    // Update Explored Fog-of-War & Building Roof Cutaway Alphas
    this.updateVisionAndRoofs(dt);

    // Nearby Door / Loot Container Interaction
    const nearbyAction = this.findNearestInteractTarget();
    if (inp.interactJustPressed) {
      if (this.openContainer) {
        this.lootAllInspectedFromOpenContainer();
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
          // Iron safes have a 45% chance of tripping a built-in electronic tamper alarm on first crack!
          if (cont.kind === 'iron_safe' && Math.random() < 0.45) {
            this.triggerLootAlarm('security', '铁皮保险箱电子防盗锁');
          }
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
    this.updateEnemyRespawns(dt);
    this.updateDarkAmbientSpawns(dt);
    this.updateParticles(dt);
    this.updateAmbientLife(dt);
    this.updateExtraction(dt);

    // Throttle periodic HUD DOM sync to ~15Hz (instant on openContainer/interact/state toggles)
    this.hudSyncAccum += dt;
    if (this.forceHudEmit || this.hudSyncAccum >= 0.066 || inp.interactJustPressed) {
      this.hudSyncAccum = 0;
      this.forceHudEmit = false;
      this.emitHudSnapshot(nearbyAction, searchingIdx, searchRatio);
    }
  }

  public snapTouchAimToNearestEnemy(): void {
    let bestAngle = this.aimAngle;
    let bestDist = 420;
    const wStack = this.getActiveWeaponStack();
    const hasThermal = Boolean(wStack ? computeWeaponStats(wStack)?.hasThermal : false);
    for (const e of this.enemies) {
      if (this.isEnemyHiddenInGrassFromPlayer(e, hasThermal)) continue;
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

  private isEnemyHiddenInGrassFromPlayer(e: ActiveEnemy, hasThermal: boolean): boolean {
    if (!this.map) return false;
    const eTile = this.map.tiles[Math.floor(e.y / TILE_SIZE)]?.[Math.floor(e.x / TILE_SIZE)];
    if (eTile !== 'tall_grass') return false;
    // Mutual visibility when BOTH player and enemy are inside tall grass!
    if (this.currentFootTile === 'tall_grass') return false;
    // Thermal scope sees heat through bushes; firing gunfire or face-to-face bump (<52px) also reveals!
    if (hasThermal || e.firingRevealTimer > 0) return false;
    if (Math.hypot(e.x - this.px, e.y - this.py) < 52) return false;
    return true;
  }

  private getCachedWeaponStats(st: ItemStack | null): EffectiveWeaponStats | null {
    if (!st) return null;
    const m = st.mods;
    const key = `${st.uid}|${st.itemId}|${m?.muzzle ?? ''}|${m?.optic ?? ''}|${m?.grip ?? ''}|${m?.mag ?? ''}`;
    if (key === this.cachedWStatsKey) return this.cachedWStats;
    this.cachedWStatsKey = key;
    this.cachedWStats = computeWeaponStats(st);
    return this.cachedWStats;
  }

  private buildPropBuckets(): void {
    this.propBuckets = [];
    if (!this.map) return;
    const bucketPx = this.PROP_BUCKET_TILES * TILE_SIZE;
    this.propBucketCols = Math.max(1, Math.ceil((this.map.width * TILE_SIZE) / bucketPx));
    this.propBucketRows = Math.max(1, Math.ceil((this.map.height * TILE_SIZE) / bucketPx));
    const total = this.propBucketCols * this.propBucketRows;
    for (let i = 0; i < total; i++) this.propBuckets.push([]);
    for (const p of this.map.props) {
      const bx = Math.max(0, Math.min(this.propBucketCols - 1, Math.floor(p.x / bucketPx)));
      const by = Math.max(0, Math.min(this.propBucketRows - 1, Math.floor(p.y / bucketPx)));
      this.propBuckets[by * this.propBucketCols + bx].push(p);
    }
  }

  private initGlowSpriteCaches(): void {
    if (!this.lampGlowCanvas) {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const g = c.getContext('2d')!;
      const gr = g.createRadialGradient(64, 64, 2, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255, 224, 146, 0.92)');
      gr.addColorStop(0.38, 'rgba(248, 184, 88, 0.44)');
      gr.addColorStop(1, 'rgba(245, 178, 86, 0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 128, 128);
      this.lampGlowCanvas = c;
    }
    if (!this.headlampGlowCanvas) {
      const c = document.createElement('canvas');
      c.width = 72;
      c.height = 72;
      const g = c.getContext('2d')!;
      const gr = g.createRadialGradient(36, 36, 1, 36, 36, 36);
      gr.addColorStop(0, 'rgba(255, 248, 210, 0.9)');
      gr.addColorStop(1, 'rgba(255, 232, 165, 0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 72, 72);
      this.headlampGlowCanvas = c;
    }
    if (!this.radarGlowGreenCanvas) {
      const c = document.createElement('canvas');
      c.width = 144;
      c.height = 144;
      const g = c.getContext('2d')!;
      const gr = g.createRadialGradient(72, 72, 4, 72, 72, 72);
      gr.addColorStop(0, 'rgba(20, 96, 48, 0.32)');
      gr.addColorStop(1, 'rgba(2, 10, 5, 0.08)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 144, 144);
      this.radarGlowGreenCanvas = c;
    }
    if (!this.radarGlowRedCanvas) {
      const c = document.createElement('canvas');
      c.width = 144;
      c.height = 144;
      const g = c.getContext('2d')!;
      const gr = g.createRadialGradient(72, 72, 4, 72, 72, 72);
      gr.addColorStop(0, 'rgba(72, 24, 28, 0.36)');
      gr.addColorStop(1, 'rgba(2, 10, 5, 0.08)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 144, 144);
      this.radarGlowRedCanvas = c;
    }
    if (!this.beamWarmCanvas) {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const g = c.getContext('2d')!;
      const gr = g.createRadialGradient(128, 128, 4, 128, 128, 128);
      gr.addColorStop(0, 'rgba(255, 246, 204, 1)');
      gr.addColorStop(0.38, 'rgba(255, 232, 165, 0.52)');
      gr.addColorStop(1, 'rgba(255, 224, 150, 0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 256, 256);
      this.beamWarmCanvas = c;
    }
    if (!this.beamThermalCanvas) {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const g = c.getContext('2d')!;
      const gr = g.createRadialGradient(128, 128, 4, 128, 128, 128);
      gr.addColorStop(0, 'rgba(120, 235, 255, 1)');
      gr.addColorStop(1, 'rgba(120, 235, 255, 0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 256, 256);
      this.beamThermalCanvas = c;
    }
    if (!this.hurtVignetteCanvas) {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const g = c.getContext('2d')!;
      const gr = g.createRadialGradient(128, 128, 64, 128, 128, 164);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(1, 'rgba(180, 18, 28, 1)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 256, 256);
      this.hurtVignetteCanvas = c;
    }
    if (!this.alarmVignetteCanvas) {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const g = c.getContext('2d')!;
      const gr = g.createRadialGradient(128, 128, 70, 128, 128, 170);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(1, 'rgba(255, 72, 48, 1)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 256, 256);
      this.alarmVignetteCanvas = c;
    }
  }

  private prebakeInitialTerrainChunks(): void {
    if (!this.map || !this.zone) return;
    const chunkPx = this.TERRAIN_CHUNK_TILES * TILE_SIZE;
    const W = this.canvas.width || 1280;
    const H = this.canvas.height || 800;
    const minCx = Math.max(0, Math.floor((this.camX - W * 0.5) / chunkPx));
    const maxCx = Math.min(Math.ceil(this.map.width / this.TERRAIN_CHUNK_TILES) - 1, Math.floor((this.camX + W * 0.5) / chunkPx));
    const minCy = Math.max(0, Math.floor((this.camY - H * 0.5) / chunkPx));
    const maxCy = Math.min(Math.ceil(this.map.height / this.TERRAIN_CHUNK_TILES) - 1, Math.floor((this.camY + H * 0.5) / chunkPx));
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        this.getOrBakeTerrainChunk(cx, cy);
      }
    }
  }

  private invalidateTerrainChunk(tx: number, ty: number): void {
    const cs = this.TERRAIN_CHUNK_TILES;
    const cx = Math.floor(tx / cs);
    const cy = Math.floor(ty / cs);
    this.terrainChunks.delete(cy * 64 + cx);
    if (tx % cs === cs - 1) this.terrainChunks.delete(cy * 64 + cx + 1);
    if (ty % cs === cs - 1) this.terrainChunks.delete((cy + 1) * 64 + cx);
    this.visionDirty = true;
    this.radarDirty = true;
  }

  private getOrBakeTerrainChunk(cx: number, cy: number): HTMLCanvasElement {
    const key = cy * 64 + cx;
    const cached = this.terrainChunks.get(key);
    if (cached) return cached;

    const cs = this.TERRAIN_CHUNK_TILES;
    const pxSize = cs * TILE_SIZE;
    const c = document.createElement('canvas');
    c.width = pxSize;
    c.height = pxSize;
    const g = c.getContext('2d')!;
    g.imageSmoothingEnabled = false;

    if (!this.map || !this.zone) return c;
    const tx0 = cx * cs;
    const ty0 = cy * cs;
    const txMax = Math.min(this.map.width, tx0 + cs);
    const tyMax = Math.min(this.map.height, ty0 + cs);
    const theme = this.zone.theme;
    const tiles = this.map.tiles;
    const variants = this.map.variants;

    // 1. Bake all static ground/wall/door tiles in this 16x16 chunk ONCE
    for (let ty = ty0; ty < tyMax; ty++) {
      const row = tiles[ty];
      const vRow = variants[ty];
      const py = (ty - ty0) * TILE_SIZE;
      for (let tx = tx0; tx < txMax; tx++) {
        const sp = getTileSprite(row[tx], theme, vRow[tx]);
        g.drawImage(sp, (tx - tx0) * TILE_SIZE, py, TILE_SIZE, TILE_SIZE);
      }
    }

    // 2. Bake crisp 2.5D wall ground drop-shadows (including seamless bleed from north/west chunk boundary!)
    g.fillStyle = 'rgba(0, 0, 0, 0.32)';
    const sTyMin = Math.max(0, ty0 - 1);
    const sTxMin = Math.max(0, tx0 - 1);
    for (let ty = sTyMin; ty < tyMax; ty++) {
      for (let tx = sTxMin; tx < txMax; tx++) {
        const t = tiles[ty][tx];
        if (t === 'wall_brick' || t === 'wall_concrete') {
          const south = tiles[ty + 1]?.[tx];
          if (south && south !== 'wall_brick' && south !== 'wall_concrete' && ty + 1 >= ty0 && ty + 1 < tyMax && tx >= tx0) {
            g.fillRect((tx - tx0) * TILE_SIZE, (ty + 1 - ty0) * TILE_SIZE, TILE_SIZE, 10);
          }
          const east = tiles[ty]?.[tx + 1];
          if (east && east !== 'wall_brick' && east !== 'wall_concrete' && tx + 1 >= tx0 && tx + 1 < txMax && ty >= ty0) {
            g.fillRect((tx + 1 - tx0) * TILE_SIZE, (ty - ty0) * TILE_SIZE + 6, 7, TILE_SIZE);
          }
        }
      }
    }

    this.terrainChunks.set(key, c);
    return c;
  }

  private collectVisibleProps(viewLeft: number, viewTop: number, W: number, H: number): void {
    this.visBehindProps.length = 0;
    this.visFrontProps.length = 0;
    this.visLightProps.length = 0;
    if (!this.map || this.propBuckets.length === 0) return;

    const bucketPx = this.PROP_BUCKET_TILES * TILE_SIZE;
    const minBx = Math.max(0, Math.floor((viewLeft - 160) / bucketPx));
    const maxBx = Math.min(this.propBucketCols - 1, Math.floor((viewLeft + W + 160) / bucketPx));
    const minBy = Math.max(0, Math.floor((viewTop - 160) / bucketPx));
    const maxBy = Math.min(this.propBucketRows - 1, Math.floor((viewTop + H + 160) / bucketPx));

    for (let by = minBy; by <= maxBy; by++) {
      const rowOff = by * this.propBucketCols;
      for (let bx = minBx; bx <= maxBx; bx++) {
        const list = this.propBuckets[rowOff + bx];
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          if (p.lightOn && p.x >= viewLeft - 160 && p.x <= viewLeft + W + 160 && p.y >= viewTop - 160 && p.y <= viewTop + H + 160) {
            this.visLightProps.push(p);
          }
          if (p.x < viewLeft - 120 || p.x > viewLeft + W + 120 || p.y < viewTop - 135 || p.y > viewTop + H + 110) {
            continue;
          }
          if (p.kind === 'wrecked_car' || p.y <= this.py + 4) {
            this.visBehindProps.push(p);
          } else {
            this.visFrontProps.push(p);
          }
        }
      }
    }
  }

  private getActiveWeaponStack(): ItemStack | null {
    const preferred = this.save.loadout[this.activeWeaponSlot];
    if (preferred) return preferred;
    return this.save.loadout.primary ?? this.save.loadout.secondary ?? this.save.loadout.tertiary ?? null;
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
    const gloveReloadMult = Math.max(0.65, 1 - (this.getActiveGlovesDef()?.reloadSpeedBonus ?? 0));
    const gymReloadMult = Math.max(0.85, 1 - (this.save.hideout.gymLv ?? 0) * 0.04);
    const adjReload = Math.max(0.45, eff.reloadTime * gloveReloadMult * gymReloadMult * Math.pow(0.86, fastHands));
    // Gloves numeric durability wear on reloading!
    const gStack = this.save.loadout.gloves;
    if (gStack && ITEMS[gStack.itemId]?.gloves) {
      const gDur = getItemDurabilityNums(gStack);
      if (gDur.cur > 0) {
        const gWearMult = Math.max(0.5, 1 - (gStack.durLv ?? 0) * 0.05);
        const drop = Math.max(0, Math.round(2 * gWearMult) || (Math.random() < gWearMult ? 1 : 0));
        const nextG = Math.max(0, gDur.cur - drop);
        gStack.durability = nextG;
        if (nextG === 0 && gDur.cur > 0) {
          this.pushToast(`⚠️ 【${ITEMS[gStack.itemId]?.cnName ?? '手套'}】磨损破损耐久归零，换弹/精准加成失效！`);
        }
      }
    }
    this.reloadDuration = adjReload;
    this.reloadTimer = adjReload;
    this.sound.playReload(eff.soundKind);
  }

  private cycleActiveWeaponAmmo(): void {
    const st = this.getActiveWeaponStack();
    const eff = st ? computeWeaponStats(st) : null;
    if (!st || !eff) return;

    const avail = getAvailableAmmoIdsForCaliber(this.save, eff.caliber);
    if (avail.length === 0) {
      this.sound.playEmptyClick();
      this.pushToast(`⚠️ 背包/口袋没有可用于 ${eff.caliber} 的备弹！`);
      return;
    }

    const curId =
      st.loadedAmmoId && ITEMS[st.loadedAmmoId]?.caliber === eff.caliber
        ? st.loadedAmmoId
        : getDefaultAmmoIdForCaliber(eff.caliber);
    const otherIds = avail.filter((id) => id !== curId);
    if (otherIds.length === 0) {
      const onlyDef = ITEMS[avail[0]];
      this.pushToast(`ℹ️ 当前仅携带一种 ${eff.caliber} 弹药：【${onlyDef?.cnName ?? avail[0]}】`);
      return;
    }

    const idx = avail.indexOf(curId);
    const nextId = idx >= 0 ? avail[(idx + 1) % avail.length] : otherIds[0];
    const oldMag = st.mag ?? 0;
    if (oldMag > 0) {
      if (!refundAmmoToInventory(this.save, curId, oldMag)) {
        this.sound.playError();
        this.pushToast('⚠️ 背包空间不足以退回当前弹匣内的子弹，请先腾出 1 格再切弹种！');
        return;
      }
    }

    st.loadedAmmoId = nextId;
    st.mag = 0;
    this.clearingJam = false;
    this.weaponJammed = false;
    const fastHands = this.perkCount('perk_fast_hands');
    const adjReload = Math.max(0.45, eff.reloadTime * 0.9 * Math.pow(0.86, fastHands));
    this.reloadDuration = adjReload;
    this.reloadTimer = adjReload;
    this.sound.playReload(eff.soundKind);
    const nextDef = ITEMS[nextId];
    const tLabel = nextDef?.ammoTier?.tierLabel ?? '常规';
    this.spawnFloatingPopup(this.px, this.py - 28, `弹种→ ${tLabel}`, nextDef?.ammoTier?.tierColor ?? '#ffd95e');
    this.pushToast(`🔁 切换弹种为【${nextDef?.cnName ?? nextId}】，正在重新装填！`);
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
    if (this.autopilotActive) {
      this.autoPilot.logger.recordShot();
    }
    const wDurNums = getItemDurabilityNums(st);
    const curDurPct = wDurNums.pct;
    const baseShotWear =
      eff.soundKind === 'heavy' ? 2.2 : eff.soundKind === 'shotgun' ? 2.0 : eff.automatic ? 1.0 : 1.4;
    const wearPerShot = baseShotWear * (eff.wearMult ?? 1) * (this.getActiveGlovesDef()?.wearMult ?? 1);
    const intWear = Math.floor(wearPerShot) + (Math.random() < wearPerShot - Math.floor(wearPerShot) ? 1 : 0);
    st.durability = Math.max(0, wDurNums.cur - intWear);
    if (curDurPct < 25) {
      const jamProb = Math.min(0.14, (25 - curDurPct) * 0.0045);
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
    const cls = eff.weaponClass;

    // Track continuous burst count BEFORE computing spread so AR 1-3 stay razor tight & LMG stabilizes after 4+!
    if (this.elapsed - this.lastFireElapsed <= (cls === 'lmg' ? 0.42 : 0.28)) {
      this.continuousShots += 1;
    } else {
      this.continuousShots = 1;
    }
    this.lastFireElapsed = this.elapsed;

    const effSpread = this.computeEffectiveSpreadDeg(eff, curDurPct) * (this.getActiveGlovesDef()?.spreadMult ?? 1);
    this.currentDynamicSpreadDeg = effSpread;
    const isSteadyShot = cls === 'sniper' && this.stillTimer >= 0.35;

    // Distinct per-class recoil heat impulse & tactile camera punch
    const heatAdd =
      cls === 'pistol'
        ? 0.16
        : cls === 'smg'
          ? 0.12
          : cls === 'shotgun'
            ? 0.65
            : cls === 'sniper'
              ? 0.85
              : cls === 'lmg'
                ? this.continuousShots >= 4
                  ? 0.04
                  : 0.18
                : this.continuousShots <= 3
                  ? 0.12
                  : 0.24;
    this.recoilHeat = Math.min(1.0, this.recoilHeat + heatAdd);

    this.fireCooldown = Math.max(0.052, eff.fireRate * Math.pow(0.92, rapidStacks));
    this.muzzleFlashTimer = cls === 'shotgun' ? 0.085 : cls === 'sniper' ? 0.075 : 0.055;
    const shakeAdd =
      cls === 'shotgun'
        ? 5.6
        : cls === 'sniper'
          ? 5.2
          : cls === 'lmg'
            ? 2.8
            : cls === 'pistol'
              ? 1.15
              : cls === 'smg'
                ? 1.1
                : 1.9;
    this.camShake = Math.min(8.5, this.camShake + (eff.silenced ? shakeAdd * 0.55 : shakeAdd));
    this.sound.playGunshot(eff.soundKind, eff.silenced, 1.0, {
      weaponClass: cls,
      isSteadyShot
    });

    const muzzleX = this.px + Math.cos(this.aimAngle) * 20;
    const muzzleY = this.py + Math.sin(this.aimAngle) * 20;

    // Eject bouncing casing particle (oversized brass for LMG/sniper, red hull for 12g shotgun!)
    const sideAng = this.aimAngle + Math.PI * 0.55 + (Math.random() - 0.5) * 0.25;
    const casingSize = cls === 'lmg' || cls === 'sniper' ? 4 : cls === 'shotgun' ? 4 : 3;
    this.particles.push({
      x: this.px + Math.cos(this.aimAngle) * 10,
      y: this.py + Math.sin(this.aimAngle) * 10,
      vx: Math.cos(sideAng) * (48 + Math.random() * 32),
      vy: Math.sin(sideAng) * (48 + Math.random() * 32),
      size: casingSize,
      color: eff.caliber === '12g' ? '#d93838' : cls === 'sniper' ? '#ffdd7a' : '#e6b44c',
      life: 0.48,
      maxLife: 0.48
    });

    // Chunky muzzle blast smoke puff for shotguns / snipers / LMGs (subtle wisp for suppressed guns)
    const puffCount = cls === 'shotgun' ? 5 : cls === 'sniper' ? 3 : cls === 'lmg' ? 2 : 0;
    for (let k = 0; k < puffCount; k++) {
      const pa = this.aimAngle + (Math.random() - 0.5) * (cls === 'shotgun' ? 0.65 : 0.35);
      const pv = 45 + Math.random() * 65;
      this.particles.push({
        x: muzzleX,
        y: muzzleY,
        vx: Math.cos(pa) * pv,
        vy: Math.sin(pa) * pv,
        size: cls === 'shotgun' ? 5 : 4,
        color: eff.silenced ? 'rgba(180,210,220,0.6)' : 'rgba(225,215,190,0.72)',
        life: 0.22 + Math.random() * 0.1,
        maxLife: 0.32
      });
    }

    const loadedAmmoId =
      st.loadedAmmoId && ITEMS[st.loadedAmmoId]?.caliber === eff.caliber
        ? st.loadedAmmoId
        : getDefaultAmmoIdForCaliber(eff.caliber);
    const ammoTier = ITEMS[loadedAmmoId]?.ammoTier;
    const ammoDmgMult = ammoTier?.dmgMult ?? 1.0;
    const ammoPenBonus = ammoTier?.penBonus ?? 0;
    const ammoSpeedMult = ammoTier?.speedMult ?? 1.0;
    const ammoSpreadMult = ammoTier?.spreadMult ?? 1.0;
    const finalBulletSpd = Math.round(eff.projectileSpeed * ammoSpeedMult);
    const effSpreadWithAmmo = effSpread * ammoSpreadMult;

    const frostActive = this.perkCount('perk_frost_ammo') > 0;
    const expActive = this.perkCount('perk_explosive_tip') > 0;
    const baseBulletColor = frostActive
      ? '#7cf7ff'
      : expActive
        ? '#ff9838'
        : isSteadyShot
          ? '#ffd966'
          : ammoTier?.tracerColor
            ? ammoTier.tracerColor
            : eff.silenced
              ? '#a9dde6'
              : cls === 'lmg'
                ? '#ffd066'
                : '#ffe27a';
    const tracerLen =
      cls === 'sniper' ? 0.062 : cls === 'lmg' ? 0.042 : cls === 'shotgun' ? 0.022 : cls === 'smg' ? 0.022 : 0.032;
    const tracerWidth =
      cls === 'sniper' ? 3.2 : cls === 'lmg' ? 3.0 : cls === 'shotgun' ? 2.2 : cls === 'smg' ? 2.0 : 2.5;

    for (let p = 0; p < eff.pellets; p++) {
      // Shotguns guarantee a dead-center core pellet + tight inner cluster + outer choke ring!
      let spreadRad: number;
      if (cls === 'shotgun' && eff.pellets > 1) {
        if (p === 0) {
          spreadRad = (Math.random() - 0.5) * 0.022;
        } else {
          const ringFrac = ((p - 1) / Math.max(1, eff.pellets - 2) - 0.5) * 2;
          const jitter = (Math.random() - 0.5) * 0.28;
          spreadRad = ((ringFrac * 0.85 + jitter) * effSpreadWithAmmo * 0.5 * Math.PI) / 180;
        }
      } else {
        spreadRad = ((Math.random() - 0.5) * effSpreadWithAmmo * Math.PI) / 180;
      }
      const ang = this.aimAngle + spreadRad;
      this.bullets.push({
        fromPlayer: true,
        fromBandit: false,
        x: muzzleX,
        y: muzzleY,
        startX: muzzleX,
        startY: muzzleY,
        vx: Math.cos(ang) * finalBulletSpd,
        vy: Math.sin(ang) * finalBulletSpd,
        damage: Math.round(eff.damage * dmgMult * ammoDmgMult),
        effectiveRangePx: effRange,
        falloffMinRatio: eff.falloffMinRatio,
        armorPen: Math.min(6, eff.armorPen + apStacks + ammoPenBonus + (isSteadyShot ? 1 : 0)),
        life: (effRange * 1.35) / finalBulletSpd,
        color: baseBulletColor,
        weaponClass: cls,
        pierceLeft: cls === 'sniper' ? 1 : 0,
        piercedEnemyIds: cls === 'sniper' ? [] : undefined,
        knockbackPx: cls === 'shotgun' ? 8.5 : cls === 'sniper' ? 10 : cls === 'lmg' ? 2.5 : 0,
        suppressSec: cls === 'lmg' ? 0.55 : 0,
        isSteadyShot,
        critChanceBonus: eff.critChanceBonus,
        tracerLen,
        tracerWidth,
        silenced: eff.silenced
      });
    }

    // Gunfire noise alerts nearby zombies & bandits (suppressors shrink noise radius drastically!)
    this.lastShotTime = this.elapsed;
    this.alertEnemiesBySound(this.px, this.py, eff.noiseRadiusPx);
  }

  private computeEffectiveSpreadDeg(eff: EffectiveWeaponStats, curDur: number): number {
    const rapidStacks = this.perkCount('perk_rapid_fire');
    const wearMult = curDur < 45 ? 1 + ((45 - curDur) / 45) * 0.45 : 1.0;
    const cls = eff.weaponClass;

    let classMult = 1.0;
    if (cls === 'pistol') {
      // Quick-draw crisp first shot, tiny move penalty!
      classMult = (this.continuousShots <= 1 ? 0.82 : 1.0) + this.recoilHeat * 0.35 + (this.playerIsSprinting ? 0.22 : this.playerIsMoving ? 0.08 : 0);
    } else if (cls === 'smg') {
      // Run-and-gun close-quarters hose: minimal moving penalty!
      classMult = 1.0 + this.recoilHeat * 0.42 + (this.playerIsSprinting ? 0.16 : this.playerIsMoving ? 0.05 : 0);
    } else if (cls === 'shotgun') {
      classMult = 1.0 + this.recoilHeat * 0.28 + (this.playerIsMoving ? 0.08 : 0);
    } else if (cls === 'ar') {
      // Controlled-burst rifle: shots 1-3 stay razor tight, sustained auto blooms!
      const burstMult = this.continuousShots <= 3 ? 0.72 : 1.0 + Math.min(0.65, (this.continuousShots - 3) * 0.08);
      classMult = burstMult + this.recoilHeat * 0.38 + (this.playerIsSprinting ? 0.45 : this.playerIsMoving ? 0.18 : 0);
    } else if (cls === 'sniper') {
      // Precision steady-aim lock when standing still >= 0.35s!
      if (this.stillTimer >= 0.35) {
        classMult = 0.42 + this.recoilHeat * 0.35;
      } else {
        classMult = (this.playerIsMoving ? 2.15 : 1.05) + this.recoilHeat * 0.45;
      }
    } else if (cls === 'lmg') {
      // Reverse recoil: heavier while moving, bipod tightens after 4+ continuous rounds!
      const anchorMult = this.continuousShots >= 4 ? 0.76 : 1.12;
      classMult = anchorMult + (this.playerIsSprinting ? 0.75 : this.playerIsMoving ? 0.38 : 0);
    }
    const gymSpreadMult = Math.max(0.82, 1 - (this.save.hideout.gymLv ?? 0) * 0.05);
    return eff.spreadDeg * Math.pow(0.93, rapidStacks) * wearMult * classMult * gymSpreadMult;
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

  private getActiveBootsDef(): import('../types/game').BootsStats | null {
    const st = this.save.loadout.boots;
    if (!st || (st.durability !== undefined && st.durability <= 0)) return null;
    return ITEMS[st.itemId]?.boots ?? null;
  }

  private getActiveGlovesDef(): import('../types/game').GlovesStats | null {
    const st = this.save.loadout.gloves;
    if (!st || (st.durability !== undefined && st.durability <= 0)) return null;
    return ITEMS[st.itemId]?.gloves ?? null;
  }

  private getActiveHelmetDef(): import('../types/game').HelmetStats | null {
    const st = this.save.loadout.helmet;
    const def = st ? ITEMS[st.itemId]?.helmet : undefined;
    if (!st || !def || (st.durability ?? 0) <= 0) return null;
    return def;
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
    const hDef = this.getActiveHelmetDef();
    const bDef = this.getActiveBootsDef();
    const gDef = this.getActiveGlovesDef();
    const baseDmg = st && def && dur > 0 ? def.damageReduction : 0;
    const baseRad = st && def && dur > 0 ? def.radProtection : 0;
    const baseBleed = st && def && dur > 0 ? def.bleedProtection : 0;
    const basePoison = st && def && dur > 0 ? def.poisonProtection : 0;
    return {
      dur,
      dmg: Math.min(0.88, baseDmg + (hDef?.damageReduction ?? 0)),
      rad: Math.min(0.95, baseRad + (hDef?.radProtection ?? 0)),
      bleed: Math.min(0.95, baseBleed + (hDef?.bleedProtection ?? 0) + (gDef?.bleedProtection ?? 0)),
      poison: Math.min(0.95, basePoison + (hDef?.poisonProtection ?? 0) + (bDef?.poisonProtection ?? 0))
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
      const aDurLv = this.save.loadout.armor.durLv ?? 0;
      const aDurWearMult = Math.max(0.5, 1 - aDurLv * 0.05);
      const wear = Math.max(4, Math.round((boltWeakened ? 16 : 36) * (1 - totalResist * 0.65) * aDurWearMult));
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

    // 0. Last-Stand Downed Emergency: IMMEDIATELY prioritize any HP-healing medkit to revive back to real HP!
    if (this.isDowned) {
      const healMed =
        allCarry.find((i) => i.itemId === 'army_medkit') ??
        allCarry.find((i) => i.itemId === 'ai2_medkit') ??
        allCarry.find((i) => (ITEMS[i.itemId]?.med?.healHp ?? 0) > 0);
      if (healMed) {
        return {
          stack: healMed,
          intent: 'heal',
          shortLabel: `💚 抢救·${shortName(healMed)}`,
          touchLabel: `抢救(${shortName(healMed)})`
        };
      }
    }

    // 0.5 Critical Low HP (< 38%): prioritize HP-healing medkit BEFORE plain bandage/vodka so you don't lock out sprinting & die!
    if (hpRatio < 0.38) {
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
    const medMult = Math.max(0.55, 1 - (this.getActiveGlovesDef()?.medSpeedBonus ?? 0));
    this.medDuration = Math.max(0.35, +(def.med.useTimeSec * medMult).toFixed(2));
    this.medTimer = this.medDuration;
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
          if (this.isDowned && def.med.healHp > 0) {
            this.isDowned = false;
            this.fakeHp = 0;
            this.hp = Math.max(1, Math.min(this.maxHp, def.med.healHp));
            this.spawnFloatingPopup(this.px, this.py - 30, '💚 抢救成功! 脱离濒死!', '#6bff95');
            this.pushToast(`💚 抢救成功！使用【${def.cnName}】脱离濒死，恢复健康生命 ${this.hp}/${this.maxHp}！`);
          } else {
            this.hp = Math.min(this.maxHp, this.hp + def.med.healHp);
            this.pushToast(`💊 已使用 ${def.cnName}`);
          }
          if (def.med.curesBleed) this.bleeding = false;
          if (def.med.curesPoison) this.poisonTimer = 0;
          if (def.med.clearsRad > 0) this.radiation = Math.max(0, this.radiation - def.med.clearsRad);
          if (def.med.restoresEnergy > 0) this.stamina = Math.min(100, this.stamina + def.med.restoresEnergy);
          this.sound.playHeal();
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

  public throwFlashbang(): void {
    for (const list of [this.save.pocketSlots, this.save.backpackItems]) {
      const idx = list.findIndex((i) => i.itemId === 'flashbang');
      if (idx !== -1) {
        list[idx].count -= 1;
        if (list[idx].count <= 0) list.splice(idx, 1);
        this.sound.playUiClick();
        this.pushToast('⚡ 投掷扎里亚-2 闪光弹！（可转身背对防闪）');
        this.thrown.push({
          kind: 'flashbang',
          fromEnemy: false,
          x: this.px + Math.cos(this.aimAngle) * 16,
          y: this.py + Math.sin(this.aimAngle) * 16,
          vx: Math.cos(this.aimAngle) * 305,
          vy: Math.sin(this.aimAngle) * 305,
          timer: 1.05,
          maxTime: 1.05
        });
        return;
      }
    }
    this.sound.playError();
    this.pushToast('⚠️ 没有携带扎里亚-2 闪光弹（可在商人处购买或军火箱搜刮）！');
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

  private getLockedDoorTier(t: TileKind | undefined): KeycardTier | null {
    if (t === 'door_locked_green') return 'green';
    if (t === 'door_locked_blue') return 'blue';
    if (t === 'door_locked_red') return 'red';
    return null;
  }

  private getKeycardMeta(tier: KeycardTier): { itemId: string; label: string; color: string } {
    if (tier === 'red') return { itemId: 'keycard_red', label: '🟥 红色绝密门禁卡', color: '#ff425c' };
    if (tier === 'blue') return { itemId: 'keycard_blue', label: '🟦 蓝色科研门禁卡', color: '#45b8ff' };
    return { itemId: 'keycard_green', label: '🟩 绿色军区门禁卡', color: '#4dff88' };
  }

  private findCarriedKeycard(tier: KeycardTier): { list: ItemStack[]; index: number } | null {
    const targetId = this.getKeycardMeta(tier).itemId;
    for (const list of [this.save.pocketSlots, this.save.backpackItems, this.save.safeBoxItems]) {
      const idx = list.findIndex((i) => i.itemId === targetId && i.count > 0);
      if (idx !== -1) return { list, index: idx };
    }
    return null;
  }

  private toggleDoorTile(tx: number, ty: number): void {
    if (!this.map) return;
    const cur = this.map.tiles[ty]?.[tx];
    const lockedTier = this.getLockedDoorTier(cur);
    if (lockedTier) {
      const meta = this.getKeycardMeta(lockedTier);
      const found = this.findCarriedKeycard(lockedTier);
      if (!found) {
        this.sound.playKeycardSwipe(false);
        this.spawnFloatingPopup(
          (tx + 0.5) * TILE_SIZE,
          ty * TILE_SIZE - 8,
          `🔒 需${lockedTier === 'red' ? '红' : lockedTier === 'blue' ? '蓝' : '绿'}卡`,
          meta.color
        );
        this.pushToast(`🔒 电子门禁锁闭！需要【${meta.label}】刷卡解锁（敌人极小概率掉落）`);
        return;
      }
      // Consume 1 keycard & unlock the sealed high-loot vault room!
      const st = found.list[found.index];
      st.count -= 1;
      if (st.count <= 0) found.list.splice(found.index, 1);
      this.map.tiles[ty][tx] = 'door_open';
      this.invalidateTerrainChunk(tx, ty);
      const rid = this.map.roomIds[ty]?.[tx] ?? -1;
      if (rid >= 0 && this.map.rooms[rid]) {
        this.map.rooms[rid].lockedCardTier = undefined;
      }
      this.sound.playKeycardSwipe(true);
      this.spawnBurst((tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE, meta.color, 18);
      this.spawnFloatingPopup((tx + 0.5) * TILE_SIZE, ty * TILE_SIZE - 8, '💳 刷卡解锁成功!', meta.color);
      this.pushToast(`💳 消耗 1 张【${meta.label}】，高爆率刷卡密室已解锁！`);

      // High-tier sealed vaults can trigger a security/lockdown alarm upon swipe!
      const alarmChance = lockedTier === 'red' ? 0.55 : 0.35;
      if (Math.random() < alarmChance) {
        this.triggerLootAlarm(
          lockedTier === 'red' ? 'lockdown' : 'security',
          lockedTier === 'red' ? '红卡绝密金库门禁' : lockedTier === 'blue' ? '蓝卡加密室门禁' : '绿卡密室门禁'
        );
      }
      return;
    }

    if (cur === 'door_closed') {
      this.map.tiles[ty][tx] = 'door_open';
      this.invalidateTerrainChunk(tx, ty);
      this.sound.playDoor();
    } else if (cur === 'door_open') {
      this.map.tiles[ty][tx] = 'door_closed';
      this.invalidateTerrainChunk(tx, ty);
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
        const lockedTier = this.getLockedDoorTier(t);
        if (lockedTier) {
          const cx = (tx + 0.5) * TILE_SIZE;
          const cy = (ty + 0.5) * TILE_SIZE;
          if (Math.hypot(cx - this.px, cy - this.py) < 62) {
            const meta = this.getKeycardMeta(lockedTier);
            const hasCard = Boolean(this.findCarriedKeycard(lockedTier));
            return {
              type: 'door',
              tx,
              ty,
              label: hasCard
                ? `💳 刷【${meta.label}】解锁高爆密室 (耗1张)`
                : `🔒 需【${meta.label}】刷卡解锁（敌人极小概率掉落）`
            };
          }
        }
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

  private updateVisionAndRoofs(dt: number): void {
    if (!this.map) return;
    const ptx = Math.floor(this.px / TILE_SIZE);
    const pty = Math.floor(this.py / TILE_SIZE);
    const playerRoom = this.map.roomIds[pty]?.[ptx] ?? -1;

    // Mark close 360° circle explored ONLY when player steps into a new tile (saves ~2,900 LOS raycasts/sec!)
    if (ptx !== this.lastExploredTx || pty !== this.lastExploredTy) {
      this.lastExploredTx = ptx;
      this.lastExploredTy = pty;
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
      } else if (obj.kind === 'flashbang' && obj.timer <= 0) {
        // Zarya-2 Flashbang detonation!
        this.spawnBurst(obj.x, obj.y, '#ffffff', 34);
        this.spawnBurst(obj.x, obj.y, '#fff5a8', 22);
        this.alertEnemiesBySound(obj.x, obj.y, 440);

        // 1. Stun & blind enemies within 255px with line of sight!
        let blindedCount = 0;
        for (const e of this.enemies) {
          const d = Math.hypot(e.x - obj.x, e.y - obj.y);
          if (d < 255 && this.hasLineOfSight(obj.x, obj.y, e.x, e.y)) {
            const isBoss = e.kind === 'boss_butcher' || e.kind === 'boss_warlord';
            e.blindTimer = Math.max(e.blindTimer, isBoss ? 2.1 : 3.3);
            e.aimWindupTimer = 0;
            e.burstLeft = 0;
            blindedCount++;
            this.spawnFloatingPopup(e.x, e.y - 22, '💫 致盲眩晕!', '#fff6a6');
          }
        }
        if (!obj.fromEnemy && blindedCount > 0) {
          this.pushToast(`⚡ 闪光弹成功致盲 ${blindedCount} 名敌人！`);
        }

        // 2. Check Player FOV & Line-of-Sight: Direct view causes full Blind -> Double-Vision Ghosting!
        const pd = Math.hypot(this.px - obj.x, this.py - obj.y);
        let blindIntensity = 0;
        if (pd < 370 && this.hasLineOfSight(this.px, this.py, obj.x, obj.y)) {
          const angToFlash = Math.atan2(obj.y - this.py, obj.x - this.px);
          const angDiff = Math.abs(this.normalizeAngle(angToFlash - this.aimAngle));
          const distFactor = Math.max(0.28, 1 - pd / 390);

          if (angDiff <= 1.32) {
            // Directly inside player's forward vision cone (helmet visor reduces blind & ghost!)
            const flashMult = Math.max(0.2, 1 - (this.getActiveHelmetDef()?.flashResist ?? 0));
            blindIntensity = distFactor * flashMult;
            const blindSec = (1.45 + distFactor * 1.05) * flashMult;
            const ghostSec = (3.2 + distFactor * 1.5) * flashMult;
            this.flashBlindTimer = Math.max(this.flashBlindTimer, blindSec);
            this.flashBlindMax = Math.max(this.flashBlindMax, this.flashBlindTimer);
            this.flashGhostTimer = Math.max(this.flashGhostTimer, ghostSec);
            this.flashGhostMax = Math.max(this.flashGhostMax, this.flashGhostTimer);
            this.camShake = Math.max(this.camShake, Math.round(10 * flashMult));
            this.pushToast(
              flashMult < 0.7
                ? `🪖 防闪面罩削弱了闪光弹效果 (-${Math.round((1 - flashMult) * 100)}%)！`
                : '⚡ 正面吃满闪光弹！视线致盲并产生重影！'
            );
          } else if (angDiff <= 1.85) {
            // Peripheral glare
            const flashMult = Math.max(0.2, 1 - (this.getActiveHelmetDef()?.flashResist ?? 0));
            blindIntensity = distFactor * 0.48 * flashMult;
            const blindSec = (0.55 + distFactor * 0.55) * flashMult;
            const ghostSec = (1.8 + distFactor * 1.0) * flashMult;
            this.flashBlindTimer = Math.max(this.flashBlindTimer, blindSec);
            this.flashBlindMax = Math.max(this.flashBlindMax, this.flashBlindTimer);
            this.flashGhostTimer = Math.max(this.flashGhostTimer, ghostSec);
            this.flashGhostMax = Math.max(this.flashGhostMax, this.flashGhostTimer);
            this.camShake = Math.max(this.camShake, 5);
            this.pushToast('⚡ 视野边缘受闪光弹波及，出现短暂重影！');
          } else {
            // Turned away (>106°): tactical anti-flash dodge!
            blindIntensity = 0.1;
            this.flashBlindTimer = Math.max(this.flashBlindTimer, 0.18);
            this.flashBlindMax = Math.max(this.flashBlindMax, 0.3);
            this.spawnFloatingPopup(this.px, this.py - 26, '🕶️ 成功背闪!', '#8cf5ff');
          }
        }

        this.sound.playFlashbangDetonate(blindIntensity);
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
        let removeBullet = false;
        for (const e of [...this.enemies]) {
          if (b.piercedEnemyIds?.includes(e.id)) continue;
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

            // 2.5 Weapon-Class Signature Combat Bonus!
            let classMult = 1.0;
            const isSteadyCrit = Boolean(b.isSteadyShot);
            if (b.weaponClass === 'smg' && targetArmor <= 1 && distTraveled <= 185) {
              classMult *= 1.12; // Close-quarters hollow-spray shred vs unarmored!
            } else if (b.weaponClass === 'shotgun' && distTraveled <= 125) {
              classMult *= 1.18; // Point-blank stopping power!
            } else if (isSteadyCrit) {
              classMult *= 1.35; // Steady-aim sniper precision headshot/vital strike!
            }
            const isPiercedHit = Boolean(b.piercedEnemyIds && b.piercedEnemyIds.length > 0);
            if (isPiercedHit) {
              classMult *= 0.75;
            }

            // 3. Roguelike + Weapon Affix Crit (Hollow Point), Frost Slow, LMG Suppression & Explosive Tip AoE!
            const critChance = this.perkCount('perk_hollow_point') * 0.07 + (b.critChanceBonus ?? 0);
            const isCrit = isSteadyCrit || (critChance > 0 && Math.random() < critChance);
            const finalDmg = Math.max(
              2,
              Math.round(b.damage * distMult * penMult * classMult * (isCrit && !isSteadyCrit ? 1.4 : 1.0))
            );
            if (this.perkCount('perk_frost_ammo') > 0) {
              e.slowTimer = Math.max(e.slowTimer, 1.5);
            }
            if (b.suppressSec && b.suppressSec > 0) {
              const isBoss = e.kind === 'boss_butcher' || e.kind === 'boss_warlord';
              e.slowTimer = Math.max(e.slowTimer, isBoss ? b.suppressSec * 0.45 : b.suppressSec);
            }

            // Physical knockback & micro-stagger for shotgun / sniper / LMG hits (wall-safe!)
            if (b.knockbackPx && b.knockbackPx > 0) {
              const isBoss = e.kind === 'boss_butcher' || e.kind === 'boss_warlord';
              const kb = b.knockbackPx * (isBoss ? 0.25 : e.kind === 'armored_zombie' ? 0.55 : 1.0);
              const bLen = Math.hypot(b.vx, b.vy) || 1;
              const kx = e.x + (b.vx / bLen) * kb;
              const ky = e.y + (b.vy / bLen) * kb;
              if (!this.collidesWorld(kx, ky, isBoss ? 14 : 10)) {
                e.x = kx;
                e.y = ky;
              }
            }

            const expStacks = this.perkCount('perk_explosive_tip');
            const expChance = expStacks > 0 ? 0.12 : 0;
            if (expChance > 0 && Math.random() < expChance) {
              this.spawnBurst(b.x, b.y, '#ff9c38', 9);
              const splashDmg = Math.max(4, Math.round(finalDmg * 0.28));
              for (const other of [...this.enemies]) {
                if (other.id !== e.id && Math.hypot(other.x - b.x, other.y - b.y) <= 55) {
                  this.damageEnemy(other, splashDmg, true);
                  this.spawnFloatingPopup(other.x, other.y - 14, `-${splashDmg}`, '#ff9c38');
                }
              }
            }

            const killedNow = e.hp - finalDmg <= 0;
            this.damageEnemy(e, finalDmg, true);
            this.hitmarkerMax = killedNow ? 0.22 : 0.13;
            this.hitmarkerTimer = this.hitmarkerMax;
            this.hitmarkerKind = killedNow
              ? 'kill'
              : isSteadyCrit || isCrit
                ? 'crit'
                : penMult < 0.88
                  ? 'armor'
                  : 'hit';
            this.sound.playHitFeedback(this.hitmarkerKind);

            const popColor = isSteadyCrit
              ? '#ffd966'
              : isCrit
                ? '#ffe14d'
                : penMult < 0.95
                  ? '#b8c4cc'
                  : penMult > 1.02
                    ? '#ffd24c'
                    : '#f0f4f7';
            const popSuffix = isPiercedHit
              ? ' 贯通'
              : isSteadyCrit
                ? ' 凝神'
                : isCrit
                  ? ' 暴击'
                  : penMult < 0.85
                    ? ' 偏转'
                    : '';
            this.spawnFloatingPopup(e.x, e.y - 16, `-${finalDmg}${popSuffix}`, popColor);
            this.spawnBurst(b.x, b.y, this.perkCount('perk_frost_ammo') > 0 ? '#7cf7ff' : '#b81822', 6);
            hit = true;

            if (b.pierceLeft && b.pierceLeft > 0) {
              b.pierceLeft -= 1;
              b.piercedEnemyIds?.push(e.id);
              this.spawnBurst(b.x, b.y, '#ffd966', 4);
              // Leave crisp golden wake behind piercing round!
              this.bulletWakes.push({
                x0: b.startX,
                y0: b.startY,
                x1: b.x,
                y1: b.y,
                color: '#ffd966',
                life: 0.22,
                maxLife: 0.22
              });
            } else {
              removeBullet = true;
              break;
            }
          }
        }
        if (hit && removeBullet) {
          this.bullets.splice(i, 1);
          continue;
        }
      } else if (b.fromBandit) {
        // Enemy ranged attacks (Bandits, Toxic Spitters, Monolith Snipers, Exo-Warlord)
        const hitR = b.specialKind === 'acid' ? 16 : 13;
        if (Math.hypot(this.px - b.x, this.py - b.y) <= hitR) {
          const isAcid = b.specialKind === 'acid';
          const isSniper = b.specialKind === 'sniper';
          this.bulletWakes.push({
            x0: b.startX,
            y0: b.startY,
            x1: b.x,
            y1: b.y,
            color: isAcid ? '#7dff4d' : isSniper ? '#5cf2ff' : '#ff6b3d',
            life: isSniper ? 0.68 : 0.48,
            maxLife: isSniper ? 0.68 : 0.48
          });
          if (isAcid) {
            this.poisonTimer = Math.max(this.poisonTimer, 4.5);
            this.spawnFloatingPopup(this.px, this.py - 28, '☣️ 中毒! [6/H解毒]', '#7dff4d');
          }
          this.applyPlayerDamage(
            b.damage,
            isSniper ? Math.random() < 0.55 : isAcid ? false : Math.random() < 0.25,
            isAcid
              ? '被剧毒喷射者腐蚀致死'
              : isSniper
                ? '被禁区狙击精英一枪狙杀'
                : '在交火中被废土武装强盗击毙',
            isAcid ? '☣️酸液喷吐' : isSniper ? '🎯精英狙击' : '🔫强盗射击',
            b.startX,
            b.startY,
            b.armorPen
          );
          this.spawnBurst(b.x, b.y, isAcid ? '#6dff52' : isSniper ? '#5cf2ff' : '#ff4d4d', 9);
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

  private rollRareEnemyKeycard(kind: EnemyKind): string | null {
    if (!this.zone) return null;
    const isBoss = kind === 'boss_butcher' || kind === 'boss_warlord';
    const chance = isBoss
      ? 0.16
      : kind === 'bandit'
        ? 0.022
        : kind === 'armored_zombie'
          ? 0.012
          : 0.004;
    if (Math.random() >= chance) return null;

    const zid = this.zone.id;
    if (zid === 'cordon' || zid === 'swamp') {
      return 'keycard_green';
    }
    if (zid === 'depot' || zid === 'pripyat') {
      if (isBoss) return 'keycard_blue';
      return Math.random() < 0.55 ? 'keycard_green' : 'keycard_blue';
    }
    // High-tier lab_x4 / cnpp: Blue & ultra-rare Red Keycards!
    if (isBoss) {
      return Math.random() < 0.72 ? 'keycard_red' : 'keycard_blue';
    }
    return Math.random() < 0.42 ? 'keycard_red' : 'keycard_blue';
  }

  private killEnemy(e: ActiveEnemy, byPlayer: boolean): void {
    const idx = this.enemies.indexOf(e);
    if (idx === -1) return;
    this.enemies.splice(idx, 1);

    const isBoss = e.kind === 'boss_butcher' || e.kind === 'boss_warlord';
    // Volatile Bloater detonates on death — rewarding tactical long-range chain kills inside hordes!
    if (e.kind === 'boom_zombie') {
      this.detonateBoomZombie(e.x, e.y, e.damage);
    }
    // Schedule A-Life style out-of-range respawn for regular enemies (Bosses NEVER respawn!)
    if (!isBoss && this.map && this.respawnQueue.length < this.initialEnemyCount) {
      const rx = e.patrolX;
      const ry = e.patrolY;
      const rtx = Math.floor(rx / TILE_SIZE);
      const rty = Math.floor(ry / TILE_SIZE);
      const rid = this.map.roomIds[rty]?.[rtx] ?? -1;
      const rTile = this.map.tiles[rty]?.[rtx];
      const inLockedRoom = rid >= 0 && Boolean(this.map.rooms[rid]?.lockedCardTier);
      if (!inLockedRoom && rTile && isTileWalkable(rTile) && rTile !== 'bridge') {
        const baseDelay = this.zone?.id === 'cordon' ? 58 : 44;
        this.respawnQueue.push({
          kind: e.kind,
          x: rx,
          y: ry,
          patrolCenterX: rx,
          patrolCenterY: ry,
          timer: baseDelay + Math.random() * 20
        });
      }
    }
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

      if (e.kind === 'bandit' || e.kind === 'exo_sniper') {
        this.killsBandits += 1;
        this.incrementQuestProgress('kill_bandits', 1);
        this.addPerkCharge(e.kind === 'exo_sniper' ? 26 : 20);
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
        this.addPerkCharge(
          e.kind === 'psi_stalker'
            ? 24
            : e.kind === 'armored_zombie' || e.kind === 'spitter_zombie' || e.kind === 'boom_zombie'
              ? 16
              : 12
        );
      }
    }

    // Drop lootable Corpse Backpack for Bandits, Bosses & Armored Zombies + Ultra-Rare Keycard Roll!
    if (!this.map || !this.zone) return;
    const droppedKeycardId = byPlayer ? this.rollRareEnemyKeycard(e.kind) : null;
    if (droppedKeycardId) {
      this.spawnBurst(e.x, e.y, '#5cf2ff', 14);
      this.spawnFloatingPopup(e.x, e.y - 24, '💳 掉落门禁卡!', '#5cf2ff');
    }

    if (isBoss) {
      const bossGunPool = ['groza_14', 'rpk74m', 'svd_dragunov', 'as_val', 'vss_vintorez', 'pkm_machinegun'];
      const pickedBossGun = bossGunPool[Math.floor(Math.random() * bossGunPool.length)];
      const epicPool = ['military_radio', 'intel_usb', 'mod_supp_alpha', 'mod_mag_drum'];
      const bossDrops: ItemStack[] = [
        createItemStack(epicPool[Math.floor(Math.random() * epicPool.length)], 1, false),
        createItemStack('army_medkit', 2, false),
        createItemStack('gun_parts', 3, false),
        createItemStack('precision_alloy', 2, false),
        createItemStack('blueprint_frag', Math.random() < 0.55 ? 2 : 1, false),
        createItemStack(Math.random() < 0.5 ? 'ammo_762x54_bt' : 'ammo_9x39_bp', 18, false)
      ];
      if (droppedKeycardId) {
        bossDrops.unshift(createItemStack(droppedKeycardId, 1, false));
      }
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
      const items: ItemStack[] = [...rollContainerLoot('corpse_bag', this.getEffectiveLootMult(), this.zone.id)];
      if (droppedKeycardId) {
        items.unshift(createItemStack(droppedKeycardId, 1, false));
      }
      if (Math.random() < 0.16) {
        const pickedGun = gunPool[Math.floor(Math.random() * gunPool.length)];
        const modChance = this.zone.id === 'cordon' ? 0.08 : this.zone.id === 'lab_x4' || this.zone.id === 'cnpp' ? 0.3 : 0.18;
        items.unshift(createLootWeaponWithRandomMods(pickedGun, modChance, false, 24, 54));
      } else if (Math.random() < 0.55) {
        items.push(createItemStack('gun_parts', Math.random() < 0.35 ? 2 : 1, false));
        // Only mid/deep zones drop blueprint fragments from bandits (low-tier maps stay gated!)
        if (this.zone.id !== 'cordon' && this.zone.id !== 'swamp' && Math.random() < 0.15) {
          items.push(createItemStack('blueprint_frag', 1, false));
        }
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
    } else if (e.kind === 'exo_sniper') {
      const sItems: ItemStack[] = [
        ...rollContainerLoot('corpse_bag', this.getEffectiveLootMult(), this.zone.id),
        createItemStack(Math.random() < 0.55 ? 'ammo_762x54_bt' : 'ammo_545_bs', 12, false),
        createItemStack('precision_alloy', 1, false)
      ];
      if (droppedKeycardId) sItems.unshift(createItemStack(droppedKeycardId, 1, false));
      if (Math.random() < 0.35) sItems.push(createItemStack('blueprint_frag', 1, false));
      if (Math.random() < 0.24) {
        sItems.unshift(createLootWeaponWithRandomMods('svd_dragunov', 0.4, false, 48, 76));
      }
      this.map.containers.push({
        id: `sniper_bag_${e.id}`,
        kind: 'corpse_bag',
        nameCn: '狙击精英战术背囊',
        x: e.x,
        y: e.y,
        items: sItems,
        openedOnce: false
      });
    } else if (e.kind === 'psi_stalker') {
      const pItems: ItemStack[] = [
        createItemStack('precision_alloy', Math.random() < 0.5 ? 2 : 1, false),
        createItemStack('antirad_pills', 1, false)
      ];
      if (droppedKeycardId) pItems.unshift(createItemStack(droppedKeycardId, 1, false));
      if (Math.random() < 0.38) pItems.push(createItemStack('blueprint_frag', 1, false));
      if (Math.random() < 0.26) pItems.push(createItemStack(Math.random() < 0.5 ? 'art_sparkler' : 'art_nightstar', 1, false));
      this.map.containers.push({
        id: `psi_bag_${e.id}`,
        kind: 'artifact_pod',
        nameCn: '灵能电击体异象残核',
        x: e.x,
        y: e.y,
        items: pItems,
        openedOnce: false
      });
    } else if (e.kind === 'spitter_zombie' && Math.random() < 0.6) {
      const spItems: ItemStack[] = [
        createItemStack('mutant_claw', 1, false),
        createItemStack('antirad_pills', 1, false)
      ];
      if (droppedKeycardId) spItems.unshift(createItemStack(droppedKeycardId, 1, false));
      this.map.containers.push({
        id: `spitter_bag_${e.id}`,
        kind: 'corpse_bag',
        nameCn: '剧毒喷射者残骸',
        x: e.x,
        y: e.y,
        items: spItems,
        openedOnce: false
      });
    } else if (droppedKeycardId || (e.kind === 'armored_zombie' && Math.random() < 0.55) || Math.random() < 0.18) {
      const zItems = rollContainerLoot('corpse_bag', this.getEffectiveLootMult() * 0.85, this.zone.id);
      if (droppedKeycardId) {
        zItems.unshift(createItemStack(droppedKeycardId, 1, false));
      }
      this.map.containers.push({
        id: `zom_bag_${e.id}`,
        kind: 'corpse_bag',
        nameCn: '遇难潜行者挎包',
        x: e.x,
        y: e.y,
        items: zItems,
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
      if (e.blindTimer > 0) e.blindTimer = Math.max(0, e.blindTimer - dt);
      if (e.flashCooldown > 0) e.flashCooldown -= dt;

      // Flashed / blinded enemy stumbles blindly and cannot aim or attack!
      if (e.blindTimer > 0) {
        e.aimWindupTimer = 0;
        e.burstLeft = 0;
        e.angle += Math.sin(this.elapsed * 9 + e.id) * 2.4 * dt;
        const step = e.speed * 0.3 * dt;
        const res = this.moveEntityWithSlide(e.x, e.y, Math.cos(e.angle) * step, Math.sin(e.angle) * step, 11, false);
        e.x = res.x;
        e.y = res.y;
        e.walkPhase += dt * 4;
        continue;
      }

      const distToPlayer = Math.hypot(this.px - e.x, e.y - this.py);
      // 60FPS mega-map optimization: sleep distant unalerted enemies (>1150px away) until player approaches!
      if (distToPlayer > 1150 && e.alertTimer <= 0) continue;

      const eTile = this.map?.tiles[Math.floor(e.y / TILE_SIZE)]?.[Math.floor(e.x / TILE_SIZE)];
      const eTerrainSlow = eTile === 'barbed_wire' ? 0.6 : eTile === 'mud' ? 0.78 : 1.0;
      const slowMult = (e.slowTimer > 0 ? 0.78 : 1.0) * eTerrainSlow;
      const isRangedEnemy =
        e.kind === 'bandit' ||
        e.kind === 'exo_sniper' ||
        e.kind === 'spitter_zombie' ||
        e.kind === 'boss_warlord';
      const angFromPlayer = Math.abs(
        this.normalizeAngle(Math.atan2(e.y - this.py, e.x - this.px) - this.aimAngle)
      );
      // Symmetrical Tall-Grass Concealment:
      // - Player in tall grass & enemy OUTSIDE grass (and player hasn't fired recently): enemy cannot see player except face-bump (<52px)!
      // - BOTH player and enemy in tall grass: mutual visibility!
      const playerInGrass = this.currentFootTile === 'tall_grass';
      const enemyInGrass = eTile === 'tall_grass';
      const playerHiddenFromEnemy =
        playerInGrass && !enemyInGrass && this.elapsed - this.lastShotTime > 2.2;
      // Ranged enemies outside player's vision cone have shorter awareness so they don't snipe from deep off-cone fog!
      const baseSightLimit = isRangedEnemy && angFromPlayer >= 1.15 ? 245 : 355;
      const sightLimit = playerHiddenFromEnemy ? 52 : baseSightLimit;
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
        // Bandit, Monolith Sniper, Toxic Spitter & Exo-Warlord ranged AI with distinct telegraphs!
        const keepDist =
          e.kind === 'exo_sniper'
            ? 250
            : e.kind === 'boss_warlord'
              ? 195
              : e.kind === 'spitter_zombie'
                ? 145
                : 170;
        if (d > keepDist && e.aimWindupTimer <= 0 && e.burstLeft <= 0) {
          const spd = e.speed * slowMult * dt;
          const res = this.moveEntityWithSlide(e.x, e.y, (dx / d) * spd, (dy / d) * spd, 11, false);
          e.x = res.x;
          e.y = res.y;
          e.walkPhase += dt * 8 * slowMult;
        }
        const fireEnemyShot = () => {
          e.muzzleTimer = 0.14;
          e.firingRevealTimer = 1.2;
          const isAcid = e.kind === 'spitter_zombie';
          const isSniper = e.kind === 'exo_sniper';
          if (distToPlayer < 640 && !isAcid) {
            this.sound.playGunshot(
              e.kind === 'boss_warlord' ? 'heavy' : isSniper ? 'heavy' : 'rifle',
              isSniper,
              Math.max(0.24, 1 - distToPlayer / 680)
            );
            this.addSoundBlip(e.x, e.y, isSniper ? '#5cf2ff' : '#ff5e36');
          } else if (isAcid) {
            this.sound.playZombieGroan(0.5);
          }
          const spread = (Math.random() - 0.5) * (isSniper ? 0.03 : isAcid ? 0.12 : e.kind === 'boss_warlord' ? 0.16 : 0.13);
          const shotAng = e.angle + spread;
          const bx = e.x + Math.cos(shotAng) * (e.kind === 'boss_warlord' ? 24 : 18);
          const by = e.y + Math.sin(shotAng) * (e.kind === 'boss_warlord' ? 24 : 18);
          const bSpd = isAcid ? 275 : isSniper ? 740 : e.kind === 'boss_warlord' ? 470 : 430;
          this.bullets.push({
            fromPlayer: false,
            fromBandit: true,
            specialKind: isAcid ? 'acid' : isSniper ? 'sniper' : undefined,
            x: bx,
            y: by,
            startX: bx,
            startY: by,
            vx: Math.cos(shotAng) * bSpd,
            vy: Math.sin(shotAng) * bSpd,
            damage: e.damage,
            effectiveRangePx: isSniper ? 460 : isAcid ? 280 : e.kind === 'boss_warlord' ? 350 : 320,
            falloffMinRatio: isSniper ? 0.92 : 0.75,
            armorPen: isSniper ? 4 : e.kind === 'boss_warlord' ? 3 : 2,
            life: isAcid ? 1.05 : isSniper ? 0.7 : 0.82,
            color: isAcid ? '#6dff52' : isSniper ? '#6df7ff' : e.kind === 'boss_warlord' ? '#ff2a38' : '#ff5238'
          });
          this.bulletWakes.push({
            x0: bx,
            y0: by,
            x1: bx + Math.cos(shotAng) * Math.min(distToPlayer, isSniper ? 200 : 120),
            y1: by + Math.sin(shotAng) * Math.min(distToPlayer, isSniper ? 200 : 120),
            color: isAcid
              ? 'rgba(110, 255, 85, 0.5)'
              : isSniper
                ? 'rgba(92, 242, 255, 0.75)'
                : 'rgba(255, 165, 90, 0.55)',
            life: isSniper ? 0.42 : 0.28,
            maxLife: isSniper ? 0.42 : 0.28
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
            } else if (e.kind === 'exo_sniper') {
              e.attackCooldown = 1.9 + Math.random() * 0.5;
            } else if (e.kind === 'spitter_zombie') {
              e.attackCooldown = 1.7 + Math.random() * 0.4;
            } else {
              e.attackCooldown = 0.85 + Math.random() * 0.45;
            }
          }
        } else if (d < e.attackRange && e.attackCooldown <= 0) {
          const canThrowFlash =
            e.flashCooldown <= 0 &&
            d > 125 &&
            d < 290 &&
            (e.kind === 'boss_warlord' ||
              (e.kind === 'bandit' &&
                this.zone &&
                this.zone.id !== 'cordon' &&
                this.zone.id !== 'swamp' &&
                Math.random() < 0.14));
          if (canThrowFlash) {
            e.flashCooldown = e.kind === 'boss_warlord' ? 12.5 : 18.0;
            e.attackCooldown = 1.25;
            const throwAng = Math.atan2(this.py - e.y, this.px - e.x) + (Math.random() - 0.5) * 0.16;
            const throwSpd = Math.min(310, Math.max(180, d * 1.15));
            this.thrown.push({
              kind: 'flashbang',
              fromEnemy: true,
              x: e.x + Math.cos(throwAng) * 16,
              y: e.y + Math.sin(throwAng) * 16,
              vx: Math.cos(throwAng) * throwSpd,
              vy: Math.sin(throwAng) * throwSpd,
              timer: 1.1,
              maxTime: 1.1
            });
            this.spawnFloatingPopup(e.x, e.y - 24, '⚡ 敌方投掷闪光弹!', '#fff275');
            this.pushToast('⚠️ 敌人扔出闪光弹！快转身背对或躲入掩体防闪！');
          } else {
            e.aimWindupTimer =
              e.kind === 'exo_sniper' ? 0.95 : e.kind === 'boss_warlord' ? 0.48 : e.kind === 'spitter_zombie' ? 0.55 : 0.42;
            e.firingRevealTimer = e.kind === 'exo_sniper' ? 1.3 : 0.9;
            this.addSoundBlip(e.x, e.y, e.kind === 'exo_sniper' ? '#5cf2ff' : e.kind === 'spitter_zombie' ? '#6dff52' : '#ffae38');
          }
        }
      } else {
        e.aimWindupTimer = 0;
        e.burstLeft = 0;

        // Psi-Stalker Phase-Blink Flanking Dash!
        if (e.kind === 'psi_stalker' && seesPlayer && e.flashCooldown <= 0 && distToPlayer > 95 && distToPlayer < 290) {
          e.flashCooldown = 5.4 + Math.random() * 1.8;
          const flankAng = Math.atan2(e.y - this.py, e.x - this.px) + (Math.random() < 0.5 ? 1 : -1) * 1.15;
          const bx = this.px + Math.cos(flankAng) * 86;
          const by = this.py + Math.sin(flankAng) * 86;
          if (!this.collidesWorld(bx, by, 12)) {
            this.spawnBurst(e.x, e.y, '#7cf7ff', 10);
            e.x = bx;
            e.y = by;
            this.spawnBurst(bx, by, '#7a6bff', 12);
            this.sound.playAnomalyZap();
            this.spawnFloatingPopup(bx, by - 22, '⚡ 灵能闪现!', '#7cf7ff');
          }
        }

        // Volatile Bloater detonates on close contact!
        if (e.kind === 'boom_zombie' && distToPlayer <= 56 && this.hasLineOfSight(e.x, e.y, this.px, this.py)) {
          this.killEnemy(e, false);
          continue;
        }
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
              : e.kind === 'psi_stalker'
                ? '⚡灵能电击'
                : e.kind === 'fast_hound'
                  ? '🐕变异犬撕咬'
                  : e.kind === 'armored_zombie'
                    ? '🧟重甲尸攻击'
                    : '🧟丧尸抓伤';
          if (e.kind === 'psi_stalker') {
            this.stamina = Math.max(0, this.stamina - 22);
            this.sound.playAnomalyZap();
          }
          const meleePen =
            e.kind === 'boss_butcher' || e.kind === 'psi_stalker'
              ? 3
              : e.kind === 'armored_zombie'
                ? 2
                : 1;
          this.applyPlayerDamage(e.damage, causesBleed, deathLabel, hitSource, e.x, e.y, meleePen);
        }
      }
    }
  }

  private addSoundBlip(wx: number, wy: number, color: string): void {
    const ang = Math.atan2(wy - this.py, wx - this.px);
    if (this.soundBlips.some((b) => Math.abs(b.angle - ang) < 0.35 && b.life > 0.45)) return;
    this.soundBlips.push({ angle: ang, color, life: 0.85 });
  }

  private getPlayerArmorTier(damageReduction: number): number {
    if (damageReduction >= 0.62) return 6;
    if (damageReduction >= 0.5) return 5;
    if (damageReduction >= 0.38) return 4;
    if (damageReduction >= 0.28) return 3;
    if (damageReduction >= 0.18) return 2;
    return 1;
  }

  private applyPlayerDamage(
    rawDmg: number,
    inflictBleed: boolean,
    deathReason: string,
    sourceLabel = '受伤',
    sourceX?: number,
    sourceY?: number,
    incomingPen = 1
  ): void {
    // Interrupt open loot modal on hit so player can fight back immediately!
    if (this.openContainer) {
      this.openContainer = null;
      this.pushToast('⚠️ 遭受袭击！已自动退出搜刮状态！');
    }

    let reduction = getCombinedArtifactBonuses(this.save).damageReductionBonus;
    let flatBlock = 0;
    const armorStack = this.save.loadout.armor;
    const armorDef = armorStack ? ITEMS[armorStack.itemId]?.armor : undefined;
    if (armorStack && armorDef && (armorStack.durability ?? 0) > 0) {
      const armorTier = this.getPlayerArmorTier(armorDef.damageReduction);
      const tierDiff = armorTier - incomingPen;
      let effectiveArmorRed = armorDef.damageReduction;
      let wearMult = 0.24;
      if (tierDiff > 0) {
        // Ballistic tier advantage: heavy armor strongly shrugs off low-tier claws & bullets + takes much less wear!
        effectiveArmorRed += tierDiff * 0.12;
        flatBlock = Math.round(tierDiff * 2.5);
        wearMult = Math.max(0.08, 0.22 - tierDiff * 0.05);
      } else if (tierDiff < 0) {
        // High-pen rounds partially defeat light armor
        effectiveArmorRed = Math.max(0.06, effectiveArmorRed + tierDiff * 0.1);
        wearMult = 0.30 + Math.abs(tierDiff) * 0.05;
      }
      const aDurLv = armorStack.durLv ?? 0;
      wearMult *= Math.max(0.5, 1 - aDurLv * 0.05);
      reduction += effectiveArmorRed;
      const aNums = getItemDurabilityNums(armorStack);
      const nextDur = Math.max(0, aNums.cur - Math.max(1, Math.round(rawDmg * wearMult * 2.8)));
      armorStack.durability = nextDur;
      if (aNums.cur > 0 && nextDur === 0) {
        this.pushToast(`⚠️ 警告：【${ITEMS[armorStack.itemId]?.cnName ?? '护甲'}】耐久归零已破损，失去防弹减伤！`);
      }
    }
    const helmetStack = this.save.loadout.helmet;
    const helmetDef = this.getActiveHelmetDef();
    if (helmetStack && helmetDef) {
      reduction += helmetDef.damageReduction;
      const hDurLv = helmetStack.durLv ?? 0;
      const hWearMult = 0.10 * Math.max(0.5, 1 - hDurLv * 0.05);
      const hNums = getItemDurabilityNums(helmetStack);
      const nextH = Math.max(0, hNums.cur - Math.max(1, Math.round(rawDmg * hWearMult * 3.0)));
      helmetStack.durability = nextH;
      if (hNums.cur > 0 && nextH === 0) {
        this.pushToast(`⚠️ 警告：【${ITEMS[helmetStack.itemId]?.cnName ?? '头盔'}】耐久归零，电子眼/红外/防弹功能已离线！`);
      }
    }
    reduction = Math.min(0.88, reduction);

    const minFloor = flatBlock > 0 ? 1 : 3;
    const finalDmg = Math.max(minFloor, Math.round(rawDmg * (1 - reduction)) - flatBlock);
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

    if (this.isDowned) {
      this.fakeHp -= hpDmg;
    } else {
      this.hp -= hpDmg;
    }
    if (this.autoPilot.logger.activeInRaid) {
      this.autoPilot.logger.recordDamage(
        this.elapsed,
        hpDmg,
        sourceLabel,
        this.isDowned ? Math.max(0, this.fakeHp) : Math.max(0, this.hp),
        this.isDowned
      );
    }
    this.hurtFlashTimer = 0.22;
    this.camShake = Math.max(this.camShake, 7);
    this.sound.playPlayerHurt();

    // Always show floating cause & damage number + directional threat indicator so no hit is ever mysterious!
    this.spawnFloatingPopup(
      this.px,
      this.py - 22,
      this.isDowned ? `-${hpDmg} 假血 ${sourceLabel}` : `-${hpDmg} ${sourceLabel}`,
      this.isDowned ? '#ff9838' : '#ff5c66'
    );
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

    if (this.isDowned) {
      if (this.fakeHp <= 0) {
        this.fakeHp = 0;
        this.handlePlayerDeath(this.pendingDeathReason || deathReason);
      }
    } else if (this.hp <= 0) {
      // Trigger Last-Stand Downed Fake-HP window (100% maxHp fake bar draining 10%/s)!
      this.hp = 0;
      this.isDowned = true;
      this.fakeHp = this.maxHp;
      this.pendingDeathReason = deathReason;
      this.spawnFloatingPopup(this.px, this.py - 36, '💔 濒死假血! 速按[3/5]急救!', '#ffaa38');
      this.pushToast('🚨 进入濒死状态！假血每秒流失 10%（10秒内归零即死亡），立刻使用医疗包恢复正常生命！');
      if (this.autoPilot.logger.activeInRaid) {
        this.autoPilot.logger.recordDowned(this.elapsed, deathReason, this.px, this.py);
      }
      if (this.autopilotActive) {
        this.emergencyStashValuablesToSafeBox();
      }
    }
  }

  /**
   * AutoPilot Last-Second Safe Box Rescue:
   * Before bleedout finishes, moves the highest-value equipped gear & loot (keycards, mythic reds,
   * artifacts, blueprints, active primary/secondary guns, armor, and even prized backpack!) into the Safe Box!
   */
  private emergencyStashValuablesToSafeBox(): void {
    const safeD = getSafeBoxGridDims(this.save);
    autoPackSpatialGrid(this.save.safeBoxItems, safeD.cols, safeD.rows);

    const hasHealMed = this.getAllCarryMeds().some((i) => (ITEMS[i.itemId]?.med?.healHp ?? 0) > 0);
    const salvageScore = (st: ItemStack): number => {
      const def = ITEMS[st.itemId];
      if (!def) return -1;
      const sz = getItemGridSize(st.itemId, false);
      const cells = Math.max(1, sz.w * sz.h);
      const unitVal = getStackValueRubles(st) / cells;
      let bonus = 0;
      if (def.category === 'keycard') bonus = 1_500_000;
      else if (def.rarity === 'mythic') bonus = 900_000;
      else if (def.category === 'artifact') bonus = 650_000;
      else if (def.rarity === 'legendary') bonus = 400_000;
      else if (def.id === 'blueprint_frag') bonus = 300_000;
      else if (def.category === 'weapon') bonus = 220_000;
      else if (def.category === 'armor') bonus = 180_000;
      else if (def.category === 'backpack') bonus = 120_000;
      else if (def.rarity === 'epic') bonus = 90_000;
      return bonus + unitVal;
    };

    const candidates: Array<{ st: ItemStack; take: () => void }> = [];
    // Always protect high-value backpack/pocket contents & equipped artifacts first
    for (const key of ['artifact1', 'artifact2'] as const) {
      const eq = this.save.loadout[key];
      if (eq) {
        candidates.push({
          st: eq,
          take: () => {
            this.save.loadout[key] = null;
          }
        });
      }
    }
    for (const st of [...this.save.backpackItems]) {
      const uid = st.uid;
      candidates.push({
        st,
        take: () => {
          const idx = this.save.backpackItems.findIndex((x) => x.uid === uid);
          if (idx !== -1) this.save.backpackItems.splice(idx, 1);
        }
      });
    }
    // If no healing medkit remains (imminent death!), also rescue equipped guns, armor, and high-tier backpack itself!
    if (!hasHealMed) {
      for (const key of ['primary', 'secondary', 'tertiary', 'armor', 'helmet', 'boots', 'gloves', 'backpack'] as const) {
        const eq = this.save.loadout[key];
        if (eq) {
          candidates.push({
            st: eq,
            take: () => {
              this.save.loadout[key] = null;
            }
          });
        }
      }
    }

    candidates.sort((a, b) => salvageScore(b.st) - salvageScore(a.st));
    const savedNames: string[] = [];

    for (const c of candidates) {
      if (ITEMS[c.st.itemId]?.category === 'ammo' || ITEMS[c.st.itemId]?.category === 'med') continue;
      const clone: ItemStack = { ...c.st, gridX: undefined, gridY: undefined, rotated: false };
      if (tryStoreInSpatialGrid(this.save.safeBoxItems, safeD.cols, safeD.rows, clone)) {
        c.take();
        savedNames.push(ITEMS[c.st.itemId]?.cnName ?? c.st.itemId);
        continue;
      }

      // Safe Box full: evict strictly lower-priority safe box items back to backpack to make room!
      const cScore = salvageScore(c.st);
      const victims = [...this.save.safeBoxItems]
        .filter((s) => salvageScore(s) * 1.15 < cScore)
        .sort((a, b) => salvageScore(a) - salvageScore(b));
      if (victims.length === 0) continue;

      const dropUids = new Set<string>();
      let canFit = false;
      for (const v of victims) {
        dropUids.add(v.uid);
        const simSafe = this.save.safeBoxItems.filter((x) => !dropUids.has(x.uid)).map((x) => ({ ...x }));
        autoPackSpatialGrid(simSafe, safeD.cols, safeD.rows);
        if (tryStoreInSpatialGrid(simSafe, safeD.cols, safeD.rows, { ...clone })) {
          canFit = true;
          break;
        }
        if (dropUids.size >= 4) break;
      }
      if (!canFit) continue;

      for (let i = this.save.safeBoxItems.length - 1; i >= 0; i--) {
        if (dropUids.has(this.save.safeBoxItems[i].uid)) {
          const [evicted] = this.save.safeBoxItems.splice(i, 1);
          this.save.backpackItems.push(evicted);
        }
      }
      autoPackSpatialGrid(this.save.safeBoxItems, safeD.cols, safeD.rows);
      if (tryStoreInSpatialGrid(this.save.safeBoxItems, safeD.cols, safeD.rows, clone)) {
        c.take();
        savedNames.push(ITEMS[c.st.itemId]?.cnName ?? c.st.itemId);
      }
    }

    if (savedNames.length > 0) {
      this.pushToast(
        `🔒 AI临终抢救！已紧急存入安全箱：${savedNames.slice(0, 4).join('、')}${savedNames.length > 4 ? `等${savedNames.length}件` : ''}！`
      );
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
    syncDiscoveredTrophies(this.save);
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

    const autopilotReport = this.buildAndSaveAutoPilotReport(zone, 'extracted', ext.nameCn);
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
      highlightItems: this.collectAllCarriedHighlights(),
      autopilotReport
    });
  }

  private handlePlayerDeath(reason: string): void {
    if (!this.zone) return;
    const zone = this.zone;
    const autopilotReport = this.buildAndSaveAutoPilotReport(zone, 'kia', reason);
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
        : `${reason}（随身装备遗失在禁区，🔒 安全箱内物资已 100% 保留！）`,
      autopilotReport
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
      this.save.loadout.tertiary ?? null,
      this.save.loadout.armor,
      this.save.loadout.helmet ?? null,
      this.save.loadout.boots ?? null,
      this.save.loadout.gloves ?? null,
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

  private detonateBoomZombie(x: number, y: number, baseDmg: number): void {
    this.sound.playExplosion();
    this.spawnBurst(x, y, '#ff7326', 24);
    this.spawnBurst(x, y, '#ffe066', 14);
    this.alertEnemiesBySound(x, y, 420);
    const radius = 88;
    const dToP = Math.hypot(this.px - x, this.py - y);
    if (dToP <= radius) {
      const dmg = Math.max(10, Math.round(baseDmg * (1 - dToP / (radius + 20))));
      this.radiation = Math.min(100, this.radiation + 10);
      this.applyPlayerDamage(dmg, true, '被爆裂自爆体炸飞', '💥自爆体爆裂', x, y);
    }
    // Tactical chain-reaction: shooting a Volatile Bloater inside a horde blasts nearby enemies!
    for (const other of [...this.enemies]) {
      const dO = Math.hypot(other.x - x, other.y - y);
      if (dO <= radius) {
        const splash = Math.max(18, Math.round(92 * (1 - dO / (radius + 25))));
        this.damageEnemy(other, splash, true);
        this.spawnFloatingPopup(other.x, other.y - 16, `💥-${splash}`, '#ff9838');
      }
    }
  }

  private updateEnemyRespawns(dt: number): void {
    if (!this.map || this.respawnQueue.length === 0) return;
    const night = this.getNightFactor();
    // Darkness & Blood Moon subtly accelerate distant monster replenishment!
    let rateMult = 1.0;
    if (night >= 0.5) rateMult *= 1.38;
    else if (night >= 0.25) rateMult *= 1.15;
    if (this.activeEvent?.id === 'ev_blood_moon') rateMult *= 1.3;

    const activeEff = this.getCachedWeaponStats(this.getActiveWeaponStack());
    const minSafeDist = Math.max(620, (activeEff?.visionRangePx ?? 450) + 120);
    const maxAlive = this.initialEnemyCount + 12;

    for (let i = this.respawnQueue.length - 1; i >= 0; i--) {
      const q = this.respawnQueue[i];
      q.timer -= dt * rateMult;
      if (q.timer > 0) continue;

      if (this.enemies.length >= maxAlive) {
        q.timer = 6.0;
        continue;
      }

      const dToPlayer = Math.hypot(q.x - this.px, q.y - this.py);
      if (dToPlayer < minSafeDist) {
        // Player is still nearby — politely defer until they leave the sector!
        q.timer = 4.0;
        continue;
      }

      // Skip if an anomaly currently sits on top of the anchor
      if (this.map.anomalies.some((a) => Math.hypot(q.x - a.x, q.y - a.y) < a.radius + 24)) {
        q.timer = 6.0;
        continue;
      }

      const fresh = this.createEnemyInstance(q.kind, q.x, q.y, q.patrolCenterX, q.patrolCenterY);
      fresh.radarPingAlpha = 0.65;
      this.enemies.push(fresh);
      this.respawnQueue.splice(i, 1);
    }
  }

  private updateDarkAmbientSpawns(dt: number): void {
    if (!this.map || !this.zone) return;
    const night = this.getNightFactor();
    const isNight = night >= 0.48;
    const isBloodMoon = this.activeEvent?.id === 'ev_blood_moon';
    const threat = this.getMutationThreatLevel();
    // All-day low-frequency dark-edge replenishment; exact 2× rate at night + mutation acceleration!
    const threatRate = Math.min(2.8, 1 + threat * 0.14);
    const rateMult = (isNight ? 2.0 : night >= 0.25 ? 1.35 : 1.0) * (isBloodMoon ? 1.25 : 1.0) * threatRate;
    this.darkSpawnTimer -= dt * rateMult;
    if (this.darkSpawnTimer > 0) return;

    const isCordon = this.zone.id === 'cordon';
    this.darkSpawnTimer = (isCordon ? 48 : 38) + Math.random() * (isCordon ? 16 : 14);

    const maxAlive = this.initialEnemyCount + 18 + Math.min(24, threat * 4);
    if (this.enemies.length >= maxAlive) return;

    const basePack = isNight
      ? isCordon
        ? 1 + (Math.random() < 0.7 ? 1 : 0)
        : 2 + (Math.random() < 0.55 ? 1 : 0)
      : isCordon
        ? 1
        : Math.random() < 0.4
          ? 2
          : 1;
    const packSize = Math.min(4, maxAlive - this.enemies.length, basePack + Math.floor(threat / 4) + (isBloodMoon && Math.random() < 0.5 ? 1 : 0));

    const spawned = this.spawnDarkEdgePack(packSize, threat);
    if (spawned === 0) {
      // Retry sooner if no valid dark-edge spot was found (e.g. tight indoor corridor)
      this.darkSpawnTimer = 8.0;
    } else if (isNight) {
      this.sound.playZombieGroan(0.38);
    }
  }

  private spawnDarkEdgePack(packSize: number, threat: number): number {
    if (!this.map || !this.zone) return 0;
    const isCordon = this.zone.id === 'cordon';
    const isNight = this.getNightFactor() >= 0.48;
    const mapW = this.map.width * TILE_SIZE;
    const mapH = this.map.height * TILE_SIZE;
    const margin = TILE_SIZE * 2.5;
    let anchorX = -1;
    let anchorY = -1;

    for (let attempt = 0; attempt < 28; attempt++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 420 + Math.random() * 260;
      const cx = this.px + Math.cos(ang) * dist;
      const cy = this.py + Math.sin(ang) * dist;
      if (cx < margin || cy < margin || cx > mapW - margin || cy > mapH - margin) continue;

      const tx = Math.floor(cx / TILE_SIZE);
      const ty = Math.floor(cy / TILE_SIZE);
      const tile = this.map.tiles[ty]?.[tx];
      if (!tile || !isTileWalkable(tile) || tile === 'bridge') continue;

      const rid = this.map.roomIds[ty]?.[tx] ?? -1;
      if (rid >= 0 && Boolean(this.map.rooms[rid]?.lockedCardTier)) continue;

      if (this.collidesWorld(cx, cy, 14)) continue;
      if (this.map.anomalies.some((a) => Math.hypot(cx - a.x, cy - a.y) < a.radius + 32)) continue;
      if (this.map.extractions.some((ex) => Math.hypot(cx - ex.x, cy - ex.y) < 195)) continue;

      const angDiff = Math.abs(this.normalizeAngle(ang - this.aimAngle));
      const inForwardCone = angDiff <= 0.92;
      if (inForwardCone && this.hasLineOfSight(this.px, this.py, cx, cy)) continue;

      anchorX = cx;
      anchorY = cy;
      break;
    }

    if (anchorX < 0) return 0;

    let spawned = 0;
    for (let i = 0; i < packSize; i++) {
      const offAng = Math.random() * Math.PI * 2;
      const offDist = i === 0 ? 0 : 22 + Math.random() * 28;
      let sx = anchorX + Math.cos(offAng) * offDist;
      let sy = anchorY + Math.sin(offAng) * offDist;
      if (this.collidesWorld(sx, sy, 12)) {
        sx = anchorX;
        sy = anchorY;
      }

      const roll = Math.random();
      let kind: EnemyKind = 'zombie';
      const isDeep =
        this.zone.id === 'pripyat' || this.zone.id === 'lab_x4' || this.zone.id === 'cnpp';
      const isMid = this.zone.id === 'depot' || isDeep;
      if (isDeep && threat >= 2 && roll < 0.14) {
        kind = 'psi_stalker';
      } else if (isMid && roll < 0.22) {
        kind = Math.random() < 0.5 ? 'boom_zombie' : 'spitter_zombie';
      } else if (isDeep && threat >= 1 && roll < 0.3) {
        kind = 'exo_sniper';
      } else if (threat >= 3 && !isCordon && roll < Math.min(0.42, 0.24 + threat * 0.03)) {
        kind = 'bandit';
      } else if ((isNight || threat >= 2) && !isCordon && roll < Math.min(0.55, 0.3 + threat * 0.04)) {
        kind = 'armored_zombie';
      } else if (roll < (isNight ? 0.68 : 0.52)) {
        kind = 'fast_hound';
      }

      const fresh = this.createEnemyInstance(kind, sx, sy, anchorX, anchorY);
      fresh.radarPingAlpha = 0.72;
      this.enemies.push(fresh);
      spawned++;
    }
    return spawned;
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
    const eff = this.getCachedWeaponStats(wStack);
    const modBadges = eff
      ? [
          eff.silenced ? '消' : '',
          eff.hasThermal ? '热' : eff.hasOpticVisual && wStack?.mods?.optic ? '瞄' : '',
          eff.hasLaser ? '激' : '',
          wStack?.mods?.mag ? '扩' : ''
        ]
          .filter(Boolean)
          .join('/')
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
    const flashbangCount = [...this.save.pocketSlots, ...this.save.backpackItems]
      .filter((i) => i.itemId === 'flashbang')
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
      isDowned: this.isDowned,
      fakeHp: Math.max(0, Math.ceil(this.fakeHp)),
      stamina: Math.round(this.stamina),
      radiation: Math.round(this.radiation),
      bleeding: this.bleeding,
      poisoned: this.poisonTimer > 0,
      armorDurability: armorSt ? getItemDurabilityNums(armorSt).cur : 0,
      armorMax: armorSt ? getItemDurabilityNums(armorSt).max : 0,
      armorRadPct: armorDef && (armorSt?.durability ?? 0) > 0 ? Math.round(armorDef.radProtection * 100) : 0,
      armorBleedPct: armorDef && (armorSt?.durability ?? 0) > 0 ? Math.round(armorDef.bleedProtection * 100) : 0,
      armorPoisonPct: armorDef && (armorSt?.durability ?? 0) > 0 ? Math.round(armorDef.poisonProtection * 100) : 0,
      weightKg: getCurrentCarryWeightKg(this.save),
      maxWeightKg: getMaxCarryWeightKg(this.save),
      raidTimeLeft: Math.ceil(this.raidTimeLeft),
      rubles: this.save.rubles,
      activeSlot: this.activeWeaponSlot,
      weaponName: wDef ? `${wDef.cnName}${modBadges ? ` ${modBadges}` : ''}` : '未装备武器',
      weaponClass: eff?.weaponClass ?? null,
      weaponDurability: getWeaponCondition(wStack),
      weaponDurCur: getItemDurabilityNums(wStack).cur,
      weaponDurMax: getItemDurabilityNums(wStack).max,
      weaponJammed: this.weaponJammed,
      steadyAimLocked: Boolean(eff?.weaponClass === 'sniper' && this.stillTimer >= 0.35),
      weaponBurstTag: !eff
        ? ''
        : eff.weaponClass === 'sniper' && this.stillTimer >= 0.35
          ? '凝神锁定'
          : eff.weaponClass === 'lmg' && this.continuousShots >= 4
            ? '压制稳定'
            : eff.weaponClass === 'ar' && this.continuousShots >= 1 && this.continuousShots <= 3
              ? '点射精准'
              : '',
      mag: wStack?.mag ?? 0,
      magMax: eff?.magSize ?? 0,
      reserveAmmo: eff ? countReserveAmmo(this.save, eff.caliber) : 0,
      loadedAmmoTag: (() => {
        if (!eff || !wStack) return '';
        const aid =
          wStack.loadedAmmoId && ITEMS[wStack.loadedAmmoId]?.caliber === eff.caliber
            ? wStack.loadedAmmoId
            : getDefaultAmmoIdForCaliber(eff.caliber);
        return ITEMS[aid]?.ammoTier?.tierLabel ?? '常规';
      })(),
      loadedAmmoColor: (() => {
        if (!eff || !wStack) return '#b5c2cc';
        const aid =
          wStack.loadedAmmoId && ITEMS[wStack.loadedAmmoId]?.caliber === eff.caliber
            ? wStack.loadedAmmoId
            : getDefaultAmmoIdForCaliber(eff.caliber);
        return ITEMS[aid]?.ammoTier?.tierColor ?? '#b5c2cc';
      })(),
      hasAltAmmo: eff ? getAvailableAmmoIdsForCaliber(this.save, eff.caliber).length > 1 : false,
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
      flashbangCount,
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
      threatLevel: this.getMutationThreatLevel(),
      enemyHpMult: +this.getMutationEnemyMultipliers().hp.toFixed(2),
      enemyDmgMult: +this.getMutationEnemyMultipliers().dmg.toFixed(2),
      effectiveLootMult: this.getEffectiveLootMult(),
      lootMultCap: +(this.getZoneLootMultCap() * (this.activeEvent?.lootMultBonus ?? 1)).toFixed(2),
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
      })(),
      activeAlarm: this.activeAlarm
        ? {
            level: this.activeAlarm.level,
            label: this.activeAlarm.label,
            timeLeft: Math.ceil(this.activeAlarm.timer)
          }
        : null,
      radarJammed: this.radarJamStrength > 0.12,
      weatherClock: this.getWeatherClockInfo(),
      autopilotActive: this.autopilotActive,
      autopilotMode: this.autoPilot.mode,
      autopilotStatus: this.autoPilot.statusText
    });
  }

  private getCurrentRaidHour(): number {
    // 1 real minute advances ~20 in-game minutes so raids transition organically from overcast -> dusk -> night!
    const totalMin = (this.raidStartMinutes + (this.elapsed / 60) * 20) % (24 * 60);
    return totalMin / 60;
  }

  private getNightFactor(): number {
    const h = this.getCurrentRaidHour();
    // 0.0 = bright overcast day (07:30..16:00), smoothly transitions across dusk (16:00..20:00) -> 1.0 deep night (20:00..05:00)
    if (h >= 7.5 && h <= 16.0) return 0.05;
    if (h > 16.0 && h < 20.0) return 0.05 + ((h - 16.0) / 4.0) * 0.95;
    if (h >= 5.0 && h < 7.5) return 1.0 - ((h - 5.0) / 2.5) * 0.95;
    return 1.0;
  }

  private getWeatherClockInfo(): RaidHudState['weatherClock'] {
    const h = this.getCurrentRaidHour();
    const hh = String(Math.floor(h)).padStart(2, '0');
    const mm = String(Math.floor((h % 1) * 60)).padStart(2, '0');
    const night = this.getNightFactor();
    const isFogEvent = this.activeEvent?.id === 'ev_rad_fog' || this.zone?.theme === 'swamp';
    const isNight = night >= 0.72;
    const isDusk = night >= 0.25 && night < 0.72;
    const icon = isNight ? '🌙' : isFogEvent ? '🌫️' : isDusk ? '🌇' : '☁️';
    const label = isNight
      ? isFogEvent
        ? '夜雾'
        : '深夜'
      : isDusk
        ? '黄昏薄雾'
        : isFogEvent
          ? '阴雾'
          : '多云';
    const tempC = Math.round(isNight ? 9 : isDusk ? 12 : 14);
    return { timeStr: `${hh}:${mm}`, icon, label, tempC };
  }

  private ensureFogTexture(): void {
    if (this.fogTileCanvas) return;
    const sz = 256;
    const c = document.createElement('canvas');
    c.width = sz;
    c.height = sz;
    const g = c.getContext('2d')!;
    // Seamless wrap-around drifting mist puffs (richer contrast so Liminaut-style fog clearly floats over ruins!)
    const puffs = [
      { x: 48, y: 54, r: 84, a: 0.42 },
      { x: 176, y: 82, r: 96, a: 0.36 },
      { x: 112, y: 178, r: 88, a: 0.44 },
      { x: 220, y: 210, r: 74, a: 0.32 },
      { x: 28, y: 196, r: 70, a: 0.30 }
    ];
    for (const p of puffs) {
      for (const ox of [-sz, 0, sz]) {
        for (const oy of [-sz, 0, sz]) {
          const px = p.x + ox;
          const py = p.y + oy;
          if (px + p.r < 0 || px - p.r > sz || py + p.r < 0 || py - p.r > sz) continue;
          const grad = g.createRadialGradient(px, py, 8, px, py, p.r);
          grad.addColorStop(0, `rgba(198, 220, 218, ${p.a})`);
          grad.addColorStop(0.55, `rgba(154, 184, 188, ${p.a * 0.52})`);
          grad.addColorStop(1, 'rgba(130, 155, 160, 0)');
          g.fillStyle = grad;
          g.beginPath();
          g.arc(px, py, p.r, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
    this.fogTileCanvas = c;
  }

  private initAmbientLife(): void {
    this.ambientMotes = [];
    this.ambientCrows = [];
    this.crowSpawnTimer = 5 + Math.random() * 6;
    const isAutumn =
      this.zone?.theme === 'grassland' || this.zone?.theme === 'urban' || this.zone?.theme === 'industrial';
    for (let i = 0; i < 42; i++) {
      const isLeaf = isAutumn && i < 20;
      this.ambientMotes.push({
        x: Math.random() * 1400,
        y: Math.random() * 900,
        vx: isLeaf ? 22 + Math.random() * 24 : 9 + Math.random() * 12,
        vy: isLeaf ? 14 + Math.random() * 16 : 4 + Math.random() * 9,
        size: isLeaf ? 4 + Math.floor(Math.random() * 2) : 2 + (i % 2),
        color: isLeaf
          ? i % 3 === 0
            ? '#c95b2a'
            : i % 3 === 1
              ? '#df8a34'
              : '#f0b84c'
          : this.zone?.theme === 'sarcophagus'
            ? '#e3cfa6'
            : '#d6eee4',
        phase: Math.random() * Math.PI * 2,
        kind: isLeaf ? 'leaf' : 'dust'
      });
    }
  }

  private updateAmbientLife(dt: number): void {
    const W = Math.max(800, this.canvas.width);
    const H = Math.max(600, this.canvas.height);
    for (const m of this.ambientMotes) {
      m.phase += dt * (m.kind === 'leaf' ? 3.4 : 1.5);
      m.x += (m.vx + Math.sin(m.phase) * (m.kind === 'leaf' ? 16 : 5)) * dt;
      m.y += (m.vy + Math.cos(m.phase * 0.85) * (m.kind === 'leaf' ? 8 : 3.5)) * dt;
      if (m.x > W + 18) m.x = -14;
      if (m.y > H + 18) m.y = -14;
    }

    // Overhead crow flock gliding diagonally across the ruins every ~10-18s
    this.crowSpawnTimer -= dt;
    if (this.crowSpawnTimer <= 0 && this.ambientCrows.length === 0) {
      this.crowSpawnTimer = 10 + Math.random() * 8;
      const fromLeft = Math.random() < 0.5;
      const baseY = 70 + Math.random() * (H * 0.52);
      const count = 4 + Math.floor(Math.random() * 4);
      for (let i = 0; i < count; i++) {
        this.ambientCrows.push({
          x: fromLeft ? -40 - i * 32 - Math.random() * 22 : W + 40 + i * 32 + Math.random() * 22,
          y: baseY + (Math.random() - 0.5) * 78,
          vx: (fromLeft ? 1 : -1) * (135 + Math.random() * 40),
          vy: (Math.random() - 0.5) * 32 - 12,
          flapPhase: Math.random() * Math.PI * 2,
          size: 5 + Math.random() * 2.5
        });
      }
    }
    for (let i = this.ambientCrows.length - 1; i >= 0; i--) {
      const c = this.ambientCrows[i];
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.flapPhase += dt * 13;
      if (c.x < -120 || c.x > W + 120 || c.y < -120 || c.y > H + 120) {
        this.ambientCrows.splice(i, 1);
      }
    }
  }

  private getTerrainHudInfo(tile: TileKind): RaidHudState['terrainInfo'] {
    if (tile === 'road') {
      return { icon: '🛣️', name: '柏油公路', effect: '移速+10% · 冲刺省力', color: '#8ad8ff' };
    }
    if (tile === 'tall_grass') {
      const hidden = this.elapsed - this.lastShotTime > 2.2;
      return {
        icon: '🌿',
        name: hidden ? '隐蔽灌木(草丛潜行)' : '隐蔽灌木(开枪暴露)',
        effect: hidden ? '草外互不可见 · 同在草丛互见 · 移速-10%' : '刚开枪暂暴露(2.2s) · 移速-10%',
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

    // 1. Static Terrain + 2.5D Wall Drop-Shadows via 16x16 Cached Chunks (4-9 blits instead of ~1400!)
    const cs = this.TERRAIN_CHUNK_TILES;
    const chunkPx = cs * TILE_SIZE;
    const maxChunkX = Math.ceil(this.map.width / cs) - 1;
    const maxChunkY = Math.ceil(this.map.height / cs) - 1;
    const minCx = Math.max(0, Math.floor(viewLeft / chunkPx));
    const maxCx = Math.min(maxChunkX, Math.floor((viewLeft + W) / chunkPx));
    const minCy = Math.max(0, Math.floor(viewTop / chunkPx));
    const maxCy = Math.min(maxChunkY, Math.floor((viewTop + H) / chunkPx));

    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const chunk = this.getOrBakeTerrainChunk(cx, cy);
        ctx.drawImage(chunk, cx * chunkPx, cy * chunkPx);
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
      drawPixelContainer(ctx, c.kind, c.x, c.y, hasUninspected, isHi, this.elapsed, c.visualStyle);
    }

    // Active weapon tactical attachment effects + Roguelike Eagle Eye & Raid Event Fog!
    const wStack = this.getActiveWeaponStack();
    const activeEff = this.getCachedWeaponStats(wStack);
    const activeHelmet = this.getActiveHelmetDef();
    const eagleStacks = this.perkCount('perk_eagle_eye');
    const eventVisionDelta = this.activeEvent?.visionDeltaPx ?? 0;
    const baseWeaponVision = activeEff ? activeEff.visionRangePx : 400;
    const coneMaxDist = Math.max(
      290,
      Math.round(baseWeaponVision + (activeHelmet?.visionBonusPx ?? 0) + eagleStacks * 65 + eventVisionDelta)
    );
    const baseHalfFov = activeEff ? activeEff.visionHalfFovRad : (136 * 0.5 * Math.PI) / 180;
    const coneHalfFov = Math.min(
      Math.PI * 0.62,
      baseHalfFov + (((activeHelmet?.visionFovDeltaDeg ?? 0) * 0.5) * Math.PI) / 180
    );
    const closeSenseDist = 128 + eagleStacks * 20;

    // 5.5 Collect visible props ONCE using spatial buckets, then draw behind-player props!
    this.collectVisibleProps(viewLeft, viewTop, W, H);
    this.drawWorldPropsPass(ctx, 'behind');

    // 6. Enemies (visible inside weapon/optic vision cone / close sense, OR when actively aiming/firing gunfire!)
    for (const e of this.enemies) {
      if (Math.abs(e.x - this.camX) > W * 0.72 || Math.abs(e.y - this.camY) > H * 0.72) continue;
      const d = Math.hypot(e.x - this.px, e.y - this.py);
      if (d > coneMaxDist + 40) continue;
      const angDiff = Math.abs(this.normalizeAngle(Math.atan2(e.y - this.py, e.x - this.px) - this.aimAngle));
      const inCloseSense = d < closeSenseDist;
      const inCone = angDiff < coneHalfFov + 0.08 && d < coneMaxDist;
      const revealedByGunfire = e.firingRevealTimer > 0 && d < 370;
      const hiddenInGrass = this.isEnemyHiddenInGrassFromPlayer(e, Boolean(activeEff?.hasThermal));
      if (
        !hiddenInGrass &&
        (inCloseSense || inCone || revealedByGunfire) &&
        this.hasLineOfSight(this.px, this.py, e.x, e.y)
      ) {
        // Record visual sighting for 5-second tactical radar memory (no wallhack radar!)
        e.lastSeenByPlayerSec = this.elapsed;
        e.lastSeenX = e.x;
        e.lastSeenY = e.y;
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

        if (e.blindTimer > 0) {
          ctx.save();
          ctx.font = 'bold 11px "Segoe UI", "PingFang SC", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#fff59c';
          ctx.fillText('💫 致盲', Math.round(e.x), Math.round(e.y - 20));
          ctx.restore();
        }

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

    // 7. Thrown Bolts, F-1 Grenades & Zarya-2 Flashbangs + Player Tracer Bullets
    for (const t of this.thrown) {
      if (t.kind === 'flashbang') {
        // High-visibility pulsing warning ring so player can react & turn away in time!
        const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 26);
        ctx.save();
        ctx.strokeStyle = t.fromEnemy
          ? `rgba(255, 232, 92, ${0.55 + pulse * 0.4})`
          : `rgba(180, 245, 255, ${0.5 + pulse * 0.35})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(t.x, t.y, 12 + pulse * 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#e8f4ff';
        ctx.fillRect(Math.round(t.x - 3), Math.round(t.y - 4), 6, 8);
        ctx.fillStyle = '#ffe852';
        ctx.fillRect(Math.round(t.x - 2), Math.round(t.y - 2), 4, 3);
        ctx.font = 'bold 10px "Segoe UI", "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fff380';
        ctx.fillText(t.fromEnemy ? '⚡背对!' : '⚡闪光', Math.round(t.x), Math.round(t.y - 12));
        ctx.restore();
      } else {
        ctx.fillStyle = t.kind === 'grenade' ? '#4f6b3a' : '#cfd8dc';
        ctx.fillRect(Math.round(t.x - 3), Math.round(t.y - 3), 6, 6);
        if (t.kind === 'grenade' && Math.floor(t.timer * 10) % 2 === 0) {
          ctx.fillStyle = '#ff3b47';
          ctx.fillRect(Math.round(t.x - 1), Math.round(t.y - 5), 3, 3);
        }
      }
    }

    for (const b of this.bullets) {
      if (b.fromBandit) continue; // Enemy tracers are rendered above darkness shroud so they are NEVER hidden!
      const len = b.tracerLen ?? 0.03;
      const lw = b.tracerWidth ?? 2.6;
      if (b.weaponClass === 'sniper' || b.isSteadyShot) {
        // High-velocity precision tracer with pale hot core
        ctx.strokeStyle = b.isSteadyShot ? 'rgba(255, 217, 102, 0.72)' : 'rgba(255, 232, 148, 0.55)';
        ctx.lineWidth = lw + 1.8;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - b.vx * len, b.y - b.vy * len);
        ctx.stroke();
        ctx.strokeStyle = '#fff9de';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - b.vx * len * 0.75, b.y - b.vy * len * 0.75);
        ctx.stroke();
      } else {
        ctx.strokeStyle = b.color;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - b.vx * len, b.y - b.vy * len);
        ctx.stroke();
      }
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

    // 9.5 2.5D Foreground Tall Props IN FRONT OF Player (overhanging Pine Spires & Autumn Maples with canopy fade!)
    this.drawWorldPropsPass(ctx, 'front');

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

      // Building stencil sign (distinct colored lock tag for sealed Keycard Vaults!)
      if (r.lockedCardTier) {
        ctx.fillStyle =
          r.lockedCardTier === 'red' ? '#ff5c6e' : r.lockedCardTier === 'blue' ? '#58c7ff' : '#5cff96';
        ctx.font = 'bold 12px "Segoe UI", "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`🔒💳 ${r.nameCn}`, rx + rw * 0.5, ry + rh * 0.5 + 4);
      } else {
        ctx.fillStyle = r.highValue ? '#ffd24c' : '#c8cec4';
        ctx.font = 'bold 12px "Segoe UI", "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(r.highValue ? `★ ${r.nameCn}` : r.nameCn, rx + rw * 0.5, ry + rh * 0.5 + 4);
      }
      ctx.restore();
    }

    // 11. Tactical Raycast Vision Cone & Fog-of-War Shroud (NVG helmet lifts night shroud!)
    const rawNightFactor = this.getNightFactor();
    const nightFactor = activeHelmet?.nightVision ? rawNightFactor * 0.28 : rawNightFactor;
    this.renderTacticalVisionOverlay(
      ctx,
      viewLeft,
      viewTop,
      W,
      H,
      coneMaxDist,
      coneHalfFov,
      Boolean(activeEff?.hasThermal),
      nightFactor
    );

    // 11.05 Infrared Living-Enemy Thermal Wallhack (T-20 / Altyn-Omega):
    // Detects WARM-BLOODED living humans (bandit, exo_sniper, boss_warlord) THROUGH walls & tall grass!
    // Cold zombies, mutant hounds, spitters, bloaters & psi phantoms emit NO body heat and remain hidden!
    const irRange = activeHelmet?.irLiveRangePx ?? 0;
    if (irRange > 0) {
      const pulse = 0.7 + 0.3 * Math.sin(this.elapsed * 9);
      ctx.save();
      for (const e of this.enemies) {
        const isWarmLiving =
          e.kind === 'bandit' || e.kind === 'exo_sniper' || e.kind === 'boss_warlord';
        if (!isWarmLiving) continue;
        const d = Math.hypot(e.x - this.px, e.y - this.py);
        if (d > irRange) continue;

        const r = e.kind === 'boss_warlord' ? 16 : 11;
        // Glowing infrared heat-signature silhouette visible straight through walls/fog/grass!
        const g = ctx.createRadialGradient(e.x, e.y, 2, e.x, e.y, r + 9);
        g.addColorStop(0, `rgba(255, 225, 95, ${0.85 * pulse})`);
        g.addColorStop(0.5, `rgba(255, 72, 38, ${0.62 * pulse})`);
        g.addColorStop(1, 'rgba(255, 42, 38, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r + 9, 0, Math.PI * 2);
        ctx.fill();

        // Crisp tactical corner diamond + label
        ctx.strokeStyle = `rgba(255, 210, 95, ${0.9 * pulse})`;
        ctx.lineWidth = 1.6;
        ctx.strokeRect(Math.round(e.x - r), Math.round(e.y - r), r * 2, r * 2);
        ctx.fillStyle = '#ffe58f';
        ctx.font = 'bold 9px "Segoe UI", "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          e.kind === 'boss_warlord' ? '🔥军阀' : e.kind === 'exo_sniper' ? '🔥狙击' : '🔥活体',
          Math.round(e.x),
          Math.round(e.y - r - 4)
        );
      }
      ctx.restore();
    }

    // 11.2 Warm Practical Street Lamp & Wrecked Car Headlight Pools (hardware additive 'lighter' — zero framebuffer stall!)
    if (nightFactor > 0.1 && this.visLightProps.length > 0 && this.lampGlowCanvas) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const lampIntensity = Math.min(1, (nightFactor - 0.08) * 1.25);
      for (let i = 0; i < this.visLightProps.length; i++) {
        const p = this.visLightProps[i];
        const flicker = 0.9 + 0.1 * Math.sin(this.elapsed * 9.5 + p.x * 0.13);
        const lx = p.kind === 'street_lamp' ? p.x + 12 : p.x + 36;
        const ly = p.kind === 'street_lamp' ? p.y - 12 : p.y - 4;
        const rad = p.kind === 'street_lamp' ? 148 : 108;
        ctx.globalAlpha = Math.min(0.65, 0.44 * lampIntensity * flicker);
        ctx.drawImage(this.lampGlowCanvas, lx - rad, ly - rad, rad * 2, rad * 2);
      }
      ctx.restore();
    }

    // 11.3 Multi-Layer Seamless Drifting Volumetric Fog (Liminaut Forest & Ruin Mist!)
    this.renderVolumetricFog(ctx, viewLeft, viewTop, W, H, nightFactor);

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
        (e.kind === 'bandit' || e.kind === 'exo_sniper' || e.kind === 'boss_warlord') &&
        e.aimWindupTimer > 0 &&
        this.hasLineOfSight(e.x, e.y, this.px, this.py)
      ) {
        ctx.save();
        const isSniper = e.kind === 'exo_sniper';
        const ux = Math.cos(e.angle);
        const uy = Math.sin(e.angle);
        ctx.strokeStyle = isSniper ? 'rgba(92, 242, 255, 0.85)' : 'rgba(255, 62, 62, 0.55)';
        ctx.lineWidth = isSniper ? 2.1 : 1.6;
        if (!isSniper) ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.moveTo(e.x + ux * 16, e.y + uy * 16);
        ctx.lineTo(this.px, this.py);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = isSniper ? '#7cf7ff' : '#ff4242';
        ctx.beginPath();
        ctx.arc(e.x + ux * 17, e.y + uy * 17, isSniper ? 4.2 : 3.5, 0, Math.PI * 2);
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

    // 13.2 Ambient Wind-Blown Autumn Leaves, Dust Motes & Overhead Passing Crow Flocks!
    this.renderAmbientLife(ctx);

    // 13.5 Flashbang Double-Vision Afterimage Ghosting + Peak Whiteout Blind Overlay!
    if (this.flashGhostTimer > 0 || this.flashBlindTimer > 0) {
      this.renderFlashbangPostFx(ctx, W, H);
    }

    // 13.8 Security Alarm Perimeter Red/Amber Strobe Pulse (pre-cached vignette, zero gradient alloc!)
    if (this.activeAlarm && this.alarmVignetteCanvas) {
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * (this.activeAlarm.level === 'lockdown' ? 12 : 8));
      ctx.save();
      ctx.globalAlpha = Math.min(0.45, 0.14 + pulse * 0.22);
      ctx.drawImage(this.alarmVignetteCanvas, 0, 0, W, H);
      ctx.restore();
    }

    // 14. Top-Right Circular Phosphor-Green Sweep Tactical Radar (cached 20Hz offscreen blit!)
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

    // 16. Hurt / Blood Moon / Radiation Screen Vignette (pre-cached vignette sprite!)
    if (
      this.hurtVignetteCanvas &&
      (this.hurtFlashTimer > 0 ||
        this.isDowned ||
        this.bleeding ||
        this.radiation > 45 ||
        this.activeEvent?.id === 'ev_blood_moon')
    ) {
      const alpha = Math.max(
        this.hurtFlashTimer * 1.4,
        this.isDowned ? 0.34 + Math.sin(this.elapsed * 11) * 0.14 : 0,
        this.bleeding ? 0.14 + Math.sin(this.elapsed * 6) * 0.06 : 0,
        this.activeEvent?.id === 'ev_blood_moon' ? 0.14 : 0
      );
      if (alpha > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(0.45, alpha);
        ctx.drawImage(this.hurtVignetteCanvas, 0, 0, W, H);
        ctx.restore();
      }
    }

    // 17. Optional Live Performance Telemetry Pill (toggle anytime with [F3])
    if (this.showPerfHud) {
      const txt = `FPS ${this.perfFps} | upd ${this.perfUpdateMs.toFixed(1)}ms | rnd ${this.perfRenderMs.toFixed(1)}ms | chunks ${this.terrainChunks.size} | enemies ${this.enemies.length}`;
      ctx.save();
      ctx.font = 'bold 11px monospace';
      const tw = Math.ceil(ctx.measureText(txt).width) + 14;
      const bx = Math.round((W - tw) * 0.5);
      ctx.fillStyle = 'rgba(14, 18, 22, 0.9)';
      ctx.fillRect(bx, 10, tw, 20);
      ctx.strokeStyle = this.perfFps >= 55 ? '#58c97d' : '#e6b44c';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, 10.5, tw - 1, 19);
      ctx.fillStyle = this.perfFps >= 55 ? '#8be0a2' : '#f0cf80';
      ctx.textAlign = 'center';
      ctx.fillText(txt, Math.round(W * 0.5), 24);
      ctx.restore();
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

  private drawWorldPropsPass(
    ctx: CanvasRenderingContext2D,
    pass: 'behind' | 'front'
  ): void {
    if (!this.zone) return;
    const list = pass === 'behind' ? this.visBehindProps : this.visFrontProps;
    if (list.length === 0) return;
    const theme = this.zone.theme;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const isGroundProp = p.kind === 'wrecked_car';
      const sp = getPropSprite(p.kind, theme, p.variant);
      const drawW = Math.round(sp.width * 1.48 * p.scale);
      const drawH = Math.round(sp.height * 1.48 * p.scale);
      const dx = Math.round(p.x - drawW * 0.5);
      const dy = Math.round(p.y - drawH + (isGroundProp ? 14 : 12));

      // Smooth 2.5D Canopy Fade when Player walks behind/under a towering pine or autumn maple!
      let alpha = 1.0;
      if (
        pass === 'front' &&
        (p.kind === 'pine_tree' || p.kind === 'autumn_maple' || p.kind === 'ruin_sign') &&
        Math.abs(this.px - p.x) < drawW * 0.46 &&
        this.py < p.y + 8 &&
        this.py > dy - 8
      ) {
        alpha = 0.36;
      }

      if (alpha < 1) {
        ctx.globalAlpha = alpha;
        ctx.drawImage(sp, dx, dy, drawW, drawH);
        ctx.globalAlpha = 1;
      } else {
        ctx.drawImage(sp, dx, dy, drawW, drawH);
      }
    }
  }

  private renderVolumetricFog(
    ctx: CanvasRenderingContext2D,
    viewLeft: number,
    viewTop: number,
    W: number,
    H: number,
    nightFactor: number
  ): void {
    if (!this.fogTileCanvas) return;
    const isFoggyZone = this.zone?.theme === 'swamp' || this.activeEvent?.id === 'ev_rad_fog';
    const baseOpacity = isFoggyZone
      ? 0.58 + nightFactor * 0.16
      : 0.30 + nightFactor * 0.22;
    const tileW = 600;
    const tileH = 600;
    const viewRight = viewLeft + W;
    const viewBottom = viewTop + H;

    // Single-pass drifting mist (cuts full-screen alpha GPU overdraw in half!)
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    const offX = (this.elapsed * 16) % tileW;
    const offY = (this.elapsed * 6) % tileH;
    ctx.globalAlpha = baseOpacity;
    const startX = Math.floor((viewLeft - offX) / tileW) * tileW + offX;
    const startY = Math.floor((viewTop - offY) / tileH) * tileH + offY;
    for (let y = startY; y < viewBottom; y += tileH) {
      for (let x = startX; x < viewRight; x += tileW) {
        ctx.drawImage(this.fogTileCanvas, x, y, tileW, tileH);
      }
    }
    ctx.restore();
  }

  private renderAmbientLife(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    // 1. Transform-free tumbling pixel autumn leaves & luminous dust motes (fast 60FPS!)
    for (let i = 0; i < this.ambientMotes.length; i++) {
      const m = this.ambientMotes[i];
      ctx.fillStyle = m.color;
      if (m.kind === 'leaf') {
        const tilt = Math.sin(m.phase * 0.9) > 0 ? 1 : -1;
        const lx = Math.round(m.x);
        const ly = Math.round(m.y);
        ctx.globalAlpha = 0.88;
        ctx.fillRect(lx - 2, ly - 1, 3, 2);
        ctx.fillRect(lx + tilt, ly, 2, 2);
      } else {
        ctx.globalAlpha = 0.42 + 0.16 * Math.sin(m.phase);
        ctx.fillRect(Math.round(m.x), Math.round(m.y), m.size, m.size);
      }
    }

    // 2. Animated Flapping Silhouette Crow Flock gliding overhead!
    ctx.globalAlpha = 0.86;
    ctx.fillStyle = '#090d10';
    for (let i = 0; i < this.ambientCrows.length; i++) {
      const c = this.ambientCrows[i];
      const wing = Math.round(Math.sin(c.flapPhase) * 4.5);
      const cx = Math.round(c.x);
      const cy = Math.round(c.y);
      const span = Math.round(c.size);
      ctx.fillRect(cx - 2, cy - 1, 5, 3);
      ctx.fillRect(cx - span - 2, cy - 2 + wing, span, 2);
      ctx.fillRect(cx - span + 2, cy - 1 + Math.round(wing * 0.5), 3, 2);
      ctx.fillRect(cx + 3, cy - 1 + Math.round(wing * 0.5), 3, 2);
      ctx.fillRect(cx + 4, cy - 2 + wing, span, 2);
    }
    ctx.restore();
  }

  private castVisionRayInto(angle: number, maxDist: number, step = 14): void {
    if (!this.map) {
      this.visionRayOutX = this.px;
      this.visionRayOutY = this.py;
      return;
    }
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const mw = this.map.width;
    const mh = this.map.height;
    const tiles = this.map.tiles;
    const exp = this.exploredTiles;
    for (let d = step; d <= maxDist; d += step) {
      const rx = this.px + dx * d;
      const ry = this.py + dy * d;
      const tx = Math.floor(rx / TILE_SIZE);
      const ty = Math.floor(ry / TILE_SIZE);
      if (tx < 0 || ty < 0 || tx >= mw || ty >= mh) {
        this.visionRayOutX = rx;
        this.visionRayOutY = ry;
        return;
      }
      exp[ty * mw + tx] = 1;
      if (doesTileBlockVision(tiles[ty][tx])) {
        this.visionRayOutX = rx;
        this.visionRayOutY = ry;
        return;
      }
    }
    this.visionRayOutX = this.px + dx * maxDist;
    this.visionRayOutY = this.py + dy * maxDist;
  }

  private renderTacticalVisionOverlay(
    ctx: CanvasRenderingContext2D,
    viewLeft: number,
    viewTop: number,
    W: number,
    H: number,
    maxDist = 470,
    halfFov = 1.04,
    hasThermal = false,
    nightFactor = 0.25
  ): void {
    // Recompute vision polygon ONLY when player moved >2.5px, turned >0.014rad, or door toggled!
    let angDelta = Math.abs(this.aimAngle - this.visionCacheAng);
    if (angDelta > Math.PI) angDelta = Math.abs(angDelta - Math.PI * 2);
    const needsRecompute =
      this.visionDirty ||
      this.visionPolyCount < 3 ||
      Math.hypot(this.px - this.visionCachePx, this.py - this.visionCachePy) > 2.5 ||
      angDelta > 0.014 ||
      Math.abs(maxDist - this.visionCacheMaxDist) > 2 ||
      Math.abs(halfFov - this.visionCacheFov) > 0.01 ||
      Math.abs(nightFactor - this.visionCacheNight) > 0.03;

    if (needsRecompute) {
      const rayCount = 52;
      const rearRad = Math.round(126 - nightFactor * 26);
      const rearSteps = 14;
      let pCount = 0;

      for (let i = 0; i <= rearSteps; i++) {
        const ang = this.aimAngle + halfFov + ((Math.PI * 2 - halfFov * 2) * i) / rearSteps;
        this.castVisionRayInto(ang, rearRad, 15);
        this.visionPolyX[pCount] = this.visionRayOutX;
        this.visionPolyY[pCount] = this.visionRayOutY;
        pCount++;
      }
      for (let i = 0; i <= rayCount; i++) {
        const ang = this.aimAngle - halfFov + (halfFov * 2 * i) / rayCount;
        this.castVisionRayInto(ang, maxDist, 15);
        this.visionPolyX[pCount] = this.visionRayOutX;
        this.visionPolyY[pCount] = this.visionRayOutY;
        pCount++;
      }
      this.visionPolyCount = pCount;
      this.visionCachePx = this.px;
      this.visionCachePy = this.py;
      this.visionCacheAng = this.aimAngle;
      this.visionCacheMaxDist = maxDist;
      this.visionCacheFov = halfFov;
      this.visionCacheNight = nightFactor;
      this.visionDirty = false;
    }

    const pCount = this.visionPolyCount;
    ctx.save();
    const shroudAlpha = 0.32 + nightFactor * 0.48;
    const sr = Math.round(12 - nightFactor * 6);
    const sg = Math.round(18 - nightFactor * 8);
    const sb = Math.round(18 + nightFactor * 16);
    ctx.fillStyle = `rgba(${sr}, ${sg}, ${sb}, ${shroudAlpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.rect(viewLeft, viewTop, W, H);
    if (pCount > 2) {
      ctx.moveTo(this.visionPolyX[0], this.visionPolyY[0]);
      for (let i = 1; i < pCount; i++) {
        ctx.lineTo(this.visionPolyX[i], this.visionPolyY[i]);
      }
      ctx.closePath();
    }
    ctx.fill('evenodd');

    // Pre-cached radial flashlight beam clipped to vision polygon (zero per-frame gradient allocation!)
    const beamSprite = hasThermal ? this.beamThermalCanvas : this.beamWarmCanvas;
    if (beamSprite && pCount > 2) {
      const beamAlpha = hasThermal ? 0.16 : 0.13 + nightFactor * 0.28;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(this.visionPolyX[0], this.visionPolyY[0]);
      for (let i = 1; i < pCount; i++) ctx.lineTo(this.visionPolyX[i], this.visionPolyY[i]);
      ctx.closePath();
      ctx.clip();
      ctx.globalAlpha = Math.min(0.55, beamAlpha);
      ctx.drawImage(beamSprite, this.px - maxDist, this.py - maxDist, maxDist * 2, maxDist * 2);
      ctx.restore();
    }

    // Cached crisp headlamp flare right in front of the Stalker's muzzle/chest at dusk & night
    if (!hasThermal && nightFactor > 0.2 && this.headlampGlowCanvas) {
      const fx = this.px + Math.cos(this.aimAngle) * 14;
      const fy = this.py + Math.sin(this.aimAngle) * 14;
      ctx.globalAlpha = 0.35 * nightFactor;
      ctx.drawImage(this.headlampGlowCanvas, fx - 36, fy - 36, 72, 72);
    }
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

  private renderFlashbangPostFx(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    // Stage 2: Realistic Double-Vision / Triple-Ghosting Afterimage while recovering from flash!
    if (this.flashGhostTimer > 0) {
      if (!this.flashGhostCanvas || this.flashGhostCanvas.width !== W || this.flashGhostCanvas.height !== H) {
        this.flashGhostCanvas = document.createElement('canvas');
        this.flashGhostCanvas.width = W;
        this.flashGhostCanvas.height = H;
      }
      const gCtx = this.flashGhostCanvas.getContext('2d');
      if (gCtx) {
        gCtx.clearRect(0, 0, W, H);
        gCtx.drawImage(this.canvas, 0, 0);

        const ratio = Math.min(1, this.flashGhostTimer / Math.max(0.1, this.flashGhostMax));
        const swayX = Math.sin(this.elapsed * 4.5) * 18 * ratio;
        const swayY = Math.cos(this.elapsed * 3.4) * 11 * ratio;
        const splitX = (14 + Math.sin(this.elapsed * 7.2) * 5) * ratio;
        const splitY = (7 + Math.cos(this.elapsed * 5.8) * 4) * ratio;

        ctx.save();
        ctx.globalAlpha = 0.42 * ratio;
        ctx.drawImage(this.flashGhostCanvas, swayX + splitX, swayY + splitY);
        ctx.globalAlpha = 0.34 * ratio;
        ctx.drawImage(this.flashGhostCanvas, -swayX * 0.8 - splitX * 0.9, -swayY * 0.7 - splitY * 0.8);
        // Subtle luminous retinal burn bloom
        ctx.globalAlpha = 0.16 * ratio;
        ctx.fillStyle = '#f5fff8';
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    }

    // Stage 1: Intense Whiteout Blinding Flash (fades smoothly into Stage 2 double-vision!)
    if (this.flashBlindTimer > 0) {
      const r = Math.min(1, this.flashBlindTimer / Math.max(0.1, this.flashBlindMax));
      const alpha = r > 0.45 ? 0.96 : (r / 0.45) * 0.96;
      ctx.save();
      ctx.fillStyle = `rgba(255, 255, 248, ${alpha})`;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  private renderMinimap(ctx: CanvasRenderingContext2D, screenW: number): void {
    if (!this.map) return;
    const radius = screenW < 640 ? 54 : 72;
    const pad = 22;
    const boxW = (radius + pad) * 2;
    const boxH = radius * 2 + pad + 28;
    const destX = Math.round(screenW - radius - 14 - (radius + pad));
    const destY = Math.round(54 - pad);

    if (!this.radarCacheCanvas || this.radarCacheRadius !== radius) {
      const c = document.createElement('canvas');
      c.width = boxW;
      c.height = boxH;
      this.radarCacheCanvas = c;
      this.radarCacheRadius = radius;
      this.radarDirty = true;
    }

    // Re-render offscreen radar at ~20Hz (50ms) and blit 1 crisp texture per frame on main canvas!
    if (this.radarDirty || this.elapsed - this.lastRadarRenderSec >= 0.05) {
      this.lastRadarRenderSec = this.elapsed;
      this.radarDirty = false;
      const rCtx = this.radarCacheCanvas.getContext('2d');
      if (rCtx) {
        rCtx.clearRect(0, 0, boxW, boxH);
        this.drawMinimapCore(rCtx, radius + pad, radius + pad, radius);
      }
    }

    ctx.drawImage(this.radarCacheCanvas, destX, destY);
  }

  private drawMinimapCore(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number): void {
    if (!this.map) return;
    const S = this.map.width;
    const viewRadiusTiles = Math.min(S * 0.5, 44); // ~1760px tactical radar range!
    const scale = radius / viewRadiusTiles;
    const ptx = this.px / TILE_SIZE;
    const pty = this.py / TILE_SIZE;
    const jam = this.radarJamStrength;

    ctx.save();

    // 1. Circular Phosphor Radar Housing & Clip
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = jam > 0.2 ? 'rgba(18, 10, 12, 0.94)' : 'rgba(4, 18, 10, 0.93)';
    ctx.fill();
    ctx.clip();

    // Pre-cached radial phosphor glow inside radar screen
    const rGlow = jam > 0.25 ? this.radarGlowRedCanvas : this.radarGlowGreenCanvas;
    if (rGlow) {
      ctx.drawImage(rGlow, cx - radius, cy - radius, radius * 2, radius * 2);
    }

    // 2. Subtle Green-Tinted Terrain Underlay (centered strictly on player!)
    if (this.minimapTerrainCanvas) {
      ctx.save();
      ctx.globalAlpha = 0.34;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        this.minimapTerrainCanvas,
        cx - ptx * scale,
        cy - pty * scale,
        S * scale,
        S * scale
      );
      // Phosphor emerald color wash over terrain
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = '#062612';
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      ctx.restore();
    }

    // 3. Crisp Tactical Building Silhouettes (regular buildings in radar green, High-Value vaults in pale amber!)
    for (const r of this.map.rooms) {
      const rx = cx + (r.x - ptx) * scale;
      const ry = cy + (r.y - pty) * scale;
      const rw = Math.max(3, r.w * scale);
      const rh = Math.max(3, r.h * scale);
      if (rx + rw < cx - radius || rx > cx + radius || ry + rh < cy - radius || ry > cy + radius) continue;
      ctx.fillStyle =
        r.lockedCardTier === 'red'
          ? 'rgba(185, 36, 56, 0.58)'
          : r.lockedCardTier === 'blue'
            ? 'rgba(32, 118, 195, 0.58)'
            : r.lockedCardTier === 'green'
              ? 'rgba(34, 155, 82, 0.58)'
              : r.highValue
                ? 'rgba(120, 105, 36, 0.48)'
                : 'rgba(30, 118, 62, 0.45)';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle =
        r.lockedCardTier === 'red'
          ? '#ff475e'
          : r.lockedCardTier === 'blue'
            ? '#47bfff'
            : r.lockedCardTier === 'green'
              ? '#4dff8c'
              : r.highValue
                ? 'rgba(255, 214, 86, 0.85)'
                : 'rgba(76, 232, 128, 0.65)';
      ctx.lineWidth = r.lockedCardTier ? 1.6 : r.highValue ? 1.2 : 0.9;
      ctx.strokeRect(rx, ry, rw, rh);
    }

    // 4. Concentric Range Rings & Crosshair Gridlines
    ctx.strokeStyle = 'rgba(72, 245, 132, 0.22)';
    ctx.lineWidth = 1;
    for (const frac of [0.33, 0.66, 0.98]) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius * frac, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();

    // 5. Rotating Phosphor-Green Radar Sweep Sector & Leading Beam!
    const sweepAng = this.radarSweepAngle + (jam > 0.2 ? (Math.random() - 0.5) * jam * 0.45 : 0);
    const trailArc = 0.95; // ~55° glowing green afterglow cone
    const trailSteps = 10;
    for (let s = 0; s < trailSteps; s++) {
      const a0 = sweepAng - ((s + 1) / trailSteps) * trailArc;
      const a1 = sweepAng - (s / trailSteps) * trailArc;
      const alpha = ((trailSteps - s) / trailSteps) * 0.26;
      ctx.fillStyle = `rgba(68, 255, 136, ${alpha})`;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(148, 255, 186, 0.92)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(sweepAng) * radius, cy + Math.sin(sweepAng) * radius);
    ctx.stroke();

    // 6. Anomalies inside Radar Sweep Range (cyan pulse rings)
    for (const a of this.map.anomalies) {
      const dx = (a.x / TILE_SIZE - ptx) * scale;
      const dy = (a.y / TILE_SIZE - pty) * scale;
      if (dx * dx + dy * dy > (radius - 3) * (radius - 3)) continue;
      ctx.strokeStyle = a.kind === 'acid' ? '#c6ff47' : a.kind === 'vortex' ? '#e09eff' : '#5cf2ff';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(cx + dx, cy + dy, 3.1, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 7. Scanner Lv.4 Iron Safes (gold squares)
    if (this.save.hideout.scannerLv >= 4) {
      for (const c of this.map.containers) {
        if (c.kind === 'iron_safe' && c.items.length > 0) {
          const dx = (c.x / TILE_SIZE - ptx) * scale;
          const dy = (c.y / TILE_SIZE - pty) * scale;
          if (dx * dx + dy * dy > (radius - 4) * (radius - 4)) continue;
          ctx.fillStyle = '#ffd24c';
          ctx.fillRect(cx + dx - 2.5, cy + dy - 2.5, 5, 5);
        }
      }
    }

    // 8. Enemies on Radar: STRICTLY only enemies currently in sight OR sighted within the last 5.0 seconds (no wallhack!)
    if (jam < 0.88) {
      for (const e of this.enemies) {
        const seenAgo = this.elapsed - e.lastSeenByPlayerSec;
        if (seenAgo < 0 || seenAgo > 5.0) continue;

        const isLive = seenAgo < 0.25;
        const plotX = isLive ? e.x : e.lastSeenX;
        const plotY = isLive ? e.y : e.lastSeenY;
        const dx = (plotX / TILE_SIZE - ptx) * scale;
        const dy = (plotY / TILE_SIZE - pty) * scale;
        const dPx = Math.hypot(dx, dy);
        if (dPx > radius - 4) continue;

        const memoryFade = isLive ? 1.0 : Math.max(0.18, 1 - seenAgo / 5.0);
        const sweepBoost = Math.max(memoryFade, e.radarPingAlpha * memoryFade * 1.15);
        const visAlpha = sweepBoost * (1 - jam * 0.45);
        if (visAlpha <= 0.06) continue;

        const ex = cx + dx + (jam > 0.2 ? (Math.random() - 0.5) * jam * 4 : 0);
        const ey = cy + dy + (jam > 0.2 ? (Math.random() - 0.5) * jam * 4 : 0);
        ctx.save();
        ctx.globalAlpha = Math.min(1, visAlpha);

        if (e.kind === 'boss_butcher' || e.kind === 'boss_warlord') {
          // Boss: Pulsing Magenta-Red Diamond + Threat Ring!
          const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 8);
          ctx.strokeStyle = '#ff3878';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(ex, ey, 5.5 + pulse * 3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#ff2e63';
          ctx.beginPath();
          ctx.moveTo(ex, ey - 5);
          ctx.lineTo(ex + 5, ey);
          ctx.lineTo(ex, ey + 5);
          ctx.lineTo(ex - 5, ey);
          ctx.closePath();
          ctx.fill();
        } else if (e.kind === 'bandit') {
          // Armed Bandit: Sharp Amber Triangle ▲
          ctx.fillStyle = '#ffd24c';
          ctx.beginPath();
          ctx.moveTo(ex, ey - 4);
          ctx.lineTo(ex + 3.6, ey + 3);
          ctx.lineTo(ex - 3.6, ey + 3);
          ctx.closePath();
          ctx.fill();
        } else if (e.kind === 'armored_zombie') {
          // Armored Zombie: Double-Ring Crimson Dot ◎
          ctx.strokeStyle = '#ff4252';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(ex, ey, 3.6, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#ff4252';
          ctx.beginPath();
          ctx.arc(ex, ey, 1.8, 0, Math.PI * 2);
          ctx.fill();
        } else if (e.kind === 'fast_hound') {
          // Mutant Hound: Small Fast Orange Dot •
          ctx.fillStyle = '#ff9c3b';
          ctx.beginPath();
          ctx.arc(ex, ey, 2.0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Regular Zombie: Red Dot ●
          ctx.fillStyle = '#ff5260';
          ctx.beginPath();
          ctx.arc(ex, ey, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // 9. Extractions (clamped cleanly along circular bezel rim if out of radar range!)
    for (const ext of this.map.extractions) {
      const dx = (ext.x / TILE_SIZE - ptx) * scale;
      const dy = (ext.y / TILE_SIZE - pty) * scale;
      const dist = Math.hypot(dx, dy);
      const maxR = radius - 5;
      const isEdge = dist > maxR;
      const ex = isEdge ? cx + (dx / dist) * maxR : cx + dx;
      const ey = isEdge ? cy + (dy / dist) * maxR : cy + dy;
      ctx.fillStyle = ext.costRubles > 0 ? '#ffd24c' : '#4dff88';
      ctx.beginPath();
      ctx.arc(ex, ey, isEdge ? 3.2 : 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#04120a';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // 10. Boss EMP Radar Jamming Distortion (static snow, glitch scanlines, phantom blips!)
    if (jam > 0.08) {
      const noiseCount = Math.floor(jam * 95);
      for (let n = 0; n < noiseCount; n++) {
        const ang = Math.random() * Math.PI * 2;
        const rr = Math.sqrt(Math.random()) * radius;
        ctx.fillStyle =
          Math.random() < 0.45
            ? `rgba(120, 255, 165, ${0.35 + jam * 0.5})`
            : Math.random() < 0.5
              ? `rgba(255, 70, 96, ${0.4 + jam * 0.5})`
              : `rgba(235, 255, 240, ${0.3 + jam * 0.4})`;
        ctx.fillRect(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr, 2 + Math.random() * 4, 1.5);
      }
      // Horizontal glitch tear bars
      const bars = Math.ceil(jam * 5);
      for (let b = 0; b < bars; b++) {
        const by = cy - radius + Math.random() * radius * 2;
        ctx.fillStyle = `rgba(92, 255, 148, ${0.14 + jam * 0.25})`;
        ctx.fillRect(cx - radius, by, radius * 2, 2 + Math.random() * 3);
      }
      // Occasional fake phantom red blip to simulate signal spoofing!
      if (Math.random() < jam * 0.65) {
        const fang = Math.random() * Math.PI * 2;
        const fr = (0.25 + Math.random() * 0.65) * radius;
        ctx.fillStyle = 'rgba(255, 58, 92, 0.72)';
        ctx.beginPath();
        ctx.arc(cx + Math.cos(fang) * fr, cy + Math.sin(fang) * fr, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 11. Center Player Beacon & Live Weapon/Optic Aim FOV Wedge!
    const activeWStack = this.getActiveWeaponStack();
    const radarEff = this.getCachedWeaponStats(activeWStack);
    const radarHalfFov = radarEff ? radarEff.visionHalfFovRad : 1.05;
    const radarWedgeLen = Math.min(radius * 0.58, ((radarEff ? radarEff.visionRangePx : 400) / TILE_SIZE) * scale);
    ctx.fillStyle = 'rgba(92, 242, 255, 0.2)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radarWedgeLen, this.aimAngle - radarHalfFov, this.aimAngle + radarHalfFov);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(this.aimAngle) * 9, cy + Math.sin(this.aimAngle) * 9);
    ctx.stroke();

    ctx.fillStyle = '#5cf2ff';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // 12. Dark Charcoal Steel Radar Housing Bezel Ring & Crisp Status Tag
    ctx.save();
    ctx.strokeStyle = '#0c0f12';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 3.2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#38444e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 3.2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = jam > 0.2 ? '#d95a63' : '#58c97d';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle steel cardinal mounting notches (N/E/S/W)
    ctx.strokeStyle = '#6c7e8c';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const a = i * (Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (radius + 0.5), cy + Math.sin(a) * (radius + 0.5));
      ctx.lineTo(cx + Math.cos(a) * (radius + 6.5), cy + Math.sin(a) * (radius + 6.5));
      ctx.stroke();
    }

    const labelText = jam > 0.15 ? '⚡ SIGNAL JAMMED · 首领干扰' : `КПК 雷达 ${S}×${S} [M]`;
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    const lw = Math.ceil(ctx.measureText(labelText).width) + 10;
    const lx = Math.round(cx - lw / 2);
    const ly = Math.round(cy + radius + 5);
    ctx.fillStyle = 'rgba(18, 22, 26, 0.92)';
    ctx.fillRect(lx, ly, lw, 15);
    ctx.strokeStyle = jam > 0.15 ? '#c94e59' : '#3d4a54';
    ctx.lineWidth = 1;
    ctx.strokeRect(lx + 0.5, ly + 0.5, lw - 1, 14);
    if (jam > 0.15) {
      ctx.fillStyle = Math.floor(this.elapsed * 8) % 2 === 0 ? '#f0717a' : '#e6b44c';
    } else {
      ctx.fillStyle = '#8ad4a1';
    }
    ctx.fillText(labelText, cx, ly + 11);
    ctx.restore();
  }

  private renderCrosshair(ctx: CanvasRenderingContext2D): void {
    const cx = Math.round(this.cursorScreenX);
    const cy = Math.round(this.cursorScreenY);
    if (cx <= 0 && cy <= 0) return;

    const wStack = this.getActiveWeaponStack();
    const eff = this.getCachedWeaponStats(wStack);
    const cls: WeaponClass = eff?.weaponClass ?? 'pistol';
    const isSteady = cls === 'sniper' && this.stillTimer >= 0.35;
    const kick = this.muzzleFlashTimer > 0 ? 4 : 0;

    // Live bloom gap proportional to actual effective spread angle (never lies!)
    const rawGap = Math.round(this.currentDynamicSpreadDeg * (cls === 'shotgun' ? 1.15 : 1.05)) + kick;
    const gap = Math.max(
      cls === 'sniper' ? 3 : cls === 'shotgun' ? 9 : 4,
      Math.min(cls === 'shotgun' ? 24 : 18, rawGap)
    );

    const primaryCol = this.weaponJammed
      ? '#d95a63'
      : isSteady
        ? '#ffd966'
        : cls === 'smg'
          ? '#7ce0ed'
          : cls === 'shotgun'
            ? '#f09c59'
            : cls === 'lmg'
              ? '#e67880'
              : '#7ee09b';
    const outlineCol = 'rgba(8, 10, 12, 0.88)';

    // Crisp pixel horizontal/vertical rectangle helper with dark backing
    const pxBar = (x: number, y: number, w: number, h: number, col: string) => {
      ctx.fillStyle = outlineCol;
      ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
      ctx.fillStyle = col;
      ctx.fillRect(x, y, w, h);
    };

    ctx.save();

    if (cls === 'shotgun') {
      // Wide choke corner brackets reflecting buckshot cone
      const arm = 6;
      const r = gap;
      // Top-left
      pxBar(cx - r, cy - r, arm, 2, primaryCol);
      pxBar(cx - r, cy - r, 2, arm, primaryCol);
      // Top-right
      pxBar(cx + r - arm + 2, cy - r, arm, 2, primaryCol);
      pxBar(cx + r, cy - r, 2, arm, primaryCol);
      // Bottom-left
      pxBar(cx - r, cy + r, arm, 2, primaryCol);
      pxBar(cx - r, cy + r - arm + 2, 2, arm, primaryCol);
      // Bottom-right
      pxBar(cx + r - arm + 2, cy + r, arm, 2, primaryCol);
      pxBar(cx + r, cy + r - arm + 2, 2, arm, primaryCol);
      // Center bead dot
      pxBar(cx - 1, cy - 1, 2, 2, '#f7e6b0');
    } else if (cls === 'sniper') {
      // Precision mil-dot crosshair + stadia ticks; locks gold when standing still >= 0.35s!
      const len = isSteady ? 12 : 9;
      pxBar(cx - gap - len, cy - 1, len, 2, primaryCol);
      pxBar(cx + gap, cy - 1, len, 2, primaryCol);
      pxBar(cx - 1, cy - gap - len, 2, len, primaryCol);
      pxBar(cx - 1, cy + gap, 2, len, primaryCol);
      // Rangefinder stadia notches
      pxBar(cx - gap - 5, cy - 3, 1, 6, primaryCol);
      pxBar(cx + gap + 4, cy - 3, 1, 6, primaryCol);
      if (isSteady) {
        // Locked corner diamonds when Steady-Aim bonus (+35% crit & pierce) is active!
        const lk = gap + 15;
        pxBar(cx - lk, cy - 1, 2, 2, '#ffd966');
        pxBar(cx + lk - 2, cy - 1, 2, 2, '#ffd966');
        pxBar(cx - 1, cy - lk, 2, 2, '#ffd966');
        pxBar(cx - 1, cy + lk - 2, 2, 2, '#ffd966');
      }
      pxBar(cx - 1, cy - 1, 2, 2, isSteady ? '#fff3b0' : '#ff5c66');
    } else if (cls === 'lmg') {
      // Heavy steel reinforced anchor bracket cross + bipod bottom tick
      const len = 8;
      pxBar(cx - gap - len, cy - 1, len, 2, primaryCol);
      pxBar(cx + gap, cy - 1, len, 2, primaryCol);
      pxBar(cx - 1, cy - gap - 6, 2, 6, primaryCol);
      pxBar(cx - 1, cy + gap, 2, 8, primaryCol);
      pxBar(cx - 4, cy + gap + 3, 8, 2, this.continuousShots >= 4 ? '#ffd966' : primaryCol);
      pxBar(cx - 1, cy - 1, 2, 2, this.continuousShots >= 4 ? '#ffd966' : '#f0f4f7');
    } else if (cls === 'smg') {
      // Compact open rapid-spray bracket cross
      const len = 5;
      pxBar(cx - gap - len, cy - 1, len, 2, primaryCol);
      pxBar(cx + gap, cy - 1, len, 2, primaryCol);
      pxBar(cx - 1, cy - gap - len, 2, len, primaryCol);
      pxBar(cx - 1, cy + gap, 2, len, primaryCol);
      pxBar(cx - 1, cy - 1, 2, 2, '#e8fbff');
    } else {
      // AR & Pistol: razor-crisp tactical pixel crosshair with dynamic burst expansion
      const len = cls === 'ar' ? 7 : 5;
      pxBar(cx - gap - len, cy - 1, len, 2, primaryCol);
      pxBar(cx + gap, cy - 1, len, 2, primaryCol);
      pxBar(cx - 1, cy - gap - len, 2, len, primaryCol);
      pxBar(cx - 1, cy + gap, 2, len, primaryCol);
      pxBar(cx - 1, cy - 1, 2, 2, '#f05e67');
    }

    // Pixel-stepped Reload / Jam-Clear Ring right around reticle so eyes stay on target!
    if (this.reloadTimer > 0) {
      const pct = Math.max(0, Math.min(1, 1 - this.reloadTimer / Math.max(0.1, this.reloadDuration)));
      const rRing = 18;
      ctx.strokeStyle = 'rgba(12, 16, 20, 0.85)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, rRing, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = this.clearingJam ? '#d95a63' : '#e6b44c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, rRing, -Math.PI * 0.5, -Math.PI * 0.5 + pct * Math.PI * 2);
      ctx.stroke();
    }

    // Crisp Hitmarker "×" Flash (White = Hit, Grey = Armor Deflect, Gold = Crit/Steady, Red = Kill!)
    if (this.hitmarkerTimer > 0) {
      const alpha = Math.min(1, this.hitmarkerTimer / Math.max(0.05, this.hitmarkerMax));
      const hmCol =
        this.hitmarkerKind === 'kill'
          ? '#ff4d5a'
          : this.hitmarkerKind === 'crit'
            ? '#ffd966'
            : this.hitmarkerKind === 'armor'
              ? '#9eb0bd'
              : '#f5f7f9';
      const inner = 4;
      const outer = this.hitmarkerKind === 'kill' ? 11 : 8;
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = outlineCol;
      ctx.lineWidth = this.hitmarkerKind === 'kill' ? 4 : 3;
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(cx + sx * inner, cy + sy * inner);
          ctx.lineTo(cx + sx * outer, cy + sy * outer);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = hmCol;
      ctx.lineWidth = this.hitmarkerKind === 'kill' ? 2.2 : 1.6;
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(cx + sx * inner, cy + sy * inner);
          ctx.lineTo(cx + sx * outer, cy + sy * outer);
          ctx.stroke();
        }
      }
    }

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

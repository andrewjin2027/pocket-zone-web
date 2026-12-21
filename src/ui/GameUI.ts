import { WEAPON_CLASS_META, pxIcon, pxItemIcon, weatherIconName } from '../assets/PixelIcons';
import { TILE_SIZE, drawPixelStalker } from '../assets/PixelSprites';
import { SoundManager } from '../audio/SoundManager';
import { RaidInput } from '../core/RaidInput';
import {
  CLASS_CN_MAP,
  MAX_ARTIFACT_LV,
  TROPHY_ITEM_IDS,
  addPlayerXp,
  autoPackSpatialGrid,
  canAttachMod,
  canPlaceInGrid,
  computeWeaponStats,
  countOccupiedGridCells,
  createItemStack,
  ensureGridLayout,
  generatePostRaidBaseProduction,
  getArtifactLevel,
  getArtifactUpgradeCost,
  getBackpackGridDims,
  getCombinedArtifactBonuses,
  getContainerGridDims,
  getCurrentCarryWeightKg,
  getEffectiveArtifactStats,
  getEffectiveGearMaxDurability,
  getHideoutUpgradeDiscountMult,
  getItemBaseGridSize,
  getItemDurabilityNums,
  getItemGridSize,
  getItemMaxDurability,
  getMaxCarryWeightKg,
  getMaxPlayerHp,
  getSafeBoxGridDims,
  getStackSellRubles,
  getStackValueRubles,
  getStackWeightKg,
  getStashCapacity,
  getWeaponCondition,
  getWeaponConditionMeta,
  getWeaponRepairCost,
  getXpForNextLevel,
  layoutContainerGridRandomly,
  moveItemInSpatialGrid,
  persistSave,
  resetPlayerSave,
  rotateItemInSpatialGrid,
  syncDiscoveredTrophies,
  tryStoreInList,
  tryStoreInSpatialGrid
} from '../core/SaveManager';
import { ZONE_DISTRICT_BLUEPRINTS } from '../data/districts';
import {
  ARTIFACT_QUALITY_TIERS,
  MAX_ATTACH_LV,
  MAX_GEAR_DUR_LV,
  MAX_GUN_STAT_LV,
  WEAPON_UPGRADE_STAT_LIST,
  formatAttachmentSummary,
  getArtifactSameTierFuseFee,
  getArtifactSalvageYield,
  getArtifactTier,
  getArtifactTierMeta,
  getAttachLv,
  getAttachUpgradeCost,
  getGearDurLv,
  getGearDurUpgradeCost,
  getWeaponStatLv,
  getWeaponStatUpgradeCost,
  getWeaponTotalUpgradeLv,
  scaleAttachmentStatsByLv
} from '../core/UpgradeSystems';
import {
  STARTER_BLUEPRINTS,
  WEAPON_BLUEPRINTS,
  getAffixStyle,
  getModSlotsOrder,
  getWeaponSalvageYield,
  rollWeaponAffixes,
  scoreAttachmentForGun
} from '../core/WeaponSystems';
import { ITEMS, QUESTS, RAID_ZONES, RARITY_META } from '../data/items';
import { AUTOPILOT_MODE_META, AutoPilotMode, loadAutoPilotMode } from '../game/AutoPilot';
import {
  AutoPilotRaidReport,
  clearAutoPilotLogHistory,
  formatAutoPilotReportText,
  loadAutoPilotLogHistory
} from '../game/AutoPilotLogger';
import { RaidEngine, RaidHudState } from '../game/RaidEngine';
import {
  ItemCategory,
  ItemStack,
  LootContainer,
  ModSlot,
  PlayerSave,
  RaidSummary,
  RaidZoneConfig,
  Rarity,
  WeaponSlotKey
} from '../types/game';

type BunkerTab = 'deploy' | 'gunsmith' | 'stash' | 'trader' | 'hideout';
type ShopFilter = 'all' | 'weapon' | 'mod' | 'gear' | 'ammo' | 'med';
type StashFilter = 'all' | 'valuable' | 'keycard' | 'artifact' | 'weapon' | 'attachment' | 'material' | 'gear' | 'med' | 'ammo';
type StashSortMode = 'grouped' | 'rarity_desc' | 'value_desc' | 'weight_asc';

const RARITY_RANK: Record<Rarity, number> = {
  mythic: 6,
  legendary: 5,
  epic: 4,
  rare: 3,
  uncommon: 2,
  common: 1
};

const STASH_GROUPS: Array<{
  key: Exclude<StashFilter, 'all'>;
  title: string;
  shortLabel: string;
  accent: string;
  match: (cat: ItemCategory) => boolean;
}> = [
  {
    key: 'valuable',
    title: '💎 大红收藏与变卖物资',
    shortLabel: '💎 大红/变卖',
    accent: '#ff5c66',
    match: (c) => c === 'valuable'
  },
  {
    key: 'keycard',
    title: '💳 电子门禁卡（刷卡密室凭证 · 不会一键变卖）',
    shortLabel: '💳 门禁卡',
    accent: '#47bfff',
    match: (c) => c === 'keycard'
  },
  {
    key: 'artifact',
    title: '✨ 禁区异象神器',
    shortLabel: '✨ 神器',
    accent: '#5cf2ff',
    match: (c) => c === 'artifact'
  },
  {
    key: 'weapon',
    title: '🔫 武器与军械',
    shortLabel: '🔫 枪械',
    accent: '#f0b840',
    match: (c) => c === 'weapon'
  },
  {
    key: 'attachment',
    title: '🔧 枪械战术改装配件',
    shortLabel: '🔧 配件',
    accent: '#b494ff',
    match: (c) => c === 'attachment'
  },
  {
    key: 'material',
    title: '⚙️ 锻造素材与蓝图残页（不会被一键变卖误售）',
    shortLabel: '⚙️ 锻造/蓝图',
    accent: '#77b3e0',
    match: (c) => c === 'material'
  },
  {
    key: 'gear',
    title: '🦺 护甲、防护服与战术背囊',
    shortLabel: '🦺 护甲/背囊',
    accent: '#63b8ff',
    match: (c) => c === 'armor' || c === 'helmet' || c === 'boots' || c === 'gloves' || c === 'backpack'
  },
  {
    key: 'med',
    title: '💊 医疗补给与战术投掷物',
    shortLabel: '💊 医疗/投掷',
    accent: '#63e688',
    match: (c) => c === 'med' || c === 'throwable'
  },
  {
    key: 'ammo',
    title: '🟧 弹药储备',
    shortLabel: '🟧 弹药',
    accent: '#d99b52',
    match: (c) => c === 'ammo'
  }
];

export class GameUI {
  private root: HTMLElement;
  private canvas: HTMLCanvasElement;
  private save: PlayerSave;
  private engine: RaidEngine;
  private input: RaidInput;
  private sound: SoundManager;

  private mode: 'bunker' | 'raid' | 'summary' = 'bunker';
  private bunkerTab: BunkerTab = 'deploy';
  private shopFilter: ShopFilter = 'all';
  private shopModSlotFilter: 'all' | ModSlot = 'all';
  private stashFilter: StashFilter = 'all';
  private stashModSlotFilter: 'all' | ModSlot = 'all';
  private stashSort: StashSortMode = 'grouped';
  private sellFilter: StashFilter = 'all';
  private selectedGunUid: string | null = null;
  private gunsmithSubTab: 'mod' | 'upgrade' | 'craft' = 'mod';
  private lastRenderedBunkerTab: BunkerTab | null = null;
  private lastRenderedGunsmithSubTab: 'mod' | 'upgrade' | 'craft' = 'mod';
  private selectedBaseFacility: keyof PlayerSave['hideout'] = 'generatorLv';
  private bunkerNotice = 'Добро пожаловать, Сталкер! 整备好枪械、战术配件与安全箱，随时进入禁区搜刮大红！';
  private lastSummary: RaidSummary | null = null;

  // Raid DOM cache so 60fps HUD updates never rebuild buttons or break touch joysticks!
  private raidDom: {
    hpFill?: HTMLElement;
    hpText?: HTMLElement;
    armorFill?: HTMLElement;
    armorText?: HTMLElement;
    stamFill?: HTMLElement;
    radText?: HTMLElement;
    bleedTag?: HTMLElement;
    poisonTag?: HTMLElement;
    radWarnTag?: HTMLElement;
    armorResText?: HTMLElement;
    timeText?: HTMLElement;
    weatherText?: HTMLElement;
    weightText?: HTMLElement;
    extractCompass?: HTMLElement;
    extractBanner?: HTMLElement;
    extractBannerTitle?: HTMLElement;
    extractBannerFill?: HTMLElement;
    channelBar?: HTMLElement;
    channelLabel?: HTMLElement;
    channelFill?: HTMLElement;
    promptBtn?: HTMLElement;
    toastsBox?: HTMLElement;
    weaponBtn?: HTMLElement;
    ammoText?: HTMLElement;
    ammoTierBtn?: HTMLElement;
    smartMedBtn?: HTMLElement;
    touchMedWrap?: HTMLElement;
    bandageBtn?: HTMLElement;
    healHpBtn?: HTMLElement;
    radBtn?: HTMLElement;
    grenBtn?: HTMLElement;
    flashBtn?: HTMLElement;
    touchLootBtn?: HTMLElement;
    modalHost?: HTMLElement;
    shieldRow?: HTMLElement;
    shieldFill?: HTMLElement;
    shieldText?: HTMLElement;
    eventBanner?: HTMLElement;
    perkBarFill?: HTMLElement;
    perkBarLabel?: HTMLElement;
    perkStrip?: HTMLElement;
    terrainBanner?: HTMLElement;
    districtBanner?: HTMLElement;
    alarmBanner?: HTMLElement;
    autopilotBtn?: HTMLElement;
    autopilotModeSelect?: HTMLSelectElement;
    autopilotBanner?: HTMLElement;
  } = {};

  private lastModalKey = '';
  private perkKeyHandler: ((e: KeyboardEvent) => void) | null = null;
  private selectedGridItem: { zone: 'container' | 'safebox' | 'backpack'; uid: string } | null = null;
  private dragGridItem: { from: 'container' | 'safebox' | 'backpack'; uid: string; rotated: boolean } | null = null;
  private activeOpenContainer: LootContainer | null = null;
  private gridVersion = 0;

  constructor(
    root: HTMLElement,
    canvas: HTMLCanvasElement,
    save: PlayerSave,
    engine: RaidEngine,
    input: RaidInput,
    sound: SoundManager
  ) {
    this.root = root;
    this.canvas = canvas;
    this.save = save;
    this.engine = engine;
    this.input = input;
    this.sound = sound;
    window.addEventListener('keydown', this.handleGridHotkey);
    this.showBunker();
  }

  private handleGridHotkey = (e: KeyboardEvent): void => {
    if (e.code !== 'KeyR') return;
    if (!this.selectedGridItem) return;
    const inBunkerGrid = this.mode === 'bunker' && this.bunkerTab === 'stash';
    const inRaidGrid = this.mode === 'raid' && (this.lastModalKey.startsWith('loot:') || this.lastModalKey.startsWith('bag:'));
    if (!inBunkerGrid && !inRaidGrid) return;

    e.preventDefault();
    e.stopPropagation();
    const { zone, uid } = this.selectedGridItem;
    if (inRaidGrid) {
      this.engine.rotateGridItem(zone, uid);
      this.gridVersion++;
    } else if (zone !== 'container') {
      const list = zone === 'safebox' ? this.save.safeBoxItems : this.save.backpackItems;
      const dims = zone === 'safebox' ? getSafeBoxGridDims(this.save) : getBackpackGridDims(this.save);
      if (rotateItemInSpatialGrid(list, dims.cols, dims.rows, uid)) {
        persistSave(this.save);
        this.sound.playUiClick();
        this.renderBunker();
      } else {
        this.sound.playError();
        this.showBunker('⚠️ 周围格子受阻无法原地旋转，请先挪到空位再按 [R] 旋转！');
      }
    }
  };

  private isTouchControlsEnabled(): boolean {
    if (this.save.touchMode === 'on') return true;
    if (this.save.touchMode === 'off') return false;
    return this.input.isLikelyMobile();
  }

  public showBunker(notice?: string): void {
    this.detachPerkKeyHandler();
    this.mode = 'bunker';
    this.canvas.classList.add('cursor-normal');
    if (notice) this.bunkerNotice = notice;
    if (syncDiscoveredTrophies(this.save) > 0) persistSave(this.save);
    this.renderBunker();
  }

  public showSummary(summary: RaidSummary): void {
    this.detachPerkKeyHandler();
    this.mode = 'summary';
    this.lastSummary = summary;
    const produced = generatePostRaidBaseProduction(this.save);
    if (produced.length > 0) persistSave(this.save);
    this.canvas.classList.add('cursor-normal');
    this.renderSummary();
  }

  private launchRaid(zone: RaidZoneConfig): void {
    if (this.save.level < zone.unlockLevel) {
      this.sound.playError();
      this.showBunker(`⚠️ 需要潜行者等级 Lv.${zone.unlockLevel} 才能解锁【${zone.cnName}】！`);
      return;
    }
    if (!this.save.loadout.primary && !this.save.loadout.secondary && !this.save.loadout.tertiary) {
      this.sound.playError();
      this.showBunker('⚠️ 你还没有装备任何武器！请先在【仓库】装备枪械或使用一键补给。');
      return;
    }
    if (this.save.rubles < zone.entryFee) {
      this.sound.playError();
      this.showBunker(`⚠️ 潜入通行费不足（需要 ₽${zone.entryFee.toLocaleString()}）！`);
      return;
    }
    if (zone.entryFee > 0) {
      this.save.rubles -= zone.entryFee;
      persistSave(this.save);
    }

    this.mode = 'raid';
    this.lastModalKey = '';
    this.canvas.classList.toggle('cursor-normal', this.isTouchControlsEnabled());
    this.renderRaidHudShell();
    this.engine.startRaid(zone);
  }

  // ===================== BUNKER HUB RENDERING =====================
  private renderBunker(): void {
    // Preserve scroll positions whenever re-rendering the same view (e.g. selling/buying/modding repeatedly!)
    const sameView =
      this.lastRenderedBunkerTab === this.bunkerTab &&
      (this.bunkerTab !== 'gunsmith' || this.lastRenderedGunsmithSubTab === this.gunsmithSubTab);
    const prevBodyScroll = sameView ? (this.root.querySelector('.bunker-body')?.scrollTop ?? 0) : 0;
    const prevGunListScroll = sameView ? (this.root.querySelector('.gun-select-list')?.scrollTop ?? 0) : 0;
    const prevWinScrollY = sameView ? window.scrollY : 0;

    const nextXp = getXpForNextLevel(this.save.level);
    const weight = getCurrentCarryWeightKg(this.save);
    const maxWeight = getMaxCarryWeightKg(this.save);
    const touchLabel =
      this.save.touchMode === 'auto'
        ? `${pxIcon('deploy', 12)} 触控: 自动(${this.isTouchControlsEnabled() ? '开' : '关'})`
        : this.save.touchMode === 'on'
          ? `${pxIcon('deploy', 12)} 触控: 常开`
          : `${pxIcon('map', 12)} 触控: 关闭`;

    const readyQuests = QUESTS.filter((q) => {
      if (this.save.completedQuests.includes(q.id)) return false;
      if (q.kind === 'hand_in_item' && q.targetId) {
        return this.countOwnedItemEverywhere(q.targetId) >= q.targetCount;
      }
      return (this.save.questProgress[q.id] ?? 0) >= q.targetCount;
    }).length;

    this.root.innerHTML = `
      <div class="bunker-screen">
        <div class="bunker-topbar">
          <div class="brand-box">
            <div class="brand-badge">${pxIcon('rad', 13)} POCKET ZONE</div>
            <div>
              <div class="brand-title"><span class="status-led"></span>口袋禁区：搜打撤 <span style="color:#6d7d87; font-family:var(--pz-mono); font-size:11px; font-weight:700;">// БУНКЕР СТАЛКЕРА</span></div>
              <div class="brand-sub">${this.bunkerNotice}</div>
            </div>
          </div>

          <div class="stats-strip">
            <div class="stat-chip" style="color:var(--pz-amber);">${pxIcon('rubles', 13)} ${this.save.rubles.toLocaleString()}</div>
            <div class="stat-chip" style="color:var(--pz-green);">${pxIcon('medal', 13)} Lv.${this.save.level} (${this.save.xp}/${nextXp})</div>
            <div class="stat-chip">${pxIcon('weight', 13)} ${weight}/${maxWeight} kg</div>
            <button class="pz-btn" id="btn-touch-mode">${touchLabel}</button>
            <button class="pz-btn" id="btn-mute">${this.sound.isMuted() ? `${pxIcon('sound_off', 13)} 静音` : `${pxIcon('sound_on', 13)} 音效`}</button>
            <button class="pz-btn" id="btn-help-manual" title="查看操作键位、地形、强化融合与基地建设指南">❓ 帮助</button>
            ${
              loadAutoPilotLogHistory().length > 0
                ? `<button class="pz-btn" id="btn-ap-logs" title="查看最近 5 局 AI 代打战报与分析日志">${pxIcon('ai_bot', 13)} AI战报 (${loadAutoPilotLogHistory().length})</button>`
                : ''
            }
          </div>
        </div>

        <div class="bunker-nav">
          <button class="nav-tab ${this.bunkerTab === 'deploy' ? 'active' : ''}" data-tab="deploy">${pxIcon('deploy', 13)} 禁区出击 <span style="color:#7c8c96; font-family:var(--pz-mono); font-size:10px;">РЕЙД</span></button>
          <button class="nav-tab ${this.bunkerTab === 'gunsmith' ? 'active' : ''}" data-tab="gunsmith">${pxIcon('wrench', 13)} 改枪工作台 <span style="color:#7c8c96; font-family:var(--pz-mono); font-size:10px;">ОРУЖЕЙНАЯ</span></button>
          <button class="nav-tab ${this.bunkerTab === 'stash' ? 'active' : ''}" data-tab="stash">${pxIcon('bag', 13)} 战备与大仓库 <span style="color:var(--pz-amber); font-family:var(--pz-mono); font-size:10px;">(${this.save.stashItems.length}/${getStashCapacity(this.save)})</span></button>
          <button class="nav-tab ${this.bunkerTab === 'trader' ? 'active' : ''}" data-tab="trader">${pxIcon('shop', 13)} 黑市酒保 <span style="color:#7c8c96; font-family:var(--pz-mono); font-size:10px;">ТОРГОВЕЦ</span></button>
          <button class="nav-tab ${this.bunkerTab === 'hideout' ? 'active' : ''}" data-tab="hideout">
            ${pxIcon('hideout', 13)} 藏身处与悬赏 ${readyQuests > 0 ? `<span style="color:var(--pz-amber); font-family:var(--pz-mono);">[${readyQuests}可领]</span>` : ''}
          </button>
        </div>

        <div class="bunker-body">
          ${
            this.bunkerTab === 'deploy'
              ? this.buildDeployTabHtml()
              : this.bunkerTab === 'gunsmith'
                ? this.buildGunsmithTabHtml()
                : this.bunkerTab === 'stash'
                  ? this.buildStashTabHtml()
                  : this.bunkerTab === 'trader'
                    ? this.buildTraderTabHtml()
                    : this.buildHideoutTabHtml()
          }
        </div>
      </div>
    `;

    this.bindBunkerEvents();
    if (this.bunkerTab === 'gunsmith') {
      this.renderGunsmithPreviewCanvas();
    }

    // Restore scroll offsets synchronously so consecutive sells/buys/mods never jump back to top!
    this.lastRenderedBunkerTab = this.bunkerTab;
    this.lastRenderedGunsmithSubTab = this.gunsmithSubTab;
    if (sameView) {
      const bodyEl = this.root.querySelector('.bunker-body');
      if (bodyEl && prevBodyScroll > 0) bodyEl.scrollTop = prevBodyScroll;
      const gunListEl = this.root.querySelector('.gun-select-list');
      if (gunListEl && prevGunListScroll > 0) gunListEl.scrollTop = prevGunListScroll;
      if (prevWinScrollY > 0) window.scrollTo(window.scrollX, prevWinScrollY);
    }
  }

  private buildDeployTabHtml(): string {
    const pStack = this.save.loadout.primary;
    const sStack = this.save.loadout.secondary;
    const pGun = pStack ? ITEMS[pStack.itemId] : null;
    const sGun = sStack ? ITEMS[sStack.itemId] : null;
    const pEff = pStack ? computeWeaponStats(pStack) : null;
    const sEff = sStack ? computeWeaponStats(sStack) : null;
    const armor = this.save.loadout.armor ? ITEMS[this.save.loadout.armor.itemId] : null;
    const pack = this.save.loadout.backpack ? ITEMS[this.save.loadout.backpack.itemId] : null;
    const safeD = getSafeBoxGridDims(this.save);
    const safeUsed = countOccupiedGridCells(this.save.safeBoxItems);
    const bpD = getBackpackGridDims(this.save);
    const bpUsed = countOccupiedGridCells(this.save.backpackItems);
    const art = getCombinedArtifactBonuses(this.save);

    const fmtEquipGunLine = (def: typeof pGun, eff: typeof pEff) => {
      if (!def || !eff) return '<span style="color:#888;">未装备</span>';
      const clsMeta = WEAPON_CLASS_META[eff.weaponClass];
      const modIcons = eff.installedMods.map((m) => pxItemIcon(m, 12)).join('');
      return `<strong style="display:inline-flex; align-items:center; gap:5px; flex-wrap:wrap;">${pxItemIcon(def, 15)} <span class="wc-badge" style="color:${clsMeta.color};">${clsMeta.code}</span> ${def.cnName}</strong> ${modIcons ? `<span style="display:inline-flex; align-items:center; gap:2px; vertical-align:-2px; margin-left:3px;">${modIcons}</span>` : ''}
        <div style="font-size:11px; color:#aec0b3; margin-top:2px; font-family:var(--pz-mono);">
          ${eff.classCn} · 伤${eff.pellets > 1 ? `${eff.damage}×${eff.pellets}` : eff.damage} ｜ ${eff.rpm}RPM ｜ 射程${eff.rangeMeters}m ｜ 视野${Math.round(eff.visionRangePx / 18)}m/${eff.visionFovDeg}° ｜ ${eff.silenced ? `消音${eff.noiseMeters}m` : `噪音${eff.noiseMeters}m`} ｜ <span style="white-space:nowrap;">穿甲Lv.${eff.armorPen}</span>
        </div>`;
    };

    return `
      <div class="raid-layout">
        <div class="zone-cards">
          <div class="roguelike-intro-banner">
            <strong>🗺️ 分区功能规划 + 局部全随机禁区（128 / 192 / 256 / 320）</strong>
            <span>每张图固定 5 大功能分区（中央核心 + 医疗/军营/民居工业/高危异象区），局内建筑、路网、地貌与容器格子全随机！</span>
          </div>
          <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; background:#12181c; border:1px solid #2b3a44; padding:7px 10px; border-radius:2px;">
            <span style="font-size:11px; font-weight:800; color:#7de2ff; display:inline-flex; align-items:center; gap:4px;">${pxIcon('ai_bot', 12)} AI代打预设模式：</span>
            ${(['normal', 'extract', 'normal_pause_perk'] as AutoPilotMode[])
              .map((m) => {
                const active = loadAutoPilotMode() === m;
                const meta = AUTOPILOT_MODE_META[m];
                return `<button class="pz-btn ${active ? 'pz-btn-green' : ''}" data-ap-mode="${m}" title="${meta.desc}" style="padding:3px 9px; font-size:11px;">${meta.label}</button>`;
              })
              .join('')}
          </div>
          ${RAID_ZONES.map((z) => {
            const locked = this.save.level < z.unlockLevel;
            const dChips = (ZONE_DISTRICT_BLUEPRINTS[z.id] ?? [])
              .map(
                (d) =>
                  `<span style="display:inline-flex; align-items:center; gap:3px; padding:2px 6px; border-radius:4px; background:rgba(255,255,255,0.05); border:1px solid ${d.accentColor}55; color:${d.accentColor}; font-size:10px; font-weight:700;">${d.icon} ${d.nameCn}</span>`
              )
              .join('');
            return `
              <div class="zone-card ${locked ? 'locked' : ''}" style="border-left-color:${z.dangerColor};">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; flex-wrap:wrap;">
                  <div>
                    <div style="font-size:11px; color:var(--pz-muted); font-weight:700;">${z.ruName} · 🗺️ ${z.mapSizeTiles}×${z.mapSizeTiles} · 🏠 ${z.buildingCount}栋建筑 · ${z.safeCount > 0 ? `🔐 ${z.safeCount}座保险箱` : '🔰 无保险箱(机制熟悉)'}</div>
                    <div style="font-size:18px; font-weight:900; margin-top:2px;">${z.cnName}</div>
                  </div>
                  <span class="stat-chip" style="color:${z.dangerColor}; border-color:${z.dangerColor}; font-size:12px;">
                    ${z.dangerLabel}
                  </span>
                </div>
                <div style="font-size:13px; color:#c8d4cb; line-height:1.5;">${z.description}</div>
                <div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:2px;">${dChips}</div>
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-top:4px; padding-top:8px; border-top:1px solid rgba(255,255,255,0.08);">
                  <div style="font-size:12px; color:var(--pz-muted);">
                    推荐战备：<strong style="color:#e6efe8;">${z.recommendedGear}</strong> ｜ 爆率：<strong style="color:var(--pz-amber);">×${z.lootMultiplier.toFixed(1)}</strong>
                    ${z.bossType !== 'none' ? ` ｜ 首领：<strong style="color:var(--pz-red);">${z.bossNameCn}</strong>` : ''}
                  </div>
                  <button class="pz-btn ${locked ? '' : 'pz-btn-green'}" data-deploy="${z.id}" ${locked ? 'disabled' : ''} style="padding:9px 18px; font-size:13px;">
                    ${locked ? `🔒 需 Lv.${z.unlockLevel} 解锁` : z.entryFee > 0 ? `▶ 潜入禁区 (₽${z.entryFee})` : '▶ 免费潜入搜刮'}
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <div style="display:flex; flex-direction:column; gap:12px;">
          <div class="panel-card">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:6px;">
              <strong style="font-size:15px; color:var(--pz-amber);">🔫 当前出击战备概览</strong>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <button class="pz-btn" data-tab="gunsmith">🔧 改枪台</button>
                <button class="pz-btn pz-btn-amber" id="btn-quick-restock">⚡ 一键补满弹药急救</button>
              </div>
            </div>
            <div style="display:flex; flex-direction:column; gap:7px; font-size:13px;">
              <div>主武器：${fmtEquipGunLine(pGun, pEff)}</div>
              <div>副武器：${fmtEquipGunLine(sGun, sEff)}</div>
              <div>护甲防护：<strong style="display:inline-flex; align-items:center; gap:5px; flex-wrap:wrap;">${
                armor
                  ? `${pxItemIcon(armor, 14)} ${armor.cnName} <span style="font-size:11px; color:#9de8c0; font-family:var(--pz-mono);">(辐${Math.round((armor.armor?.radProtection ?? 0) * 100)}% 血${Math.round((armor.armor?.bleedProtection ?? 0) * 100)}% 毒${Math.round((armor.armor?.poisonProtection ?? 0) * 100)}%)</span>`
                  : '<span style="color:#e0727a;">无护甲（难以硬抗异象）</span>'
              }</strong></div>
              <div>战术背包：<strong style="display:inline-flex; align-items:center; gap:5px;">${pack ? `${pxItemIcon(pack, 14)} ${pack.cnName}` : '基础行囊'}</strong>（${bpD.cols}×${bpD.rows} 网格 · 已占 ${bpUsed}/${bpD.cols * bpD.rows} 格）</div>
              <div>🔒 保险安全箱：<strong style="color:var(--pz-cyan);">${safeD.cols}×${safeD.rows} 网格 (已占 ${safeUsed}/${safeD.cols * safeD.rows} 格)</strong>（手动拼图摆放 · 阵亡不掉！）</div>
              ${
                art.hpRegenPerSec > 0 || art.speedBonus > 0 || art.damageReductionBonus > 0
                  ? `<div style="color:var(--pz-green); font-size:12px;">✨ 神器加成：回血 +${art.hpRegenPerSec.toFixed(1)}/s ｜ 移速 +${Math.round(art.speedBonus * 100)}% ｜ 减伤 +${Math.round(art.damageReductionBonus * 100)}%</div>`
                  : ''
              }
            </div>
            <div style="display:flex; gap:8px; margin-top:12px; flex-wrap:wrap;">
              <button class="pz-btn" id="btn-unload-loot">📥 一键卸货存入大仓库</button>
              <button class="pz-btn pz-btn-amber" id="btn-sell-valuables">💰 一键变卖搜刮杂物</button>
            </div>
          </div>

          <div class="panel-card" style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; font-size:12px; color:#b8c7bc;">
            <div>
              <strong style="color:#eef3f6;">📖 速查：</strong>
              <span class="px-keycap">WASD</span> 移动 · <span class="px-keycap">Shift</span> 冲刺 · <span class="px-keycap">F</span> 开箱/交互 · <span class="px-keycap">3</span> 智能急救 · <span class="px-keycap">P</span> AI代打 · <span class="px-keycap">M</span> 地图
            </div>
            <button class="pz-btn pz-btn-amber" id="btn-deploy-help" style="font-size:11px; padding:5px 11px;">❓ 打开完整帮助手册</button>
          </div>

          <div style="text-align:right;">
            <button class="pz-btn pz-btn-red" id="btn-reset-save" style="font-size:11px; opacity:0.75;">🗑️ 重置存档重新开荒</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderItemCardHtml(
    st: ItemStack,
    actionAttr: string,
    actionHint: string,
    extraBtnHtml = '',
    useSellPrice = false
  ): string {
    const def = ITEMS[st.itemId];
    if (!def) return '';
    const rm = RARITY_META[def.rarity];
    const val = useSellPrice ? getStackSellRubles(st) : getStackValueRubles(st);
    const totalW = getStackWeightKg(st);
    const pulseClass = def.rarity === 'mythic' ? 'mythic-pulse' : '';
    const eff = def.weapon ? computeWeaponStats(st) : null;

    const subTag =
      eff && st.mag !== undefined
        ? `${eff.classCn} · 弹匣${st.mag}/${eff.magSize} · 耐久${getItemDurabilityNums(st).cur}/${getItemDurabilityNums(st).max}`
        : def.attachment
          ? `配件槽: ${def.attachment.slotCn}`
          : (def.armor || def.helmet || def.boots || def.gloves) && st.durability !== undefined
            ? `耐久 ${getItemDurabilityNums(st).cur}/${getItemDurabilityNums(st).max}`
            : def.artifact
              ? `${getArtifactTierMeta(getArtifactTier(st)).shortName} · Lv.${getArtifactLevel(st)}/${MAX_ARTIFACT_LV}`
              : st.count > 1
              ? `数量 ×${st.count}`
              : def.shortTag;

    const weaponSpecsHtml = eff
      ? `
        <div class="weapon-mini-specs">
          <div>伤${eff.pellets > 1 ? `${eff.damage}×${eff.pellets}` : eff.damage} · ${eff.rpm}RPM · ${eff.rangeMeters}m</div>
          <div>${eff.silenced ? `<span style="color:#67c4d1;">消${eff.noiseMeters}m</span>` : `噪${eff.noiseMeters}m`} · 穿Lv.${eff.armorPen} · 精${eff.accuracyPct}%</div>
        </div>
        ${
          eff.affixes.length > 0
            ? `<div class="affix-strip">${this.renderAffixBadgesHtml(eff.affixes)}</div>`
            : ''
        }
        ${
          eff.installedMods.length > 0
            ? `<div class="mod-badge-strip">${eff.installedMods
                .map((m) => `<span class="mod-chip">${pxItemIcon(m, 11)} ${m.shortTag}</span>`)
                .join('')}</div>`
            : ''
        }
      `
      : def.attachment
        ? `<div class="weapon-mini-specs" style="border-left-color:#b494ff;">
            适配: ${def.attachment.compatibleClasses.map((c) => CLASS_CN_MAP[c]).join(' · ')}
          </div>`
        : def.ammoTier
          ? `<div class="weapon-mini-specs" style="border-left-color:${def.ammoTier.tierColor}; color:${def.ammoTier.tierColor};">
              ${def.ammoTier.tierRank >= 2 ? '高阶穿甲' : '低阶常规'} · ${def.ammoTier.dmgMult > 1 ? `伤+${Math.round((def.ammoTier.dmgMult - 1) * 100)}%` : '基础伤'}${def.ammoTier.penBonus > 0 ? ` · 穿甲+${def.ammoTier.penBonus}` : ''}${def.ammoTier.spreadMult ? ` · 散布-${Math.round((1 - def.ammoTier.spreadMult) * 100)}%` : ''}
            </div>`
          : '';

    return `
      <div class="item-card ${pulseClass}" ${actionAttr}="${st.uid}"
        style="background:${rm.bg}; border-color:${rm.border};">
        <div>
          <div class="item-head">
            <span style="color:${rm.color}; display:inline-flex; align-items:center; gap:5px; min-width:0;">${pxItemIcon(def, 16)} <span style="overflow:hidden; text-overflow:ellipsis;">${def.cnName}</span></span>
            <span class="grid-size-pill">${(() => {
              const sz = getItemBaseGridSize(st.itemId);
              return `${sz.w}×${sz.h}`;
            })()}</span>
          </div>
          <div style="font-size:10px; color:#b6c2b9; margin-top:2px;">${subTag} · ${totalW.toFixed(1)}kg</div>
          ${weaponSpecsHtml}
        </div>
        <div>
          <div class="item-sub">
            <span style="color:var(--pz-amber); font-weight:700;">₽${val.toLocaleString()}</span>
            <span style="font-size:10px; color:#fff; background:rgba(0,0,0,0.38); padding:1px 5px; border-radius:3px;">${actionHint}</span>
          </div>
          ${extraBtnHtml}
        </div>
      </div>
    `;
  }

  private renderSelectedGridToolbarHtml(context: 'bunker' | 'raid'): string {
    if (!this.selectedGridItem) {
      return `
        <div class="spatial-toolbar-hint">
          🧩 <strong>网格拼图操作</strong>：点击物品选中 → 点击任意空格挪位 / 直接拖拽跨格摆放 / 按 <strong>R</strong> 旋转方向（${context === 'raid' ? '双击容器内物品快速拾取' : '支持安全箱 ↔ 背包跨格摆放'}）
        </div>
      `;
    }
    const { zone, uid } = this.selectedGridItem;
    const list =
      zone === 'container'
        ? (this.activeOpenContainer?.items ?? [])
        : zone === 'safebox'
          ? this.save.safeBoxItems
          : this.save.backpackItems;
    const st = list.find((i) => i.uid === uid);
    if (!st) {
      this.selectedGridItem = null;
      return '';
    }
    const def = ITEMS[st.itemId];
    if (!def) return '';
    const sz = getItemGridSize(st.itemId, st.rotated);
    const baseSz = getItemBaseGridSize(st.itemId);
    const canRotate = baseSz.w !== baseSz.h;
    const isMed = Boolean(def.med);
    const isWeapon = def.category === 'weapon';
    const isEquipable =
      def.category === 'armor' ||
      def.category === 'helmet' ||
      def.category === 'boots' ||
      def.category === 'gloves' ||
      def.category === 'backpack' ||
      def.category === 'artifact';
    const equipBtnLabel =
      def.category === 'armor'
        ? '🦺 穿戴护甲'
        : def.category === 'helmet'
          ? '🪖 佩戴头盔'
          : def.category === 'boots'
            ? '🥾 穿戴战靴'
            : def.category === 'gloves'
              ? '🧤 佩戴手套'
              : def.category === 'backpack'
                ? '🎒 背上背囊'
                : '✨ 佩戴神器';
    const rm = RARITY_META[def.rarity];

    return `
      <div class="spatial-toolbar-active">
        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
          <span style="color:${rm.color}; font-weight:900; display:inline-flex; align-items:center; gap:5px;">${pxItemIcon(def, 16)} ${def.cnName}</span>
          <span class="grid-size-pill">${sz.w}×${sz.h}${st.rotated ? ' ↻' : ''}</span>
          <span style="font-size:11px; color:#b7c9bb;">${zone === 'container' ? '点击右侧安全箱/背包空格直接摆放' : '点击任意空格放置'}</span>
        </div>
        <div style="display:flex; gap:5px; flex-wrap:wrap;">
          ${
            context === 'raid' && isWeapon
              ? `
                <button class="pz-btn pz-btn-green" data-grid-act="equip_primary" style="padding:4px 9px; font-size:11px;">🔫 装主武器</button>
                <button class="pz-btn pz-btn-amber" data-grid-act="equip_secondary" style="padding:4px 9px; font-size:11px;">🔫 装副武器</button>
              `
              : context === 'raid' && isEquipable
                ? `<button class="pz-btn pz-btn-green" data-grid-act="equip_gear" style="padding:4px 9px; font-size:11px;">${equipBtnLabel}</button>`
                : ''
          }
          ${
            canRotate
              ? `<button class="pz-btn pz-btn-amber" data-grid-act="rotate" style="padding:4px 9px; font-size:11px;">🔄 旋转90° [R]</button>`
              : ''
          }
          ${
            zone === 'container'
              ? `
                <button class="pz-btn pz-btn-green" data-grid-act="loot_bag" style="padding:4px 9px; font-size:11px;">⚡ 拾取入包</button>
                ${
                  def.category !== 'backpack'
                    ? `<button class="pz-btn" data-grid-act="loot_safe" style="padding:4px 9px; font-size:11px; border-color:var(--pz-cyan); color:var(--pz-cyan);">🔒 直接放安全箱</button>`
                    : ''
                }
              `
              : zone === 'backpack'
                ? `<button class="pz-btn" data-grid-act="to_safe" style="padding:4px 9px; font-size:11px; border-color:var(--pz-cyan); color:var(--pz-cyan);">🔒 放安全箱</button>`
                : `<button class="pz-btn" data-grid-act="to_bag" style="padding:4px 9px; font-size:11px;">🎒 移回背包</button>`
          }
          ${
            zone !== 'container'
              ? context === 'bunker'
                ? `<button class="pz-btn pz-btn-green" data-grid-act="to_stash" style="padding:4px 9px; font-size:11px;">📦 存入仓库</button>`
                : `${isMed ? `<button class="pz-btn pz-btn-green" data-grid-act="use_med" style="padding:4px 9px; font-size:11px;">💊 使用</button>` : ''}${
                    zone === 'backpack'
                      ? `<button class="pz-btn pz-btn-red" data-grid-act="drop" style="padding:4px 9px; font-size:11px;">🗑️ 丢弃</button>`
                      : ''
                  }`
              : ''
          }
          <button class="pz-btn" data-grid-act="deselect" style="padding:4px 8px; font-size:11px;">✕</button>
        </div>
      </div>
    `;
  }

  private renderPlacedGridItemHtml(
    zone: 'container' | 'safebox' | 'backpack',
    st: ItemStack
  ): string {
    const def = ITEMS[st.itemId];
    if (!def) return '';
    const rm = RARITY_META[def.rarity];
    const gx = st.gridX ?? 0;
    const gy = st.gridY ?? 0;
    const { w, h } = getItemGridSize(st.itemId, st.rotated);
    const isSel = this.selectedGridItem?.zone === zone && this.selectedGridItem.uid === st.uid;
    const val = getStackValueRubles(st);
    const shapeCls =
      w >= 2 && h >= 2
        ? 'sp-shape-big'
        : w > h
          ? 'sp-shape-wide'
          : h > w
            ? 'sp-shape-tall'
            : 'sp-shape-unit';
    const compact = w === 1 && h === 1;

    const wDurNums = def.weapon || def.armor || def.helmet || def.boots || def.gloves ? getItemDurabilityNums(st) : null;
    const wMeta = def.weapon && wDurNums ? getWeaponConditionMeta(wDurNums.pct) : null;
    return `
      <div class="sp-item ${shapeCls} ${isSel ? 'sp-selected' : ''} ${def.rarity === 'mythic' ? 'mythic-pulse' : ''}"
        draggable="true"
        data-grid-item="${zone}:${st.uid}"
        title="${def.cnName} (${w}×${h})${wDurNums ? ` · 耐久 ${wDurNums.cur}/${wDurNums.max}${wMeta ? ` (${wMeta.label})` : ''}` : ''} · 估值 ₽${val.toLocaleString()} · ${zone === 'container' ? '点击选中 / 拖拽入包 / 双击快捷拾取' : '点击选中 / 拖拽摆放 / 按R旋转'}"
        style="grid-column:${gx + 1} / span ${w}; grid-row:${gy + 1} / span ${h}; background:${rm.bg}; border-color:${isSel ? '#ffe266' : rm.border};">
        <div class="sp-item-top">
          ${st.count > 1 ? `<span class="sp-item-qty">×${st.count}</span>` : ''}
          <span class="sp-item-dim">${w}×${h}${st.rotated ? '↻' : ''}</span>
        </div>
        <div class="sp-item-body">
          <div class="sp-item-icon">${pxItemIcon(def, compact ? 18 : def.weapon && (w >= 3 || h >= 3) ? 26 : w >= 2 && h >= 2 ? 28 : 22, Boolean(def.weapon && (w >= 2 || h >= 2)), Boolean(st.rotated && def.weapon))}</div>
          <div class="sp-item-meta">
            <div class="sp-item-name" style="color:${rm.color};">${def.cnName}</div>
            ${!compact ? `<div class="sp-item-val">${wDurNums && wDurNums.pct < 85 ? `<span style="color:${wMeta ? wMeta.color : '#ffd24c'};">${wDurNums.cur}/${wDurNums.max}</span> · ` : ''}₽${val >= 1000 ? `${(val / 1000).toFixed(val >= 10000 ? 0 : 1)}k` : val}</div>` : ''}
          </div>
        </div>
      </div>
    `;
  }

  private renderContainerSpatialGridHtml(cont: LootContainer, h: RaidHudState): string {
    const dims = getContainerGridDims(cont.kind);
    layoutContainerGridRandomly(cont.items, dims.cols, dims.rows);
    const hasSelection = Boolean(this.selectedGridItem);

    let cellsHtml = '';
    for (let y = 0; y < dims.rows; y++) {
      for (let x = 0; x < dims.cols; x++) {
        cellsHtml += `<div class="sp-cell ${hasSelection ? 'sp-cell-target' : ''}" data-grid-cell="container:${x}:${y}" style="grid-column:${x + 1}; grid-row:${y + 1};"></div>`;
      }
    }

    const itemsHtml = cont.items
      .map((st, idx) => {
        const gx = st.gridX ?? 0;
        const gy = st.gridY ?? 0;
        const { w, h: gh } = getItemGridSize(st.itemId, st.rotated);

        if (!st.inspected) {
          const isCurrent = idx === h.searchingSlotIndex;
          return `
            <div class="sp-item sp-item-mystery ${isCurrent ? 'sp-item-scanning' : ''}"
              style="grid-column:${gx + 1} / span ${w}; grid-row:${gy + 1} / span ${gh};"
              title="${isCurrent ? '正在搜寻鉴定该格物资...' : '待搜寻未知形状物资'}">
              <div class="sp-item-top"><span class="sp-item-dim">${w}×${gh}</span></div>
              <div class="sp-item-body">
                <div class="${isCurrent ? 'sp-scan-lens' : 'sp-mystery-q'}">${isCurrent ? '🔍' : '?'}</div>
                ${
                  isCurrent
                    ? `<div class="sp-scan-track"><div class="bar-fill" id="active-search-bar" style="width:${Math.round(h.searchSlotProgress * 100)}%; background:var(--pz-amber);"></div></div>`
                    : `<div class="sp-mystery-lbl">待搜</div>`
                }
              </div>
            </div>
          `;
        }

        return this.renderPlacedGridItemHtml('container', st);
      })
      .join('');

    const uninspectedCnt = cont.items.filter((i) => !i.inspected).length;
    return `
      <div class="sp-section sp-section-container">
        <div class="sp-header">
          <div class="sp-header-title" style="color:var(--pz-amber);">
            ${pxIcon('crate', 12)} <span>${cont.nameCn} · ${dims.cols}×${dims.rows} (${cont.items.length}件${uninspectedCnt > 0 ? ` · 待搜${uninspectedCnt}` : ''})</span>
          </div>
          <span style="font-size:10px; color:#8fa0ab; white-space:nowrap; flex-shrink:0;">真实格形</span>
        </div>
        <div class="sp-grid sp-grid-container" data-grid-zone="container" data-grid-ctx="raid"
          style="grid-template-columns:repeat(${dims.cols}, var(--sp-cell-size)); grid-template-rows:repeat(${dims.rows}, var(--sp-cell-size));">
          ${cellsHtml}
          ${itemsHtml}
        </div>
        ${
          cont.items.length === 0
            ? `<div style="font-size:11px; color:#77887b; margin-top:6px;">此容器网格已被搜刮一空（也可把多余物品拖进来腾背包位）。</div>`
            : ''
        }
      </div>
    `;
  }

  private renderSpatialGridSectionHtml(
    zone: 'safebox' | 'backpack',
    context: 'bunker' | 'raid'
  ): string {
    const list = zone === 'safebox' ? this.save.safeBoxItems : this.save.backpackItems;
    const dims = zone === 'safebox' ? getSafeBoxGridDims(this.save) : getBackpackGridDims(this.save);
    ensureGridLayout(list, dims.cols, dims.rows);

    const usedCells = countOccupiedGridCells(list);
    const totalCells = dims.cols * dims.rows;
    const isSafe = zone === 'safebox';
    const hasSelection = Boolean(this.selectedGridItem);

    // Background clickable/droppable cells
    let cellsHtml = '';
    for (let y = 0; y < dims.rows; y++) {
      for (let x = 0; x < dims.cols; x++) {
        cellsHtml += `<div class="sp-cell ${hasSelection ? 'sp-cell-target' : ''}" data-grid-cell="${zone}:${x}:${y}" style="grid-column:${x + 1}; grid-row:${y + 1};"></div>`;
      }
    }

    // Placed multi-cell item blocks
    const itemsHtml = list.map((st) => this.renderPlacedGridItemHtml(zone, st)).join('');

    return `
      <div class="sp-section ${isSafe ? 'sp-section-safe' : ''}">
        <div class="sp-header">
          <div class="sp-header-title" style="color:${isSafe ? 'var(--pz-cyan)' : '#dce6de'};">
            ${
              isSafe
                ? `${pxIcon('shield', 12)} <span>安全箱 · ${dims.cols}×${dims.rows} (${usedCells}/${totalCells} · 阵亡不掉)</span>`
                : `${pxIcon('bag', 12)} <span>战术背包 · ${dims.cols}×${dims.rows} (${usedCells}/${totalCells})</span>`
            }
          </div>
          <button class="pz-btn" data-grid-pack="${zone}" style="padding:2px 7px; font-size:10px;" title="自动按大小紧缩排列格子">紧缩整理</button>
        </div>
        <div class="sp-grid ${isSafe ? 'sp-grid-safe' : ''}" data-grid-zone="${zone}" data-grid-ctx="${context}"
          style="grid-template-columns:repeat(${dims.cols}, var(--sp-cell-size)); grid-template-rows:repeat(${dims.rows}, var(--sp-cell-size));">
          ${cellsHtml}
          ${itemsHtml}
        </div>
      </div>
    `;
  }

  private bindSpatialGridEvents(scope: HTMLElement, context: 'bunker' | 'raid'): void {
    const refresh = () => {
      if (context === 'bunker') {
        persistSave(this.save);
        this.renderBunker();
      } else {
        this.gridVersion++;
      }
    };

    const getListForZone = (z: 'container' | 'safebox' | 'backpack'): ItemStack[] =>
      z === 'container'
        ? (this.activeOpenContainer?.items ?? [])
        : z === 'safebox'
          ? this.save.safeBoxItems
          : this.save.backpackItems;

    const performMoveToCell = (
      from: 'container' | 'safebox' | 'backpack',
      uid: string,
      to: 'container' | 'safebox' | 'backpack',
      gx: number,
      gy: number,
      rotated?: boolean
    ) => {
      if (context === 'raid') {
        if (this.engine.moveGridItem(from, uid, to, gx, gy, rotated)) {
          this.selectedGridItem = from === 'container' && to !== 'container' ? null : { zone: to, uid };
          refresh();
        }
        return;
      }
      if (from === 'container' || to === 'container') return;

      // Bunker spatial grid move (same-grid or safebox <-> backpack!)
      const srcList = from === 'safebox' ? this.save.safeBoxItems : this.save.backpackItems;
      const dstList = to === 'safebox' ? this.save.safeBoxItems : this.save.backpackItems;
      const dstDims = to === 'safebox' ? getSafeBoxGridDims(this.save) : getBackpackGridDims(this.save);
      ensureGridLayout(dstList, dstDims.cols, dstDims.rows);

      if (from === to) {
        if (moveItemInSpatialGrid(srcList, dstDims.cols, dstDims.rows, uid, gx, gy, rotated)) {
          this.sound.playUiClick();
          this.selectedGridItem = { zone: to, uid };
          refresh();
        } else {
          this.sound.playError();
          this.showBunker('⚠️ 该网格位置空间不足或被占用，试试按 [R] 旋转方向或换空位！');
        }
      } else {
        const idx = srcList.findIndex((i) => i.uid === uid);
        if (idx === -1) return;
        const item = srcList[idx];
        const def = ITEMS[item.itemId];
        if (to === 'safebox' && def?.category === 'backpack') {
          this.sound.playError();
          this.showBunker('⚠️ 战术背囊无法套娃放进安全箱！');
          return;
        }
        const rot = rotated ?? Boolean(item.rotated);
        const { w, h } = getItemGridSize(item.itemId, rot);
        if (!canPlaceInGrid(dstList, dstDims.cols, dstDims.rows, gx, gy, w, h)) {
          this.sound.playError();
          this.showBunker('⚠️ 目标网格位置放不下此物品，可先按 [R] 旋转或挪动其他物品腾空位！');
          return;
        }
        srcList.splice(idx, 1);
        item.gridX = gx;
        item.gridY = gy;
        item.rotated = rot;
        dstList.push(item);
        this.sound.playPickup(false);
        this.selectedGridItem = { zone: to, uid };
        refresh();
      }
    };

    // Auto-pack buttons
    scope.querySelectorAll('[data-grid-pack]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const zone = (btn as HTMLElement).dataset.gridPack as 'safebox' | 'backpack';
        if (context === 'raid') {
          this.engine.autoPackGrid(zone);
        } else {
          const list = zone === 'safebox' ? this.save.safeBoxItems : this.save.backpackItems;
          const dims = zone === 'safebox' ? getSafeBoxGridDims(this.save) : getBackpackGridDims(this.save);
          autoPackSpatialGrid(list, dims.cols, dims.rows);
          this.sound.playPickup(false);
        }
        this.selectedGridItem = null;
        refresh();
      });
    });

    // Click/Select, Double-Click & Drag-Start on placed grid items (Container, SafeBox & Backpack!)
    scope.querySelectorAll('[data-grid-item]').forEach((el) => {
      const [zone, uid] = ((el as HTMLElement).dataset.gridItem ?? '').split(':') as [
        'container' | 'safebox' | 'backpack',
        string
      ];

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.selectedGridItem?.zone === zone && this.selectedGridItem.uid === uid) {
          this.selectedGridItem = null;
        } else {
          this.selectedGridItem = { zone, uid };
          this.sound.playUiClick();
        }
        refresh();
      });

      // Double-click: quick-loot from Container, or quick-rotate inside SafeBox/Backpack!
      el.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        if (zone === 'container' && context === 'raid') {
          this.engine.lootContainerItem(uid, false);
          this.selectedGridItem = null;
          refresh();
          return;
        }
        if (context === 'raid') {
          this.engine.rotateGridItem(zone, uid);
        } else if (zone !== 'container') {
          const list = zone === 'safebox' ? this.save.safeBoxItems : this.save.backpackItems;
          const dims = zone === 'safebox' ? getSafeBoxGridDims(this.save) : getBackpackGridDims(this.save);
          if (rotateItemInSpatialGrid(list, dims.cols, dims.rows, uid)) {
            this.sound.playUiClick();
          } else {
            this.sound.playError();
          }
        }
        this.selectedGridItem = { zone, uid };
        refresh();
      });

      el.addEventListener('dragstart', (e) => {
        const list = getListForZone(zone);
        const st = list.find((i) => i.uid === uid);
        this.dragGridItem = { from: zone, uid, rotated: Boolean(st?.rotated) };
        this.selectedGridItem = { zone, uid };
        (e as DragEvent).dataTransfer?.setData('text/plain', `${zone}:${uid}`);
      });

      el.addEventListener('dragend', () => {
        this.dragGridItem = null;
      });
    });

    // Click-to-place & Drag-Over / Drop on every grid cell
    scope.querySelectorAll('[data-grid-cell]').forEach((cell) => {
      const [zone, xStr, yStr] = ((cell as HTMLElement).dataset.gridCell ?? '').split(':');
      const targetZone = zone as 'container' | 'safebox' | 'backpack';
      const gx = Number(xStr);
      const gy = Number(yStr);

      cell.addEventListener('click', () => {
        if (!this.selectedGridItem) return;
        const srcList = getListForZone(this.selectedGridItem.zone);
        const st = srcList.find((i) => i.uid === this.selectedGridItem!.uid);
        performMoveToCell(this.selectedGridItem.zone, this.selectedGridItem.uid, targetZone, gx, gy, st?.rotated);
      });

      cell.addEventListener('dragover', (e) => {
        if (!this.dragGridItem) return;
        e.preventDefault();
        (cell as HTMLElement).classList.add('sp-cell-dragover');
      });

      cell.addEventListener('dragleave', () => {
        (cell as HTMLElement).classList.remove('sp-cell-dragover');
      });

      cell.addEventListener('drop', (e) => {
        e.preventDefault();
        (cell as HTMLElement).classList.remove('sp-cell-dragover');
        if (!this.dragGridItem) return;
        const { from, uid, rotated } = this.dragGridItem;
        this.dragGridItem = null;
        performMoveToCell(from, uid, targetZone, gx, gy, rotated);
      });
    });

    // Selected-item action toolbar buttons
    scope.querySelectorAll('[data-grid-act]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const act = (btn as HTMLElement).dataset.gridAct;
        if (!this.selectedGridItem) return;
        const { zone, uid } = this.selectedGridItem;

        if (act === 'deselect') {
          this.selectedGridItem = null;
          refresh();
          return;
        }
        if (act === 'equip_primary' && context === 'raid') {
          if (this.engine.equipItemInRaid(zone, uid, 'primary')) {
            this.selectedGridItem = null;
            refresh();
          }
          return;
        }
        if (act === 'equip_secondary' && context === 'raid') {
          if (this.engine.equipItemInRaid(zone, uid, 'secondary')) {
            this.selectedGridItem = null;
            refresh();
          }
          return;
        }
        if (act === 'equip_gear' && context === 'raid') {
          if (this.engine.equipItemInRaid(zone, uid)) {
            this.selectedGridItem = null;
            refresh();
          }
          return;
        }
        if (act === 'loot_bag' && zone === 'container' && context === 'raid') {
          this.engine.lootContainerItem(uid, false);
          this.selectedGridItem = null;
          refresh();
          return;
        }
        if (act === 'loot_safe' && zone === 'container' && context === 'raid') {
          this.engine.lootContainerItem(uid, true);
          this.selectedGridItem = null;
          refresh();
          return;
        }
        if (act === 'rotate') {
          if (context === 'raid') {
            this.engine.rotateGridItem(zone, uid);
            refresh();
          } else if (zone !== 'container') {
            const list = zone === 'safebox' ? this.save.safeBoxItems : this.save.backpackItems;
            const dims = zone === 'safebox' ? getSafeBoxGridDims(this.save) : getBackpackGridDims(this.save);
            if (rotateItemInSpatialGrid(list, dims.cols, dims.rows, uid)) {
              this.sound.playUiClick();
              refresh();
            } else {
              this.sound.playError();
              this.showBunker('⚠️ 周围格子受阻无法原地旋转，请先挪到空位再旋转！');
            }
          }
          return;
        }
        if ((act === 'to_safe' || act === 'to_bag') && zone !== 'container') {
          if (context === 'raid') {
            this.engine.moveCarryItemToSafeBox(uid, zone);
            this.selectedGridItem = null;
            refresh();
          } else {
            const srcList = zone === 'safebox' ? this.save.safeBoxItems : this.save.backpackItems;
            const dstZone = act === 'to_safe' ? 'safebox' : 'backpack';
            const dstList = dstZone === 'safebox' ? this.save.safeBoxItems : this.save.backpackItems;
            const dstDims = dstZone === 'safebox' ? getSafeBoxGridDims(this.save) : getBackpackGridDims(this.save);
            const idx = srcList.findIndex((i) => i.uid === uid);
            if (idx === -1) return;
            const item = srcList[idx];
            if (dstZone === 'safebox' && ITEMS[item.itemId]?.category === 'backpack') {
              this.sound.playError();
              this.showBunker('⚠️ 背囊无法放入安全箱');
              return;
            }
            if (tryStoreInSpatialGrid(dstList, dstDims.cols, dstDims.rows, { ...item })) {
              srcList.splice(idx, 1);
              this.selectedGridItem = null;
              this.sound.playPickup(false);
              refresh();
            } else {
              this.sound.playError();
              this.showBunker(
                dstZone === 'safebox'
                  ? '⚠️ 安全箱没有足够的连续格子！试试手动旋转或挪动安全箱物品腾位！'
                  : '⚠️ 背包没有足够的连续格子！'
              );
            }
          }
          return;
        }
        if (act === 'to_stash' && context === 'bunker' && zone !== 'container') {
          const srcList = zone === 'safebox' ? this.save.safeBoxItems : this.save.backpackItems;
          const idx = srcList.findIndex((i) => i.uid === uid);
          if (idx === -1) return;
          if (tryStoreInList(this.save.stashItems, getStashCapacity(this.save), srcList[idx])) {
            srcList.splice(idx, 1);
            this.selectedGridItem = null;
            this.sound.playUiClick();
            refresh();
          } else {
            this.sound.playError();
            this.showBunker('⚠️ 地堡大仓库已满！');
          }
          return;
        }
        if (act === 'use_med' && context === 'raid' && zone !== 'container') {
          this.selectedGridItem = null;
          this.engine.useSpecificMedItem(uid);
          refresh();
          return;
        }
        if (act === 'drop' && context === 'raid' && zone === 'backpack') {
          this.selectedGridItem = null;
          this.engine.discardCarryItem(uid, 'backpack');
          refresh();
        }
      });
    });
  }

  private buildStashTabHtml(): string {
    const stashCap = getStashCapacity(this.save);

    const renderEquipSlot = (
      slotKey: keyof PlayerSave['loadout'],
      title: string,
      st: ItemStack | null
    ) => {
      const def = st ? ITEMS[st.itemId] : null;
      const rm = def ? RARITY_META[def.rarity] : null;
      const eff = st && def?.weapon ? computeWeaponStats(st) : null;
      return `
        <div class="slot-box" style="${rm ? `border-color:${rm.border}; background:${rm.bg};` : ''}">
          <div class="slot-label">${title}</div>
          ${
            def && st
              ? `
              <div style="font-size:12px; font-weight:800; color:${rm!.color}; margin:3px 0; display:flex; align-items:center; gap:5px; min-width:0;">
                ${pxItemIcon(def, 15)}
                <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0; flex:1;" title="${def.cnName}">${def.cnName}${def.artifact ? ` [${getArtifactTierMeta(getArtifactTier(st)).shortName}·Lv.${getArtifactLevel(st)}]` : def.attachment && getAttachLv(st) > 0 ? ` +${getAttachLv(st)}` : def.weapon && getWeaponTotalUpgradeLv(st) > 0 ? ` +${getWeaponTotalUpgradeLv(st)}` : ''}</span>
                ${eff && eff.installedMods.length > 0 ? `<span style="color:var(--pz-cyan); font-size:10px; white-space:nowrap;">(${eff.installedMods.length}改)</span>` : ''}
              </div>
              ${
                eff
                  ? `<div style="font-size:10px; color:#b8c7ce; margin-bottom:3px; font-family:var(--pz-mono); line-height:1.3;">
                      伤${eff.pellets > 1 ? `${eff.damage}×${eff.pellets}` : eff.damage} · ${eff.rpm}RPM · ${eff.rangeMeters}m · ${eff.silenced ? `消${eff.noiseMeters}m` : `噪${eff.noiseMeters}m`} · 穿Lv.${eff.armorPen}
                    </div>`
                  : ''
              }
              ${
                eff && eff.affixes.length > 0
                  ? `<div class="affix-strip" style="margin-bottom:3px;">${this.renderAffixBadgesHtml(eff.affixes)}</div>`
                  : ''
              }
              <div style="display:flex; justify-content:space-between; align-items:center; font-size:10px; gap:4px; flex-wrap:wrap; margin-top:auto;">
                <span style="white-space:nowrap;">${(def.armor || def.helmet || def.boots || def.gloves) && st.durability !== undefined ? `耐久 ${getItemDurabilityNums(st).cur}/${getItemDurabilityNums(st).max}` : eff ? `弹匣 ${st.mag ?? eff.magSize}/${eff.magSize}` : def.shortTag}</span>
                <div style="display:flex; gap:4px;">
                  ${eff ? `<button class="pz-btn pz-btn-amber" data-open-gunsmith="${st.uid}" style="padding:2px 6px; font-size:10px; display:inline-flex; align-items:center; gap:3px;">${pxIcon('wrench', 10)} 改装</button>` : ''}
                  <button class="pz-btn" data-unequip="${slotKey}" style="padding:2px 6px; font-size:10px;">卸下</button>
                </div>
              </div>
            `
              : `<div style="font-size:12px; color:#6d7a70; margin-top:6px;">空槽位（点击右侧装备穿戴）</div>`
          }
        </div>
      `;
    };

    return `
      <div class="inv-two-col">
        <div class="panel-card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; flex-wrap:wrap; gap:6px;">
            <strong style="font-size:15px; color:var(--pz-green);">🧍 潜行者随身出击装备</strong>
            <button class="pz-btn" id="btn-stash-unload-all">📥 背包/保险箱一键入库</button>
          </div>

          <div class="equip-grid">
            ${renderEquipSlot('primary', '主武器槽 [1]', this.save.loadout.primary)}
            ${renderEquipSlot('secondary', '副武器槽 [2]', this.save.loadout.secondary)}
            ${renderEquipSlot('tertiary', '备用武器槽 [3·Q切换]', this.save.loadout.tertiary ?? null)}
            ${renderEquipSlot('armor', '防弹衣 / 防护服', this.save.loadout.armor)}
            ${renderEquipSlot('helmet', '战术头盔 (HELMET)', this.save.loadout.helmet ?? null)}
            ${renderEquipSlot('boots', '战术战靴 (BOOTS)', this.save.loadout.boots ?? null)}
            ${renderEquipSlot('gloves', '战术手套 (GLOVES)', this.save.loadout.gloves ?? null)}
            ${renderEquipSlot('backpack', '战术背囊', this.save.loadout.backpack)}
            ${renderEquipSlot('artifact1', '腰带神器槽 #1', this.save.loadout.artifact1)}
            ${renderEquipSlot('artifact2', '腰带神器槽 #2', this.save.loadout.artifact2)}
          </div>

          <div style="margin-top:10px;">
            ${this.renderSelectedGridToolbarHtml('bunker')}
          </div>

          <div style="margin-top:8px;">
            ${this.renderSpatialGridSectionHtml('safebox', 'bunker')}
          </div>

          <div style="margin-top:12px;">
            <div style="font-size:12px; font-weight:800; color:var(--pz-amber); margin-bottom:6px;">
              🦺 战术口袋 (${this.save.pocketSlots.length} / 4 格 · 点击存入仓库)
            </div>
            <div class="item-grid">
              ${this.save.pocketSlots.map((s) => this.renderItemCardHtml(s, 'data-from-pocket', '存入仓库')).join('')}
            </div>
          </div>

          <div style="margin-top:12px;">
            ${this.renderSpatialGridSectionHtml('backpack', 'bunker')}
          </div>
        </div>

        <div class="panel-card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; flex-wrap:wrap; gap:8px;">
            <div>
              <strong style="font-size:15px; color:var(--pz-amber);">📦 地堡安全大仓库 (${this.save.stashItems.length} / ${stashCap} 格)</strong>
              <span style="font-size:12px; color:var(--pz-green); margin-left:8px; font-weight:700;">
                总估值 ₽${this.save.stashItems.reduce((sum, s) => sum + getStackValueRubles(s), 0).toLocaleString()}
              </span>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button class="pz-btn" id="btn-stash-organize" title="合并零散同类弹药药品并按类别稀有度排序">🧹 整理合并</button>
              <button class="pz-btn pz-btn-amber" id="btn-stash-sell-junk">💰 一键变卖杂物</button>
            </div>
          </div>

          <div class="stash-sort-bar">
            <span style="font-size:11px; color:var(--pz-muted); font-weight:700;">排列顺序：</span>
            <button class="filter-pill ${this.stashSort === 'grouped' ? 'active' : ''}" data-stash-sort="grouped">📑 分类分组</button>
            <button class="filter-pill ${this.stashSort === 'rarity_desc' ? 'active' : ''}" data-stash-sort="rarity_desc">🌟 稀有度↓</button>
            <button class="filter-pill ${this.stashSort === 'value_desc' ? 'active' : ''}" data-stash-sort="value_desc">💰 价值↓</button>
            <button class="filter-pill ${this.stashSort === 'weight_asc' ? 'active' : ''}" data-stash-sort="weight_asc">⚖️ 重量↑</button>
          </div>

          <div class="stash-filter-bar">
            <button class="filter-pill ${this.stashFilter === 'all' ? 'active' : ''}" data-stash-filter="all">
              全部 <span class="filter-count">${this.save.stashItems.length}</span>
            </button>
            ${STASH_GROUPS.map((grp) => {
              const cnt = this.save.stashItems.filter((s) => {
                const cat = ITEMS[s.itemId]?.category;
                return cat ? grp.match(cat) : false;
              }).length;
              return `
                <button class="filter-pill ${this.stashFilter === grp.key ? 'active' : ''}" data-stash-filter="${grp.key}">
                  ${grp.shortLabel} <span class="filter-count">${cnt}</span>
                </button>
              `;
            }).join('')}
          </div>

          ${
            this.stashFilter === 'attachment'
              ? (() => {
                  const modItems = this.save.stashItems.filter((s) => ITEMS[s.itemId]?.category === 'attachment');
                  const pills: Array<['all' | ModSlot, string]> = [
                    ['all', '全部配件'],
                    ['muzzle', '枪口'],
                    ['optic', '瞄具'],
                    ['grip', '握把/激光'],
                    ['mag', '弹匣']
                  ];
                  return `
                    <div class="stash-sort-bar" style="margin-top:-4px;">
                      <span style="font-size:10px; color:#b494ff; font-weight:800;">配件槽细分：</span>
                      ${pills
                        .map(([k, lbl]) => {
                          const cnt =
                            k === 'all'
                              ? modItems.length
                              : modItems.filter((s) => ITEMS[s.itemId]?.attachment?.slot === k).length;
                          return `<button class="filter-pill ${this.stashModSlotFilter === k ? 'active' : ''}" data-stash-mod-slot="${k}">${lbl} <span class="filter-count">${cnt}</span></button>`;
                        })
                        .join('')}
                    </div>
                  `;
                })()
              : ''
          }

          <div style="font-size:11px; color:var(--pz-muted); margin-bottom:10px;">
            提示：点击【武器/护甲/背囊/神器】自动穿戴上身；点击【弹药/急救包/手雷】自动带入随身背包！
          </div>

          ${this.renderCategorizedStashHtml()}
        </div>
      </div>
    `;
  }

  private renderAffixBadgesHtml(affixes: NonNullable<ItemStack['affixes']>): string {
    return affixes
      .map((ax) => {
        const st = getAffixStyle(ax.tier);
        return `<span class="affix-pill" style="color:${st.color}; background:${st.bg}; border-color:${st.border};" title="${ax.label}：${ax.statTag}">✦${ax.label} ${ax.statTag}</span>`;
      })
      .join('');
  }

  private sortStacks(list: ItemStack[], mode: 'value_desc' | 'rarity_desc' | 'weight_asc'): ItemStack[] {
    return [...list].sort((a, b) => {
      const da = ITEMS[a.itemId];
      const db = ITEMS[b.itemId];
      if (!da || !db) return 0;
      if (mode === 'rarity_desc') {
        const rDiff = RARITY_RANK[db.rarity] - RARITY_RANK[da.rarity];
        if (rDiff !== 0) return rDiff;
      } else if (mode === 'weight_asc') {
        const wDiff = getStackWeightKg(a) - getStackWeightKg(b);
        if (Math.abs(wDiff) > 0.001) return wDiff;
      }
      const vDiff = getStackValueRubles(b) - getStackValueRubles(a);
      if (vDiff !== 0) return vDiff;
      return da.cnName.localeCompare(db.cnName);
    });
  }

  private renderStashCard(s: ItemStack): string {
    const cat = ITEMS[s.itemId]?.category;
    const hint =
      cat === 'weapon' ||
      cat === 'armor' ||
      cat === 'helmet' ||
      cat === 'boots' ||
      cat === 'gloves' ||
      cat === 'backpack' ||
      cat === 'artifact'
        ? '穿戴装备'
        : cat === 'attachment'
          ? '去改枪台安装'
          : cat === 'material'
            ? '去图纸锻造'
            : '带入背包';
    const extraBtn =
      cat === 'weapon'
        ? `<button class="pz-btn" data-open-gunsmith="${s.uid}" style="margin-top:4px; width:100%; padding:2px 4px; font-size:10px; border-color:var(--pz-amber); color:#ffe6a3;">🔧 改枪台改装</button>`
        : '';
    return this.renderItemCardHtml(s, 'data-from-stash', hint, extraBtn);
  }

  // ===================== GUNSMITH WORKBENCH (ОРУЖЕЙНАЯ) =====================
  private collectAllOwnedWeapons(): Array<{ st: ItemStack; locationLabel: string }> {
    const res: Array<{ st: ItemStack; locationLabel: string }> = [];
    if (this.save.loadout.primary && ITEMS[this.save.loadout.primary.itemId]?.weapon) {
      res.push({ st: this.save.loadout.primary, locationLabel: '🟢 已装备 · 主武器' });
    }
    if (this.save.loadout.secondary && ITEMS[this.save.loadout.secondary.itemId]?.weapon) {
      res.push({ st: this.save.loadout.secondary, locationLabel: '🟢 已装备 · 副武器' });
    }
    if (this.save.loadout.tertiary && ITEMS[this.save.loadout.tertiary.itemId]?.weapon) {
      res.push({ st: this.save.loadout.tertiary, locationLabel: '🟢 已装备 · 备用武器' });
    }
    for (const st of this.save.stashItems) {
      if (ITEMS[st.itemId]?.weapon) {
        res.push({ st, locationLabel: '📦 地堡大仓库' });
      }
    }
    for (const st of this.save.backpackItems) {
      if (ITEMS[st.itemId]?.weapon) {
        res.push({ st, locationLabel: '🎒 随身背包' });
      }
    }
    return res;
  }

  private buildGunsmithTabHtml(): string {
    const unlockedSet = new Set(this.save.unlockedBlueprints ?? STARTER_BLUEPRINTS);
    const partsCnt = this.countOwnedItemEverywhere('gun_parts');
    const alloyCnt = this.countOwnedItemEverywhere('precision_alloy');
    const boltsCnt = this.countOwnedItemEverywhere('scrap_bolts');
    const fragCnt = this.countOwnedItemEverywhere('blueprint_frag');

    const topBarHtml = `
      <div class="gunsmith-subnav">
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <button class="filter-pill ${this.gunsmithSubTab === 'mod' ? 'active' : ''}" data-gs-tab="mod">
            ${pxIcon('wrench', 12)} 改装与分解
          </button>
          <button class="filter-pill ${this.gunsmithSubTab === 'upgrade' ? 'active' : ''}" data-gs-tab="upgrade">
            ${pxIcon('bolt', 12)} 强化升级
          </button>
          <button class="filter-pill ${this.gunsmithSubTab === 'craft' ? 'active' : ''}" data-gs-tab="craft">
            ${pxIcon('dna', 12)} 图纸锻造 <span class="filter-count">${unlockedSet.size}/${WEAPON_BLUEPRINTS.length}</span>
          </button>
        </div>
        <div class="mat-strip">
          <span class="mat-chip">${pxItemIcon(ITEMS.gun_parts, 13)} 部件 <strong>${partsCnt}</strong></span>
          <span class="mat-chip">${pxItemIcon(ITEMS.precision_alloy, 13)} 合金 <strong>${alloyCnt}</strong></span>
          <span class="mat-chip">${pxItemIcon(ITEMS.scrap_bolts, 13)} 螺母 <strong>${boltsCnt}</strong></span>
          <span class="mat-chip" style="border-color:#4d8cc4; color:#bfe0ff;">${pxItemIcon(ITEMS.blueprint_frag, 13)} 蓝图残页 <strong>${fragCnt}</strong></span>
        </div>
      </div>
    `;

    if (this.gunsmithSubTab === 'craft') {
      return `${topBarHtml}${this.buildBlueprintCraftHtml(unlockedSet, partsCnt, alloyCnt, boltsCnt, fragCnt)}`;
    }
    if (this.gunsmithSubTab === 'upgrade') {
      const ownedForUpg = this.collectAllOwnedWeapons();
      return `${topBarHtml}${this.buildWeaponAndAttachmentUpgradeHtml(ownedForUpg, partsCnt, alloyCnt, boltsCnt)}`;
    }

    const ownedGuns = this.collectAllOwnedWeapons();
    if (ownedGuns.length === 0) {
      return `
        ${topBarHtml}
        <div class="panel-card" style="max-width:680px; margin:20px auto; text-align:center; padding:28px;">
          <div style="font-size:18px; font-weight:900; color:var(--pz-amber); margin-bottom:8px;">🔧 地堡改枪工作台 (ОРУЖЕЙНАЯ)</div>
          <div style="font-size:13px; color:#b8c7bc; margin-bottom:16px;">你当前没有任何武器可供改装，去图纸锻造台手搓一把或去黑市酒保处采购吧！</div>
          <div style="display:flex; gap:8px; justify-content:center;">
            <button class="pz-btn pz-btn-green" data-gs-tab="craft">📐 前往图纸锻造</button>
            <button class="pz-btn pz-btn-amber" data-goto-shop-cat="weapon">🛒 前往黑市采购武器</button>
          </div>
        </div>
      `;
    }

    if (!this.selectedGunUid || !ownedGuns.some((g) => g.st.uid === this.selectedGunUid)) {
      this.selectedGunUid = ownedGuns[0].st.uid;
    }

    const activeEntry = ownedGuns.find((g) => g.st.uid === this.selectedGunUid) ?? ownedGuns[0];
    const gunStack = activeEntry.st;
    const gunDef = ITEMS[gunStack.itemId]!;
    const wRaw = gunDef.weapon!;
    const baseStats = computeWeaponStats(gunStack.itemId)!;
    const modStats = computeWeaponStats(gunStack)!;
    const gunRm = RARITY_META[gunDef.rarity];

    const fmtDelta = (diff: number, suffix = '', invertGood = false) => {
      if (Math.abs(diff) < 0.01) return '';
      const isGood = invertGood ? diff < 0 : diff > 0;
      const sign = diff > 0 ? '+' : '';
      const txt = Number.isInteger(diff) ? `${sign}${diff}${suffix}` : `${sign}${diff.toFixed(2)}${suffix}`;
      return `<span class="${isGood ? 'delta-pos' : 'delta-neg'}">(${txt})</span>`;
    };

    const statMetersHtml = [
      {
        label: `${pxIcon('gun', 12)} 单发${modStats.pellets > 1 ? `(${modStats.pellets}弹丸)` : ''} · 穿甲Lv.${modStats.armorPen}/6`,
        valHtml: `${modStats.burstDamage}${fmtDelta(modStats.burstDamage - baseStats.burstDamage)}${fmtDelta(modStats.armorPen - baseStats.armorPen, '穿甲')}`,
        pct: Math.min(100, (modStats.burstDamage / 145) * 100),
        color: '#e06358'
      },
      {
        label: `${pxIcon('bolt', 12)} 射速 (${modStats.automatic ? '全自动' : '半自动'})`,
        valHtml: `${modStats.rpm} RPM${fmtDelta(modStats.rpm - baseStats.rpm)}`,
        pct: Math.min(100, (modStats.rpm / 960) * 100),
        color: '#e6b44c'
      },
      {
        label: `${pxIcon('compass', 12)} 射程 (保底${Math.round(modStats.falloffMinRatio * 100)}%)`,
        valHtml: `${modStats.rangeMeters}m${fmtDelta(modStats.rangeMeters - baseStats.rangeMeters, 'm')}`,
        pct: Math.min(100, (modStats.rangeMeters / 45) * 100),
        color: '#639cd6'
      },
      {
        label: `${pxIcon('sniper', 12)} 精准度 (±${(modStats.spreadDeg * 0.5).toFixed(1)}°)`,
        valHtml: `${modStats.accuracyPct}%${fmtDelta(modStats.accuracyPct - baseStats.accuracyPct, '%')}`,
        pct: modStats.accuracyPct,
        color: '#69c983'
      },
      {
        label: `${pxIcon(modStats.silenced ? 'sound_off' : 'sound_on', 12)} 噪音 (${modStats.silenced ? '微声消音' : '未消音'})`,
        valHtml: `${modStats.noiseMeters}m${fmtDelta(modStats.noiseMeters - baseStats.noiseMeters, 'm', true)}`,
        pct: Math.min(100, (modStats.noiseMeters / 42) * 100),
        color: modStats.silenced ? '#67c4d1' : '#e68d4c'
      },
      {
        label: `${pxIcon('ammo', 12)} 弹匣 & 换弹`,
        valHtml: `${modStats.magSize}发${fmtDelta(modStats.magSize - baseStats.magSize)} ｜ ${modStats.reloadTime.toFixed(2)}s${fmtDelta(modStats.reloadTime - baseStats.reloadTime, 's', true)}`,
        pct: Math.min(100, (modStats.magSize / 75) * 100),
        color: '#a882e8'
      },
      {
        label: `${pxIcon('weight', 12)} 机动 & 总重`,
        valHtml: `${Math.round(modStats.moveSpeedMult * 100)}%${fmtDelta(Math.round((modStats.moveSpeedMult - baseStats.moveSpeedMult) * 100), '%')} ｜ ${getStackWeightKg(gunStack).toFixed(2)}kg`,
        pct: Math.min(100, Math.max(20, (modStats.moveSpeedMult - 0.5) * 165)),
        color: '#7cc994'
      }
    ]
      .map(
        (m) => `
        <div class="stat-meter-row">
          <div class="stat-meter-top">
            <span style="color:#c4d0d6; display:inline-flex; align-items:center; gap:4px; white-space:nowrap;">${m.label}</span>
            <span style="color:#f0f4f7; white-space:nowrap;">${m.valHtml}</span>
          </div>
          <div class="bar-track" style="height:7px;">
            <div class="bar-fill" style="width:${Math.round(m.pct)}%; background:${m.color};"></div>
          </div>
        </div>
      `
      )
      .join('');

    const slotMeta: Array<{ slot: ModSlot; icon: string; title: string; desc: string }> = [
      { slot: 'muzzle', icon: pxIcon('sound_off', 13), title: '枪口装置 (ДУЛЬНЫЙ СРЕЗ)', desc: '消音器大幅降低惊怪噪音，制退器/收束器提升精准与威力' },
      { slot: 'optic', icon: pxIcon('sniper', 13), title: '光学瞄具 (ПРИЦЕЛ)', desc: '红点/全息改善散布，高倍镜延伸视野，T-12W热成像高亮锁敌' },
      { slot: 'grip', icon: pxIcon('wrench', 13), title: '下挂握把 / 战术激光 (ЦЕВЬЁ)', desc: '战术握把降低散布提升机动，Perst-4投射局内实时绿激光束' },
      { slot: 'mag', icon: pxIcon('ammo', 13), title: '弹匣与供弹具 (МАГАЗИН)', desc: '并联快拔弹匣极速换弹，扩容弹匣/弹鼓提供持久火力压制' }
    ];

    const allOwnedAttachments: Array<{ st: ItemStack; srcLabel: string }> = [
      ...this.save.stashItems
        .filter((s) => ITEMS[s.itemId]?.category === 'attachment')
        .map((st) => ({ st, srcLabel: '仓库' })),
      ...this.save.backpackItems
        .filter((s) => ITEMS[s.itemId]?.category === 'attachment')
        .map((st) => ({ st, srcLabel: '背包' })),
      ...this.save.safeBoxItems
        .filter((s) => ITEMS[s.itemId]?.category === 'attachment')
        .map((st) => ({ st, srcLabel: '安全箱' }))
    ];

    const slotsHtml = slotMeta
      .map(({ slot, icon, title, desc }) => {
        const supported = wRaw.allowedSlots.includes(slot);
        if (!supported) {
          const specialMsg =
            slot === 'muzzle' && wRaw.silenced
              ? '🔇 出厂自带一体式消音枪管（天然享受微声消音弹道，无需额外枪口配件）'
              : '🔒 该武器枪身结构不支持改装此槽位';
          return `
            <div class="mod-slot-panel" style="opacity:0.72;">
              <div>
                <div style="font-size:13px; font-weight:800; color:#9eb0a2;">${icon} ${title}</div>
                <div style="font-size:11px; color:#748578; margin-top:4px;">${specialMsg}</div>
              </div>
            </div>
          `;
        }

        const installedId = gunStack.mods?.[slot];
        const installedDef = installedId ? ITEMS[installedId] : null;
        const instRm = installedDef ? RARITY_META[installedDef.rarity] : null;

        const compatOwned = allOwnedAttachments.filter(
          ({ st }) =>
            ITEMS[st.itemId]?.attachment?.slot === slot &&
            st.itemId !== installedId &&
            canAttachMod(gunStack.itemId, st.itemId).ok
        );
        const shopCompatMods = Object.values(ITEMS)
          .filter(
            (it) =>
              it.category === 'attachment' &&
              it.attachment?.slot === slot &&
              it.shopUnlockedLevel !== undefined &&
              it.id !== installedId &&
              canAttachMod(gunStack.itemId, it.id).ok
          )
          .sort((a, b) => (a.shopUnlockedLevel ?? 1) - (b.shopUnlockedLevel ?? 1) || a.price - b.price);

        return `
          <div class="mod-slot-panel" style="${instRm ? `border-color:${instRm.border};` : ''}">
            <div>
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <strong style="font-size:13px; color:var(--pz-amber);">${icon} ${title}</strong>
                <span style="font-size:10px; color:var(--pz-muted);">${installedDef ? '已安装' : '空槽位'}</span>
              </div>
              <div style="font-size:10px; color:#8fa193; margin-top:2px;">${desc}</div>
            </div>

            ${
              installedDef && instRm
                ? `
                <div style="background:${instRm.bg}; border:1px solid ${instRm.border}; border-radius:5px; padding:8px;">
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                    <strong style="font-size:12px; color:${instRm.color}; display:inline-flex; align-items:center; gap:5px;">${pxItemIcon(installedDef, 16)} ${installedDef.cnName}</strong>
                    <button class="pz-btn pz-btn-red" data-detach-mod="${slot}" style="padding:3px 8px; font-size:11px;">卸下</button>
                  </div>
                  <div style="font-size:11px; color:#cfd9d1; margin-top:4px;">${installedDef.description}</div>
                </div>
              `
                : `<div style="padding:8px; border:1px dashed #4a5e4f; border-radius:4px; font-size:11px; color:#7d8f81; text-align:center;">
                    未安装配件
                  </div>`
            }

            <div style="display:flex; flex-direction:column; gap:5px;">
              <div style="font-size:11px; font-weight:700; color:#b7c7bb;">
                可用兼容配件 (${compatOwned.length})：
              </div>
              ${
                compatOwned.length > 0
                  ? compatOwned
                      .map(({ st, srcLabel }) => {
                        const mDef = ITEMS[st.itemId]!;
                        const mRm = RARITY_META[mDef.rarity];
                        return `
                          <div class="mod-compat-option" style="border-color:${mRm.border};">
                            <div style="flex:1;">
                              <div style="font-weight:800; color:${mRm.color}; display:flex; align-items:center; gap:5px;">
                                ${pxItemIcon(mDef, 14)} ${mDef.cnName} ${st.count > 1 ? `×${st.count}` : ''}
                                <span style="color:var(--pz-muted); font-weight:600;">(${srcLabel})</span>
                              </div>
                              <div style="font-size:10px; color:#bdc9c0; margin-top:1px;">${mDef.description}</div>
                            </div>
                            <button class="pz-btn pz-btn-green" data-attach-mod="${st.uid}:${slot}" style="padding:4px 10px; font-size:11px; white-space:nowrap;">
                              🔧 安装
                            </button>
                          </div>
                        `;
                      })
                      .join('')
                  : `<div style="font-size:11px; color:#77887b; padding:3px 2px;">
                      仓库暂无其他兼容${slotMeta.find((x) => x.slot === slot)?.title.split(' ')[0]}
                    </div>`
              }
            </div>

            ${
              shopCompatMods.length > 0
                ? `<div style="display:flex; flex-direction:column; gap:5px; margin-top:6px; padding-top:6px; border-top:1px dashed rgba(130,155,140,0.28);">
                    <div style="font-size:10px; font-weight:800; color:var(--pz-amber);">
                      🛒 黑市直购并安装 (${shopCompatMods.length})：
                    </div>
                    ${shopCompatMods
                      .map((mDef) => {
                        const mRm = RARITY_META[mDef.rarity];
                        const locked = (mDef.shopUnlockedLevel ?? 1) > this.save.level;
                        const canBuy = !locked && this.save.rubles >= mDef.price;
                        return `
                          <div class="mod-compat-option" style="border-color:${locked ? '#3c464f' : mRm.border}; opacity:${locked ? '0.68' : '1'};">
                            <div style="flex:1; min-width:0;">
                              <div style="font-weight:800; color:${mRm.color}; display:flex; align-items:center; gap:4px; font-size:11px;">
                                ${pxItemIcon(mDef, 13)} <span>${mDef.cnName}</span>
                              </div>
                              <div style="font-size:10px; color:#aebec4; margin-top:1px;">${mDef.shortTag}</div>
                            </div>
                            <button class="pz-btn ${canBuy ? 'pz-btn-amber' : ''}" data-buy-attach-mod="${mDef.id}:${slot}" ${canBuy ? '' : 'disabled'} style="padding:3px 8px; font-size:10px; white-space:nowrap;">
                              ${locked ? `Lv.${mDef.shopUnlockedLevel}解锁` : `🛒 买装 ₽${mDef.price.toLocaleString()}`}
                            </button>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>`
                : ''
            }
          </div>
        `;
      })
      .join('');

    return `
      ${topBarHtml}
      <div class="gunsmith-layout">
        <div class="panel-card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <strong style="font-size:14px; color:var(--pz-green); display:inline-flex; align-items:center; gap:5px;">${pxIcon('gun', 14)} 持有枪械列表 (${ownedGuns.length})</strong>
            <button class="pz-btn" data-goto-shop-cat="weapon" style="padding:4px 8px; font-size:11px;">${pxIcon('shop', 12)} 购置新枪</button>
          </div>
          <div class="gun-select-list">
            ${ownedGuns
              .map(({ st, locationLabel }) => {
                const def = ITEMS[st.itemId]!;
                const rm = RARITY_META[def.rarity];
                const eff = computeWeaponStats(st)!;
                const clsMeta = WEAPON_CLASS_META[eff.weaponClass];
                const dNums = getItemDurabilityNums(st);
                const cMeta = getWeaponConditionMeta(dNums.pct);
                const isSel = st.uid === gunStack.uid;
                return `
                  <div class="gun-select-item ${isSel ? 'selected' : ''}" data-select-gun="${st.uid}">
                    <div style="display:flex; justify-content:space-between; align-items:center; font-size:10px; color:var(--pz-muted); font-family:var(--pz-mono);">
                      <span>${locationLabel}</span>
                      <span style="color:${cMeta.color}; font-weight:800;">耐久 ${dNums.cur}/${dNums.max} (${cMeta.label})</span>
                    </div>
                    <div style="font-size:13px; font-weight:800; color:${rm.color}; margin-top:4px; display:flex; align-items:center; gap:5px;">
                      ${pxIcon(clsMeta.icon, 14)}
                      <span class="wc-badge" style="color:${clsMeta.color};">${clsMeta.code}</span>
                      <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${def.cnName}</span>
                    </div>
                    <div style="font-size:10px; color:#b9c7bd; margin-top:3px; font-family:var(--pz-mono);">
                      伤${eff.burstDamage} · ${eff.rpm}RPM · ${eff.rangeMeters}m · 噪${eff.noiseMeters}m${eff.silenced ? '(消)' : ''}
                    </div>
                    <div style="margin-top:3px;">
                      <span class="wc-trait-pill">${clsMeta.traitTag}</span>
                    </div>
                    ${
                      eff.affixes.length > 0
                        ? `<div class="affix-strip" style="margin-top:3px;">${this.renderAffixBadgesHtml(eff.affixes)}</div>`
                        : ''
                    }
                    ${
                      eff.installedMods.length > 0
                        ? `<div class="mod-badge-strip">${eff.installedMods
                            .map((m) => `<span class="mod-chip">${m.shortTag}</span>`)
                            .join('')}</div>`
                        : ''
                    }
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>

        <div class="panel-card">
          <div class="gun-bench-header">
            <div style="flex:1; min-width:240px;">
              <div style="font-size:11px; color:var(--pz-muted); font-weight:700; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <span class="wc-badge" style="color:${WEAPON_CLASS_META[modStats.weaponClass].color};">${WEAPON_CLASS_META[modStats.weaponClass].code}</span>
                <span>${gunDef.ruName} · 【${modStats.classCn}】 · 口径 ${modStats.caliber} · ${activeEntry.locationLabel}</span>
              </div>
              <div style="font-size:20px; font-weight:900; color:${gunRm.color}; margin-top:3px; display:flex; align-items:center; gap:7px; flex-wrap:wrap;">
                ${pxIcon(WEAPON_CLASS_META[modStats.weaponClass].icon, 20)} ${gunDef.cnName}
                <span class="wc-trait-pill">${WEAPON_CLASS_META[modStats.weaponClass].traitTag}</span>
              </div>
              ${
                modStats.affixes.length > 0
                  ? `<div class="affix-strip" style="margin-top:5px;">${this.renderAffixBadgesHtml(modStats.affixes)}</div>`
                  : `<div style="font-size:10px; color:#77888f; margin-top:4px;">✦ 普通出厂枪管（禁区搜刮 / 首领掉落 / 图纸锻造可获得 1–3 条随机增强词条）</div>`
              }
              <div style="font-size:12px; color:#c6d3c9; margin-top:4px; line-height:1.45;">
                ${gunDef.description}
              </div>
              <div class="wc-trait-card" style="border-left-color:${WEAPON_CLASS_META[modStats.weaponClass].color};">
                ${pxIcon(WEAPON_CLASS_META[modStats.weaponClass].icon, 16)}
                <div>
                  <strong style="color:${WEAPON_CLASS_META[modStats.weaponClass].color};">战术机制 · ${WEAPON_CLASS_META[modStats.weaponClass].roleCn}：</strong>
                  <span>${WEAPON_CLASS_META[modStats.weaponClass].traitDetail}</span>
                </div>
              </div>
              ${(() => {
                const gNums = getItemDurabilityNums(gunStack);
                const gCond = gNums.pct;
                const gMeta = getWeaponConditionMeta(gCond);
                const rep = getWeaponRepairCost(gunStack);
                const hasBoltParts = this.countOwnedItemEverywhere('scrap_bolts') > 0;
                const finalCost = hasBoltParts ? Math.max(150, Math.round(rep.rubles * 0.7)) : rep.rubles;
                return `
                  <div style="margin-top:8px; padding:7px 9px; background:rgba(0,0,0,0.34); border-radius:5px; border:1px solid rgba(110,145,120,0.35);">
                    <div style="display:flex; justify-content:space-between; align-items:center; font-size:11px; gap:8px; flex-wrap:wrap;">
                      <span>${pxIcon('wrench', 12)} 枪械耐久：<strong style="color:${gMeta.color};">${gNums.cur}/${gNums.max} (${gMeta.label})</strong> ${gCond < 25 ? '<span style="color:#d95a63;">易卡壳</span>' : gCond < 45 ? '<span style="color:#e6b44c;">精度略降</span>' : ''}</span>
                      ${
                        rep.missing > 0
                          ? `<button class="pz-btn ${this.save.rubles >= finalCost ? 'pz-btn-amber' : ''}" data-repair-gun="${gunStack.uid}" ${this.save.rubles < finalCost ? 'disabled' : ''} style="padding:3px 9px; font-size:11px; display:inline-flex; align-items:center; gap:4px;">
                              ${pxIcon('wrench', 11)} 修复至满 (₽${finalCost.toLocaleString()}${hasBoltParts ? ' · 7折' : ''})
                            </button>`
                          : `<span style="color:#69c983; font-size:11px; font-weight:700;">✓ 机械状态完美</span>`
                      }
                    </div>
                    <div class="bar-track" style="height:6px; margin-top:5px;">
                      <div class="bar-fill" style="width:${gCond}%; background:${gMeta.color};"></div>
                    </div>
                  </div>
                `;
              })()}
              ${(() => {
                const salv = getWeaponSalvageYield(gunStack);
                const yieldParts = [
                  salv.gunParts > 0 ? `${salv.gunParts}部件` : '',
                  salv.precisionAlloy > 0 ? `${salv.precisionAlloy}合金` : '',
                  salv.scrapBolts > 0 ? `${salv.scrapBolts}螺母` : '',
                  salv.blueprintFrag > 0 ? `${salv.blueprintFrag}残页` : ''
                ]
                  .filter(Boolean)
                  .join('+');
                const hasInstalled = Boolean(gunStack.mods && Object.keys(gunStack.mods).length > 0);
                return `
                  <div style="display:flex; gap:7px; flex-wrap:wrap; margin-top:8px;">
                    ${
                      this.save.loadout.primary?.uid !== gunStack.uid &&
                      this.save.loadout.secondary?.uid !== gunStack.uid &&
                      this.save.loadout.tertiary?.uid !== gunStack.uid
                        ? `<button class="pz-btn pz-btn-green" data-equip-from-bench="${gunStack.uid}">${pxIcon('gun', 12)} 立即装备</button>`
                        : `<span class="stat-chip" style="font-size:11px; color:var(--pz-green); border-color:var(--pz-green);">✓ 已装备出击</span>`
                    }
                    <button class="pz-btn pz-btn-amber" id="btn-gun-autofit" title="自动从仓库/背包/安全箱挑选评分最高的兼容配件并安装，旧配件自动退回仓库">
                      ${pxIcon('bolt', 12)} 一键最优适配
                    </button>
                    ${
                      hasInstalled
                        ? `<button class="pz-btn" id="btn-gun-detach-all">↩ 一键卸下配件</button>`
                        : ''
                    }
                    <button class="pz-btn pz-btn-red" id="btn-gun-salvage" title="拆解该枪械获取锻造素材，已安装配件自动退回仓库">
                      🔨 分解 (${yieldParts})
                    </button>
                    <button class="pz-btn" data-goto-shop-cat="mod">${pxIcon('shop', 12)} 采购配件</button>
                  </div>
                `;
              })()}
            </div>

            <div class="gun-preview-box">
              <canvas id="gunsmith-preview-canvas" width="220" height="86"></canvas>
              <span style="font-size:10px; color:var(--pz-muted);">局内持枪像素外观实时预览</span>
            </div>
          </div>

          <div class="gun-stats-grid">
            ${statMetersHtml}
          </div>

          <div class="mod-slots-grid">
            ${slotsHtml}
          </div>
        </div>
      </div>
    `;
  }

  private renderGunsmithPreviewCanvas(): void {
    const cvs = this.root.querySelector('#gunsmith-preview-canvas') as HTMLCanvasElement | null;
    if (!cvs) return;
    const owned = this.collectAllOwnedWeapons();
    const entry = owned.find((g) => g.st.uid === this.selectedGunUid) ?? owned[0];
    if (!entry) return;
    const eff = computeWeaponStats(entry.st);
    if (!eff) return;

    const g = cvs.getContext('2d');
    if (!g) return;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, cvs.width, cvs.height);

    g.save();
    g.scale(2, 2);
    // Optional green tactical laser beam preview on the workbench!
    if (eff.hasLaser) {
      g.strokeStyle = 'rgba(72, 255, 128, 0.65)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(54, 24);
      g.lineTo(106, 24);
      g.stroke();
      g.fillStyle = '#7dffab';
      g.fillRect(104, 23, 3, 3);
    }

    const armorDef = this.save.loadout.armor ? ITEMS[this.save.loadout.armor.itemId]?.armor : undefined;
    drawPixelStalker(
      g,
      36,
      21,
      0,
      0,
      false,
      armorDef?.suitColor ?? '#555b49',
      armorDef?.accentColor ?? '#373d30',
      eff.spriteStyle,
      false,
      false,
      {
        silenced: eff.silenced,
        optic: eff.hasOpticVisual,
        laser: eff.hasLaser,
        drum: entry.st.mods?.mag === 'mod_mag_drum'
      }
    );
    g.restore();
  }

  private buildWeaponAndAttachmentUpgradeHtml(
    ownedGuns: Array<{ st: ItemStack; locationLabel: string }>,
    partsCnt: number,
    alloyCnt: number,
    boltsCnt: number
  ): string {
    if (ownedGuns.length > 0 && (!this.selectedGunUid || !ownedGuns.some((g) => g.st.uid === this.selectedGunUid))) {
      this.selectedGunUid = ownedGuns[0].st.uid;
    }
    const activeEntry = ownedGuns.find((g) => g.st.uid === this.selectedGunUid) ?? ownedGuns[0] ?? null;
    const gunStack = activeEntry?.st ?? null;
    const gunDef = gunStack ? ITEMS[gunStack.itemId] : null;
    const curEff = gunStack ? computeWeaponStats(gunStack) : null;

    const gunListHtml = ownedGuns
      .map(({ st, locationLabel }) => {
        const d = ITEMS[st.itemId];
        if (!d?.weapon) return '';
        const rm = RARITY_META[d.rarity];
        const totalLv = getWeaponTotalUpgradeLv(st);
        const sel = gunStack?.uid === st.uid;
        return `
          <button class="gun-select-item ${sel ? 'active' : ''}" data-select-gun="${st.uid}" style="border-color:${sel ? '#67c4d1' : rm.border};">
            <div style="display:flex; align-items:center; gap:6px; min-width:0;">
              ${pxItemIcon(d, 18)}
              <div style="text-align:left; min-width:0; flex:1;">
                <div style="font-size:12px; font-weight:900; color:${rm.color}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                  ${d.cnName}${totalLv > 0 ? ` <span style="color:#ffd97a;">+${totalLv}</span>` : ''}
                </div>
                <div style="font-size:10px; color:#8fa2ad;">${locationLabel}</div>
              </div>
            </div>
          </button>
        `;
      })
      .join('');

    const upgDiscMult = getHideoutUpgradeDiscountMult(this.save);
    const upgDiscPct = Math.round((1 - upgDiscMult) * 100);
    const gunStatRowsHtml =
      gunStack && gunDef && curEff
        ? WEAPON_UPGRADE_STAT_LIST.map((meta) => {
            const lv = getWeaponStatLv(gunStack, meta.key);
            const rawCost = getWeaponStatUpgradeCost(lv);
            const cost = rawCost
              ? { ...rawCost, rubles: Math.round(rawCost.rubles * upgDiscMult) }
              : null;
            const previewStack: ItemStack = {
              ...gunStack,
              gunUpgrades: { ...(gunStack.gunUpgrades ?? {}), [meta.key]: lv + 1 }
            };
            const nextEff = cost ? computeWeaponStats(previewStack) : null;
            const fmtVal = (eff: NonNullable<typeof curEff>) => {
              switch (meta.key) {
                case 'damage':
                  return eff.pellets > 1 ? `${eff.damage}×${eff.pellets}` : `${eff.damage}`;
                case 'fireRate':
                  return `${eff.rpm}RPM`;
                case 'range':
                  return `${eff.rangeMeters}m`;
                case 'accuracy':
                  return `${eff.accuracyPct}%`;
                case 'reload':
                  return `${eff.reloadTime.toFixed(2)}s`;
                case 'mag':
                  return `${eff.magSize}发`;
                case 'noise':
                  return `${eff.noiseMeters}m`;
                case 'mobility':
                  return `${Math.round(eff.moveSpeedMult * 100)}%`;
                case 'durability':
                  return `${getItemDurabilityNums(gunStack).cur}/${getItemDurabilityNums(gunStack).max}`;
              }
            };
            const canAfford = Boolean(
              cost &&
                this.save.rubles >= cost.rubles &&
                partsCnt >= cost.parts &&
                boltsCnt >= cost.bolts &&
                alloyCnt >= cost.alloy
            );
            return `
              <div style="background:#101518; border:1px solid #2b3840; border-radius:2px; padding:8px; display:flex; flex-direction:column; gap:5px;">
                <div style="display:flex; justify-content:space-between; align-items:center; font-size:12px;">
                  <strong style="color:${meta.color};">${meta.label}</strong>
                  <span style="font-family:var(--pz-mono); color:#ffd97a; font-weight:800;">Lv.${lv}/${MAX_GUN_STAT_LV}</span>
                </div>
                <div class="bar-track" style="height:6px;">
                  <div class="bar-fill" style="width:${(lv / MAX_GUN_STAT_LV) * 100}%; background:${meta.color};"></div>
                </div>
                <div style="font-size:11px; color:#c8d6df; font-family:var(--pz-mono);">
                  ${fmtVal(curEff)}${nextEff ? ` <span style="color:#69e38a;">→ ${fmtVal(nextEff)}</span>` : ' <span style="color:#69e38a;">(已满级)</span>'}
                  <span style="color:#7c8f9c; margin-left:4px;">${meta.effectPerLv}</span>
                </div>
                ${
                  cost
                    ? `<button class="pz-btn ${canAfford ? 'pz-btn-amber' : ''}" data-upg-gun-stat="${meta.key}" ${canAfford ? '' : 'disabled'} style="width:100%; justify-content:center; padding:4px 7px; font-size:10px;">
                        ▲ 强化至 Lv.${cost.nextLv} (₽${cost.rubles.toLocaleString()} · 部${cost.parts} · 螺${cost.bolts}${cost.alloy > 0 ? ` · 合${cost.alloy}` : ''})
                      </button>`
                    : `<div style="font-size:10px; color:#69e38a; text-align:center; font-weight:800;">✓ 已达最高强化 Lv.10</div>`
                }
              </div>
            `;
          }).join('')
        : `<div style="font-size:12px; color:#7c8f99; padding:12px;">请先拥有至少一柄武器进行属性强化。</div>`;

    const installedModCards =
      gunStack?.mods
        ? (['muzzle', 'optic', 'grip', 'mag'] as ModSlot[])
            .map((slot) => {
              const modId = gunStack.mods?.[slot];
              if (!modId) return '';
              const mDef = ITEMS[modId];
              if (!mDef?.attachment) return '';
              const lv = gunStack.modLevels?.[slot] ?? 0;
              const cost = getAttachUpgradeCost(lv);
              const curAtt = scaleAttachmentStatsByLv(mDef.attachment, lv);
              const nextAtt = cost ? scaleAttachmentStatsByLv(mDef.attachment, cost.nextLv) : null;
              const canUp = Boolean(
                cost &&
                  this.save.rubles >= cost.rubles &&
                  partsCnt >= cost.parts &&
                  alloyCnt >= cost.alloy
              );
              const rm = RARITY_META[mDef.rarity];
              return `
                <div style="background:${rm.bg}; border:1px solid ${rm.border}; border-radius:2px; padding:8px; display:flex; flex-direction:column; gap:5px;">
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                    <div style="display:flex; align-items:center; gap:5px; min-width:0;">
                      ${pxItemIcon(mDef, 17)}
                      <span style="font-size:12px; font-weight:800; color:${rm.color}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${mDef.cnName}</span>
                    </div>
                    <span style="font-size:10px; font-family:var(--pz-mono); color:#ffd97a; white-space:nowrap;">已装 · +${lv}/${MAX_ATTACH_LV}</span>
                  </div>
                  <div style="font-size:10px; color:#d2dfe8; font-family:var(--pz-mono);">当前：${formatAttachmentSummary(curAtt)}</div>
                  ${nextAtt ? `<div style="font-size:10px; color:#7ef0a6; font-family:var(--pz-mono);">强化：${formatAttachmentSummary(nextAtt)}</div>` : ''}
                  ${
                    cost
                      ? `<button class="pz-btn ${canUp ? 'pz-btn-green' : ''}" data-upg-mod-installed="${slot}" ${canUp ? '' : 'disabled'} style="width:100%; justify-content:center; padding:4px 7px; font-size:10px;">
                          ▲ 强化至 +${cost.nextLv} (₽${cost.rubles.toLocaleString()} · 部${cost.parts}${cost.alloy > 0 ? ` · 合${cost.alloy}` : ''})
                        </button>`
                      : `<div style="font-size:10px; color:#69e38a; text-align:center; font-weight:800;">✓ 配件已满级 +10</div>`
                  }
                </div>
              `;
            })
            .filter(Boolean)
            .join('')
        : '';

    const invModEntries: Array<{ st: ItemStack; loc: string }> = [];
    for (const [arr, loc] of [
      [this.save.stashItems, '仓库'],
      [this.save.backpackItems, '背包'],
      [this.save.safeBoxItems, '安全箱']
    ] as Array<[ItemStack[], string]>) {
      for (const st of arr) {
        if (ITEMS[st.itemId]?.attachment) invModEntries.push({ st, loc });
      }
    }
    const invModCards = invModEntries
      .map(({ st, loc }) => {
        const mDef = ITEMS[st.itemId]!;
        const lv = getAttachLv(st);
        const cost = getAttachUpgradeCost(lv);
        const curAtt = scaleAttachmentStatsByLv(mDef.attachment!, lv);
        const nextAtt = cost ? scaleAttachmentStatsByLv(mDef.attachment!, cost.nextLv) : null;
        const canUp = Boolean(
          cost &&
            this.save.rubles >= cost.rubles &&
            partsCnt >= cost.parts &&
            alloyCnt >= cost.alloy
        );
        const rm = RARITY_META[mDef.rarity];
        return `
          <div style="background:${rm.bg}; border:1px solid ${rm.border}; border-radius:2px; padding:8px; display:flex; flex-direction:column; gap:5px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
              <div style="display:flex; align-items:center; gap:5px; min-width:0;">
                ${pxItemIcon(mDef, 17)}
                <span style="font-size:12px; font-weight:800; color:${rm.color}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${mDef.cnName}${st.count > 1 ? ` ×${st.count}` : ''}</span>
              </div>
              <span style="font-size:10px; font-family:var(--pz-mono); color:#ffd97a; white-space:nowrap;">${loc} · +${lv}/${MAX_ATTACH_LV}</span>
            </div>
            <div style="font-size:10px; color:#d2dfe8; font-family:var(--pz-mono);">当前：${formatAttachmentSummary(curAtt)}</div>
            ${nextAtt ? `<div style="font-size:10px; color:#7ef0a6; font-family:var(--pz-mono);">强化：${formatAttachmentSummary(nextAtt)}</div>` : ''}
            ${
              cost
                ? `<button class="pz-btn ${canUp ? 'pz-btn-green' : ''}" data-upg-mod-inv="${st.uid}" ${canUp ? '' : 'disabled'} style="width:100%; justify-content:center; padding:4px 7px; font-size:10px;">
                    ▲ 强化至 +${cost.nextLv} (₽${cost.rubles.toLocaleString()} · 部${cost.parts}${cost.alloy > 0 ? ` · 合${cost.alloy}` : ''})${st.count > 1 ? ' [拆分1件]' : ''}
                  </button>`
                : `<div style="font-size:10px; color:#69e38a; text-align:center; font-weight:800;">✓ 配件已满级 +10</div>`
            }
          </div>
        `;
      })
      .join('');

    const gearDurEntries: Array<{ st: ItemStack; loc: string }> = [];
    if (this.save.loadout.armor) gearDurEntries.push({ st: this.save.loadout.armor, loc: '🟢 已穿戴·护甲' });
    if (this.save.loadout.helmet) gearDurEntries.push({ st: this.save.loadout.helmet, loc: '🟢 已佩戴·头盔' });
    if (this.save.loadout.boots) gearDurEntries.push({ st: this.save.loadout.boots, loc: '🟢 已穿戴·战靴' });
    if (this.save.loadout.gloves) gearDurEntries.push({ st: this.save.loadout.gloves, loc: '🟢 已佩戴·手套' });
    for (const [arr, loc] of [
      [this.save.stashItems, '仓库'],
      [this.save.backpackItems, '背包'],
      [this.save.safeBoxItems, '安全箱']
    ] as Array<[ItemStack[], string]>) {
      for (const st of arr) {
        const d = ITEMS[st.itemId];
        if (d?.armor || d?.helmet || d?.boots || d?.gloves) gearDurEntries.push({ st, loc });
      }
    }
    const gearDurCardsHtml = gearDurEntries
      .map(({ st, loc }) => {
        const d = ITEMS[st.itemId]!;
        const rm = RARITY_META[d.rarity];
        const lv = getGearDurLv(st);
        const nums = getItemDurabilityNums(st);
        const maxDur = nums.max;
        const curDur = nums.cur;
        const nextMax = getItemMaxDurability({ ...st, durLv: lv + 1 });
        const rawCost = getGearDurUpgradeCost(lv);
        const cost = rawCost ? { ...rawCost, rubles: Math.round(rawCost.rubles * upgDiscMult) } : null;
        const canUp = Boolean(
          cost &&
            this.save.rubles >= cost.rubles &&
            partsCnt >= cost.parts &&
            boltsCnt >= cost.bolts &&
            alloyCnt >= cost.alloy
        );
        const missing = Math.max(0, maxDur - curDur);
        const repairCost = missing > 0 ? Math.max(150, Math.round(d.price * 0.25 * (missing / Math.max(1, maxDur)))) : 0;
        const pct = nums.pct;
        const wearHint = d.boots ? '行进磨损' : d.gloves ? '换弹磨损' : '受击磨损';
        return `
          <div style="background:${rm.bg}; border:1px solid ${rm.border}; border-radius:2px; padding:8px; display:flex; flex-direction:column; gap:5px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
              <div style="display:flex; align-items:center; gap:5px; min-width:0;">
                ${pxItemIcon(d, 17)}
                <span style="font-size:12px; font-weight:800; color:${rm.color}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${d.cnName}</span>
              </div>
              <span style="font-size:10px; font-family:var(--pz-mono); color:#ffd97a; white-space:nowrap;">${loc} · 耐久+${lv}/${MAX_GEAR_DUR_LV}</span>
            </div>
            <div class="bar-track" style="height:6px;">
              <div class="bar-fill" style="width:${pct}%; background:${pct < 35 ? '#e06358' : '#69c983'};"></div>
            </div>
            <div style="font-size:10px; color:#d2dfe8; font-family:var(--pz-mono);">
              耐久 ${curDur}/${maxDur}${cost ? ` <span style="color:#7ef0a6;">→ 上限 ${nextMax}</span>` : ''} · ${wearHint}-${lv * 5}%
            </div>
            <div style="display:flex; gap:5px;">
              ${
                cost
                  ? `<button class="pz-btn ${canUp ? 'pz-btn-amber' : ''}" data-upg-gear-dur="${st.uid}" ${canUp ? '' : 'disabled'} style="flex:1; justify-content:center; padding:4px 6px; font-size:10px;">
                      🛡️ 强化Lv.${cost.nextLv} (₽${cost.rubles.toLocaleString()}·部${cost.parts}·螺${cost.bolts}${cost.alloy > 0 ? `·合${cost.alloy}` : ''})
                    </button>`
                  : `<div style="flex:1; font-size:10px; color:#69e38a; text-align:center; font-weight:800; align-self:center;">✓ 已满级 Lv.10</div>`
              }
              ${
                missing > 0
                  ? `<button class="pz-btn ${this.save.rubles >= repairCost ? 'pz-btn-green' : ''}" data-repair-gear="${st.uid}" ${this.save.rubles >= repairCost ? '' : 'disabled'} style="padding:4px 7px; font-size:10px; white-space:nowrap;">
                      🔧 修 (₽${repairCost.toLocaleString()})
                    </button>`
                  : ''
              }
            </div>
          </div>
        `;
      })
      .join('');

    return `
      <div class="gunsmith-layout">
        <div class="panel-card" style="display:flex; flex-direction:column; gap:8px;">
          <div style="font-size:13px; font-weight:900; color:#7de2ff;">⚡ 选择待强化武器</div>
          <div class="gun-select-list">${gunListHtml}</div>
        </div>
        <div style="display:flex; flex-direction:column; gap:12px; min-width:0;">
          <div class="panel-card">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:10px;">
              <div>
                <strong style="font-size:15px; color:#ffd97a;">🔧 枪械单项属性强化（每项最高 Lv.10）</strong>
                <div style="font-size:11px; color:var(--pz-muted); margin-top:2px;">
                  ${gunDef && gunStack ? `当前选中：<strong>${gunDef.cnName}</strong>（累计强化 +${getWeaponTotalUpgradeLv(gunStack)} / 90）` : '选择左侧武器'}${upgDiscPct > 0 ? ` · <span style="color:#69e38a;">军工工作台已减费 -${upgDiscPct}%</span>` : ''}
                </div>
              </div>
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:8px;">
              ${gunStatRowsHtml}
            </div>
          </div>

          <div class="panel-card">
            <div style="margin-bottom:10px;">
              <strong style="font-size:15px; color:#72e39a;">🧩 改装配件强化（每件最高 +10 · 每级正面属性 +8%）</strong>
              <div style="font-size:11px; color:var(--pz-muted); margin-top:2px;">
                支持直接强化【当前武器已装配件】以及【仓库/背包/安全箱】内配件；拆装、一键最优适配均完整保留强化等级！
              </div>
            </div>
            ${
              installedModCards || invModCards
                ? `<div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(230px, 1fr)); gap:8px;">${installedModCards}${invModCards}</div>`
                : `<div style="font-size:12px; color:#7c8f99; padding:8px;">暂无可强化的改装配件，前往黑市购买或禁区搜刮吧！</div>`
            }
          </div>

          <div class="panel-card">
            <div style="margin-bottom:10px;">
              <strong style="font-size:15px; color:#f0b86e;">🛡️ 防具与战术装备耐久强化（护甲/头盔/战靴/手套 · 最高 Lv.10）</strong>
              <div style="font-size:11px; color:var(--pz-muted); margin-top:2px;">
                全部装备改用<strong>真实数值耐久（cur/max，随稀有度提升）</strong>；战靴按移动距离磨损、手套按换弹磨损。每级强化上限 +12%、磨损 -5%！
              </div>
            </div>
            ${
              gearDurCardsHtml
                ? `<div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(260px, 1fr)); gap:8px;">${gearDurCardsHtml}</div>`
                : `<div style="font-size:12px; color:#7c8f99; padding:8px;">当前暂无护甲或头盔可强化。</div>`
            }
          </div>
        </div>
      </div>
    `;
  }

  private buildBlueprintCraftHtml(
    unlockedSet: Set<string>,
    partsCnt: number,
    alloyCnt: number,
    boltsCnt: number,
    fragCnt: number
  ): string {
    const ownedMap: Record<string, number> = {
      gun_parts: partsCnt,
      precision_alloy: alloyCnt,
      scrap_bolts: boltsCnt
    };
    const mythicLuckPct = Math.round(Math.max(0, (this.save.hideout.scannerLv - 1) * 4));
    const cardsHtml = WEAPON_BLUEPRINTS.map((bp) => {
      const def = ITEMS[bp.weaponId];
      if (!def?.weapon) return '';
      const rm = RARITY_META[def.rarity];
      const base = computeWeaponStats(bp.weaponId)!;
      const clsMeta = WEAPON_CLASS_META[base.weaponClass];
      const unlocked = unlockedSet.has(bp.weaponId);
      const canUnlock = !unlocked && fragCnt >= bp.unlockFrags;
      const matsOk = bp.materials.every((m) => (ownedMap[m.itemId] ?? 0) >= m.count);
      const canCraft = unlocked && matsOk && this.save.rubles >= bp.rubles;

      const matChips = bp.materials
        .map((m) => {
          const have = ownedMap[m.itemId] ?? 0;
          const ok = have >= m.count;
          const mDef = ITEMS[m.itemId]!;
          return `<span class="recipe-chip ${ok ? 'ok' : 'miss'}">${pxItemIcon(mDef, 12)} ${mDef.cnName.slice(0, 4)} ${have}/${m.count}</span>`;
        })
        .join('');

      return `
        <div class="bp-card" style="border-color:${unlocked ? rm.border : '#3c464f'}; background:${unlocked ? rm.bg : 'rgba(20,25,30,0.7)'};">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
            <div style="display:flex; align-items:center; gap:7px; min-width:0;">
              ${pxItemIcon(def, 20)}
              <div style="min-width:0;">
                <div style="font-size:13px; font-weight:900; color:${unlocked ? rm.color : '#8d9ba6'}; display:flex; align-items:center; gap:5px;">
                  <span class="wc-badge" style="color:${clsMeta.color};">${clsMeta.code}</span>
                  <span>${def.cnName}</span>
                </div>
                <div style="font-size:10px; color:#8fa0ab; font-family:var(--pz-mono); margin-top:2px;">
                  伤${base.burstDamage} · ${base.rpm}RPM · ${base.rangeMeters}m · 穿Lv.${base.armorPen}
                </div>
              </div>
            </div>
            <span class="bp-status ${unlocked ? 'unlocked' : 'locked'}">${unlocked ? '✓ 已解锁' : `🔒 ${bp.unlockFrags}残页`}</span>
          </div>

          <div style="font-size:11px; color:#b8c7d0; line-height:1.4;">${bp.note}</div>

          <div class="recipe-row">
            ${matChips}
            <span class="recipe-chip ${this.save.rubles >= bp.rubles ? 'ok' : 'miss'}">${pxIcon('rubles', 11)} ${bp.rubles.toLocaleString()}</span>
          </div>

          ${
            unlocked
              ? `<button class="pz-btn ${canCraft ? 'pz-btn-green' : ''}" data-craft-bp="${bp.weaponId}" ${canCraft ? '' : 'disabled'} style="width:100%; justify-content:center; padding:6px 10px;">
                  🔨 锻造【${def.cnName}】(必出1–3随机词条)
                </button>`
              : `<button class="pz-btn ${canUnlock ? 'pz-btn-amber' : ''}" data-unlock-bp="${bp.weaponId}" ${canUnlock ? '' : 'disabled'} style="width:100%; justify-content:center; padding:6px 10px;">
                  📜 消耗 ${bp.unlockFrags} 张蓝图残页解锁图纸
                </button>`
          }
        </div>
      `;
    }).join('');

    return `
      <div class="panel-card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
          <div>
            <strong style="font-size:15px; color:var(--pz-amber);">📐 图纸锻造工作台 (ЧЕРТЕЖИ)</strong>
            <div style="font-size:11px; color:var(--pz-muted); margin-top:2px;">
              手搓全新 100% 耐久枪械，必出 1–3 条随机增强词条！藏身处扫描仪 Lv.${this.save.hideout.scannerLv}（神话/三词条幸运 +${mythicLuckPct}%）
            </div>
          </div>
          <span style="font-size:11px; color:#9ec8e8;">分解冗余武器 / 搜刮军火箱与保险箱可获取材料与蓝图残页</span>
        </div>
        <div class="bp-grid">${cardsHtml}</div>
      </div>
    `;
  }

  private autoFitBestModsToSelectedGun(): void {
    const owned = this.collectAllOwnedWeapons();
    const gunEntry = owned.find((g) => g.st.uid === this.selectedGunUid);
    if (!gunEntry) return;
    const gunStack = gunEntry.st;
    const wRaw = ITEMS[gunStack.itemId]?.weapon;
    if (!wRaw) return;

    const installedNames: string[] = [];
    for (const slot of getModSlotsOrder()) {
      if (!wRaw.allowedSlots.includes(slot)) continue;

      const curModId = gunStack.mods?.[slot];
      const curModLv = gunStack.modLevels?.[slot] ?? 0;
      const curScore = curModId ? scoreAttachmentForGun(gunStack.itemId, curModId) + curModLv * 3 : -1;

      let bestList: ItemStack[] | null = null;
      let bestIdx = -1;
      let bestScore = curScore;

      for (const list of [this.save.stashItems, this.save.backpackItems, this.save.safeBoxItems]) {
        for (let i = 0; i < list.length; i++) {
          const st = list[i];
          const def = ITEMS[st.itemId];
          if (!def?.attachment || def.attachment.slot !== slot) continue;
          if (!canAttachMod(gunStack.itemId, st.itemId).ok) continue;
          const sc = scoreAttachmentForGun(gunStack.itemId, st.itemId) + getAttachLv(st) * 3;
          if (sc > bestScore) {
            bestScore = sc;
            bestList = list;
            bestIdx = i;
          }
        }
      }

      if (!bestList || bestIdx === -1) continue;

      const chosen = bestList[bestIdx];
      const chosenDef = ITEMS[chosen.itemId]!;
      const chosenLv = getAttachLv(chosen);
      // Return previous mod safely (preserving its attachLv!)
      if (curModId) {
        const bpD = getBackpackGridDims(this.save);
        const prev = createItemStack(curModId, 1);
        if (curModLv > 0) prev.attachLv = curModLv;
        if (!tryStoreInList(this.save.stashItems, getStashCapacity(this.save) + 12, prev)) {
          tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, prev);
        }
      }
      chosen.count -= 1;
      if (chosen.count <= 0) bestList.splice(bestIdx, 1);
      if (!gunStack.mods) gunStack.mods = {};
      gunStack.mods[slot] = chosenDef.id;
      if (!gunStack.modLevels) gunStack.modLevels = {};
      if (chosenLv > 0) gunStack.modLevels[slot] = chosenLv;
      else delete gunStack.modLevels[slot];
      installedNames.push(`${chosenDef.cnName}${chosenLv > 0 ? `+${chosenLv}` : ''}`);
    }

    if (installedNames.length === 0) {
      this.sound.playUiClick();
      this.showBunker('✓ 当前武器已装有仓库/背包中评分最高的兼容配件，无需更换！');
      return;
    }

    const eff = computeWeaponStats(gunStack)!;
    if ((gunStack.mag ?? 0) > eff.magSize) gunStack.mag = eff.magSize;
    persistSave(this.save);
    this.sound.playReload(eff.soundKind);
    this.showBunker(`⚡ 一键最优适配完成！已为【${ITEMS[gunStack.itemId]?.cnName}】换装：${installedNames.join('、')}！`);
  }

  private detachAllModsFromSelectedGun(): void {
    const owned = this.collectAllOwnedWeapons();
    const gunEntry = owned.find((g) => g.st.uid === this.selectedGunUid);
    if (!gunEntry || !gunEntry.st.mods) return;
    const gunStack = gunEntry.st;
    const slots = Object.keys(gunStack.mods!) as ModSlot[];
    if (slots.length === 0) return;

    const returnedNames: string[] = [];
    const bpD = getBackpackGridDims(this.save);
    for (const slot of slots) {
      const modId = gunStack.mods![slot];
      if (!modId) continue;
      const mLv = gunStack.modLevels?.[slot] ?? 0;
      const ret = createItemStack(modId, 1);
      if (mLv > 0) ret.attachLv = mLv;
      if (
        !tryStoreInList(this.save.stashItems, getStashCapacity(this.save) + 12, ret) &&
        !tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, ret)
      ) {
        this.sound.playError();
        this.showBunker('⚠️ 仓库与背包空间不足，请先腾出空位！');
        return;
      }
      delete gunStack.mods![slot];
      if (gunStack.modLevels) delete gunStack.modLevels[slot];
      returnedNames.push(`${ITEMS[modId]?.cnName ?? modId}${mLv > 0 ? `+${mLv}` : ''}`);
    }
    delete gunStack.mods;
    delete gunStack.modLevels;
    const eff = computeWeaponStats(gunStack)!;
    if ((gunStack.mag ?? 0) > eff.magSize) gunStack.mag = eff.magSize;
    persistSave(this.save);
    this.sound.playUiClick();
    this.showBunker(`↩ 已卸下 ${returnedNames.length} 件配件并存回仓库：${returnedNames.join('、')}。`);
  }

  private salvageSelectedGun(): void {
    const owned = this.collectAllOwnedWeapons();
    const gunEntry = owned.find((g) => g.st.uid === this.selectedGunUid);
    if (!gunEntry) return;
    const gunStack = gunEntry.st;
    const def = ITEMS[gunStack.itemId];
    if (!def?.weapon) return;

    const isEquipped =
      this.save.loadout.primary?.uid === gunStack.uid ||
      this.save.loadout.secondary?.uid === gunStack.uid ||
      this.save.loadout.tertiary?.uid === gunStack.uid;
    if (owned.length <= 1) {
      this.sound.playError();
      this.showBunker('⚠️ 这是你最后一柄武器，无法分解！');
      return;
    }

    const salv = getWeaponSalvageYield(gunStack);
    const yieldText = [
      salv.gunParts > 0 ? `部件×${salv.gunParts}` : '',
      salv.precisionAlloy > 0 ? `合金×${salv.precisionAlloy}` : '',
      salv.scrapBolts > 0 ? `螺母×${salv.scrapBolts}` : '',
      salv.blueprintFrag > 0 ? `蓝图残页×${salv.blueprintFrag}` : ''
    ]
      .filter(Boolean)
      .join('、');
    if (
      (isEquipped || RARITY_RANK[def.rarity] >= 4 || (gunStack.affixes?.length ?? 0) >= 2) &&
      !window.confirm(`确定分解【${def.cnName}】${isEquipped ? '（当前已装备！）' : ''}？\n可得：${yieldText}${salv.returnedModNames.length > 0 ? `\n已安装配件将自动退回仓库：${salv.returnedModNames.join('、')}` : ''}`)
    ) {
      return;
    }

    // Safely return any installed mods first (preserving attachLv!)
    const bpD = getBackpackGridDims(this.save);
    if (gunStack.mods) {
      for (const [slot, modId] of Object.entries(gunStack.mods)) {
        if (!modId) continue;
        const mLv = gunStack.modLevels?.[slot as ModSlot] ?? 0;
        const ret = createItemStack(modId, 1);
        if (mLv > 0) ret.attachLv = mLv;
        if (!tryStoreInList(this.save.stashItems, getStashCapacity(this.save) + 12, ret)) {
          tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, ret);
        }
      }
    }

    // Remove the weapon from its owner slot/list
    if (this.save.loadout.primary?.uid === gunStack.uid) {
      this.save.loadout.primary = null;
    } else if (this.save.loadout.secondary?.uid === gunStack.uid) {
      this.save.loadout.secondary = null;
    } else if (this.save.loadout.tertiary?.uid === gunStack.uid) {
      this.save.loadout.tertiary = null;
    } else {
      for (const list of [this.save.stashItems, this.save.backpackItems]) {
        const idx = list.findIndex((s) => s.uid === gunStack.uid);
        if (idx !== -1) {
          list.splice(idx, 1);
          break;
        }
      }
    }

    // Grant salvage materials to stash (stacking cleanly even if full)
    const addMat = (itemId: string, count: number) => {
      if (count <= 0) return;
      tryStoreInList(this.save.stashItems, getStashCapacity(this.save) + 16, createItemStack(itemId, count));
    };
    addMat('gun_parts', salv.gunParts);
    addMat('precision_alloy', salv.precisionAlloy);
    addMat('scrap_bolts', salv.scrapBolts);
    addMat('blueprint_frag', salv.blueprintFrag);

    this.selectedGunUid = null;
    persistSave(this.save);
    this.sound.playReload('shotgun');
    this.showBunker(
      `🔨 已分解【${def.cnName}】！获得：${yieldText}${salv.returnedModNames.length > 0 ? `（配件已退回仓库：${salv.returnedModNames.join('、')}）` : ''}`
    );
  }

  private unlockBlueprint(weaponId: string): void {
    const bp = WEAPON_BLUEPRINTS.find((b) => b.weaponId === weaponId);
    const def = ITEMS[weaponId];
    if (!bp || !def) return;
    if (!this.save.unlockedBlueprints) this.save.unlockedBlueprints = [...STARTER_BLUEPRINTS];
    if (this.save.unlockedBlueprints.includes(weaponId)) return;
    if (this.countOwnedItemEverywhere('blueprint_frag') < bp.unlockFrags) {
      this.sound.playError();
      this.showBunker(`⚠️ 蓝图残页不足（需要 ${bp.unlockFrags} 张）！`);
      return;
    }
    this.consumeOwnedItemEverywhere('blueprint_frag', bp.unlockFrags);
    this.save.unlockedBlueprints.push(weaponId);
    persistSave(this.save);
    this.sound.playLootReveal('epic');
    this.showBunker(`📜 已永久解锁武器图纸：【${def.cnName}】！现在可以随时锻造啦！`);
  }

  private craftWeaponFromBlueprint(weaponId: string): void {
    const bp = WEAPON_BLUEPRINTS.find((b) => b.weaponId === weaponId);
    const def = ITEMS[weaponId];
    if (!bp || !def?.weapon) return;
    const unlockedSet = new Set(this.save.unlockedBlueprints ?? STARTER_BLUEPRINTS);
    if (!unlockedSet.has(weaponId)) return;
    if (this.save.rubles < bp.rubles) {
      this.sound.playError();
      this.showBunker('⚠️ 卢布不足，无法锻造！');
      return;
    }
    for (const m of bp.materials) {
      if (this.countOwnedItemEverywhere(m.itemId) < m.count) {
        this.sound.playError();
        this.showBunker(`⚠️ 材料不足：缺少【${ITEMS[m.itemId]?.cnName ?? m.itemId}】！`);
        return;
      }
    }

    this.save.rubles -= bp.rubles;
    for (const m of bp.materials) {
      this.consumeOwnedItemEverywhere(m.itemId, m.count);
    }

    const crafted = createItemStack(weaponId, 1, true);
    crafted.durability = 100;
    const luck = Math.max(0, (this.save.hideout.scannerLv - 1) * 0.04);
    crafted.affixes = rollWeaponAffixes(weaponId, 'craft', luck);

    if (!tryStoreInList(this.save.stashItems, getStashCapacity(this.save) + 6, crafted)) {
      const bpD = getBackpackGridDims(this.save);
      tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, crafted);
    }

    this.selectedGunUid = crafted.uid;
    this.gunsmithSubTab = 'mod';
    persistSave(this.save);
    const affixSummary = crafted.affixes.map((a) => `✦${a.label}(${a.statTag})`).join(' ');
    this.sound.playQuestComplete();
    this.showBunker(`🔨 锻造成功！【${def.cnName}】100%耐久！随机词条：${affixSummary}`);
  }

  private buyAndAttachModToSelectedGun(modId: string, slot: ModSlot): void {
    const owned = this.collectAllOwnedWeapons();
    const gunEntry = owned.find((g) => g.st.uid === this.selectedGunUid);
    if (!gunEntry) return;
    const gunStack = gunEntry.st;
    const modDef = ITEMS[modId];
    if (!modDef?.attachment || modDef.attachment.slot !== slot) return;
    if ((modDef.shopUnlockedLevel ?? 1) > this.save.level) {
      this.sound.playError();
      this.showBunker(`⚠️ 需要潜行者 Lv.${modDef.shopUnlockedLevel} 才能直购【${modDef.cnName}】！`);
      return;
    }
    if (this.save.rubles < modDef.price) {
      this.sound.playError();
      this.showBunker(`⚠️ 卢布不足（需要 ₽${modDef.price.toLocaleString()}）！`);
      return;
    }
    const check = canAttachMod(gunStack.itemId, modDef.id);
    if (!check.ok) {
      this.sound.playError();
      this.showBunker(`⚠️ ${check.reason ?? '配件不兼容'}`);
      return;
    }

    this.save.rubles -= modDef.price;
    const prevModId = gunStack.mods?.[slot];
    const prevModLv = gunStack.modLevels?.[slot] ?? 0;
    if (prevModId) {
      const prevStack = createItemStack(prevModId, 1);
      if (prevModLv > 0) prevStack.attachLv = prevModLv;
      const bpD = getBackpackGridDims(this.save);
      if (!tryStoreInList(this.save.stashItems, getStashCapacity(this.save) + 12, prevStack)) {
        tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, prevStack);
      }
    }
    if (!gunStack.mods) gunStack.mods = {};
    gunStack.mods[slot] = modDef.id;
    if (gunStack.modLevels) delete gunStack.modLevels[slot];
    const newEff = computeWeaponStats(gunStack)!;
    if ((gunStack.mag ?? 0) > newEff.magSize) {
      const excess = (gunStack.mag ?? 0) - newEff.magSize;
      gunStack.mag = newEff.magSize;
      const ammoDef = Object.values(ITEMS).find((i) => i.category === 'ammo' && i.caliber === newEff.caliber);
      if (ammoDef && excess > 0) {
        tryStoreInList(this.save.stashItems, getStashCapacity(this.save) + 12, createItemStack(ammoDef.id, excess));
      }
    }
    persistSave(this.save);
    this.sound.playReload(newEff.soundKind);
    this.showBunker(
      `🛒 已直购并安装【${modDef.cnName}】(-₽${modDef.price.toLocaleString()})${prevModId ? `（原配件已退回仓库）` : ''}！`
    );
  }

  private attachModToSelectedGun(modStackUid: string, slot: ModSlot): void {
    const owned = this.collectAllOwnedWeapons();
    const gunEntry = owned.find((g) => g.st.uid === this.selectedGunUid);
    if (!gunEntry) return;
    const gunStack = gunEntry.st;

    let foundList: ItemStack[] | null = null;
    let foundIdx = -1;
    for (const list of [this.save.stashItems, this.save.backpackItems, this.save.safeBoxItems]) {
      const idx = list.findIndex((s) => s.uid === modStackUid);
      if (idx !== -1) {
        foundList = list;
        foundIdx = idx;
        break;
      }
    }
    if (!foundList || foundIdx === -1) return;

    const modStack = foundList[foundIdx];
    const modDef = ITEMS[modStack.itemId];
    if (!modDef?.attachment || modDef.attachment.slot !== slot) return;
    const check = canAttachMod(gunStack.itemId, modDef.id);
    if (!check.ok) {
      this.sound.playError();
      this.showBunker(`⚠️ ${check.reason ?? '配件不兼容'}`);
      return;
    }

    // Return previously installed mod in that slot to Stash/Backpack (preserving attachLv!)
    const prevModId = gunStack.mods?.[slot];
    const prevModLv = gunStack.modLevels?.[slot] ?? 0;
    if (prevModId) {
      const prevStack = createItemStack(prevModId, 1);
      if (prevModLv > 0) prevStack.attachLv = prevModLv;
      const bpD = getBackpackGridDims(this.save);
      if (!tryStoreInList(this.save.stashItems, getStashCapacity(this.save) + 10, prevStack)) {
        tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, prevStack);
      }
    }

    // Consume 1 attachment from source stack & install (preserving attachLv!)
    const incomingLv = getAttachLv(modStack);
    modStack.count -= 1;
    if (modStack.count <= 0) {
      foundList.splice(foundIdx, 1);
    }

    if (!gunStack.mods) gunStack.mods = {};
    gunStack.mods[slot] = modDef.id;
    if (!gunStack.modLevels) gunStack.modLevels = {};
    if (incomingLv > 0) gunStack.modLevels[slot] = incomingLv;
    else delete gunStack.modLevels[slot];

    // Clamp mag if capacity shrank (e.g. swapping drum -> fast mag) and refund excess rounds
    const newEff = computeWeaponStats(gunStack)!;
    if ((gunStack.mag ?? 0) > newEff.magSize) {
      const excess = (gunStack.mag ?? 0) - newEff.magSize;
      gunStack.mag = newEff.magSize;
      const ammoDef = Object.values(ITEMS).find((i) => i.category === 'ammo' && i.caliber === newEff.caliber);
      if (ammoDef && excess > 0) {
        tryStoreInList(this.save.stashItems, getStashCapacity(this.save) + 10, createItemStack(ammoDef.id, excess));
      }
    }

    persistSave(this.save);
    this.sound.playReload(newEff.soundKind);
    this.showBunker(`🔧 已为【${ITEMS[gunStack.itemId]?.cnName}】加装【${modDef.cnName}】！`);
  }

  private detachModFromSelectedGun(slot: ModSlot): void {
    const owned = this.collectAllOwnedWeapons();
    const gunEntry = owned.find((g) => g.st.uid === this.selectedGunUid);
    if (!gunEntry || !gunEntry.st.mods?.[slot]) return;

    const gunStack = gunEntry.st;
    const modId = gunStack.mods![slot]!;
    const modLv = gunStack.modLevels?.[slot] ?? 0;
    const modDef = ITEMS[modId];
    const returned = createItemStack(modId, 1);
    if (modLv > 0) returned.attachLv = modLv;

    const bpD = getBackpackGridDims(this.save);
    if (
      !tryStoreInList(this.save.stashItems, getStashCapacity(this.save), returned) &&
      !tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, returned)
    ) {
      this.sound.playError();
      this.showBunker('⚠️ 仓库与随身背包已满，请先腾出 1 个格子再拆卸配件！');
      return;
    }

    delete gunStack.mods![slot];
    if (gunStack.modLevels) {
      delete gunStack.modLevels[slot];
      if (Object.keys(gunStack.modLevels).length === 0) delete gunStack.modLevels;
    }
    if (Object.keys(gunStack.mods!).length === 0) {
      delete gunStack.mods;
    }

    const newEff = computeWeaponStats(gunStack)!;
    if ((gunStack.mag ?? 0) > newEff.magSize) {
      const excess = (gunStack.mag ?? 0) - newEff.magSize;
      gunStack.mag = newEff.magSize;
      const ammoDef = Object.values(ITEMS).find((i) => i.category === 'ammo' && i.caliber === newEff.caliber);
      if (ammoDef && excess > 0) {
        tryStoreInList(this.save.stashItems, getStashCapacity(this.save) + 10, createItemStack(ammoDef.id, excess));
      }
    }

    persistSave(this.save);
    this.sound.playUiClick();
    this.showBunker(`🔧 已从【${ITEMS[gunStack.itemId]?.cnName}】卸下【${modDef?.cnName ?? modId}】（已存回仓库）。`);
  }

  private renderCategorizedStashHtml(): string {
    if (this.save.stashItems.length === 0) {
      return `<div style="font-size:13px; color:#748578; padding:14px;">仓库暂无存货，前往禁区搜刮或找黑市酒保采购吧！</div>`;
    }

    // Specific category tab selected -> filter & sort cleanly
    if (this.stashFilter !== 'all') {
      const grp = STASH_GROUPS.find((g) => g.key === this.stashFilter)!;
      const filtered = this.save.stashItems.filter((s) => {
        const def = ITEMS[s.itemId];
        if (!def || !grp.match(def.category)) return false;
        if (this.stashFilter === 'attachment' && this.stashModSlotFilter !== 'all') {
          return def.attachment?.slot === this.stashModSlotFilter;
        }
        return true;
      });
      if (filtered.length === 0) {
        return `<div style="font-size:13px; color:#748578; padding:16px; text-align:center;">该分类【${grp.title}】下暂无物品。</div>`;
      }
      const sorted = this.sortStacks(
        filtered,
        this.stashSort === 'value_desc'
          ? 'value_desc'
          : this.stashSort === 'weight_asc'
            ? 'weight_asc'
            : 'rarity_desc'
      );
      const subVal = sorted.reduce((sum, x) => sum + getStackValueRubles(x), 0);
      return `
        <div class="stash-section-block">
          <div class="stash-section-header" style="border-left-color:${grp.accent};">
            <span>${grp.title} (${sorted.length} 组)</span>
            <span style="color:var(--pz-amber);">₽${subVal.toLocaleString()}</span>
          </div>
          <div class="item-grid">${sorted.map((s) => this.renderStashCard(s)).join('')}</div>
        </div>
      `;
    }

    // "All" tab with flat value/rarity sort
    if (this.stashSort !== 'grouped') {
      const sorted = this.sortStacks(this.save.stashItems, this.stashSort);
      return `<div class="item-grid">${sorted.map((s) => this.renderStashCard(s)).join('')}</div>`;
    }

    // Default "All" tab -> Categorized Section Blocks with clear dividers & subtotals!
    return STASH_GROUPS.map((grp) => {
      const items = this.save.stashItems.filter((s) => {
        const cat = ITEMS[s.itemId]?.category;
        return cat ? grp.match(cat) : false;
      });
      if (items.length === 0) return '';
      const sorted = this.sortStacks(items, 'rarity_desc');
      const subVal = sorted.reduce((sum, x) => sum + getStackValueRubles(x), 0);
      return `
        <div class="stash-section-block">
          <div class="stash-section-header" style="border-left-color:${grp.accent};">
            <span>${grp.title} <span style="color:var(--pz-muted); font-weight:600;">(${sorted.length})</span></span>
            <span style="color:var(--pz-amber); font-size:11px;">小计 ₽${subVal.toLocaleString()}</span>
          </div>
          <div class="item-grid">${sorted.map((s) => this.renderStashCard(s)).join('')}</div>
        </div>
      `;
    }).join('');
  }

  private renderCategorizedSellListHtml(
    sellableList: Array<{ st: ItemStack; src: 'stash' | 'bag' | 'safe' }>
  ): string {
    if (sellableList.length === 0) {
      return `<div style="font-size:13px; color:#748578; padding:14px;">暂无可出售物品，去禁区摸几件大红回来吧！</div>`;
    }

    const renderSellCard = (entry: { st: ItemStack; src: 'stash' | 'bag' | 'safe' }) =>
      this.renderItemCardHtml(
        entry.st,
        `data-sell-${entry.src}`,
        `出售 (${entry.src === 'safe' ? '安全箱' : entry.src === 'bag' ? '背包' : '仓库'})`,
        '',
        true
      );

    if (this.sellFilter !== 'all') {
      const grp = STASH_GROUPS.find((g) => g.key === this.sellFilter)!;
      const filtered = sellableList
        .filter(({ st }) => {
          const cat = ITEMS[st.itemId]?.category;
          return cat ? grp.match(cat) : false;
        })
        .sort((a, b) => getStackSellRubles(b.st) - getStackSellRubles(a.st));
      if (filtered.length === 0) {
        return `<div style="font-size:13px; color:#748578; padding:16px; text-align:center;">该分类【${grp.title}】下暂无可售物品。</div>`;
      }
      return `<div class="item-grid">${filtered.map(renderSellCard).join('')}</div>`;
    }

    return STASH_GROUPS.map((grp) => {
      const entries = sellableList
        .filter(({ st }) => {
          const cat = ITEMS[st.itemId]?.category;
          return cat ? grp.match(cat) : false;
        })
        .sort((a, b) => getStackSellRubles(b.st) - getStackSellRubles(a.st));
      if (entries.length === 0) return '';
      const subVal = entries.reduce((s, e) => s + getStackSellRubles(e.st), 0);
      return `
        <div class="stash-section-block">
          <div class="stash-section-header" style="border-left-color:${grp.accent};">
            <span>${grp.title} (${entries.length})</span>
            <span style="color:var(--pz-amber); font-size:11px;">可售 ₽${subVal.toLocaleString()}</span>
          </div>
          <div class="item-grid">${entries.map(renderSellCard).join('')}</div>
        </div>
      `;
    }).join('');
  }

  private organizeAndMergeStash(): void {
    const beforeCount = this.save.stashItems.length;
    const merged: ItemStack[] = [];
    const cap = getStashCapacity(this.save) + 20;
    for (const st of this.save.stashItems) {
      tryStoreInList(merged, cap, { ...st });
    }
    // Order neatly by STASH_GROUPS category order -> Rarity -> Value
    merged.sort((a, b) => {
      const da = ITEMS[a.itemId];
      const db = ITEMS[b.itemId];
      if (!da || !db) return 0;
      const ga = STASH_GROUPS.findIndex((g) => g.match(da.category));
      const gb = STASH_GROUPS.findIndex((g) => g.match(db.category));
      if (ga !== gb) return ga - gb;
      const rDiff = RARITY_RANK[db.rarity] - RARITY_RANK[da.rarity];
      if (rDiff !== 0) return rDiff;
      return getStackValueRubles(b) - getStackValueRubles(a);
    });
    this.save.stashItems = merged;
    persistSave(this.save);
    this.sound.playPickup(false);
    const freed = Math.max(0, beforeCount - merged.length);
    this.showBunker(
      freed > 0
        ? `🧹 仓库整理完毕！已自动合并同类物品，腾出 ${freed} 个仓库格子！`
        : '🧹 仓库已按类别、稀有度与价值整齐排列！'
    );
  }

  private buildTraderTabHtml(): string {
    const shopItems = Object.values(ITEMS).filter((it) => {
      if (it.shopUnlockedLevel === undefined) return false;
      if (this.shopFilter === 'weapon') return it.category === 'weapon';
      if (this.shopFilter === 'mod') {
        if (it.category !== 'attachment') return false;
        if (this.shopModSlotFilter !== 'all') return it.attachment?.slot === this.shopModSlotFilter;
        return true;
      }
      if (this.shopFilter === 'gear')
        return (
          it.category === 'armor' ||
          it.category === 'helmet' ||
          it.category === 'boots' ||
          it.category === 'gloves' ||
          it.category === 'backpack'
        );
      if (this.shopFilter === 'ammo') return it.category === 'ammo';
      if (this.shopFilter === 'med') return it.category === 'med' || it.category === 'throwable';
      return true;
    });

    const sellableList: Array<{ st: ItemStack; src: 'stash' | 'bag' | 'safe' }> = [
      ...this.save.stashItems.map((st) => ({ st, src: 'stash' as const })),
      ...this.save.backpackItems.map((st) => ({ st, src: 'bag' as const })),
      ...this.save.safeBoxItems.map((st) => ({ st, src: 'safe' as const }))
    ];

    return `
      <div class="inv-two-col">
        <div class="panel-card">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            <div>
              <strong style="font-size:16px; color:var(--pz-amber);">🧔 黑市酒保 · 西多罗维奇 (Сидорович)</strong>
              <div style="font-size:12px; color:var(--pz-muted); margin-top:2px;">“只要你有卢布，苏军制式武器、防化服和穿甲弹管够！”</div>
            </div>
          </div>

          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:12px;">
            ${(
              [
                ['all', '全部商品'],
                ['weapon', '🔫 枪械军火'],
                ['mod', '🔧 改装配件'],
                ['gear', '🦺 护甲/背囊'],
                ['ammo', '🟧 弹药箱'],
                ['med', '💊 医疗/手雷']
              ] as Array<[ShopFilter, string]>
            )
              .map(
                ([k, label]) =>
                  `<button class="pz-btn ${this.shopFilter === k ? 'pz-btn-amber' : ''}" data-shop-filter="${k}">${label}</button>`
              )
              .join('')}
          </div>

          ${
            this.shopFilter === 'mod'
              ? (() => {
                  const pills: Array<['all' | ModSlot, string]> = [
                    ['all', '全部配件'],
                    ['muzzle', '枪口'],
                    ['optic', '瞄具'],
                    ['grip', '握把/激光'],
                    ['mag', '弹匣']
                  ];
                  return `
                    <div class="stash-sort-bar" style="margin-top:-6px;">
                      <span style="font-size:10px; color:#b494ff; font-weight:800;">配件槽细分：</span>
                      ${pills
                        .map(
                          ([k, lbl]) =>
                            `<button class="filter-pill ${this.shopModSlotFilter === k ? 'active' : ''}" data-shop-mod-slot="${k}">${lbl}</button>`
                        )
                        .join('')}
                    </div>
                  `;
                })()
              : ''
          }

          <div class="item-grid" style="grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));">
            ${shopItems
              .map((it) => {
                const rm = RARITY_META[it.rarity];
                const buyQty =
                  it.category === 'ammo'
                    ? it.caliber === '12g' || it.caliber === '762x54'
                      ? 20
                      : 30
                    : 1;
                const totalCost = it.price * buyQty;
                const locked = (it.shopUnlockedLevel ?? 1) > this.save.level;
                const canAfford = this.save.rubles >= totalCost && !locked;
                const eff = it.weapon ? computeWeaponStats(it.id) : null;
                const shopSpecsHtml = eff
                  ? `
                    <div class="weapon-mini-specs" style="margin-top:5px;">
                      <div><strong>${eff.classCn}</strong> · ${eff.automatic ? '全自动' : '半自动'} · 弹匣 ${eff.magSize}发</div>
                      <div>💥威力 ${eff.pellets > 1 ? `${eff.damage}×${eff.pellets}` : eff.damage} ｜ ⚡${eff.rpm}发/分 ｜ 🛡️穿甲Lv.${eff.armorPen}</div>
                      <div>📏射程 ${eff.rangeMeters}m ｜ 👁️视野 ${Math.round(eff.visionRangePx / 18)}m·${eff.visionFovDeg}° ｜ 🔊${eff.silenced ? `<span style="color:#7df7ff;">🔇消音${eff.noiseMeters}m</span>` : `噪音${eff.noiseMeters}m`} ｜ 🎯精准${eff.accuracyPct}%</div>
                    </div>
                  `
                  : it.armor
                    ? `
                      <div class="weapon-mini-specs" style="margin-top:5px; border-left-color:#5cf2ff;">
                        <div>🛡️ 物理减伤 <strong>${Math.round(it.armor.damageReduction * 100)}%</strong> · 耐久 ${it.armor.maxDurability}</div>
                        <div>☢️抗辐 <strong>${Math.round(it.armor.radProtection * 100)}%</strong> ｜ 🩸抗血 <strong>${Math.round(it.armor.bleedProtection * 100)}%</strong> ｜ ☠️抗毒 <strong>${Math.round(it.armor.poisonProtection * 100)}%</strong></div>
                      </div>
                    `
                    : it.helmet
                      ? `
                        <div class="weapon-mini-specs" style="margin-top:5px; border-left-color:${it.helmet.irLiveRangePx ? '#ff6e42' : it.helmet.nightVision ? '#59ff8f' : '#8db2cc'};">
                          <div>🪖 减伤 <strong>+${Math.round(it.helmet.damageReduction * 100)}%</strong> · 防闪 <strong>-${Math.round(it.helmet.flashResist * 100)}%</strong> · 耐久 ${it.helmet.maxDurability}</div>
                          <div>${it.helmet.visionBonusPx > 0 ? `👁️视野+${it.helmet.visionBonusPx}px` : ''}${it.helmet.nightVision ? ` 🌙夜视` : ''}${it.helmet.irLiveRangePx ? ` 🔥红外活体${it.helmet.irLiveRangePx}px` : ''}</div>
                        </div>
                      `
                      : it.boots
                        ? `
                          <div class="weapon-mini-specs" style="margin-top:5px; border-left-color:#99d64f;">
                            <div>🥾 移速 <strong>+${Math.round(it.boots.speedBonus * 100)}%</strong> · 体力消耗 <strong>${Math.round(it.boots.staminaDrainMult * 100)}%</strong>${it.boots.bonusWeightKg > 0 ? ` · 负重+${it.boots.bonusWeightKg}kg` : ''}</div>
                            <div>地形减速-${Math.round(it.boots.terrainPenaltyResist * 100)}% · 毒刺伤-${Math.round(it.boots.hazardDmgResist * 100)}%${it.boots.noiseMult < 1 ? ` · 静音-${Math.round((1 - it.boots.noiseMult) * 100)}%` : ''}</div>
                          </div>
                        `
                        : it.gloves
                          ? `
                            <div class="weapon-mini-specs" style="margin-top:5px; border-left-color:#e6b44c;">
                              <div>🧤 换弹 <strong>+${Math.round(it.gloves.reloadSpeedBonus * 100)}%</strong> · 鉴定 <strong>+${Math.round(it.gloves.searchSpeedBonus * 100)}%</strong></div>
                              <div>打药+${Math.round(it.gloves.medSpeedBonus * 100)}% · 散布-${Math.round((1 - it.gloves.spreadMult) * 100)}%${it.gloves.wearMult ? ` · 磨损-${Math.round((1 - it.gloves.wearMult) * 100)}%` : ''}</div>
                            </div>
                          `
                          : it.attachment
                    ? `
                      <div class="weapon-mini-specs" style="margin-top:5px; border-left-color:#b494ff;">
                        <div>槽位：<strong>${it.attachment.slotCn}</strong></div>
                        <div>适配：${it.attachment.compatibleClasses.map((c) => CLASS_CN_MAP[c]).join(' · ')}</div>
                      </div>
                    `
                    : '';
                return `
                  <div class="slot-box" style="background:${rm.bg}; border-color:${rm.border}; min-height:124px;">
                    <div>
                      <div style="font-size:13px; font-weight:800; color:${rm.color}; display:flex; align-items:center; gap:5px;">
                        ${pxItemIcon(it, 16)} <span>${it.cnName} ${buyQty > 1 ? `×${buyQty}` : ''}</span>
                      </div>
                      ${shopSpecsHtml}
                      <div style="font-size:11px; color:#c8d1ca; margin-top:5px; line-height:1.35;">${it.description}</div>
                    </div>
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-top:8px;">
                      <strong style="color:var(--pz-amber); font-size:13px;">₽${totalCost.toLocaleString()}</strong>
                      <button class="pz-btn ${canAfford ? 'pz-btn-green' : ''}" data-buy-item="${it.id}:${buyQty}" ${!canAfford ? 'disabled' : ''}>
                        ${locked ? `需 Lv.${it.shopUnlockedLevel}` : '购买'}
                      </button>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>

        <div class="panel-card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; flex-wrap:wrap; gap:8px;">
            <strong style="font-size:15px; color:var(--pz-green);">💰 出售战利品换取卢布（点击立刻变现）</strong>
            <button class="pz-btn pz-btn-amber" id="btn-trader-sell-valuables">⚡ 一键出售所有变卖物</button>
          </div>

          <div class="stash-filter-bar">
            <button class="filter-pill ${this.sellFilter === 'all' ? 'active' : ''}" data-sell-filter="all">
              全部 <span class="filter-count">${sellableList.length}</span>
            </button>
            ${STASH_GROUPS.map((grp) => {
              const cnt = sellableList.filter(({ st }) => {
                const cat = ITEMS[st.itemId]?.category;
                return cat ? grp.match(cat) : false;
              }).length;
              return `
                <button class="filter-pill ${this.sellFilter === grp.key ? 'active' : ''}" data-sell-filter="${grp.key}">
                  ${grp.shortLabel} <span class="filter-count">${cnt}</span>
                </button>
              `;
            }).join('')}
          </div>

          <div style="font-size:11px; color:var(--pz-muted); margin-bottom:10px;">
            大红变卖物与异象神器按 <strong>100% 市场价</strong>全额收购；二手枪械、护甲、配件与消耗品按 <strong>48% 回收价</strong>折价收购。
          </div>
          ${this.renderCategorizedSellListHtml(sellableList)}
        </div>
      </div>
    `;
  }

  private buildHideoutTabHtml(): string {
    const h = this.save.hideout;
    const costTable = (lv: number, costs: number[]): number => costs[Math.max(0, Math.min(costs.length - 1, lv))];
    const partsOwned = this.countOwnedItemEverywhere('gun_parts');
    const boltsOwned = this.countOwnedItemEverywhere('scrap_bolts');
    const alloyForBase = this.countOwnedItemEverywhere('precision_alloy');
    const upgrades: Array<{
      key: keyof PlayerSave['hideout'];
      icon: string;
      name: string;
      shortTag: string;
      lv: number;
      maxLv: number;
      cost: number;
      parts?: number;
      bolts?: number;
      alloy?: number;
      benefit: string;
    }> = [
      {
        key: 'generatorLv',
        icon: '⚡',
        name: '地堡柴油发电机',
        shortTag: '动力核心',
        lv: h.generatorLv ?? 0,
        maxLv: 3,
        cost: costTable(h.generatorLv ?? 0, [12000, 38000, 95000]),
        parts: (h.generatorLv ?? 0) + 2,
        bolts: (h.generatorLv ?? 0) + 2,
        alloy: (h.generatorLv ?? 0) >= 1 ? h.generatorLv : 0,
        benefit: '每级体力恢复 +10%，并提升工作台/农场战后额外产出概率（Lv.2 起概率产出神器碎片）'
      },
      {
        key: 'workbenchLv',
        icon: '🔧',
        name: '军工机械工作台',
        shortTag: '军工产线',
        lv: h.workbenchLv ?? 0,
        maxLv: 3,
        cost: costTable(h.workbenchLv ?? 0, [15000, 45000, 110000]),
        parts: (h.workbenchLv ?? 0) + 2,
        bolts: (h.workbenchLv ?? 0) + 1,
        alloy: (h.workbenchLv ?? 0) >= 1 ? h.workbenchLv : 0,
        benefit: '枪械/配件强化卢布消耗 -8%/级；每局结束后自动产出精密部件、螺母、合金及穿甲弹'
      },
      {
        key: 'farmLv',
        icon: '🌱',
        name: '地下无土水培农场',
        shortTag: '医疗种植',
        lv: h.farmLv ?? 0,
        maxLv: 3,
        cost: costTable(h.farmLv ?? 0, [14000, 42000, 100000]),
        parts: (h.farmLv ?? 0) + 1,
        bolts: (h.farmLv ?? 0) + 2,
        alloy: (h.farmLv ?? 0) >= 2 ? 1 : 0,
        benefit: '永久提升最大生命 +10/级；每局结束后自动产出 AI-2/军用急救包、绷带与抗辐药'
      },
      {
        key: 'gymLv',
        icon: '🎯',
        name: '战术室内靶场与体能区',
        shortTag: '训练强化',
        lv: h.gymLv ?? 0,
        maxLv: 3,
        cost: costTable(h.gymLv ?? 0, [18000, 52000, 125000]),
        parts: (h.gymLv ?? 0) + 1,
        bolts: (h.gymLv ?? 0) + 2,
        alloy: (h.gymLv ?? 0) >= 1 ? h.gymLv : 0,
        benefit: '永久提升负重 +4kg/级、武器散布 -5%/级、换弹速度 +4%/级'
      },
      {
        key: 'safeBoxLv',
        icon: '🔒',
        name: '钛合金保险安全箱',
        shortTag: '防爆金库',
        lv: h.safeBoxLv,
        maxLv: 6,
        cost: costTable(h.safeBoxLv - 1, [35000, 90000, 200000, 420000, 780000]),
        benefit: '网格扩容：2×2 → 3×2 → 3×3 → 4×3 → 4×4 → 5×4（20格终极），阵亡 100% 保留'
      },
      {
        key: 'scannerLv',
        icon: '📡',
        name: '盖革与保险箱雷达站',
        shortTag: '情报中心',
        lv: h.scannerLv,
        maxLv: 4,
        cost: costTable(h.scannerLv - 1, [30000, 85000, 240000]),
        benefit: 'Lv.2 指引神器核 · Lv.3 指引保险箱 · Lv.4 雷达直接标注全图保险箱'
      },
      {
        key: 'medbayLv',
        icon: '🏥',
        name: '地堡战地医疗床',
        shortTag: '医疗中心',
        lv: h.medbayLv,
        maxLv: 5,
        cost: costTable(h.medbayLv - 1, [25000, 65000, 150000, 320000]),
        benefit: '基础最大生命：100 → 110 → 120 → 132 → 145 HP'
      },
      {
        key: 'stashLv',
        icon: '📦',
        name: '防爆军火仓库',
        shortTag: '仓储物流',
        lv: h.stashLv,
        maxLv: 5,
        cost: costTable(h.stashLv - 1, [22000, 55000, 130000, 280000]),
        benefit: '大仓库容量：36 → 50 → 66 → 84 → 108 格'
      }
    ];
    const pendingLoot = this.save.pendingBaseLoot ?? [];
    const pendingSummary = pendingLoot
      .map((it) => `${ITEMS[it.itemId]?.cnName ?? it.itemId}×${it.count}`)
      .slice(0, 6)
      .join('、');
    const baseProdBannerHtml =
      pendingLoot.length > 0
        ? `
          <div class="base-prod-banner">
            <div>
              <strong style="color:#ffd97a; font-size:13px;">🎁 基地战后产出待领取（${pendingLoot.length} 份）</strong>
              <div style="font-size:11px; color:#c8d6df; margin-top:2px;">${pendingSummary}${pendingLoot.length > 6 ? ' 等...' : ''}</div>
            </div>
            <button class="pz-btn pz-btn-amber" id="btn-claim-base-loot" style="padding:6px 14px; font-size:12px;">📥 一键领入大仓库</button>
          </div>
        `
        : '';
    const baseFloorplanHtml = `
      <div class="panel-card base-floorplan-card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
          <div>
            <strong style="font-size:15px; color:#69e38a;">🏗️ 地堡基地平面图 · 设施建设 (БАЗА)</strong>
            <div style="font-size:11px; color:var(--pz-muted); margin-top:2px;">
              点击房间切换焦点建造/升级 · 发电机/工作台/水培农场将在<strong>每局结束后自动生产物资</strong>！
            </div>
          </div>
          <div style="display:flex; gap:5px; flex-wrap:wrap;">
            <span class="mat-chip">${pxItemIcon(ITEMS.gun_parts, 12)} 部件 <strong>${partsOwned}</strong></span>
            <span class="mat-chip">${pxItemIcon(ITEMS.scrap_bolts, 12)} 螺母 <strong>${boltsOwned}</strong></span>
            <span class="mat-chip">${pxItemIcon(ITEMS.precision_alloy, 12)} 合金 <strong>${alloyForBase}</strong></span>
          </div>
        </div>
        <div class="base-floorplan-grid">
          ${upgrades
            .map((u) => {
              const built = u.lv > 0;
              const selected = this.selectedBaseFacility === u.key;
              return `
                <button class="base-room-tile ${built ? 'built' : 'unbuilt'} ${selected ? 'selected' : ''}" data-select-base="${u.key}">
                  <div style="display:flex; justify-content:space-between; align-items:center; width:100%;">
                    <span style="font-size:18px;">${u.icon}</span>
                    <span class="base-room-status ${built ? 'on' : 'off'}">${built ? `Lv.${u.lv}/${u.maxLv}` : '待建造'}</span>
                  </div>
                  <div style="font-size:12px; font-weight:800; color:#eef5f0;">${u.name.replace('地堡', '').replace('地下无土', '').replace('战术室内', '')}</div>
                  <div style="font-size:10px; color:#8ba1ad;">${u.shortTag}</div>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>
    `;

    const trophySet = new Set(this.save.discoveredTrophies ?? []);
    const totalTrophyVal = TROPHY_ITEM_IDS.reduce((sum, id) => {
      if (!trophySet.has(id)) return sum;
      return sum + (ITEMS[id]?.price ?? 0);
    }, 0);
    const trophyCardsHtml = TROPHY_ITEM_IDS.map((id) => {
      const def = ITEMS[id];
      if (!def) return '';
      const rm = RARITY_META[def.rarity];
      const unlocked = trophySet.has(id);
      const ownedNow = this.countOwnedItemEverywhere(id);
      return `
        <div class="trophy-slot ${unlocked ? 'unlocked' : 'locked'}" style="${unlocked ? `border-color:${rm.border}; background:${rm.bg};` : ''}">
          <div class="trophy-pedestal-icon">${pxItemIcon(def, 28)}</div>
          <div class="trophy-name" style="color:${unlocked ? rm.color : '#687680'};">${unlocked ? def.cnName : '??? 未解锁'}</div>
          <div class="trophy-meta">
            ${unlocked ? `估值 ₽${def.price.toLocaleString()}` : '高阶禁区搜刮解锁'}
            ${ownedNow > 0 ? `<span class="trophy-owned">库存×${ownedNow}</span>` : unlocked ? `<span class="trophy-ghost">已收录</span>` : ''}
          </div>
        </div>
      `;
    }).join('');

    const ownedArtifacts: Array<{ st: ItemStack; loc: string }> = [];
    if (this.save.loadout.artifact1 && ITEMS[this.save.loadout.artifact1.itemId]?.artifact) {
      ownedArtifacts.push({ st: this.save.loadout.artifact1, loc: '🟢 已佩戴 · 槽位#1' });
    }
    if (this.save.loadout.artifact2 && ITEMS[this.save.loadout.artifact2.itemId]?.artifact) {
      ownedArtifacts.push({ st: this.save.loadout.artifact2, loc: '🟢 已佩戴 · 槽位#2' });
    }
    for (const s of this.save.stashItems) {
      if (ITEMS[s.itemId]?.artifact) ownedArtifacts.push({ st: s, loc: '📦 地堡大仓库' });
    }
    for (const s of this.save.backpackItems) {
      if (ITEMS[s.itemId]?.artifact) ownedArtifacts.push({ st: s, loc: '🎒 随身背包' });
    }
    for (const s of this.save.safeBoxItems) {
      if (ITEMS[s.itemId]?.artifact) ownedArtifacts.push({ st: s, loc: '🔒 安全箱' });
    }
    const alloyOwned = this.countOwnedItemEverywhere('precision_alloy');
    const shardOwned = this.countOwnedItemEverywhere('artifact_shard');
    const partOwned = this.countOwnedItemEverywhere('artifact_part');
    const fmtArtStats = (a: NonNullable<ReturnType<typeof getEffectiveArtifactStats>>) =>
      [
        a.hpRegenPerSec > 0 ? `回血+${a.hpRegenPerSec}/s` : '',
        a.speedBonus > 0 ? `移速+${Math.round(a.speedBonus * 100)}%` : '',
        a.damageReductionBonus > 0 ? `减伤+${Math.round(a.damageReductionBonus * 100)}%` : '',
        a.bonusWeightKg > 0 ? `负重+${a.bonusWeightKg}kg` : '',
        a.radPerSec < 0 ? `消辐${a.radPerSec}/s` : a.radPerSec > 0 ? `辐射+${a.radPerSec}/s` : ''
      ]
        .filter(Boolean)
        .join(' · ');
    const tierLegendHtml = ARTIFACT_QUALITY_TIERS.map(
      (tm) => `<span style="font-size:10px; padding:1px 5px; border:1px solid ${tm.border}; color:${tm.color}; background:${tm.bg}; font-weight:700;">${tm.shortName}×${tm.statMult.toFixed(2)}</span>`
    ).join('');
    const canCraftPart = shardOwned >= 3 && this.save.rubles >= 1800;
    const canCraftBrokenArt = partOwned >= 2 && this.save.rubles >= 4500;
    const artifactUpgradeHtml = `
      <div class="panel-card" style="margin-bottom:12px; border-color:rgba(92,242,255,0.38);">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
          <div>
            <strong style="font-size:15px; color:var(--pz-cyan);">✨ 神器共鸣升级与九阶融合台 (АРТЕФАКТЫ)</strong>
            <div style="font-size:11px; color:var(--pz-muted); margin-top:2px;">
              可升级至 <strong>Lv.${MAX_ARTIFACT_LV}</strong>（每级正面增益 +16%，辐射副作用 -8%）；<strong>同阶融合</strong>：吞噬同阶神器100%升阶（保留两者最低Lv）；<strong>材料升阶</strong>：消耗同阶神器+合金+卢布（保留主神器Lv）！
            </div>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <span class="mat-chip" style="border-color:#5db7ff; color:#bfe0ff;">${pxItemIcon(ITEMS.artifact_shard, 13)} 碎片 <strong>${shardOwned}</strong></span>
            <span class="mat-chip" style="border-color:#c084fc; color:#e5ccff;">${pxItemIcon(ITEMS.artifact_part, 13)} 部件 <strong>${partOwned}</strong></span>
            <span class="mat-chip">${pxItemIcon(ITEMS.precision_alloy, 13)} 合金 <strong>${alloyOwned}</strong></span>
          </div>
        </div>
        <div style="display:flex; gap:4px; flex-wrap:wrap; margin-bottom:8px;">${tierLegendHtml}</div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:10px; padding:7px 9px; background:#0f1417; border:1px solid #263540;">
          <button class="pz-btn ${canCraftPart ? 'pz-btn-green' : ''}" id="btn-art-craft-part" ${canCraftPart ? '' : 'disabled'} style="font-size:11px; padding:5px 10px;">
            💎 凝炼部件：3碎片 + ₽1,800 → 1部件
          </button>
          <button class="pz-btn ${canCraftBrokenArt ? 'pz-btn-amber' : ''}" id="btn-art-craft-pod" ${canCraftBrokenArt ? '' : 'disabled'} style="font-size:11px; padding:5px 10px;">
            🔮 凝炼神器：2部件 + ₽4,500 → 随机「残破神器」
          </button>
        </div>
        ${
          ownedArtifacts.length === 0
            ? `<div style="font-size:12px; color:#7c8f99; padding:8px;">当前暂无持有神器，可前往禁区异象囊（Artifact Pod）搜刮或上方直接凝炼！</div>`
            : `<div class="bp-grid">
                ${ownedArtifacts
                  .map(({ st, loc }) => {
                    const def = ITEMS[st.itemId]!;
                    const tier = getArtifactTier(st);
                    const tierMeta = getArtifactTierMeta(tier);
                    const lv = getArtifactLevel(st);
                    const eff = getEffectiveArtifactStats(st)!;
                    const cost = getArtifactUpgradeCost(st);
                    const nextEff = cost ? getEffectiveArtifactStats({ ...st, artifactLv: cost.nextLv }) : null;
                    const canUp = Boolean(
                      cost &&
                        this.save.rubles >= cost.rubles &&
                        alloyOwned >= cost.alloy &&
                        shardOwned >= cost.shards
                    );
                    const sameTierPartner = ownedArtifacts.find(
                      (x) => x.st.uid !== st.uid && getArtifactTier(x.st) === tier
                    );
                    const sameFuseFee = getArtifactSameTierFuseFee(tier);
                    const canSameFuse = Boolean(sameTierPartner && sameFuseFee);
                    const canMatFuse = Boolean(
                      sameTierPartner &&
                        sameFuseFee &&
                        this.save.rubles >= sameFuseFee.rubles &&
                        alloyOwned >= sameFuseFee.alloy
                    );
                    const minMergeLv = sameTierPartner
                      ? Math.min(lv, getArtifactLevel(sameTierPartner.st))
                      : lv;
                    const salv = getArtifactSalvageYield(tier, lv);
                    const nextTierMeta = tier < 8 ? getArtifactTierMeta((tier + 1) as typeof tier) : null;
                    return `
                      <div class="bp-card" style="border-color:${tierMeta.border}; background:${tierMeta.bg};">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                          <div style="display:flex; align-items:center; gap:6px; min-width:0;">
                            ${pxItemIcon(def, 20)}
                            <div>
                              <div style="font-size:13px; font-weight:900; color:${tierMeta.color};">
                                【${tierMeta.name}】${def.cnName} <span style="color:#ffd97a;">Lv.${lv}/${MAX_ARTIFACT_LV}</span>
                              </div>
                              <div style="font-size:10px; color:#9eb0bd;">${loc} · 效能×${tierMeta.statMult.toFixed(2)}</div>
                            </div>
                          </div>
                          <button class="pz-btn" data-salvage-art="${st.uid}" title="分解可得：碎片×${salv.shards}、部件×${salv.parts}" style="padding:3px 7px; font-size:10px; color:#ffadb3;">♻️ 分解</button>
                        </div>
                        <div style="font-size:11px; color:#d8e6f0; font-family:var(--pz-mono);">当前：${fmtArtStats(eff)}</div>
                        ${nextEff ? `<div style="font-size:10px; color:#7ef0a6; font-family:var(--pz-mono);">升级：${fmtArtStats(nextEff)}</div>` : ''}
                        ${
                          cost
                            ? `<button class="pz-btn ${canUp ? 'pz-btn-amber' : ''}" data-upgrade-artifact="${st.uid}" ${canUp ? '' : 'disabled'} style="width:100%; justify-content:center; padding:5px 8px; font-size:11px;">
                                ✨ 升至 Lv.${cost.nextLv} (₽${cost.rubles.toLocaleString()}${cost.alloy > 0 ? ` · 合${cost.alloy}` : ''}${cost.shards > 0 ? ` · 碎${cost.shards}` : ''})
                              </button>`
                            : `<div style="font-size:10px; color:#69e38a; text-align:center; font-weight:800;">✓ 共鸣等级已满 Lv.${MAX_ARTIFACT_LV}</div>`
                        }
                        ${
                          nextTierMeta && sameFuseFee
                            ? `<div style="display:flex; flex-direction:column; gap:4px; margin-top:2px;">
                                <button class="pz-btn ${canSameFuse ? 'pz-btn-green' : ''}" data-fuse-same-art="${st.uid}" ${canSameFuse ? '' : 'disabled'} style="width:100%; justify-content:center; padding:4px 7px; font-size:10px;">
                                  🔥 同阶融合 →【${nextTierMeta.name}】${sameTierPartner ? `(吞噬同阶 · 保留最低Lv.${minMergeLv})` : '(缺另一件同阶神器)'}
                                </button>
                                <button class="pz-btn ${canMatFuse ? 'pz-btn-amber' : ''}" data-fuse-mat-art="${st.uid}" ${canMatFuse ? '' : 'disabled'} style="width:100%; justify-content:center; padding:4px 7px; font-size:10px;">
                                  ✨ 材料升阶 →【${nextTierMeta.name}】${sameTierPartner ? `(同阶+₽${sameFuseFee.rubles.toLocaleString()}${sameFuseFee.alloy > 0 ? `+合${sameFuseFee.alloy}` : ''} · 保留Lv.${lv})` : '(缺另一件同阶神器)'}
                                </button>
                              </div>`
                            : `<div style="font-size:11px; color:#ff7a96; text-align:center; font-weight:900;">👑 已达至高品阶【创世神器】</div>`
                        }
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
        }
      </div>
    `;

    return `
      ${baseProdBannerHtml}
      ${baseFloorplanHtml}

      <div class="inv-two-col">
        <div class="panel-card">
          <strong style="font-size:15px; color:var(--pz-amber); display:block; margin-bottom:10px;">🛠️ 地堡藏身处设施建造与升级 (УБЕЖИЩЕ)</strong>
          <div style="display:flex; flex-direction:column; gap:10px;">
            ${upgrades
              .map((u) => {
                const maxed = u.lv >= u.maxLv;
                const needParts = u.parts ?? 0;
                const needBolts = u.bolts ?? 0;
                const needAlloy = u.alloy ?? 0;
                const canBuy =
                  !maxed &&
                  this.save.rubles >= u.cost &&
                  partsOwned >= needParts &&
                  boltsOwned >= needBolts &&
                  alloyForBase >= needAlloy;
                const sel = this.selectedBaseFacility === u.key;
                const matText = [
                  `₽${u.cost.toLocaleString()}`,
                  needParts > 0 ? `部${needParts}` : '',
                  needBolts > 0 ? `螺${needBolts}` : '',
                  needAlloy > 0 ? `合${needAlloy}` : ''
                ]
                  .filter(Boolean)
                  .join('·');
                return `
                  <div class="slot-box" style="padding:11px; ${sel ? 'border-color:#ffd97a; box-shadow:0 0 10px rgba(255,217,122,0.12);' : ''}">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                      <strong style="font-size:13px;">${u.icon} ${u.name} <span style="color:${u.lv > 0 ? 'var(--pz-green)' : '#8fa3b0'};">${u.lv > 0 ? `Lv.${u.lv}/${u.maxLv}` : '未建造'}</span></strong>
                      <button class="pz-btn ${canBuy ? 'pz-btn-amber' : ''}" data-up-hideout="${u.key}:${u.cost}:${u.maxLv}:${needParts}:${needBolts}:${needAlloy}" ${!canBuy ? 'disabled' : ''} style="font-size:11px; padding:4px 9px;">
                        ${maxed ? '✓ 已满级' : `${u.lv === 0 ? '建造' : '升级'} (${matText})`}
                      </button>
                    </div>
                    <div style="font-size:11px; color:#b8c7bc; margin-top:5px;">${u.benefit}</div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>

        <div class="panel-card">
          <strong style="font-size:15px; color:var(--pz-green); display:block; margin-bottom:10px;">📜 禁区联络人悬赏合同 (ЗАДАНИЯ)</strong>
          <div style="display:flex; flex-direction:column; gap:10px;">
            ${QUESTS.map((q) => {
              const done = this.save.completedQuests.includes(q.id);
              const cur =
                q.kind === 'hand_in_item' && q.targetId
                  ? Math.min(q.targetCount, this.countOwnedItemEverywhere(q.targetId))
                  : Math.min(q.targetCount, this.save.questProgress[q.id] ?? 0);
              const ready = !done && cur >= q.targetCount;
              const rewardGun = q.rewardItemId ? ITEMS[q.rewardItemId]?.cnName : null;

              return `
                <div class="slot-box" style="padding:12px; border-color:${done ? '#35523c' : ready ? 'var(--pz-amber)' : 'var(--pz-border)'};">
                  <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                    <div>
                      <div style="font-size:11px; color:var(--pz-muted);">${q.giverCn} (${q.giverRu})</div>
                      <strong style="font-size:14px; color:${done ? '#7ea387' : '#fff'};">${done ? '✓ ' : ''}${q.title}</strong>
                    </div>
                    ${
                      done
                        ? `<span style="font-size:11px; color:var(--pz-green);">已完成</span>`
                        : `<button class="pz-btn ${ready ? 'pz-btn-green' : ''}" data-claim-quest="${q.id}" ${!ready ? 'disabled' : ''}>
                            ${ready ? '🎁 交付领奖' : `进度 ${cur}/${q.targetCount}`}
                          </button>`
                    }
                  </div>
                  <div style="font-size:12px; color:#c2cfc5; margin-top:5px;">${q.description}</div>
                  <div style="font-size:11px; color:var(--pz-amber); margin-top:6px;">
                    奖励：₽${q.rewardRubles.toLocaleString()} + ${q.rewardXp} XP ${rewardGun ? `+ 【${rewardGun}】` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>

      ${artifactUpgradeHtml}

      <div class="panel-card trophy-cabinet-card" style="margin-top:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
          <div>
            <strong style="font-size:15px; color:#ff7b82;">🏆 绝密大红收藏展示柜 (МУЗЕЙ ТРОФЕЕВ) · ${trophySet.size}/${TROPHY_ITEM_IDS.length}</strong>
            <div style="font-size:11px; color:var(--pz-muted); margin-top:2px;">
              曾经带回或持有过的大红/顶级藏品永久点亮 · 每解锁 1 件永久 <strong style="color:#69e38a;">+1kg 负重上限</strong>（+${trophySet.size}kg）
            </div>
          </div>
          <span class="stat-chip" style="color:var(--pz-amber); font-size:12px;">展柜总藏品估值 ₽${totalTrophyVal.toLocaleString()}</span>
        </div>
        <div class="trophy-grid">${trophyCardsHtml}</div>
      </div>
    `;
  }

  private countOwnedItemEverywhere(itemId: string): number {
    let n = 0;
    for (const list of [this.save.stashItems, this.save.backpackItems, this.save.safeBoxItems, this.save.pocketSlots]) {
      for (const s of list) {
        if (s.itemId === itemId) n += s.count;
      }
    }
    return n;
  }

  private consumeOwnedItemEverywhere(itemId: string, needed: number): boolean {
    if (this.countOwnedItemEverywhere(itemId) < needed) return false;
    let rem = needed;
    for (const list of [this.save.stashItems, this.save.backpackItems, this.save.safeBoxItems, this.save.pocketSlots]) {
      for (let i = list.length - 1; i >= 0; i--) {
        if (rem <= 0) break;
        if (list[i].itemId === itemId) {
          const take = Math.min(rem, list[i].count);
          list[i].count -= take;
          rem -= take;
          if (list[i].count <= 0) list.splice(i, 1);
        }
      }
    }
    return true;
  }

  private sellAllValuables(): void {
    // Protect items currently required by an uncompleted hand_in_item quest!
    const protectedIds = new Set<string>();
    for (const q of QUESTS) {
      if (!this.save.completedQuests.includes(q.id) && q.kind === 'hand_in_item' && q.targetId) {
        protectedIds.add(q.targetId);
      }
    }

    let earned = 0;
    let soldStacks = 0;
    for (const list of [this.save.backpackItems, this.save.stashItems, this.save.safeBoxItems]) {
      for (let i = list.length - 1; i >= 0; i--) {
        const st = list[i];
        const def = ITEMS[st.itemId];
        if (def?.category === 'valuable' && !protectedIds.has(st.itemId)) {
          earned += getStackValueRubles(st);
          soldStacks += 1;
          list.splice(i, 1);
        }
      }
    }

    if (soldStacks > 0) {
      this.save.rubles += earned;
      persistSave(this.save);
      this.sound.playPickup(false);
      this.showBunker(`💰 已一键出售 ${soldStacks} 组搜刮变卖物，入账 +₽${earned.toLocaleString()}！（任务所需物品已自动保留）`);
    } else {
      this.sound.playError();
      this.showBunker('当前没有可一键出售的杂物（任务物品已自动为你保留）。');
    }
  }

  private unloadBackpackToStash(): void {
    const stashCap = getStashCapacity(this.save);
    let movedBackpack = 0;
    let movedSafe = 0;
    let fullBlocked = 0;
    const activeCal1 = this.save.loadout.primary ? ITEMS[this.save.loadout.primary.itemId]?.weapon?.caliber : null;
    const activeCal2 = this.save.loadout.secondary ? ITEMS[this.save.loadout.secondary.itemId]?.weapon?.caliber : null;
    const activeCal3 = this.save.loadout.tertiary ? ITEMS[this.save.loadout.tertiary.itemId]?.weapon?.caliber : null;

    for (let i = this.save.backpackItems.length - 1; i >= 0; i--) {
      const it = this.save.backpackItems[i];
      const def = ITEMS[it.itemId];
      // Keep active weapon's reserve ammo in backpack for convenience, move all loot & excess!
      if (def?.category === 'ammo' && (def.caliber === activeCal1 || def.caliber === activeCal2 || def.caliber === activeCal3)) {
        continue;
      }
      if (tryStoreInList(this.save.stashItems, stashCap, it)) {
        this.save.backpackItems.splice(i, 1);
        movedBackpack += 1;
      } else {
        fullBlocked += 1;
      }
    }
    for (let i = this.save.safeBoxItems.length - 1; i >= 0; i--) {
      const it = this.save.safeBoxItems[i];
      if (tryStoreInList(this.save.stashItems, stashCap, it)) {
        this.save.safeBoxItems.splice(i, 1);
        movedSafe += 1;
      } else {
        fullBlocked += 1;
      }
    }
    const moved = movedBackpack + movedSafe;
    persistSave(this.save);
    if (moved > 0) {
      this.sound.playUiClick();
      const detail =
        movedSafe > 0 && movedBackpack > 0
          ? `背包 ${movedBackpack} 组 + 保险箱 ${movedSafe} 组`
          : movedSafe > 0
            ? `保险箱 ${movedSafe} 组`
            : `背包 ${movedBackpack} 组`;
      const warn = fullBlocked > 0 ? `（大仓库已满，剩余 ${fullBlocked} 组未移入）` : '';
      this.showBunker(`📥 已将 ${moved} 组战利品（${detail}）安全卸入地堡大仓库！${warn}`);
    } else if (fullBlocked > 0) {
      this.sound.playError();
      this.showBunker(`⚠️ 大仓库已满（${this.save.stashItems.length}/${stashCap}），仍有 ${fullBlocked} 组无法存入！`);
    } else {
      this.sound.playUiClick();
      this.showBunker('背包与保险箱内除当前枪械备弹外已无多余战利品。');
    }
  }

  private quickRestockForRaid(): void {
    let spent = 0;
    const bpD = getBackpackGridDims(this.save);

    // Ensure weapon mags are topped up (using modded extended/drum mag capacity!) & plenty of reserve ammo in backpack!
    for (const wSlot of [this.save.loadout.primary, this.save.loadout.secondary, this.save.loadout.tertiary]) {
      if (!wSlot) continue;
      const eff = computeWeaponStats(wSlot);
      if (!eff) continue;
      wSlot.mag = eff.magSize;

      const ammoDef = Object.values(ITEMS).find((i) => i.category === 'ammo' && i.caliber === eff.caliber);
      if (!ammoDef) continue;
      const baseReserve = eff.caliber === '12g' || eff.caliber === '762x54' ? 30 : 75;
      const targetReserve = Math.max(baseReserve, eff.magSize * 2);
      const currentRes = this.save.backpackItems
        .filter((i) => i.itemId === ammoDef.id)
        .reduce((s, i) => s + i.count, 0);

      let need = Math.max(0, targetReserve - currentRes);
      if (need > 0) {
        // Pull from Stash first!
        for (let i = this.save.stashItems.length - 1; i >= 0 && need > 0; i--) {
          if (this.save.stashItems[i].itemId === ammoDef.id) {
            const take = Math.min(need, this.save.stashItems[i].count);
            if (tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, createItemStack(ammoDef.id, take))) {
              this.save.stashItems[i].count -= take;
              if (this.save.stashItems[i].count <= 0) this.save.stashItems.splice(i, 1);
              need -= take;
            }
          }
        }
        // Buy remaining from Sidorovich automatically if affordable
        if (need > 0 && this.save.rubles >= need * ammoDef.price) {
          const buyStack = createItemStack(ammoDef.id, need);
          if (tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, buyStack)) {
            this.save.rubles -= need * ammoDef.price;
            spent += need * ammoDef.price;
          }
        }
      }
    }

    // Ensure at least 2 AI-2 Medkits & 2 Bandages in Tactical Pockets!
    for (const [medId, minCnt] of [
      ['ai2_medkit', 2],
      ['bandage', 2],
      ['antirad_vodka', 1]
    ] as Array<[string, number]>) {
      const cur = this.save.pocketSlots.filter((i) => i.itemId === medId).reduce((s, i) => s + i.count, 0);
      let need = Math.max(0, minCnt - cur);
      const def = ITEMS[medId];
      for (let i = this.save.stashItems.length - 1; i >= 0 && need > 0; i--) {
        if (this.save.stashItems[i].itemId === medId) {
          const take = Math.min(need, this.save.stashItems[i].count);
          if (tryStoreInList(this.save.pocketSlots, 4, createItemStack(medId, take))) {
            this.save.stashItems[i].count -= take;
            if (this.save.stashItems[i].count <= 0) this.save.stashItems.splice(i, 1);
            need -= take;
          }
        }
      }
      if (need > 0 && def && this.save.rubles >= need * def.price) {
        if (tryStoreInList(this.save.pocketSlots, 4, createItemStack(medId, need))) {
          this.save.rubles -= need * def.price;
          spent += need * def.price;
        }
      }
    }

    // Also repair equipped armor to full durability for free/small fee!
    if (this.save.loadout.armor) {
      const aDef = ITEMS[this.save.loadout.armor.itemId]?.armor;
      if (aDef) this.save.loadout.armor.durability = aDef.maxDurability;
    }

    persistSave(this.save);
    this.sound.playPickup(true);
    this.showBunker(
      spent > 0
        ? `⚡ 战备补给完毕！已装满弹匣、护甲维修完毕并补齐备弹与急救包（采购花费 ₽${spent.toLocaleString()}）`
        : '⚡ 已从大仓库自动补齐弹药、急救包并修复护甲耐久！'
    );
  }

  private bindBunkerEvents(): void {
    this.root.querySelector('#btn-touch-mode')?.addEventListener('click', () => {
      this.save.touchMode =
        this.save.touchMode === 'auto' ? 'on' : this.save.touchMode === 'on' ? 'off' : 'auto';
      persistSave(this.save);
      this.sound.playUiClick();
      this.renderBunker();
    });

    this.root.querySelector('#btn-mute')?.addEventListener('click', () => {
      this.sound.setMuted(!this.sound.isMuted());
      this.renderBunker();
    });

    this.root.querySelector('#btn-help-manual')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.openHelpManualModal();
    });

    this.root.querySelector('#btn-deploy-help')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.openHelpManualModal();
    });

    this.root.querySelector('#btn-claim-base-loot')?.addEventListener('click', () => {
      const pending = this.save.pendingBaseLoot ?? [];
      if (pending.length === 0) return;
      const cap = getStashCapacity(this.save) + 12;
      const bpD = getBackpackGridDims(this.save);
      let claimed = 0;
      const left: ItemStack[] = [];
      for (const st of pending) {
        if (
          tryStoreInList(this.save.stashItems, cap, st) ||
          tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, st)
        ) {
          claimed++;
        } else {
          left.push(st);
        }
      }
      this.save.pendingBaseLoot = left;
      persistSave(this.save);
      this.sound.playPickup(false);
      this.showBunker(
        left.length === 0
          ? `🎁 已领取全部 ${claimed} 份基地战后产出并存入仓库！`
          : `🎁 已领取 ${claimed} 份，剩余 ${left.length} 份因仓库空间不足暂留基地。`
      );
    });

    this.root.querySelectorAll('[data-select-base]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedBaseFacility = (btn as HTMLElement).dataset.selectBase as keyof PlayerSave['hideout'];
        this.sound.playUiClick();
        this.renderBunker();
      });
    });

    this.root.querySelector('#btn-ap-logs')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.openAutoPilotLogHistoryModal();
    });

    this.root.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.bunkerTab = (btn as HTMLElement).dataset.tab as BunkerTab;
        this.sound.playUiClick();
        this.renderBunker();
      });
    });

    this.root.querySelectorAll('[data-deploy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const zId = (btn as HTMLElement).dataset.deploy;
        const zone = RAID_ZONES.find((z) => z.id === zId);
        if (zone) this.launchRaid(zone);
      });
    });

    this.root.querySelectorAll('[data-ap-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = (btn as HTMLElement).dataset.apMode as AutoPilotMode;
        this.engine.setAutoPilotMode(mode);
        this.renderBunker();
      });
    });

    this.root.querySelector('#btn-quick-restock')?.addEventListener('click', () => this.quickRestockForRaid());
    this.root.querySelector('#btn-unload-loot')?.addEventListener('click', () => this.unloadBackpackToStash());
    this.root.querySelector('#btn-stash-unload-all')?.addEventListener('click', () => this.unloadBackpackToStash());
    this.root.querySelector('#btn-sell-valuables')?.addEventListener('click', () => this.sellAllValuables());
    this.root.querySelector('#btn-stash-sell-junk')?.addEventListener('click', () => this.sellAllValuables());
    this.root.querySelector('#btn-trader-sell-valuables')?.addEventListener('click', () => this.sellAllValuables());
    this.root.querySelector('#btn-stash-organize')?.addEventListener('click', () => this.organizeAndMergeStash());
    this.root.querySelectorAll('[data-stash-sort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = (btn as HTMLElement).dataset.stashSort as StashSortMode;
        if (mode) {
          this.stashSort = mode;
          this.sound.playUiClick();
          this.renderBunker();
        }
      });
    });

    this.root.querySelectorAll('[data-stash-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.stashFilter = (btn as HTMLElement).dataset.stashFilter as StashFilter;
        this.sound.playUiClick();
        this.renderBunker();
      });
    });

    this.root.querySelectorAll('[data-sell-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sellFilter = (btn as HTMLElement).dataset.sellFilter as StashFilter;
        this.sound.playUiClick();
        this.renderBunker();
      });
    });

    this.root.querySelector('#btn-reset-save')?.addEventListener('click', () => {
      if (window.confirm('确定重置所有仓库物资与等级，重新开始禁区开荒吗？')) {
        const fresh = resetPlayerSave();
        Object.assign(this.save, fresh);
        this.showBunker('已重置潜行者档案，祝你在禁区好运！');
      }
    });

    // Open Gunsmith directly for a specific weapon UID
    this.root.querySelectorAll('[data-open-gunsmith]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const uid = (btn as HTMLElement).dataset.openGunsmith;
        if (uid) this.selectedGunUid = uid;
        this.bunkerTab = 'gunsmith';
        this.sound.playUiClick();
        this.renderBunker();
      });
    });

    // Gunsmith Workbench interactions
    this.root.querySelectorAll('[data-gs-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn as HTMLElement).dataset.gsTab as 'mod' | 'upgrade' | 'craft';
        if (tab) {
          this.gunsmithSubTab = tab;
          this.sound.playUiClick();
          this.renderBunker();
        }
      });
    });

    this.root.querySelector('#btn-gun-autofit')?.addEventListener('click', () => this.autoFitBestModsToSelectedGun());
    this.root.querySelector('#btn-gun-detach-all')?.addEventListener('click', () => this.detachAllModsFromSelectedGun());
    this.root.querySelector('#btn-gun-salvage')?.addEventListener('click', () => this.salvageSelectedGun());

    const findOwnedGear = (uid: string): ItemStack | null => {
      if (this.save.loadout.armor?.uid === uid) return this.save.loadout.armor;
      if (this.save.loadout.helmet?.uid === uid) return this.save.loadout.helmet;
      if (this.save.loadout.boots?.uid === uid) return this.save.loadout.boots;
      if (this.save.loadout.gloves?.uid === uid) return this.save.loadout.gloves;
      for (const list of [this.save.stashItems, this.save.backpackItems, this.save.safeBoxItems]) {
        const found = list.find((x) => x.uid === uid);
        if (found) return found;
      }
      return null;
    };

    this.root.querySelectorAll('[data-upg-gear-dur]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = (btn as HTMLElement).dataset.upgGearDur;
        if (!uid) return;
        const st = findOwnedGear(uid);
        if (!st) return;
        const d = ITEMS[st.itemId];
        if (!d?.armor && !d?.helmet && !d?.boots && !d?.gloves) return;
        const curLv = getGearDurLv(st);
        const rawCost = getGearDurUpgradeCost(curLv);
        const cost = rawCost
          ? { ...rawCost, rubles: Math.round(rawCost.rubles * getHideoutUpgradeDiscountMult(this.save)) }
          : null;
        if (!cost) return;
        if (
          this.save.rubles < cost.rubles ||
          this.countOwnedItemEverywhere('gun_parts') < cost.parts ||
          this.countOwnedItemEverywhere('scrap_bolts') < cost.bolts ||
          this.countOwnedItemEverywhere('precision_alloy') < cost.alloy
        ) {
          this.sound.playError();
          this.showBunker('⚠️ 卢布或耐久强化材料不足！');
          return;
        }
        const prevMax = getEffectiveGearMaxDurability(st);
        this.save.rubles -= cost.rubles;
        if (cost.parts > 0) this.consumeOwnedItemEverywhere('gun_parts', cost.parts);
        if (cost.bolts > 0) this.consumeOwnedItemEverywhere('scrap_bolts', cost.bolts);
        if (cost.alloy > 0) this.consumeOwnedItemEverywhere('precision_alloy', cost.alloy);
        st.durLv = cost.nextLv;
        const newMax = getEffectiveGearMaxDurability(st);
        st.durability = Math.min(newMax, (st.durability ?? prevMax) + Math.max(0, newMax - prevMax));
        persistSave(this.save);
        this.sound.playQuestComplete();
        this.showBunker(`🛡️ 耐久强化成功！【${d.cnName}】已升至 Lv.${cost.nextLv}/10（耐久上限 ${newMax}）！`);
      });
    });

    this.root.querySelectorAll('[data-repair-gear]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = (btn as HTMLElement).dataset.repairGear;
        if (!uid) return;
        const st = findOwnedGear(uid);
        if (!st) return;
        const d = ITEMS[st.itemId];
        if (!d?.armor && !d?.helmet && !d?.boots && !d?.gloves) return;
        const maxDur = getEffectiveGearMaxDurability(st);
        const curDur = Math.round(st.durability ?? maxDur);
        const missing = Math.max(0, maxDur - curDur);
        if (missing <= 0) return;
        const repairCost = Math.max(150, Math.round(d.price * 0.25 * (missing / Math.max(1, maxDur))));
        if (this.save.rubles < repairCost) {
          this.sound.playError();
          this.showBunker('⚠️ 卢布不足，无法修复装备！');
          return;
        }
        this.save.rubles -= repairCost;
        st.durability = maxDur;
        persistSave(this.save);
        this.sound.playReload('rifle');
        this.showBunker(`🔧 已满修【${d.cnName}】(${maxDur}/${maxDur})，花费 ₽${repairCost.toLocaleString()}！`);
      });
    });

    this.root.querySelectorAll('[data-upg-gun-stat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = (btn as HTMLElement).dataset.upgGunStat as keyof NonNullable<ItemStack['gunUpgrades']>;
        const owned = this.collectAllOwnedWeapons();
        const entry = owned.find((g) => g.st.uid === this.selectedGunUid);
        if (!entry || !key) return;
        const st = entry.st;
        const curLv = getWeaponStatLv(st, key);
        const rawCost = getWeaponStatUpgradeCost(curLv);
        const cost = rawCost
          ? { ...rawCost, rubles: Math.round(rawCost.rubles * getHideoutUpgradeDiscountMult(this.save)) }
          : null;
        if (!cost) return;
        if (
          this.save.rubles < cost.rubles ||
          this.countOwnedItemEverywhere('gun_parts') < cost.parts ||
          this.countOwnedItemEverywhere('scrap_bolts') < cost.bolts ||
          this.countOwnedItemEverywhere('precision_alloy') < cost.alloy
        ) {
          this.sound.playError();
          this.showBunker('⚠️ 卢布或强化材料不足！');
          return;
        }
        this.save.rubles -= cost.rubles;
        if (cost.parts > 0) this.consumeOwnedItemEverywhere('gun_parts', cost.parts);
        if (cost.bolts > 0) this.consumeOwnedItemEverywhere('scrap_bolts', cost.bolts);
        if (cost.alloy > 0) this.consumeOwnedItemEverywhere('precision_alloy', cost.alloy);
        if (!st.gunUpgrades) st.gunUpgrades = {};
        const prevMaxDur = key === 'durability' ? getItemMaxDurability(st) : 0;
        st.gunUpgrades[key] = cost.nextLv;
        if (key === 'durability') {
          const newMaxDur = getItemMaxDurability(st);
          st.durability = Math.min(newMaxDur, (st.durability ?? prevMaxDur) + Math.max(0, newMaxDur - prevMaxDur));
        }
        const eff = computeWeaponStats(st)!;
        if (key === 'mag' && (st.mag ?? 0) > eff.magSize) st.mag = eff.magSize;
        persistSave(this.save);
        this.sound.playQuestComplete();
        const meta = WEAPON_UPGRADE_STAT_LIST.find((x) => x.key === key);
        this.showBunker(`⚡ 强化成功！【${ITEMS[st.itemId]?.cnName}】${meta?.label ?? key} → Lv.${cost.nextLv}/10！`);
      });
    });

    this.root.querySelectorAll('[data-upg-mod-installed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = (btn as HTMLElement).dataset.upgModInstalled as ModSlot;
        const owned = this.collectAllOwnedWeapons();
        const entry = owned.find((g) => g.st.uid === this.selectedGunUid);
        if (!entry || !slot || !entry.st.mods?.[slot]) return;
        const st = entry.st;
        const curLv = st.modLevels?.[slot] ?? 0;
        const cost = getAttachUpgradeCost(curLv);
        if (!cost) return;
        if (
          this.save.rubles < cost.rubles ||
          this.countOwnedItemEverywhere('gun_parts') < cost.parts ||
          this.countOwnedItemEverywhere('precision_alloy') < cost.alloy
        ) {
          this.sound.playError();
          this.showBunker('⚠️ 卢布或配件强化材料不足！');
          return;
        }
        this.save.rubles -= cost.rubles;
        if (cost.parts > 0) this.consumeOwnedItemEverywhere('gun_parts', cost.parts);
        if (cost.alloy > 0) this.consumeOwnedItemEverywhere('precision_alloy', cost.alloy);
        if (!st.modLevels) st.modLevels = {};
        st.modLevels[slot] = cost.nextLv;
        persistSave(this.save);
        this.sound.playQuestComplete();
        const mDef = ITEMS[st.mods?.[slot] ?? ''];
        this.showBunker(`🧩 配件强化成功！【${mDef?.cnName ?? slot}】已升至 +${cost.nextLv}/10！`);
      });
    });

    this.root.querySelectorAll('[data-upg-mod-inv]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = (btn as HTMLElement).dataset.upgModInv;
        if (!uid) return;
        let ownerList: ItemStack[] | null = null;
        let idx = -1;
        for (const list of [this.save.stashItems, this.save.backpackItems, this.save.safeBoxItems]) {
          const i = list.findIndex((x) => x.uid === uid);
          if (i !== -1) {
            ownerList = list;
            idx = i;
            break;
          }
        }
        if (!ownerList || idx === -1) return;
        const target = ownerList[idx];
        const mDef = ITEMS[target.itemId];
        if (!mDef?.attachment) return;
        const curLv = getAttachLv(target);
        const cost = getAttachUpgradeCost(curLv);
        if (!cost) return;
        if (
          this.save.rubles < cost.rubles ||
          this.countOwnedItemEverywhere('gun_parts') < cost.parts ||
          this.countOwnedItemEverywhere('precision_alloy') < cost.alloy
        ) {
          this.sound.playError();
          this.showBunker('⚠️ 卢布或配件强化材料不足！');
          return;
        }
        this.save.rubles -= cost.rubles;
        if (cost.parts > 0) this.consumeOwnedItemEverywhere('gun_parts', cost.parts);
        if (cost.alloy > 0) this.consumeOwnedItemEverywhere('precision_alloy', cost.alloy);
        if (target.count > 1) {
          target.count -= 1;
          const upgCopy = createItemStack(target.itemId, 1);
          upgCopy.attachLv = cost.nextLv;
          const bpD = getBackpackGridDims(this.save);
          if (!tryStoreInList(this.save.stashItems, getStashCapacity(this.save) + 12, upgCopy)) {
            tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, upgCopy);
          }
        } else {
          target.attachLv = cost.nextLv;
        }
        persistSave(this.save);
        this.sound.playQuestComplete();
        this.showBunker(`🧩 配件强化成功！【${mDef.cnName}】已升至 +${cost.nextLv}/10！`);
      });
    });

    this.root.querySelector('#btn-art-craft-part')?.addEventListener('click', () => {
      if (this.save.rubles < 1800 || this.countOwnedItemEverywhere('artifact_shard') < 3) {
        this.sound.playError();
        this.showBunker('⚠️ 需要 3 个神器碎片 + ₽1,800！');
        return;
      }
      this.save.rubles -= 1800;
      this.consumeOwnedItemEverywhere('artifact_shard', 3);
      const bpD = getBackpackGridDims(this.save);
      const part = createItemStack('artifact_part', 1);
      if (!tryStoreInList(this.save.stashItems, getStashCapacity(this.save) + 12, part)) {
        tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, part);
      }
      persistSave(this.save);
      this.sound.playQuestComplete();
      this.showBunker('💎 凝炼成功！获得【神器部件 ×1】！');
    });

    this.root.querySelector('#btn-art-craft-pod')?.addEventListener('click', () => {
      if (this.save.rubles < 4500 || this.countOwnedItemEverywhere('artifact_part') < 2) {
        this.sound.playError();
        this.showBunker('⚠️ 需要 2 个神器部件 + ₽4,500！');
        return;
      }
      this.save.rubles -= 4500;
      this.consumeOwnedItemEverywhere('artifact_part', 2);
      const pool = ['art_medusa', 'art_sparkler', 'art_crystal_thorn', 'art_soul', 'art_nightstar', 'art_compass'];
      const pickedId = pool[Math.floor(Math.random() * pool.length)];
      const art = createItemStack(pickedId, 1);
      art.artifactTier = 2;
      const bpD = getBackpackGridDims(this.save);
      if (!tryStoreInList(this.save.stashItems, getStashCapacity(this.save) + 12, art)) {
        tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, art);
      }
      persistSave(this.save);
      this.sound.playQuestComplete();
      this.showBunker(`🔮 凝炼成功！获得【残破神器】${ITEMS[pickedId]?.cnName}！`);
    });

    const getAllArtStacks = (): ItemStack[] => [
      ...(this.save.loadout.artifact1 ? [this.save.loadout.artifact1] : []),
      ...(this.save.loadout.artifact2 ? [this.save.loadout.artifact2] : []),
      ...this.save.stashItems,
      ...this.save.backpackItems,
      ...this.save.safeBoxItems
    ];
    const removeArtByUid = (uid: string): ItemStack | null => {
      if (this.save.loadout.artifact1?.uid === uid) {
        const s = this.save.loadout.artifact1;
        this.save.loadout.artifact1 = null;
        return s;
      }
      if (this.save.loadout.artifact2?.uid === uid) {
        const s = this.save.loadout.artifact2;
        this.save.loadout.artifact2 = null;
        return s;
      }
      for (const list of [this.save.stashItems, this.save.backpackItems, this.save.safeBoxItems]) {
        const idx = list.findIndex((x) => x.uid === uid);
        if (idx !== -1) return list.splice(idx, 1)[0];
      }
      return null;
    };

    this.root.querySelectorAll('[data-upgrade-artifact]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = (btn as HTMLElement).dataset.upgradeArtifact;
        if (!uid) return;
        const target = getAllArtStacks().find((s) => s.uid === uid);
        if (!target || !ITEMS[target.itemId]?.artifact) return;
        const cost = getArtifactUpgradeCost(target);
        if (!cost) return;
        if (this.save.rubles < cost.rubles) {
          this.sound.playError();
          this.showBunker('⚠️ 卢布不足，无法升级神器！');
          return;
        }
        if (cost.alloy > 0 && this.countOwnedItemEverywhere('precision_alloy') < cost.alloy) {
          this.sound.playError();
          this.showBunker(`⚠️ 军工合金钢材不足（需要 ${cost.alloy} 个）！`);
          return;
        }
        if (cost.shards > 0 && this.countOwnedItemEverywhere('artifact_shard') < cost.shards) {
          this.sound.playError();
          this.showBunker(`⚠️ 神器碎片不足（需要 ${cost.shards} 个）！`);
          return;
        }
        this.save.rubles -= cost.rubles;
        if (cost.alloy > 0) this.consumeOwnedItemEverywhere('precision_alloy', cost.alloy);
        if (cost.shards > 0) this.consumeOwnedItemEverywhere('artifact_shard', cost.shards);
        target.artifactLv = cost.nextLv;
        persistSave(this.save);
        this.sound.playQuestComplete();
        this.showBunker(`✨ 神器共鸣升级成功！【${ITEMS[target.itemId]?.cnName}】已升至 Lv.${cost.nextLv}/${MAX_ARTIFACT_LV}！`);
      });
    });

    this.root.querySelectorAll('[data-fuse-same-art]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = (btn as HTMLElement).dataset.fuseSameArt;
        if (!uid) return;
        const all = getAllArtStacks();
        const target = all.find((s) => s.uid === uid);
        if (!target || !ITEMS[target.itemId]?.artifact) return;
        const tier = getArtifactTier(target);
        const fee = getArtifactSameTierFuseFee(tier);
        if (!fee) return;
        const partner = all.find(
          (s) => s.uid !== uid && ITEMS[s.itemId]?.artifact && getArtifactTier(s) === tier
        );
        if (!partner) {
          this.sound.playError();
          this.showBunker('⚠️ 缺少另一件同品阶神器用于融合！');
          return;
        }
        const partnerLv = getArtifactLevel(partner);
        const nextLv = Math.min(getArtifactLevel(target), partnerLv);
        removeArtByUid(partner.uid);
        target.artifactTier = fee.nextTier;
        target.artifactLv = nextLv;
        persistSave(this.save);
        this.sound.playQuestComplete();
        this.showBunker(`🔥 同阶融合成功！【${ITEMS[target.itemId]?.cnName}】已晋升为【${getArtifactTierMeta(fee.nextTier).name}】（保留最低 Lv.${nextLv}）！`);
      });
    });

    this.root.querySelectorAll('[data-fuse-mat-art]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = (btn as HTMLElement).dataset.fuseMatArt;
        if (!uid) return;
        const all = getAllArtStacks();
        const target = all.find((s) => s.uid === uid);
        if (!target || !ITEMS[target.itemId]?.artifact) return;
        const tier = getArtifactTier(target);
        const fee = getArtifactSameTierFuseFee(tier);
        if (!fee) return;
        const partner = all.find(
          (s) => s.uid !== uid && ITEMS[s.itemId]?.artifact && getArtifactTier(s) === tier
        );
        if (!partner) {
          this.sound.playError();
          this.showBunker('⚠️ 缺少另一件同品阶神器用于材料升阶！');
          return;
        }
        if (this.save.rubles < fee.rubles || this.countOwnedItemEverywhere('precision_alloy') < fee.alloy) {
          this.sound.playError();
          this.showBunker('⚠️ 材料升阶所需卢布或军工合金不足！');
          return;
        }
        this.save.rubles -= fee.rubles;
        if (fee.alloy > 0) this.consumeOwnedItemEverywhere('precision_alloy', fee.alloy);
        removeArtByUid(partner.uid);
        target.artifactTier = fee.nextTier;
        persistSave(this.save);
        this.sound.playQuestComplete();
        this.showBunker(`✨ 材料升阶成功！【${ITEMS[target.itemId]?.cnName}】已晋升为【${getArtifactTierMeta(fee.nextTier).name}】（保留 Lv.${getArtifactLevel(target)}）！`);
      });
    });

    this.root.querySelectorAll('[data-salvage-art]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = (btn as HTMLElement).dataset.salvageArt;
        if (!uid) return;
        const removed = removeArtByUid(uid);
        if (!removed) return;
        const tier = getArtifactTier(removed);
        const y = getArtifactSalvageYield(tier, getArtifactLevel(removed));
        const bpD = getBackpackGridDims(this.save);
        if (y.shards > 0) {
          const sh = createItemStack('artifact_shard', y.shards);
          if (!tryStoreInList(this.save.stashItems, getStashCapacity(this.save) + 12, sh)) {
            tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, sh);
          }
        }
        if (y.parts > 0) {
          const pt = createItemStack('artifact_part', y.parts);
          if (!tryStoreInList(this.save.stashItems, getStashCapacity(this.save) + 12, pt)) {
            tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, pt);
          }
        }
        persistSave(this.save);
        this.sound.playUiClick();
        this.showBunker(
          `♻️ 已分解【${getArtifactTierMeta(tier).name}】${ITEMS[removed.itemId]?.cnName}：获得 碎片×${y.shards}${y.parts > 0 ? `、部件×${y.parts}` : ''}！`
        );
      });
    });

    this.root.querySelectorAll('[data-unlock-bp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.unlockBp;
        if (id) this.unlockBlueprint(id);
      });
    });

    this.root.querySelectorAll('[data-craft-bp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.craftBp;
        if (id) this.craftWeaponFromBlueprint(id);
      });
    });

    this.root.querySelectorAll('[data-select-gun]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedGunUid = (el as HTMLElement).dataset.selectGun ?? null;
        this.sound.playUiClick();
        this.renderBunker();
      });
    });

    this.root.querySelectorAll('[data-stash-mod-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.stashModSlotFilter = ((btn as HTMLElement).dataset.stashModSlot as 'all' | ModSlot) || 'all';
        this.sound.playUiClick();
        this.renderBunker();
      });
    });

    this.root.querySelectorAll('[data-shop-mod-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.shopModSlotFilter = ((btn as HTMLElement).dataset.shopModSlot as 'all' | ModSlot) || 'all';
        this.sound.playUiClick();
        this.renderBunker();
      });
    });

    this.root.querySelectorAll('[data-buy-attach-mod]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [modId, slot] = ((btn as HTMLElement).dataset.buyAttachMod ?? '').split(':') as [string, ModSlot];
        if (modId && slot) this.buyAndAttachModToSelectedGun(modId, slot);
      });
    });

    this.root.querySelectorAll('[data-attach-mod]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [modUid, slot] = ((btn as HTMLElement).dataset.attachMod ?? '').split(':') as [string, ModSlot];
        if (modUid && slot) this.attachModToSelectedGun(modUid, slot);
      });
    });

    this.root.querySelectorAll('[data-detach-mod]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = (btn as HTMLElement).dataset.detachMod as ModSlot;
        if (slot) this.detachModFromSelectedGun(slot);
      });
    });

    this.root.querySelectorAll('[data-goto-shop-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.shopFilter = ((btn as HTMLElement).dataset.gotoShopCat as ShopFilter) || 'all';
        this.bunkerTab = 'trader';
        this.sound.playUiClick();
        this.renderBunker();
      });
    });

    this.root.querySelectorAll('[data-repair-gun]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = (btn as HTMLElement).dataset.repairGun;
        const owned = this.collectAllOwnedWeapons();
        const entry = owned.find((g) => g.st.uid === uid);
        if (!entry) return;
        const rep = getWeaponRepairCost(entry.st);
        if (rep.missing <= 0) return;
        const hasBolt = this.countOwnedItemEverywhere('scrap_bolts') > 0;
        const cost = hasBolt ? Math.max(180, Math.round(rep.rubles * 0.7)) : rep.rubles;
        if (this.save.rubles < cost) {
          this.sound.playError();
          this.showBunker('⚠️ 卢布不足，无法维修该枪械！');
          return;
        }
        this.save.rubles -= cost;
        if (hasBolt) this.consumeOwnedItemEverywhere('scrap_bolts', 1);
        const maxGunDur = getItemMaxDurability(entry.st);
        entry.st.durability = maxGunDur;
        entry.st.durVersion = 2;
        persistSave(this.save);
        this.sound.playReload('rifle');
        this.showBunker(
          `🛠️ 已将【${ITEMS[entry.st.itemId]?.cnName}】修复至 ${maxGunDur}/${maxGunDur} 全新耐久！（花费 ₽${cost.toLocaleString()}${hasBolt ? ' + 1 废金属零件' : ''}）`
        );
      });
    });

    this.root.querySelectorAll('[data-equip-from-bench]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = (btn as HTMLElement).dataset.equipFromBench;
        if (!uid) return;
        for (const list of [this.save.stashItems, this.save.backpackItems]) {
          const idx = list.findIndex((s) => s.uid === uid);
          if (idx !== -1) {
            const st = list[idx];
            const def = ITEMS[st.itemId];
            if (!def?.weapon) return;
            const slotKey: WeaponSlotKey = !this.save.loadout.primary
              ? 'primary'
              : !this.save.loadout.secondary
                ? 'secondary'
                : !this.save.loadout.tertiary
                  ? 'tertiary'
                  : 'primary';
            const old = this.save.loadout[slotKey];
            list.splice(idx, 1);
            this.save.loadout[slotKey] = st;
            if (old) this.save.stashItems.push(old);
            persistSave(this.save);
            this.sound.playPickup(false);
            const slotLabel = slotKey === 'primary' ? '主武器槽' : slotKey === 'secondary' ? '副武器槽' : '备用武器槽';
            this.showBunker(`🔫 已将改装好的【${def.cnName}】装备至${slotLabel}！`);
            return;
          }
        }
      });
    });

    // Unequip loadout slot -> Stash
    this.root.querySelectorAll('[data-unequip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = (btn as HTMLElement).dataset.unequip as keyof PlayerSave['loadout'];
        const item = this.save.loadout[slot];
        if (!item) return;
        if (tryStoreInList(this.save.stashItems, getStashCapacity(this.save), item)) {
          this.save.loadout[slot] = null;
          persistSave(this.save);
          this.sound.playUiClick();
          this.renderBunker();
        } else {
          this.sound.playError();
          this.showBunker('⚠️ 大仓库已满！请先出售杂物或升级仓库。');
        }
      });
    });

    // Move from SafeBox / Pockets / Backpack -> Stash
    const bindMoveToStash = (attr: string, list: ItemStack[]) => {
      this.root.querySelectorAll(`[${attr}]`).forEach((card) => {
        card.addEventListener('click', () => {
          const uid = (card as HTMLElement).getAttribute(attr);
          const idx = list.findIndex((i) => i.uid === uid);
          if (idx === -1) return;
          if (tryStoreInList(this.save.stashItems, getStashCapacity(this.save), list[idx])) {
            list.splice(idx, 1);
            persistSave(this.save);
            this.sound.playUiClick();
            this.renderBunker();
          } else {
            this.sound.playError();
            this.showBunker('⚠️ 大仓库格子已满！');
          }
        });
      });
    };
    bindMoveToStash('data-from-pocket', this.save.pocketSlots);

    if (this.bunkerTab === 'stash') {
      this.bindSpatialGridEvents(this.root, 'bunker');
    }

    // Click item in Stash -> Equip (if weapon/armor/backpack/artifact) OR Move to Pockets/Backpack!
    this.root.querySelectorAll('[data-from-stash]').forEach((card) => {
      card.addEventListener('click', () => {
        const uid = (card as HTMLElement).getAttribute('data-from-stash');
        const idx = this.save.stashItems.findIndex((i) => i.uid === uid);
        if (idx === -1) return;
        const st = this.save.stashItems[idx];
        const def = ITEMS[st.itemId];
        if (!def) return;

        const swapSlot = (slotKey: keyof PlayerSave['loadout']) => {
          const old = this.save.loadout[slotKey];
          this.save.stashItems.splice(idx, 1);
          this.save.loadout[slotKey] = st;
          if (old) this.save.stashItems.push(old);
        };

        if (def.category === 'weapon') {
          if (!this.save.loadout.primary) {
            swapSlot('primary');
          } else if (!this.save.loadout.secondary) {
            swapSlot('secondary');
          } else if (!this.save.loadout.tertiary) {
            swapSlot('tertiary');
          } else if (def.weapon?.weaponClass === 'pistol') {
            swapSlot('secondary');
          } else {
            swapSlot('primary');
          }
        } else if (def.category === 'attachment') {
          this.bunkerTab = 'gunsmith';
          this.gunsmithSubTab = 'mod';
          this.sound.playUiClick();
          this.showBunker(`🔧 已进入改枪工作台 — 选择一把兼容武器即可安装【${def.cnName}】！`);
          return;
        } else if (def.category === 'material') {
          this.bunkerTab = 'gunsmith';
          this.gunsmithSubTab = 'craft';
          this.sound.playUiClick();
          this.showBunker(`📐 已进入图纸锻造台 — 可使用【${def.cnName}】解锁或锻造枪械！`);
          return;
        } else if (def.category === 'armor') {
          swapSlot('armor');
        } else if (def.category === 'helmet') {
          swapSlot('helmet');
        } else if (def.category === 'boots') {
          swapSlot('boots');
        } else if (def.category === 'gloves') {
          swapSlot('gloves');
        } else if (def.category === 'backpack') {
          swapSlot('backpack');
        } else if (def.category === 'artifact') {
          if (!this.save.loadout.artifact1) swapSlot('artifact1');
          else swapSlot('artifact2');
        } else if (def.category === 'med' || def.category === 'throwable') {
          const bpD = getBackpackGridDims(this.save);
          if (
            tryStoreInList(this.save.pocketSlots, 4, st) ||
            tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, st)
          ) {
            this.save.stashItems.splice(idx, 1);
          } else {
            this.sound.playError();
            this.showBunker('⚠️ 随身口袋与背包网格已满！可旋转或整理网格腾空位');
            return;
          }
        } else {
          const bpD = getBackpackGridDims(this.save);
          if (tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, st)) {
            this.save.stashItems.splice(idx, 1);
          } else {
            this.sound.playError();
            this.showBunker('⚠️ 随身背包网格空间不足！可手动旋转/整理格子腾位');
            return;
          }
        }

        persistSave(this.save);
        this.sound.playPickup(def.category === 'ammo');
        this.renderBunker();
      });
    });

    // Trader shop filter & purchase
    this.root.querySelectorAll('[data-shop-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.shopFilter = (btn as HTMLElement).dataset.shopFilter as ShopFilter;
        this.sound.playUiClick();
        this.renderBunker();
      });
    });

    this.root.querySelectorAll('[data-buy-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [itemId, qtyStr] = ((btn as HTMLElement).dataset.buyItem ?? '').split(':');
        const qty = Number(qtyStr) || 1;
        const def = ITEMS[itemId];
        if (!def) return;
        const cost = def.price * qty;
        if (this.save.rubles < cost) return;

        const stack = createItemStack(itemId, qty);
        // Auto-equip or place into Backpack/Stash
        let placed = false;
        if (def.category === 'weapon' && !this.save.loadout.primary) {
          this.save.loadout.primary = stack;
          placed = true;
        } else if (def.category === 'armor' && !this.save.loadout.armor) {
          this.save.loadout.armor = stack;
          placed = true;
        } else if (def.category === 'backpack' && !this.save.loadout.backpack) {
          this.save.loadout.backpack = stack;
          placed = true;
        } else if (def.category === 'med' && tryStoreInList(this.save.pocketSlots, 4, stack)) {
          placed = true;
        } else if (
          def.category === 'ammo' &&
          (() => {
            const bpD = getBackpackGridDims(this.save);
            return tryStoreInSpatialGrid(this.save.backpackItems, bpD.cols, bpD.rows, stack);
          })()
        ) {
          placed = true;
        } else if (tryStoreInList(this.save.stashItems, getStashCapacity(this.save), stack)) {
          placed = true;
        }

        if (!placed) {
          this.sound.playError();
          this.showBunker('⚠️ 大仓库与随身背包均已满，无法购买！');
          return;
        }
        this.save.rubles -= cost;
        persistSave(this.save);
        this.sound.playPickup(def.category === 'ammo');
        this.showBunker(`✓ 已购买【${def.cnName}${qty > 1 ? ` ×${qty}` : ''}】(-₽${cost.toLocaleString()})`);
      });
    });

    // Trader direct item selling (100% for Valuables/Artifacts, 48% secondhand buyback for gear)
    const bindSellFrom = (attr: string, list: ItemStack[]) => {
      this.root.querySelectorAll(`[${attr}]`).forEach((card) => {
        card.addEventListener('click', () => {
          const uid = (card as HTMLElement).getAttribute(attr);
          const idx = list.findIndex((i) => i.uid === uid);
          if (idx === -1) return;
          const st = list[idx];
          const val = getStackSellRubles(st);
          const name = ITEMS[st.itemId]?.cnName ?? st.itemId;
          list.splice(idx, 1);
          this.save.rubles += val;
          persistSave(this.save);
          this.sound.playPickup(false);
          this.showBunker(`💰 出售【${name}】获得 +₽${val.toLocaleString()}！`);
        });
      });
    };
    bindSellFrom('data-sell-stash', this.save.stashItems);
    bindSellFrom('data-sell-bag', this.save.backpackItems);
    bindSellFrom('data-sell-safe', this.save.safeBoxItems);

    // Hideout Upgrades (Duckov-style base building!)
    this.root.querySelectorAll('[data-up-hideout]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [key, costStr, maxStr, partsStr, boltsStr, alloyStr] = ((btn as HTMLElement).dataset.upHideout ?? '').split(':') as [
          keyof PlayerSave['hideout'],
          string,
          string,
          string,
          string,
          string
        ];
        const cost = Number(costStr) || 0;
        const maxLv = Number(maxStr) || 5;
        const needParts = Number(partsStr) || 0;
        const needBolts = Number(boltsStr) || 0;
        const needAlloy = Number(alloyStr) || 0;
        const curLv = this.save.hideout[key] ?? 0;
        if (
          curLv < maxLv &&
          this.save.rubles >= cost &&
          this.countOwnedItemEverywhere('gun_parts') >= needParts &&
          this.countOwnedItemEverywhere('scrap_bolts') >= needBolts &&
          this.countOwnedItemEverywhere('precision_alloy') >= needAlloy
        ) {
          this.save.rubles -= cost;
          if (needParts > 0) this.consumeOwnedItemEverywhere('gun_parts', needParts);
          if (needBolts > 0) this.consumeOwnedItemEverywhere('scrap_bolts', needBolts);
          if (needAlloy > 0) this.consumeOwnedItemEverywhere('precision_alloy', needAlloy);
          this.save.hideout[key] = curLv + 1;
          persistSave(this.save);
          this.sound.playQuestComplete();
          this.showBunker(`🛠️ 基地设施已${curLv === 0 ? '建成' : '升级'}至 Lv.${curLv + 1}/${maxLv}！永久加成已生效！`);
        }
      });
    });

    // Claim Quests
    this.root.querySelectorAll('[data-claim-quest]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qId = (btn as HTMLElement).dataset.claimQuest;
        const q = QUESTS.find((x) => x.id === qId);
        if (!q || this.save.completedQuests.includes(q.id)) return;

        if (q.kind === 'hand_in_item' && q.targetId) {
          if (!this.consumeOwnedItemEverywhere(q.targetId, q.targetCount)) {
            this.sound.playError();
            return;
          }
        }

        this.save.completedQuests.push(q.id);
        this.save.rubles += q.rewardRubles;
        addPlayerXp(this.save, q.rewardXp);
        if (q.rewardItemId) {
          tryStoreInList(
            this.save.stashItems,
            getStashCapacity(this.save) + 5,
            createItemStack(q.rewardItemId, q.rewardItemCount ?? 1)
          );
        }
        persistSave(this.save);
        this.sound.playQuestComplete();
        this.showBunker(
          `🎁 完成悬赏【${q.title}】！获得 ₽${q.rewardRubles.toLocaleString()} + ${q.rewardXp} XP${q.rewardItemId ? ` + ${ITEMS[q.rewardItemId]?.cnName}（已放入仓库）` : ''}！`
        );
      });
    });
  }

  // ===================== IN-RAID HUD & TOUCH TWIN-STICK =====================
  private renderRaidHudShell(): void {
    const showTouch = this.isTouchControlsEnabled();

    this.root.innerHTML = `
      <div class="raid-hud">
        <div class="hud-top-left">
          <div class="hud-box">
            <div class="bar-row">
              <span class="hud-box-label" style="width:48px; color:#e0727a;">${pxIcon('heart', 12)} 生命</span>
              <div class="bar-track"><div class="bar-fill" id="r-hp-fill" style="width:100%; background:#5cb875;"></div></div>
              <span id="r-hp-txt" style="width:54px; text-align:right;">100/100</span>
            </div>
            <div class="bar-row">
              <span class="hud-box-label" style="width:48px; color:#77ace0;">${pxIcon('shield', 12)} 护甲</span>
              <div class="bar-track"><div class="bar-fill" id="r-arm-fill" style="width:100%; background:#4f88c2;"></div></div>
              <span id="r-arm-txt" style="width:54px; text-align:right;">65/65</span>
            </div>
            <div class="bar-row" id="r-shd-row" style="display:none;">
              <span class="hud-box-label" style="width:48px; color:#67c4d1;">${pxIcon('energy_shield', 12)} 护盾</span>
              <div class="bar-track"><div class="bar-fill" id="r-shd-fill" style="width:0%; background:#5fd6e6;"></div></div>
              <span id="r-shd-txt" style="width:54px; text-align:right; color:#67c4d1;">0/0</span>
            </div>
            <div class="bar-row">
              <span class="hud-box-label" style="width:48px; color:#e6b44c;">${pxIcon('bolt', 12)} 体力</span>
              <div class="bar-track"><div class="bar-fill" id="r-stm-fill" style="width:100%; background:#d9a941;"></div></div>
              <span id="r-rad-txt" class="hud-box-label" style="width:54px; justify-content:flex-end; color:#a4b8a8;">${pxIcon('rad', 11)} 0</span>
            </div>
            <div id="r-arm-res-txt" style="font-size:10px; font-family:var(--pz-mono); color:#8fa898; text-align:right; margin-top:3px;">
              抗性：辐0% 血0% 毒0%
            </div>
          </div>

          <div class="hud-box" style="display:flex; justify-content:space-between; align-items:center; gap:7px; flex-wrap:wrap; font-size:11px; font-weight:700; font-family:var(--pz-mono);">
            <span id="r-time-txt" class="hud-box-label" style="color:var(--pz-amber);">${pxIcon('clock', 12)} 06:00</span>
            <span id="r-weather-txt" class="hud-box-label" style="color:#aebec4;">${pxIcon('cloud', 12)} 08:15 多云 14°C</span>
            <span id="r-weight-txt" class="hud-box-label">${pxIcon('weight', 12)} 8.0/22kg</span>
            <span id="r-bleed-tag" class="hud-status-tag hud-status-bleed" style="display:none;">${pxIcon('bleed', 11)} 流血</span>
            <span id="r-poison-tag" class="hud-status-tag hud-status-poison" style="display:none;">${pxIcon('poison', 11)} 中毒</span>
            <span id="r-rad-warn-tag" class="hud-status-tag hud-status-rad" style="display:none;">${pxIcon('rad', 11)} 辐射</span>
          </div>

          <div class="hud-box" id="r-ext-compass" style="font-size:11px; font-weight:800; color:#69c983; border-left:3px solid #69c983; display:flex; align-items:center; gap:5px;">
            ${pxIcon('compass', 13)} 撤离点指引计算中...
          </div>

          <div class="hud-box" id="r-district-banner" style="display:none; font-size:11px; font-weight:800; line-height:1.35;"></div>

          <div class="hud-box" id="r-terrain-banner" style="display:none; font-size:11px; font-weight:800; line-height:1.35;"></div>

          <div class="hud-box roguelike-hud-box">
            <div id="r-event-banner" style="font-size:11px; font-weight:800; color:#e6b44c;">随机禁区事件加载中...</div>
            <div class="bar-row" style="margin-top:4px; margin-bottom:2px;">
              <span id="r-perk-lbl" class="hud-box-label" style="font-size:10px; color:#c8b2eb; white-space:nowrap;">${pxIcon('dna', 11)} 突变 Lv.0</span>
              <div class="bar-track" style="height:6px;"><div class="bar-fill" id="r-perk-fill" style="width:0%; background:linear-gradient(90deg, #8e6fd1, #67c4d1);"></div></div>
            </div>
            <div id="r-perk-strip" class="perk-badge-strip"></div>
          </div>
        </div>

        <div class="hud-top-right pointer-auto">
          <button class="pz-btn" id="r-btn-autopilot" title="一键开启/关闭 60FPS AI战术代打 [P]">${pxIcon('ai_bot', 13)} AI代打 <span class="px-keycap">P</span></button>
          <select id="r-select-ap-mode" class="pz-btn" title="切换AI代打运行模式（随时热切换）" style="padding:4px 6px; font-size:11px; background:#141b20; color:#d7e7f2; border:1px solid #355060; cursor:pointer;">
            <option value="normal">正常</option>
            <option value="extract">撤离</option>
            <option value="normal_pause_perk">手选天赋</option>
          </select>
          <button class="pz-btn" id="r-btn-mute">${this.sound.isMuted() ? `${pxIcon('sound_off', 13)} 静音` : `${pxIcon('sound_on', 13)} 音效`}</button>
          <button class="pz-btn" id="r-btn-map">${pxIcon('map', 13)} 地图 <span class="px-keycap">M</span></button>
          <button class="pz-btn pz-btn-amber" id="r-btn-bag">${pxIcon('bag', 13)} 背包/箱 <span class="px-keycap">Tab</span></button>
          <button class="pz-btn pz-btn-red" id="r-btn-abort">${pxIcon('abort', 13)} 撤退</button>
        </div>
        <div id="r-minimap-hotspot" class="pointer-auto" title="点击展开战术大地图 [M]"
          style="position:fixed; right:12px; top:52px; width:148px; height:164px; border-radius:50%; cursor:pointer;"></div>

        <div id="r-autopilot-banner" class="autopilot-banner" style="display:none;"></div>

        <div id="r-alarm-banner" class="alarm-banner" style="display:none;"></div>

        <div class="toast-stack" id="r-toasts"></div>

        <div class="extract-banner" id="r-ext-banner" style="display:none;">
          <div id="r-ext-title" style="font-size:13px; font-weight:900; color:#69c983; margin-bottom:6px; font-family:var(--pz-mono);">${pxIcon('extract', 13)} 正在撤离...</div>
          <div class="bar-track" style="height:10px;"><div class="bar-fill" id="r-ext-fill" style="width:0%; background:#69c983;"></div></div>
        </div>

        <div class="hud-center-prompts pointer-auto">
          <div class="hud-box" id="r-channel-box" style="display:none; min-width:210px; text-align:center;">
            <div id="r-channel-lbl" style="font-size:11px; font-weight:800; color:var(--pz-amber); margin-bottom:4px; font-family:var(--pz-mono);">换弹中...</div>
            <div class="bar-track"><div class="bar-fill" id="r-channel-fill" style="width:0%; background:var(--pz-amber);"></div></div>
          </div>
          <div class="interact-pill" id="r-prompt-btn" style="display:none;"><span class="px-keycap px-keycap-left">F</span> 搜刮容器</div>
        </div>

        ${
          !showTouch
            ? `
          <div class="hud-hotbar pointer-auto">
            <button class="hot-slot active" id="r-hot-gun">${pxIcon('gun', 14)} 武器</button>
            <div class="hot-slot" id="r-hot-ammo" style="min-width:86px; cursor:pointer;" title="点击换弹 [R]">${pxIcon('ammo', 13)} 8/48</div>
            <button class="hot-slot" id="r-hot-ammotier" style="min-width:68px; font-size:10px;" title="切换同口径高/低阶弹种 [T]">常规</button>
            <button class="hot-slot" id="r-hot-smart" title="自动按最紧急需求选择：止血 / 回血 / 降辐射 [3 或 H]">${pxIcon('medkit', 13)} 急救</button>
            <button class="hot-slot" id="r-hot-bleed" title="专用止血绷带 [4]">${pxIcon('bandage', 13)} 止血</button>
            <button class="hot-slot" id="r-hot-heal" title="专用治疗急救包 [5]">${pxIcon('medkit', 13)} 回血</button>
            <button class="hot-slot" id="r-hot-rad" title="专用伏特加/抗辐针 [6]">${pxIcon('antirad', 13)} 抗辐</button>
            <button class="hot-slot" id="r-hot-gren">${pxIcon('grenade', 13)} 手雷</button>
            <button class="hot-slot" id="r-hot-flash" style="color:#f0cf78;" title="投掷闪光弹致盲敌人，转身背对防闪 [X]">${pxIcon('flash', 13)} 闪光</button>
            <button class="hot-slot" id="r-hot-bolt" style="color:var(--pz-cyan);">${pxIcon('nut', 13)} 螺母<span class="px-keycap">B</span></button>
          </div>
        `
            : `
          <div class="touch-layer">
            <div class="joy-zone joy-left" id="t-joy-move">
              <div class="joy-knob" id="t-knob-move"></div>
            </div>
            <div class="joy-zone joy-right" id="t-joy-aim">
              <div class="joy-knob" id="t-knob-aim">🎯</div>
            </div>
            <div class="touch-action-cluster">
              <button class="t-btn" id="t-btn-loot">🔍<span>搜刮</span></button>
              <button class="t-btn" id="t-btn-reload">🔄<span id="r-hot-ammo">换弹</span></button>
              <button class="t-btn" id="t-btn-swap">🔀<span id="r-hot-gun">切枪</span></button>
              <button class="t-btn" id="t-btn-med">🩹<span id="r-hot-smart">智能药</span></button>
              <button class="t-btn" id="t-btn-bolt" style="color:var(--pz-cyan);">🔩<span>排雷</span></button>
              <button class="t-btn" id="t-btn-gren">💣<span id="r-hot-gren">手雷</span></button>
              <button class="t-btn" id="t-btn-flash" style="color:#fff280;">⚡<span id="r-hot-flash">闪光</span></button>
            </div>
          </div>
        `
        }

        <div id="r-modal-host"></div>
      </div>
    `;

    this.raidDom = {
      hpFill: this.root.querySelector('#r-hp-fill') as HTMLElement,
      hpText: this.root.querySelector('#r-hp-txt') as HTMLElement,
      armorFill: this.root.querySelector('#r-arm-fill') as HTMLElement,
      armorText: this.root.querySelector('#r-arm-txt') as HTMLElement,
      stamFill: this.root.querySelector('#r-stm-fill') as HTMLElement,
      radText: this.root.querySelector('#r-rad-txt') as HTMLElement,
      bleedTag: this.root.querySelector('#r-bleed-tag') as HTMLElement,
      poisonTag: this.root.querySelector('#r-poison-tag') as HTMLElement,
      radWarnTag: this.root.querySelector('#r-rad-warn-tag') as HTMLElement,
      armorResText: this.root.querySelector('#r-arm-res-txt') as HTMLElement,
      timeText: this.root.querySelector('#r-time-txt') as HTMLElement,
      weatherText: this.root.querySelector('#r-weather-txt') as HTMLElement | undefined,
      weightText: this.root.querySelector('#r-weight-txt') as HTMLElement,
      extractCompass: this.root.querySelector('#r-ext-compass') as HTMLElement,
      extractBanner: this.root.querySelector('#r-ext-banner') as HTMLElement,
      extractBannerTitle: this.root.querySelector('#r-ext-title') as HTMLElement,
      extractBannerFill: this.root.querySelector('#r-ext-fill') as HTMLElement,
      channelBar: this.root.querySelector('#r-channel-box') as HTMLElement,
      channelLabel: this.root.querySelector('#r-channel-lbl') as HTMLElement,
      channelFill: this.root.querySelector('#r-channel-fill') as HTMLElement,
      promptBtn: this.root.querySelector('#r-prompt-btn') as HTMLElement,
      toastsBox: this.root.querySelector('#r-toasts') as HTMLElement,
      weaponBtn: this.root.querySelector('#r-hot-gun') as HTMLElement,
      ammoText: this.root.querySelector('#r-hot-ammo') as HTMLElement,
      ammoTierBtn: this.root.querySelector('#r-hot-ammotier') as HTMLElement | undefined,
      smartMedBtn: this.root.querySelector('#r-hot-smart') as HTMLElement,
      touchMedWrap: this.root.querySelector('#t-btn-med') as HTMLElement | undefined,
      bandageBtn: this.root.querySelector('#r-hot-bleed') as HTMLElement | undefined,
      healHpBtn: this.root.querySelector('#r-hot-heal') as HTMLElement | undefined,
      radBtn: this.root.querySelector('#r-hot-rad') as HTMLElement | undefined,
      grenBtn: this.root.querySelector('#r-hot-gren') as HTMLElement,
      flashBtn: this.root.querySelector('#r-hot-flash') as HTMLElement | undefined,
      touchLootBtn: this.root.querySelector('#t-btn-loot') as HTMLElement | undefined,
      modalHost: this.root.querySelector('#r-modal-host') as HTMLElement,
      shieldRow: this.root.querySelector('#r-shd-row') as HTMLElement | undefined,
      shieldFill: this.root.querySelector('#r-shd-fill') as HTMLElement | undefined,
      shieldText: this.root.querySelector('#r-shd-txt') as HTMLElement | undefined,
      eventBanner: this.root.querySelector('#r-event-banner') as HTMLElement | undefined,
      perkBarFill: this.root.querySelector('#r-perk-fill') as HTMLElement | undefined,
      perkBarLabel: this.root.querySelector('#r-perk-lbl') as HTMLElement | undefined,
      perkStrip: this.root.querySelector('#r-perk-strip') as HTMLElement | undefined,
      terrainBanner: this.root.querySelector('#r-terrain-banner') as HTMLElement | undefined,
      districtBanner: this.root.querySelector('#r-district-banner') as HTMLElement | undefined,
      alarmBanner: this.root.querySelector('#r-alarm-banner') as HTMLElement | undefined,
      autopilotBtn: this.root.querySelector('#r-btn-autopilot') as HTMLElement | undefined,
      autopilotModeSelect: this.root.querySelector('#r-select-ap-mode') as HTMLSelectElement | undefined,
      autopilotBanner: this.root.querySelector('#r-autopilot-banner') as HTMLElement | undefined
    };

    const apBtn = this.root.querySelector('#r-btn-autopilot') as HTMLElement | null;
    apBtn?.addEventListener('click', () => {
      this.engine.toggleAutopilot();
      apBtn.blur();
    });
    const apModeSel = this.root.querySelector('#r-select-ap-mode') as HTMLSelectElement | null;
    if (apModeSel) {
      apModeSel.value = this.engine.getAutoPilotMode();
      apModeSel.addEventListener('change', () => {
        this.engine.setAutoPilotMode(apModeSel.value as AutoPilotMode);
        apModeSel.blur();
      });
    }

    this.root.querySelector('#r-btn-mute')?.addEventListener('click', (e) => {
      this.sound.setMuted(!this.sound.isMuted());
      (e.currentTarget as HTMLElement).innerHTML = this.sound.isMuted()
        ? `${pxIcon('sound_off', 13)} 静音`
        : `${pxIcon('sound_on', 13)} 音效`;
    });
    this.root.querySelector('#r-btn-map')?.addEventListener('click', () => this.engine.toggleBigMap());
    this.root.querySelector('#r-minimap-hotspot')?.addEventListener('click', () => this.engine.toggleBigMap());
    this.root.querySelector('#r-btn-bag')?.addEventListener('click', () => this.engine.toggleBag());
    this.root.querySelector('#r-btn-abort')?.addEventListener('click', () => {
      if (window.confirm('确定放弃本次搜刮提前撤退吗？（仅🔒安全箱内的物资可带回地堡）')) {
        this.engine.abortRaidToBunker();
      }
    });

    this.raidDom.promptBtn?.addEventListener('click', () => this.input.triggerAction('interact'));
    this.root.querySelector('#r-hot-gun')?.addEventListener('click', () => this.input.triggerAction('swap'));
    this.root.querySelector('#r-hot-ammo')?.addEventListener('click', () => this.input.triggerAction('reload'));
    this.root.querySelector('#r-hot-ammotier')?.addEventListener('click', () => this.input.triggerAction('ammo_cycle'));
    this.root.querySelector('#r-hot-smart')?.addEventListener('click', () => this.input.triggerAction('smart_med'));
    this.root.querySelector('#r-hot-bleed')?.addEventListener('click', () => this.input.triggerAction('bandage'));
    this.root.querySelector('#r-hot-heal')?.addEventListener('click', () => this.input.triggerAction('heal_hp'));
    this.root.querySelector('#r-hot-rad')?.addEventListener('click', () => this.input.triggerAction('antirad'));
    this.root.querySelector('#r-hot-gren')?.addEventListener('click', () => this.input.triggerAction('grenade'));
    this.root.querySelector('#r-hot-flash')?.addEventListener('click', () => this.input.triggerAction('flashbang'));
    this.root.querySelector('#r-hot-bolt')?.addEventListener('click', () => this.input.triggerAction('bolt'));

    if (showTouch) {
      this.bindMobileTwinSticks();
    }
  }

  private bindMobileTwinSticks(): void {
    // Left Move Joystick
    const moveZone = this.root.querySelector('#t-joy-move') as HTMLElement | null;
    const moveKnob = this.root.querySelector('#t-knob-move') as HTMLElement | null;
    if (moveZone && moveKnob) {
      let tid: number | null = null;
      const updateMove = (cx: number, cy: number) => {
        const rect = moveZone.getBoundingClientRect();
        const ox = rect.left + rect.width * 0.5;
        const oy = rect.top + rect.height * 0.5;
        const maxR = rect.width * 0.36;
        let dx = cx - ox;
        let dy = cy - oy;
        const d = Math.hypot(dx, dy);
        if (d > maxR) {
          dx = (dx / d) * maxR;
          dy = (dy / d) * maxR;
        }
        moveKnob.style.transform = `translate(${dx}px, ${dy}px)`;
        this.input.touchMoveX = dx / maxR;
        this.input.touchMoveY = dy / maxR;
      };
      moveZone.addEventListener(
        'touchstart',
        (e) => {
          const t = e.changedTouches[0];
          tid = t.identifier;
          updateMove(t.clientX, t.clientY);
        },
        { passive: true }
      );
      moveZone.addEventListener(
        'touchmove',
        (e) => {
          for (const t of Array.from(e.changedTouches)) {
            if (t.identifier === tid) updateMove(t.clientX, t.clientY);
          }
        },
        { passive: true }
      );
      const resetMove = (e: TouchEvent) => {
        for (const t of Array.from(e.changedTouches)) {
          if (t.identifier === tid) {
            tid = null;
            moveKnob.style.transform = 'translate(0, 0)';
            this.input.touchMoveX = 0;
            this.input.touchMoveY = 0;
          }
        }
      };
      moveZone.addEventListener('touchend', resetMove);
      moveZone.addEventListener('touchcancel', resetMove);
    }

    // Right Aim & Auto-Fire Twin-Stick (Drag >35% to aim & auto-fire; Quick Tap to auto-lock nearest enemy & shoot!)
    const aimZone = this.root.querySelector('#t-joy-aim') as HTMLElement | null;
    const aimKnob = this.root.querySelector('#t-knob-aim') as HTMLElement | null;
    if (aimZone && aimKnob) {
      let aid: number | null = null;
      let draggedFar = false;
      const updateAim = (cx: number, cy: number) => {
        const rect = aimZone.getBoundingClientRect();
        const ox = rect.left + rect.width * 0.5;
        const oy = rect.top + rect.height * 0.5;
        const maxR = rect.width * 0.36;
        let dx = cx - ox;
        let dy = cy - oy;
        const d = Math.hypot(dx, dy);
        if (d > maxR * 0.26) {
          draggedFar = true;
          this.input.touchAimActive = true;
          this.input.touchAimAngle = Math.atan2(dy, dx);
          this.input.touchAutoFiring = d > maxR * 0.38;
        }
        if (d > maxR) {
          dx = (dx / d) * maxR;
          dy = (dy / d) * maxR;
        }
        aimKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      };
      aimZone.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          const t = e.changedTouches[0];
          aid = t.identifier;
          draggedFar = false;
          updateAim(t.clientX, t.clientY);
        },
        { passive: false }
      );
      aimZone.addEventListener(
        'touchmove',
        (e) => {
          e.preventDefault();
          for (const t of Array.from(e.changedTouches)) {
            if (t.identifier === aid) updateAim(t.clientX, t.clientY);
          }
        },
        { passive: false }
      );
      const endAim = (e: TouchEvent) => {
        for (const t of Array.from(e.changedTouches)) {
          if (t.identifier === aid) {
            if (!draggedFar) {
              // Quick tap: smart snap-aim to closest visible zombie/bandit & fire!
              this.engine.snapTouchAimToNearestEnemy();
              this.input.triggerAction('fire');
            }
            aid = null;
            aimKnob.style.transform = 'translate(0, 0)';
            this.input.touchAutoFiring = false;
          }
        }
      };
      aimZone.addEventListener('touchend', endAim);
      aimZone.addEventListener('touchcancel', endAim);
    }

    const bindTouchBtn = (sel: string, act: Parameters<RaidInput['triggerAction']>[0]) => {
      this.root.querySelector(sel)?.addEventListener('touchstart', (e) => {
        e.preventDefault();
        this.input.triggerAction(act);
      });
      this.root.querySelector(sel)?.addEventListener('click', () => this.input.triggerAction(act));
    };
    bindTouchBtn('#t-btn-loot', 'interact');
    bindTouchBtn('#t-btn-reload', 'reload');
    bindTouchBtn('#t-btn-swap', 'swap');
    bindTouchBtn('#t-btn-med', 'smart_med');
    bindTouchBtn('#t-btn-bolt', 'bolt');
    bindTouchBtn('#t-btn-gren', 'grenade');
    bindTouchBtn('#t-btn-flash', 'flashbang');
  }

  public syncRaidHud(h: RaidHudState): void {
    if (this.mode !== 'raid') return;
    const d = this.raidDom;

    const modalOpen = Boolean(
      h.pendingPerkChoices.length > 0 || h.openContainer || h.bagOpen || h.bigMapOpen
    );
    this.canvas.classList.toggle('cursor-normal', modalOpen || this.isTouchControlsEnabled());

    if (d.hpFill && d.hpText) {
      if (h.isDowned) {
        const fr = Math.max(0, Math.min(1, h.fakeHp / Math.max(1, h.maxHp)));
        d.hpFill.style.width = `${fr * 100}%`;
        d.hpFill.style.background =
          'repeating-linear-gradient(45deg, #d94e4e 0px, #d94e4e 6px, #e69d35 6px, #e69d35 12px)';
        d.hpText.textContent = `💔 假血 ${h.fakeHp}/${h.maxHp} (-10%/s · [3/5]急救)`;
      } else {
        const r = Math.max(0, Math.min(1, h.hp / h.maxHp));
        d.hpFill.style.width = `${r * 100}%`;
        d.hpFill.style.background = r > 0.5 ? '#5cb875' : r > 0.25 ? '#e6b44c' : '#d95a63';
        d.hpText.textContent = `${h.hp}/${h.maxHp}`;
      }
    }
    if (d.armorFill && d.armorText) {
      const ar = h.armorMax > 0 ? Math.max(0, Math.min(1, h.armorDurability / h.armorMax)) : 0;
      d.armorFill.style.width = `${ar * 100}%`;
      d.armorText.textContent = h.armorMax > 0 ? `${h.armorDurability}/${h.armorMax}` : '无护甲';
    }
    if (d.shieldRow && d.shieldFill && d.shieldText) {
      if (h.shieldMax > 0) {
        d.shieldRow.style.display = 'flex';
        d.shieldFill.style.width = `${Math.max(0, Math.min(1, h.shieldHp / h.shieldMax)) * 100}%`;
        d.shieldText.textContent = `${h.shieldHp}/${h.shieldMax}`;
      } else {
        d.shieldRow.style.display = 'none';
      }
    }
    if (d.eventBanner && h.activeEvent) {
      const evSig = `${h.activeEvent.id}:${h.mapArchetype}`;
      if (d.eventBanner.dataset.sig !== evSig) {
        d.eventBanner.dataset.sig = evSig;
        d.eventBanner.textContent = `${h.activeEvent.icon} ${h.activeEvent.cnName} · ${h.mapArchetype}`;
        d.eventBanner.style.color = h.activeEvent.color;
      }
    }
    if (d.perkBarFill && d.perkBarLabel) {
      const ratio = Math.min(1, h.perkCharge / Math.max(1, h.perkChargeMax));
      d.perkBarFill.style.width = `${ratio * 100}%`;
      const atCap = h.effectiveLootMult >= h.lootMultCap - 0.01;
      const pSig = `${h.perksPickedCount}:${h.threatLevel}:${Math.floor(ratio * 100)}:${atCap ? 1 : 0}`;
      if (d.perkBarLabel.dataset.sig !== pSig) {
        d.perkBarLabel.dataset.sig = pSig;
        d.perkBarLabel.innerHTML =
          h.threatLevel > 0
            ? `${pxIcon('dna', 11)} 突变 Lv.${h.perksPickedCount} (威胁+${h.threatLevel} · ${Math.floor(ratio * 100)}%)`
            : `${pxIcon('dna', 11)} 突变 Lv.${h.perksPickedCount} (${Math.floor(ratio * 100)}%)`;
        d.perkBarLabel.title = `无限叠加！当前敌人 HP×${h.enemyHpMult} / 伤×${h.enemyDmgMult} ｜ 掉率×${h.effectiveLootMult}${atCap ? ' (已达本图上限，更高奖励请探索高阶禁区)' : ` / 上限×${h.lootMultCap}`}`;
      }
    }
    if (d.perkStrip) {
      const psSig = h.activePerks.map((p) => `${p.def.id}:${p.stacks}`).join(',');
      if (d.perkStrip.dataset.sig !== psSig) {
        d.perkStrip.dataset.sig = psSig;
        d.perkStrip.innerHTML = h.activePerks
          .map(
            (p) =>
              `<span class="perk-mini-badge" title="${p.def.cnName}: ${p.def.summary}">${p.def.icon}${p.stacks > 1 ? `×${p.stacks}` : ''}</span>`
          )
          .join('');
      }
    }
    if (d.stamFill) d.stamFill.style.width = `${h.stamina}%`;
    if (d.radText) {
      const rSig = String(h.radiation);
      if (d.radText.dataset.sig !== rSig) {
        d.radText.dataset.sig = rSig;
        d.radText.innerHTML = `${pxIcon('rad', 11)} ${h.radiation}`;
      }
      d.radText.style.color = h.radiation >= 55 ? '#d95a63' : h.radiation > 20 ? '#e6b44c' : '#a4b8a8';
    }
    if (d.bleedTag) d.bleedTag.style.display = h.bleeding ? 'inline-flex' : 'none';
    if (d.poisonTag) d.poisonTag.style.display = h.poisoned ? 'inline-flex' : 'none';
    if (d.radWarnTag) d.radWarnTag.style.display = h.radiation >= 55 ? 'inline-flex' : 'none';
    if (d.armorResText) {
      const resSig = `${h.armorDurability > 0 ? 1 : 0}:${h.armorRadPct}:${h.armorBleedPct}:${h.armorPoisonPct}`;
      if (d.armorResText.dataset.sig !== resSig) {
        d.armorResText.dataset.sig = resSig;
        d.armorResText.textContent =
          h.armorDurability > 0
            ? `抗性：辐${h.armorRadPct}% · 血${h.armorBleedPct}% · 毒${h.armorPoisonPct}%`
            : '护甲失效 · 抗性 0%（难以硬抗异象）';
      }
      d.armorResText.style.color = h.armorDurability > 0 ? '#8fa898' : '#e0727a';
    }

    if (d.timeText) {
      const mm = String(Math.floor(h.raidTimeLeft / 60)).padStart(2, '0');
      const ss = String(h.raidTimeLeft % 60).padStart(2, '0');
      const tSig = `${mm}:${ss}`;
      if (d.timeText.dataset.sig !== tSig) {
        d.timeText.dataset.sig = tSig;
        d.timeText.innerHTML = `${pxIcon('clock', 12)} ${tSig}`;
      }
      d.timeText.style.color = h.raidTimeLeft < 60 ? '#e0636c' : 'var(--pz-amber)';
    }
    if (d.weatherText && h.weatherClock) {
      const wSig = `${h.weatherClock.timeStr}:${h.weatherClock.label}:${h.weatherClock.tempC}:${h.weatherClock.icon}`;
      if (d.weatherText.dataset.sig !== wSig) {
        d.weatherText.dataset.sig = wSig;
        d.weatherText.innerHTML = `${pxIcon(weatherIconName(h.weatherClock.icon), 12)} ${h.weatherClock.timeStr} ${h.weatherClock.label} ${h.weatherClock.tempC}°C`;
      }
    }
    if (d.weightText) {
      const wtSig = `${h.weightKg.toFixed(1)}/${h.maxWeightKg}`;
      if (d.weightText.dataset.sig !== wtSig) {
        d.weightText.dataset.sig = wtSig;
        d.weightText.innerHTML = `${pxIcon('weight', 12)} ${wtSig}kg`;
      }
      d.weightText.style.color = h.weightKg > h.maxWeightKg ? '#e0636c' : '#dce2e6';
    }

    if (d.extractCompass && h.nearestExtractInfo) {
      const arrows = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
      const norm = ((h.nearestExtractInfo.angle + Math.PI * 2) % (Math.PI * 2));
      const arrow = arrows[Math.round(norm / (Math.PI / 4)) % 8];
      const eSig = `${arrow}:${h.nearestExtractInfo.name}:${h.nearestExtractInfo.distMeters}`;
      if (d.extractCompass.dataset.sig !== eSig) {
        d.extractCompass.dataset.sig = eSig;
        d.extractCompass.innerHTML = `${pxIcon('compass', 13)} <span style="color:#a8e8ba;">${arrow}</span> ${h.nearestExtractInfo.name} <span style="font-family:var(--pz-mono); opacity:0.85;">(${h.nearestExtractInfo.distMeters}m)</span>`;
      }
    }

    if (d.districtBanner) {
      if (h.districtInfo) {
        d.districtBanner.style.display = 'block';
        d.districtBanner.style.color = h.districtInfo.color;
        d.districtBanner.style.borderColor = `${h.districtInfo.color}99`;
        d.districtBanner.textContent = `📍 ${h.districtInfo.icon} ${h.districtInfo.name}（${h.districtInfo.shortTag}）`;
      } else {
        d.districtBanner.style.display = 'none';
      }
    }

    if (d.terrainBanner) {
      if (h.terrainInfo) {
        d.terrainBanner.style.display = 'block';
        d.terrainBanner.style.color = h.terrainInfo.color;
        d.terrainBanner.style.borderColor = h.terrainInfo.color;
        d.terrainBanner.textContent = `${h.terrainInfo.icon} ${h.terrainInfo.name} · ${h.terrainInfo.effect}`;
      } else {
        d.terrainBanner.style.display = 'none';
      }
    }

    if (d.extractBanner && d.extractBannerTitle && d.extractBannerFill) {
      const showExt = Boolean(h.extractName && h.extractProgress > 0);
      d.extractBanner.style.display = showExt ? 'block' : 'none';
      if (showExt) {
        const rem = ((1 - h.extractProgress) * 5.5).toFixed(1);
        d.extractBannerTitle.innerHTML = `${pxIcon('extract', 13)} 正在撤离：${h.extractName} (${rem}s)`;
        d.extractBannerFill.style.width = `${h.extractProgress * 100}%`;
      }
    }

    if (d.channelBar && d.channelLabel && d.channelFill) {
      if (h.medUseProgress > 0) {
        d.channelBar.style.display = 'block';
        d.channelLabel.innerHTML = `${pxIcon('medkit', 12)} ${h.medUseLabel}`;
        d.channelFill.style.width = `${h.medUseProgress * 100}%`;
      } else if (h.reloadingProgress > 0) {
        d.channelBar.style.display = 'block';
        d.channelLabel.innerHTML = `${pxIcon('ammo', 12)} 正在装填弹匣...`;
        d.channelFill.style.width = `${h.reloadingProgress * 100}%`;
      } else {
        d.channelBar.style.display = 'none';
      }
    }

    if (d.promptBtn) {
      const showP = Boolean(h.nearbyPrompt && !modalOpen);
      d.promptBtn.style.display = showP ? 'block' : 'none';
      if (showP && d.promptBtn.dataset.sig !== h.nearbyPrompt) {
        d.promptBtn.dataset.sig = h.nearbyPrompt ?? '';
        d.promptBtn.innerHTML = `<span class="px-keycap px-keycap-left">F</span> ${h.nearbyPrompt}`;
      }
    }
    if (d.touchLootBtn) {
      d.touchLootBtn.classList.toggle('highlight-loot', Boolean(h.nearbyPrompt));
    }

    const isTouch = this.isTouchControlsEnabled();
    if (d.weaponBtn) {
      const clsMeta = h.weaponClass ? WEAPON_CLASS_META[h.weaponClass] : null;
      const condTag =
        h.weaponDurMax && h.weaponDurCur !== undefined
          ? ` (${h.weaponDurCur}/${h.weaponDurMax})`
          : h.weaponDurability < 95
            ? ` (${h.weaponDurability}%)`
            : '';
      const wSig = `${h.weaponJammed ? 1 : 0}:${h.weaponClass ?? ''}:${h.weaponName}:${h.weaponDurCur ?? h.weaponDurability}:${h.steadyAimLocked ? 1 : 0}:${h.weaponBurstTag}`;
      if (d.weaponBtn.dataset.sig !== wSig) {
        d.weaponBtn.dataset.sig = wSig;
        if (h.weaponJammed) {
          d.weaponBtn.innerHTML = isTouch
            ? `${pxIcon('warn', 12)} 卡壳`
            : `${pxIcon('warn', 13)} 武器卡壳 <span class="px-keycap">R</span>排障`;
        } else if (isTouch) {
          d.weaponBtn.innerHTML = `${pxIcon(clsMeta?.icon ?? 'gun', 12)} ${h.weaponName.slice(0, 4)}`;
        } else {
          const badge = clsMeta
            ? `<span class="wc-badge" style="color:${clsMeta.color};">${clsMeta.code}</span>`
            : '';
          const trait = h.weaponBurstTag
            ? `<span class="wc-trait-pill">${h.weaponBurstTag}</span>`
            : '';
          d.weaponBtn.innerHTML = `${pxIcon(clsMeta?.icon ?? 'gun', 14)} ${badge} <span>${h.weaponName}${condTag}</span> ${trait}<span class="px-keycap">Q</span>`;
        }
      }
      d.weaponBtn.classList.toggle('med-urgent-bleed', h.weaponJammed);
      d.weaponBtn.classList.toggle('steady-locked', h.steadyAimLocked && !h.weaponJammed);
    }
    if (d.ammoText) {
      const aSig = `${h.weaponJammed ? 1 : 0}:${h.mag}:${h.reserveAmmo}`;
      if (d.ammoText.dataset.sig !== aSig) {
        d.ammoText.dataset.sig = aSig;
        d.ammoText.innerHTML = h.weaponJammed
          ? isTouch
            ? '排障!'
            : `${pxIcon('wrench', 12)} 排障 <span class="px-keycap">R</span>`
          : isTouch
            ? `${h.mag}/${h.reserveAmmo}`
            : `${pxIcon('ammo', 12)} ${h.mag}/${h.reserveAmmo}<span class="px-keycap">R</span>`;
      }
    }
    if (d.ammoTierBtn) {
      const tSig = `${h.loadedAmmoTag}:${h.loadedAmmoColor}:${h.hasAltAmmo ? 1 : 0}`;
      if (d.ammoTierBtn.dataset.sig !== tSig) {
        d.ammoTierBtn.dataset.sig = tSig;
        d.ammoTierBtn.style.color = h.loadedAmmoColor;
        d.ammoTierBtn.style.borderColor = h.hasAltAmmo ? h.loadedAmmoColor : '';
        d.ammoTierBtn.innerHTML = isTouch
          ? h.loadedAmmoTag || '常规'
          : `${h.loadedAmmoTag || '常规'}<span class="px-keycap">T</span>`;
      }
    }
    if (d.smartMedBtn) {
      const sSig = `${h.smartMedIntent}:${h.medTotalCount}:${h.smartMedLabel}`;
      if (d.smartMedBtn.dataset.sig !== sSig) {
        d.smartMedBtn.dataset.sig = sSig;
        d.smartMedBtn.innerHTML = isTouch
          ? h.smartMedIntent === 'idle'
            ? `药(${h.medTotalCount})`
            : h.smartMedTouchLabel
          : `${pxIcon(h.smartMedIntent === 'bleed' ? 'bandage' : h.smartMedIntent === 'rad' || h.smartMedIntent === 'poison' ? 'antirad' : 'medkit', 13)} ${h.smartMedLabel}<span class="px-keycap">3</span>`;
      }
      const targetEl = isTouch ? d.touchMedWrap ?? d.smartMedBtn : d.smartMedBtn;
      targetEl.classList.toggle('med-urgent-bleed', h.smartMedIntent === 'bleed');
      targetEl.classList.toggle('med-urgent-rad', h.smartMedIntent === 'rad' || h.smartMedIntent === 'poison');
      targetEl.classList.toggle('med-urgent-heal', h.smartMedIntent === 'heal');
    }
    if (d.bandageBtn) {
      const bSig = String(h.bandageCount);
      if (d.bandageBtn.dataset.sig !== bSig) {
        d.bandageBtn.dataset.sig = bSig;
        d.bandageBtn.innerHTML = `${pxIcon('bandage', 13)} 止血×${h.bandageCount}<span class="px-keycap">4</span>`;
      }
      d.bandageBtn.classList.toggle('med-urgent-bleed', h.bleeding);
    }
    if (d.healHpBtn) {
      const hSig = String(h.healHpCount);
      if (d.healHpBtn.dataset.sig !== hSig) {
        d.healHpBtn.dataset.sig = hSig;
        d.healHpBtn.innerHTML = `${pxIcon('medkit', 13)} 回血×${h.healHpCount}<span class="px-keycap">5</span>`;
      }
      d.healHpBtn.classList.toggle('med-urgent-heal', h.hp < h.maxHp * 0.65);
    }
    if (d.radBtn) {
      const rdSig = `${h.poisoned ? 1 : 0}:${h.antiradCount}`;
      if (d.radBtn.dataset.sig !== rdSig) {
        d.radBtn.dataset.sig = rdSig;
        d.radBtn.innerHTML = `${pxIcon('antirad', 13)} ${h.poisoned ? '解毒' : '抗辐'}×${h.antiradCount}<span class="px-keycap">6</span>`;
      }
      d.radBtn.classList.toggle('med-urgent-rad', h.radiation >= 50 || h.poisoned);
    }
    if (d.grenBtn) {
      const gSig = String(h.grenadeCount);
      if (d.grenBtn.dataset.sig !== gSig) {
        d.grenBtn.dataset.sig = gSig;
        d.grenBtn.innerHTML = isTouch ? `雷(${h.grenadeCount})` : `${pxIcon('grenade', 13)} 手雷×${h.grenadeCount}<span class="px-keycap">G</span>`;
      }
    }
    if (d.flashBtn) {
      const fSig = String(h.flashbangCount);
      if (d.flashBtn.dataset.sig !== fSig) {
        d.flashBtn.dataset.sig = fSig;
        d.flashBtn.innerHTML = isTouch ? `闪(${h.flashbangCount})` : `${pxIcon('flash', 13)} 闪光×${h.flashbangCount}<span class="px-keycap">X</span>`;
      }
    }
    if (d.autopilotBtn) {
      const apSig = h.autopilotActive ? '1' : '0';
      if (d.autopilotBtn.dataset.sig !== apSig) {
        d.autopilotBtn.dataset.sig = apSig;
        d.autopilotBtn.innerHTML = h.autopilotActive
          ? `${pxIcon('ai_stop', 12)} 停止代打 <span class="px-keycap">P</span>`
          : `${pxIcon('ai_bot', 13)} AI代打 <span class="px-keycap">P</span>`;
      }
      d.autopilotBtn.classList.toggle('pz-btn-green', h.autopilotActive);
    }
    if (d.autopilotModeSelect && document.activeElement !== d.autopilotModeSelect) {
      if (d.autopilotModeSelect.value !== h.autopilotMode) {
        d.autopilotModeSelect.value = h.autopilotMode;
      }
    }
    if (d.autopilotBanner) {
      if (h.autopilotActive) {
        d.autopilotBanner.style.display = 'block';
        const modeTag = AUTOPILOT_MODE_META[h.autopilotMode]?.shortLabel ?? '正常';
        d.autopilotBanner.innerHTML = `${pxIcon('ai_bot', 13)} AI代打[${modeTag}] · ${h.autopilotStatus} <span class="px-keycap">P</span>`;
      } else {
        d.autopilotBanner.style.display = 'none';
      }
    }
    if (d.alarmBanner) {
      if (h.activeAlarm) {
        d.alarmBanner.style.display = 'block';
        d.alarmBanner.style.borderColor =
          h.activeAlarm.level === 'lockdown'
            ? '#ff2e4c'
            : h.activeAlarm.level === 'security'
              ? '#ff8b3d'
              : '#ffd24c';
        d.alarmBanner.style.color =
          h.activeAlarm.level === 'lockdown'
            ? '#ff98a4'
            : h.activeAlarm.level === 'security'
              ? '#ffd0a6'
              : '#fff0a6';
        d.alarmBanner.textContent = `${h.activeAlarm.label} (${h.activeAlarm.timeLeft}s)`;
      } else {
        d.alarmBanner.style.display = 'none';
      }
    }

    if (d.toastsBox) {
      d.toastsBox.innerHTML = h.toasts.map((t) => `<div class="toast-msg">${t}</div>`).join('');
    }

    this.syncRaidOverlayModals(h);
  }

  private detachPerkKeyHandler(): void {
    if (this.perkKeyHandler) {
      window.removeEventListener('keydown', this.perkKeyHandler);
      this.perkKeyHandler = null;
    }
  }

  private syncRaidOverlayModals(h: RaidHudState): void {
    const host = this.raidDom.modalHost;
    if (!host) return;

    if (h.pendingPerkChoices.length > 0) {
      const sig = `perk:${h.perksPickedCount}:${h.pendingPerkChoices.map((p) => p.id).join(',')}`;
      if (sig !== this.lastModalKey) {
        this.lastModalKey = sig;
        this.renderRoguelikePerkModal(host, h);
      }
      return;
    }
    this.detachPerkKeyHandler();

    if (!h.openContainer && !h.bagOpen && !h.bigMapOpen) {
      if (this.lastModalKey !== '') {
        host.innerHTML = '';
        this.lastModalKey = '';
      }
      return;
    }

    // Build deterministic signature so we only re-render DOM when items/inspection state changes,
    // updating only the progress bar width during smooth 60fps search-wheel scanning!
    const gridSig = (list: ItemStack[]) =>
      list.map((i) => `${i.uid}_${i.count}_${i.gridX ?? 0}_${i.gridY ?? 0}_${i.rotated ? 1 : 0}`).join(',');
    const selSig = this.selectedGridItem
      ? `${this.selectedGridItem.zone}:${this.selectedGridItem.uid}`
      : 'none';

    const loadoutSig = [
      this.save.loadout.primary?.uid ?? '',
      this.save.loadout.secondary?.uid ?? '',
      this.save.loadout.armor?.uid ?? '',
      this.save.loadout.backpack?.uid ?? '',
      this.save.loadout.artifact1?.uid ?? '',
      this.save.loadout.artifact2?.uid ?? ''
    ].join('|');

    if (h.openContainer) {
      this.activeOpenContainer = h.openContainer;
      const contSig = h.openContainer.items
        .map((i) => `${i.uid}_${i.count}_${i.inspected ? 1 : 0}_${i.gridX ?? 0}_${i.gridY ?? 0}_${i.rotated ? 1 : 0}`)
        .join(',');
      const sig = `loot:${h.openContainer.id}:s${h.searchingSlotIndex}:${contSig}:lo:${loadoutSig}:sb:${gridSig(this.save.safeBoxItems)}:bp:${gridSig(this.save.backpackItems)}:pk:${this.save.pocketSlots.length}:sel:${selSig}:v:${this.gridVersion}`;
      if (sig !== this.lastModalKey) {
        this.lastModalKey = sig;
        this.renderRaidLootModal(host, h);
      }
      const progBar = host.querySelector('#active-search-bar') as HTMLElement | null;
      if (progBar) {
        progBar.style.width = `${Math.round(h.searchSlotProgress * 100)}%`;
      }
      return;
    }
    this.activeOpenContainer = null;

    if (h.bagOpen) {
      const sig = `bag:lo:${loadoutSig}:sb:${gridSig(this.save.safeBoxItems)}:bp:${gridSig(this.save.backpackItems)}:pk:${this.save.pocketSlots.map((i) => `${i.uid}_${i.count}`).join(',')}:sel:${selSig}:v:${this.gridVersion}`;
      if (sig !== this.lastModalKey) {
        this.lastModalKey = sig;
        this.renderRaidBagModal(host);
      }
      return;
    }

    if (h.bigMapOpen) {
      if (this.lastModalKey !== 'bigmap') {
        this.lastModalKey = 'bigmap';
        this.renderBigMapModal(host);
      }
    }
  }

  private renderRoguelikePerkModal(host: HTMLElement, h: RaidHudState): void {
    this.detachPerkKeyHandler();
    const choices = h.pendingPerkChoices;
    const isOpening = h.perksPickedCount === 0;
    const ev = h.activeEvent;

    host.innerHTML = `
      <div class="raid-overlay-modal">
        <div class="loot-window perk-modal-window">
          <div style="text-align:center; margin-bottom:12px;">
            <div style="font-size:12px; font-weight:800; color:${ev?.color ?? '#ffd24c'}; letter-spacing:1px;">
              🗺️ ${h.zoneNameCn} · ${h.mapArchetype} ${ev ? `｜ ${ev.icon} ${ev.cnName}` : ''}
            </div>
            <h2 style="margin:6px 0 4px; font-size:21px; color:#f2f7f3;">
              ${isOpening ? '☢️ 禁区肉鸽开局 · 选择首项战术突变' : `🧬 突变 Lv.${h.perksPickedCount + 1} (∞无限叠加) · 战术三选一`}
            </h2>
            <div style="font-size:12px; color:#b2c4b6;">
              ${ev ? `${ev.description}（战斗已安全暂停，点击卡片或按键盘 1 / 2 / 3 选择）` : '战斗已安全暂停，请选择一项本局生效的肉鸽强化！'}
            </div>
            ${
              !isOpening
                ? `<div style="font-size:11px; color:#ffd27a; margin-top:5px;">
                    ⚠️ 选择后威胁升至 +${h.threatLevel + 1}：敌人更强且增援增多 ｜ 掉率同步提升（当前 ×${h.effectiveLootMult} / 本图上限 ×${h.lootMultCap}）
                  </div>`
                : ''
            }
          </div>

          <div class="perk-cards-grid">
            ${choices
              .map((p, idx) => {
                const rm = RARITY_META[p.rarity];
                const curStacks = h.activePerks.find((a) => a.def.id === p.id)?.stacks ?? 0;
                return `
                  <button class="perk-choice-card" data-pick-perk="${p.id}" style="border-color:${rm.border}; background:${rm.bg};">
                    <div class="perk-card-top">
                      <span class="perk-key-pill">[${idx + 1}]</span>
                      <span style="font-size:11px; font-weight:800; color:${rm.color};">${rm.label}</span>
                    </div>
                    <div class="perk-card-icon">${p.icon}</div>
                    <div class="perk-card-title" style="color:${rm.color};">${p.cnName}</div>
                    <div style="font-size:12px; font-weight:800; color:#ffd97a;">${p.summary}</div>
                    <div class="perk-card-desc">${p.detail}</div>
                    <div class="perk-card-foot">
                      ${curStacks > 0 ? `⬆️ 叠加强化 Lv.${curStacks} → Lv.${curStacks + 1}${curStacks >= p.maxStacks ? ' (突破上限∞)' : ''}` : `✨ 全新天赋 (可无限叠加∞)`}
                    </div>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      </div>
    `;

    const selectChoice = (id: string) => {
      this.detachPerkKeyHandler();
      this.engine.chooseRoguelikePerk(id);
    };

    host.querySelectorAll('[data-pick-perk]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectChoice((btn as HTMLElement).dataset.pickPerk!);
      });
    });

    this.perkKeyHandler = (e: KeyboardEvent) => {
      if (e.key === '1' && choices[0]) {
        e.preventDefault();
        selectChoice(choices[0].id);
      } else if (e.key === '2' && choices[1]) {
        e.preventDefault();
        selectChoice(choices[1].id);
      } else if (e.key === '3' && choices[2]) {
        e.preventDefault();
        selectChoice(choices[2].id);
      }
    };
    window.addEventListener('keydown', this.perkKeyHandler);
  }

  private renderRaidPaperdollPanelHtml(): string {
    const carryVal = [...this.save.safeBoxItems, ...this.save.backpackItems, ...this.save.pocketSlots].reduce(
      (s, i) => s + getStackValueRubles(i),
      0
    );
    const curW = getCurrentCarryWeightKg(this.save);
    const maxW = getMaxCarryWeightKg(this.save);
    const armorSt = this.save.loadout.armor;
    const armorDef = armorSt ? ITEMS[armorSt.itemId]?.armor : undefined;
    const suitCol = armorDef?.suitColor ?? '#48524a';
    const accCol = armorDef?.accentColor ?? '#2d3430';

    const pdSlot = (slotKey: keyof PlayerSave['loadout'], label: string, st: ItemStack | null) => {
      const def = st ? ITEMS[st.itemId] : null;
      const rm = def ? RARITY_META[def.rarity] : null;
      const sub =
        def && st
          ? def.weapon || def.armor || def.helmet || def.boots || def.gloves
            ? `耐久${getItemDurabilityNums(st).cur}/${getItemDurabilityNums(st).max}`
            : def.shortTag
          : '空位';
      return `
        <div class="paperdoll-slot" style="${rm ? `border-color:${rm.border}; background:${rm.bg};` : ''}">
          <div class="paperdoll-slot-lbl">${label}</div>
          ${
            def && st
              ? `<div class="paperdoll-slot-name" style="color:${rm!.color}; display:flex; align-items:center; gap:4px;" title="${def.cnName}">${pxItemIcon(def, 14)} <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0;">${def.cnName}</span></div>
                 <div class="paperdoll-slot-foot">
                   <span style="overflow:hidden; text-overflow:ellipsis;">${sub}</span>
                   <button class="paperdoll-unequip-btn" data-raid-unequip="${slotKey}">卸下</button>
                 </div>`
              : `<div class="paperdoll-slot-empty">点包内装备穿戴</div>`
          }
        </div>
      `;
    };

    const pocketCells = Array.from({ length: 4 }, (_, idx) => {
      const st = this.save.pocketSlots[idx];
      if (!st) {
        return `<div class="paperdoll-pocket-cell" style="opacity:0.45; cursor:default;"><span style="font-size:10px; color:#5d6870;">口袋${idx + 1}</span></div>`;
      }
      const def = ITEMS[st.itemId];
      if (!def) return '';
      const rm = RARITY_META[def.rarity];
      const isMed = Boolean(def.med);
      return `
        <div class="paperdoll-pocket-cell" ${isMed ? `data-bag-use-med="${st.uid}"` : `data-bag-pocket-safe="${st.uid}"`}
          style="border-color:${rm.border}; background:${rm.bg};"
          title="${def.cnName} · 点击${isMed ? '立即使用' : '移入安全箱'}">
          <span style="line-height:1;">${pxItemIcon(def, 20)}</span>
          <span style="font-size:9px; color:${rm.color}; font-weight:800; max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${def.cnName.slice(0, 5)}</span>
          <span style="font-size:8px; color:#9eb0bd;">${st.count > 1 ? `×${st.count}` : isMed ? '点用' : '存箱'}</span>
        </div>
      `;
    }).join('');

    return `
      <div class="paperdoll-panel">
        <div class="paperdoll-title-row">
          <strong style="color:#d6e0e6; display:inline-flex; align-items:center; gap:5px;">${pxIcon('shield', 12)} 潜行者装备</strong>
          <span style="color:var(--pz-amber); font-weight:800; font-family:var(--pz-mono);">₽${carryVal.toLocaleString()}</span>
          <span style="color:${curW > maxW ? '#e0636c' : '#9eb0bd'}; font-family:var(--pz-mono); display:inline-flex; align-items:center; gap:3px;">${pxIcon('weight', 11)} ${curW.toFixed(1)}/${maxW}kg</span>
        </div>

        <div class="paperdoll-stage">
          <div class="paperdoll-side-col">
            ${pdSlot('primary', `${pxIcon('gun', 10)} 主武器 [1]`, this.save.loadout.primary)}
            ${pdSlot('artifact1', `${pxIcon('dna', 10)} 神器槽 #1`, this.save.loadout.artifact1)}
          </div>

          <div class="paperdoll-figure-col" title="当前护甲与防化服外观">
            <svg viewBox="0 0 64 116" width="58" height="102" style="filter:drop-shadow(0 4px 8px rgba(0,0,0,0.6));">
              <!-- Gas Mask Helmet / Head -->
              <rect x="22" y="4" width="20" height="19" rx="4" fill="${accCol}" stroke="#7f919c" stroke-width="1.5"/>
              <rect x="25" y="10" width="6" height="5" rx="1" fill="#63f5ff" opacity="0.88"/>
              <rect x="33" y="10" width="6" height="5" rx="1" fill="#63f5ff" opacity="0.88"/>
              <rect x="28" y="17" width="8" height="5" rx="2" fill="#1e2429"/>
              <!-- Armored Torso & Shoulders -->
              <rect x="13" y="26" width="38" height="36" rx="5" fill="${suitCol}" stroke="#6c7e88" stroke-width="1.5"/>
              <rect x="20" y="30" width="24" height="24" rx="2" fill="${accCol}"/>
              <rect x="24" y="35" width="16" height="5" rx="1" fill="#3a454d"/>
              <rect x="24" y="43" width="16" height="5" rx="1" fill="#3a454d"/>
              <!-- Arms -->
              <rect x="5" y="29" width="8" height="32" rx="3" fill="${suitCol}" stroke="#54636b" stroke-width="1"/>
              <rect x="51" y="29" width="8" height="32" rx="3" fill="${suitCol}" stroke="#54636b" stroke-width="1"/>
              <!-- Tactical Belt -->
              <rect x="15" y="61" width="34" height="6" rx="1" fill="#29241d" stroke="#857554" stroke-width="1"/>
              <!-- Legs & Combat Boots -->
              <rect x="17" y="68" width="12" height="32" rx="3" fill="${accCol}" stroke="#4f5c63" stroke-width="1"/>
              <rect x="35" y="68" width="12" height="32" rx="3" fill="${accCol}" stroke="#4f5c63" stroke-width="1"/>
              <rect x="15" y="99" width="14" height="11" rx="2" fill="#1c2024"/>
              <rect x="35" y="99" width="14" height="11" rx="2" fill="#1c2024"/>
            </svg>
            <div style="font-size:9px; color:#8fa89b; text-align:center; line-height:1.25; font-family:var(--pz-mono);">
              ${
                armorDef && (armorSt?.durability ?? 0) > 0
                  ? `辐${Math.round(armorDef.radProtection * 100)}% 血${Math.round(armorDef.bleedProtection * 100)}%`
                  : '<span style="color:#e0727a;">无防护</span>'
              }
            </div>
          </div>

          <div class="paperdoll-side-col">
            ${pdSlot('secondary', `${pxIcon('pistol', 10)} 副武器 [2]`, this.save.loadout.secondary)}
            ${pdSlot('tertiary', `${pxIcon('gun', 10)} 备用武器 [Q]`, this.save.loadout.tertiary ?? null)}
            ${pdSlot('artifact2', `${pxIcon('dna', 10)} 神器槽 #2`, this.save.loadout.artifact2)}
          </div>
        </div>

        <div class="paperdoll-dual-row">
          ${pdSlot('armor', `${pxIcon('shield', 10)} 防弹衣`, this.save.loadout.armor)}
          ${pdSlot('helmet', `${pxIcon('shield', 10)} 头盔`, this.save.loadout.helmet ?? null)}
          ${pdSlot('backpack', `${pxIcon('bag', 10)} 战术背囊`, this.save.loadout.backpack)}
        </div>
        <div class="paperdoll-dual-row" style="grid-template-columns: repeat(2, minmax(0, 1fr));">
          ${pdSlot('boots', `${pxIcon('bolt', 10)} 战靴`, this.save.loadout.boots ?? null)}
          ${pdSlot('gloves', `${pxIcon('wrench', 10)} 手套`, this.save.loadout.gloves ?? null)}
        </div>

        <div>
          <div style="font-size:10px; font-weight:800; color:#9eb0bd; margin-bottom:4px; display:flex; align-items:center; gap:4px;">
            ${pxIcon('medkit', 11)} 战术口袋 (${this.save.pocketSlots.length}/4 · 医疗点用 / 杂物存箱)
          </div>
          <div class="paperdoll-pocket-strip">${pocketCells}</div>
        </div>
      </div>
    `;
  }

  private bindRaidPaperdollEvents(host: HTMLElement): void {
    host.querySelectorAll('[data-raid-unequip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = (btn as HTMLElement).dataset.raidUnequip as keyof PlayerSave['loadout'];
        if (this.engine.unequipLoadoutInRaid(slot)) {
          this.gridVersion++;
        }
      });
    });
    host.querySelectorAll('[data-bag-use-med]').forEach((c) => {
      c.addEventListener('click', () => this.engine.useSpecificMedItem((c as HTMLElement).dataset.bagUseMed!));
    });
    host.querySelectorAll('[data-bag-pocket-safe]').forEach((c) => {
      c.addEventListener('click', () =>
        this.engine.moveCarryItemToSafeBox((c as HTMLElement).dataset.bagPocketSafe!, 'pockets')
      );
    });
  }

  private renderRaidLootModal(host: HTMLElement, h: RaidHudState): void {
    const cont = h.openContainer!;
    const anyInspected = cont.items.some((i) => i.inspected);

    host.innerHTML = `
      <div class="raid-overlay-modal" id="loot-modal-backdrop">
        <div class="loot-window liminaut-window" style="width:min(1280px, 97vw);">
          <div class="liminaut-header">
            <div>
              <strong style="font-size:15px; color:#eef3f6;">🔍 搜刮废墟设施：${cont.nameCn}</strong>
              <span style="font-size:11px; color:#8d9ca6; margin-left:8px;">按 <strong>[F]</strong> 一键全拿 · 点空白处/关闭或移动退出 · 左侧可直接穿戴/卸下装备</span>
            </div>
            <div style="display:flex; gap:8px;">
              ${
                anyInspected
                  ? `<button class="pz-btn pz-btn-amber" id="btn-take-all">⚡ 一键全拿 (F)</button>`
                  : `<button class="pz-btn" id="btn-take-all" style="opacity:0.65;">🔍 鉴定中... (F 全拿)</button>`
              }
              <button class="pz-btn pz-btn-green" id="btn-close-loot">✕ 关闭</button>
            </div>
          </div>

          <div style="margin-top:8px;">
            ${this.renderSelectedGridToolbarHtml('raid')}
          </div>

          <div class="liminaut-cols-3">
            ${this.renderRaidPaperdollPanelHtml()}

            <div style="display:flex; flex-direction:column; gap:10px;">
              ${this.renderSpatialGridSectionHtml('safebox', 'raid')}
              ${this.renderSpatialGridSectionHtml('backpack', 'raid')}
            </div>

            <div style="display:flex; flex-direction:column; gap:10px;">
              ${this.renderContainerSpatialGridHtml(cont, h)}
            </div>
          </div>
        </div>
      </div>
    `;

    const closeLoot = () => {
      this.selectedGridItem = null;
      this.engine.closeOverlays();
    };
    host.querySelector('#btn-close-loot')?.addEventListener('click', closeLoot);
    host.querySelector('#loot-modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeLoot();
    });
    host.querySelector('#btn-take-all')?.addEventListener('click', () => {
      this.engine.lootAllInspectedFromOpenContainer();
    });

    this.bindRaidPaperdollEvents(host);
    this.bindSpatialGridEvents(host, 'raid');
  }

  private renderRaidBagModal(host: HTMLElement): void {
    host.innerHTML = `
      <div class="raid-overlay-modal" id="bag-modal-backdrop">
        <div class="loot-window liminaut-window" style="max-width:1060px;">
          <div class="liminaut-header">
            <div>
              <strong style="font-size:15px; color:#eef3f6;">🎒 战地人形装备、背包与安全箱</strong>
              <span style="font-size:11px; color:#8d9ca6; margin-left:8px;">点击包内武器/护甲/背囊/神器可直接穿戴 · 拖拽或按 [R] 旋转拼图整理</span>
            </div>
            <button class="pz-btn pz-btn-green" id="btn-close-bag">✕ 返回战斗 (Tab)</button>
          </div>

          <div style="margin-top:8px;">
            ${this.renderSelectedGridToolbarHtml('raid')}
          </div>

          <div class="liminaut-cols-2">
            ${this.renderRaidPaperdollPanelHtml()}

            <div style="display:flex; flex-direction:column; gap:10px;">
              ${this.renderSpatialGridSectionHtml('safebox', 'raid')}
              ${this.renderSpatialGridSectionHtml('backpack', 'raid')}
            </div>
          </div>
        </div>
      </div>
    `;

    const closeBag = () => {
      this.selectedGridItem = null;
      this.engine.closeOverlays();
    };
    host.querySelector('#btn-close-bag')?.addEventListener('click', closeBag);
    host.querySelector('#bag-modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeBag();
    });

    this.bindRaidPaperdollEvents(host);
    this.bindSpatialGridEvents(host, 'raid');
  }

  private renderBigMapModal(host: HTMLElement): void {
    const info = this.engine.getMapForBigOverlay();
    const archTitle = info.map ? ` · ${info.map.archetypeNameCn} (${info.map.width}×${info.map.height})` : '';

    host.innerHTML = `
      <div class="raid-overlay-modal">
        <div class="loot-window liminaut-window" style="max-width:620px; text-align:center;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; gap:8px; flex-wrap:wrap;">
            <strong style="font-size:14px; color:var(--pz-green); font-family:var(--pz-mono);">📟 КПК 战术全域地图${archTitle}</strong>
            <button class="pz-btn pz-btn-green" id="btn-close-map">关闭地图 (M)</button>
          </div>
          <canvas id="big-map-canvas" width="520" height="520" style="width:min(520px, 86vw); height:min(520px, 86vw); border:2px solid var(--pz-border-bright); border-radius:1px; background:#101316; image-rendering:pixelated;"></canvas>
          <div style="display:flex; justify-content:center; gap:10px; flex-wrap:wrap; font-size:11px; margin-top:10px; color:#c8d4cb;">
            <span>🔵 你的位置</span>
            <span style="color:#4dff88;">🟢 免费撤离点</span>
            <span style="color:#ffd24c;">🟡 付费撤离(₽3000)</span>
            <span style="color:#ffd24c;">★ 高价值建筑</span>
            <span style="color:#58c7ff;">🔒💳 刷卡密室(绿/蓝/红)</span>
            <span style="color:#78c8ff;">🌊 河道/沼泽</span>
            <span style="color:#c9985c;">🪵 木桥</span>
            <span style="color:#5cf2ff;">⚡ 异象</span>
          </div>
          <div style="display:flex; justify-content:center; gap:10px; flex-wrap:wrap; font-size:10px; margin-top:5px; color:#aab8ae;">
            <span style="color:#6bf29c;">■ 灌木(潜行)</span>
            <span style="color:#c49a6c;">■ 泥泞(减速)</span>
            <span style="color:#b8c4c9;">■ 瓦砾(冲刺响)</span>
            <span style="color:#d69964;">■ 铁丝网(刮伤)</span>
            <span style="color:#a4e838;">■ 毒液泄区(腐蚀)</span>
            <span style="color:#e6c04c;">■ 核尘热斑(强辐)</span>
          </div>
        </div>
      </div>
    `;

    host.querySelector('#btn-close-map')?.addEventListener('click', () => this.engine.closeOverlays());

    const cvs = host.querySelector('#big-map-canvas') as HTMLCanvasElement | null;
    if (cvs && info.map) {
      const g = cvs.getContext('2d')!;
      const m = info.map;
      const sc = cvs.width / m.width;
      g.imageSmoothingEnabled = false;
      g.fillStyle = '#121a15';
      g.fillRect(0, 0, cvs.width, cvs.height);

      if (info.terrainCanvas) {
        g.drawImage(info.terrainCanvas, 0, 0, cvs.width, cvs.height);
      } else {
        for (let y = 0; y < m.height; y++) {
          for (let x = 0; x < m.width; x++) {
            const t = m.tiles[y][x];
            if (t === 'water') g.fillStyle = '#1e4a57';
            else if (t === 'bridge') g.fillStyle = '#a87d4b';
            else if (t === 'road') g.fillStyle = '#43494d';
            else if (t === 'dirt') g.fillStyle = '#473c2e';
            else if (t === 'wall_brick' || t === 'wall_concrete') g.fillStyle = '#9aa89e';
            else if (t === 'floor_wood' || t === 'floor_tile') g.fillStyle = '#2d3830';
            else continue;
            g.fillRect(x * sc, y * sc, Math.ceil(sc), Math.ceil(sc));
          }
        }
      }

      // Draw Functional District Boundaries & Tactical Region Banners!
      if (m.districts && m.districts.length > 0) {
        g.save();
        for (const d of m.districts) {
          const rx = d.x0 * sc;
          const ry = d.y0 * sc;
          const rw = (d.x1 - d.x0) * sc;
          const rh = (d.y1 - d.y0) * sc;
          g.strokeStyle = `${d.accentColor}66`;
          g.lineWidth = d.slot === 'core' ? 1.8 : 1.1;
          g.setLineDash(d.slot === 'core' ? [5, 3] : [3, 4]);
          g.strokeRect(rx, ry, rw, rh);
          if (d.slot === 'core') {
            g.fillStyle = `${d.accentColor}14`;
            g.fillRect(rx, ry, rw, rh);
          }
        }
        g.setLineDash([]);
        for (const d of m.districts) {
          const lx =
            d.slot === 'core'
              ? ((d.x0 + d.x1) * 0.5) * sc
              : d.slot === 'nw' || d.slot === 'sw'
                ? (d.x0 + (d.x1 - d.x0) * 0.42) * sc
                : (d.x0 + (d.x1 - d.x0) * 0.58) * sc;
          const ly =
            d.slot === 'core'
              ? d.y0 * sc + 14
              : d.slot === 'nw' || d.slot === 'ne'
                ? d.y0 * sc + 18
                : d.y1 * sc - 22;
          const clampX = Math.max(76, Math.min(cvs.width - 76, lx));
          g.textAlign = 'center';
          g.font = 'bold 11px "Segoe UI", "PingFang SC", sans-serif';
          const titleText = `${d.icon} ${d.nameCn}`;
          const tw = Math.max(g.measureText(titleText).width, 92) + 12;
          g.fillStyle = 'rgba(8, 13, 10, 0.78)';
          g.fillRect(clampX - tw * 0.5, ly - 11, tw, 24);
          g.strokeStyle = `${d.accentColor}88`;
          g.lineWidth = 1;
          g.strokeRect(clampX - tw * 0.5, ly - 11, tw, 24);
          g.fillStyle = d.accentColor;
          g.fillText(titleText, clampX, ly);
          g.font = '9px "Segoe UI", "PingFang SC", sans-serif';
          g.fillStyle = '#d4e2d8';
          g.fillText(d.shortTag, clampX, ly + 10);
        }
        g.restore();
      }

      // On mega-maps (>24 buildings), label High-Value Vaults/Core Facilities to avoid text clutter!
      const highOnly = m.rooms.length > 24;
      const drawnLabels: Array<{ x: number; y: number }> = [];
      for (const r of m.rooms) {
        const cx = (r.x + r.w * 0.5) * sc;
        const cy = (r.y + r.h * 0.5) * sc;
        if (r.lockedCardTier) {
          const lCol =
            r.lockedCardTier === 'red' ? '#ff425c' : r.lockedCardTier === 'blue' ? '#45b8ff' : '#4dff88';
          g.strokeStyle = lCol;
          g.lineWidth = 2;
          g.strokeRect(r.x * sc, r.y * sc, r.w * sc, r.h * sc);
          g.fillStyle = lCol;
          g.fillRect(cx - 3, cy - 3, 6, 6);
        } else if (r.highValue) {
          g.fillStyle = '#ffd24c';
          g.fillRect(cx - 2, cy - 2, 4, 4);
        }
        if (highOnly && !r.highValue && !r.lockedCardTier) continue;
        if (!r.lockedCardTier && drawnLabels.some((p) => Math.abs(p.x - cx) < 58 && Math.abs(p.y - cy) < 14)) continue;
        drawnLabels.push({ x: cx, y: cy });
        const lx = Math.max(46, Math.min(cvs.width - 46, cx));
        const ly = cy + 3;
        g.font = 'bold 9px "Segoe UI", "PingFang SC", sans-serif';
        g.textAlign = 'center';
        const lbl = r.lockedCardTier ? `🔒${r.nameCn}` : r.highValue ? `★${r.nameCn}` : r.nameCn;
        const txtCol = r.lockedCardTier
          ? r.lockedCardTier === 'red'
            ? '#ff6b7e'
            : r.lockedCardTier === 'blue'
              ? '#66ccff'
              : '#6bff9c'
          : r.highValue
            ? '#ffd24c'
            : '#d8e8dc';
        g.fillStyle = 'rgba(0, 0, 0, 0.85)';
        g.fillText(lbl, lx + 1, ly + 1);
        g.fillStyle = txtCol;
        g.fillText(lbl, lx, ly);
      }

      // Draw Special Outdoor POI Crash Sites / Convoys!
      for (const poi of m.poiLabels) {
        const lx = Math.max(54, Math.min(cvs.width - 54, (poi.x / TILE_SIZE) * sc));
        const ly = Math.max(14, Math.min(cvs.height - 10, (poi.y / TILE_SIZE) * sc));
        g.fillStyle = '#ff9d3b';
        g.beginPath();
        g.arc((poi.x / TILE_SIZE) * sc, (poi.y / TILE_SIZE) * sc, 4, 0, Math.PI * 2);
        g.fill();
        g.font = 'bold 9px "Segoe UI", "PingFang SC", sans-serif';
        g.textAlign = 'center';
        g.fillStyle = 'rgba(0,0,0,0.82)';
        g.fillText(`${poi.icon}${poi.nameCn}`, lx + 1, ly - 5);
        g.fillStyle = '#ffbe66';
        g.fillText(`${poi.icon}${poi.nameCn}`, lx, ly - 6);
      }

      for (const a of m.anomalies) {
        const ax = (a.x / TILE_SIZE) * sc;
        const ay = (a.y / TILE_SIZE) * sc;
        const ox = (a.originX / TILE_SIZE) * sc;
        const oy = (a.originY / TILE_SIZE) * sc;
        // Faint dashed roam patrol perimeter
        g.save();
        g.strokeStyle = 'rgba(92, 242, 255, 0.25)';
        g.setLineDash([3, 3]);
        g.beginPath();
        g.arc(ox, oy, (a.roamRadius / TILE_SIZE) * sc, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);
        // Current live moving anomaly dot & velocity direction
        g.fillStyle = a.kind === 'acid' ? '#c8ff4d' : a.kind === 'vortex' ? '#e09eff' : '#5cf2ff';
        g.beginPath();
        g.arc(ax, ay, 4.5, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }

      for (const ext of m.extractions) {
        const ex = (ext.x / TILE_SIZE) * sc;
        const ey = (ext.y / TILE_SIZE) * sc;
        const labelX = Math.max(66, Math.min(cvs.width - 66, ex));
        const labelY = ey < 70 ? Math.max(14, ey - 10) : Math.min(cvs.height - 8, ey + 17);
        g.fillStyle = ext.costRubles > 0 ? '#ffd24c' : '#4dff88';
        g.beginPath();
        g.arc(ex, ey, 6, 0, Math.PI * 2);
        g.fill();
        g.font = 'bold 10px "Segoe UI", "PingFang SC", sans-serif';
        g.textAlign = 'center';
        g.fillStyle = 'rgba(0, 0, 0, 0.8)';
        g.fillText(ext.nameCn, labelX + 1, labelY + 1);
        g.fillStyle = ext.costRubles > 0 ? '#ffd24c' : '#4dff88';
        g.fillText(ext.nameCn, labelX, labelY);
      }

      const px = (info.px / TILE_SIZE) * sc;
      const py = (info.py / TILE_SIZE) * sc;
      g.fillStyle = '#3bf0ff';
      g.beginPath();
      g.arc(px, py, 5.5, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#fff';
      g.stroke();
    }
  }

  private renderAutoPilotReportCardHtml(r: AutoPilotRaidReport, expanded = false): string {
    const fmtTime = (sec: number) => {
      const m = Math.floor(sec / 60);
      const s = Math.floor(sec % 60);
      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    };
    const topDmg = Object.entries(r.damageBySource)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const evRows = r.events
      .map((ev) => {
        const col =
          ev.type === 'damage' || ev.type === 'downed' || ev.type === 'death'
            ? '#ff747d'
            : ev.type === 'swap' || ev.type === 'stuck'
              ? '#ffd966'
              : ev.type === 'extract' || ev.type === 'perk'
                ? '#72e39a'
                : '#b6c4cf';
        const hpStr = ev.hp !== undefined ? ` <span style="color:#8ea1ad;">[HP:${ev.hp}]</span>` : '';
        return `<div style="font-size:11px; font-family:var(--pz-mono); line-height:1.45; color:${col}; border-bottom:1px dashed rgba(255,255,255,0.06); padding:2px 0;">
          <span style="color:#6e808c;">[${fmtTime(ev.t)}]</span> <span style="color:#8fa3b0;">${ev.type}</span>${hpStr} ${ev.msg}
        </div>`;
      })
      .join('');

    return `
      <div class="ap-report-card" style="margin-top:14px; background:#0f1417; border:1px solid #2e404d; border-radius:2px; padding:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
          <div style="font-size:12px; font-weight:800; color:#7de2ff; display:flex; align-items:center; gap:5px;">
            ${pxIcon('ai_bot', 13)} AI代打战报与分析日志
            <span style="color:#7c8f9c; font-weight:600; font-family:var(--pz-mono);">· ${r.zoneName} · ${fmtTime(r.durationSec)}</span>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button class="pz-btn" data-ap-copy style="padding:4px 9px; font-size:11px;">📋 复制战报</button>
            <button class="pz-btn" data-ap-dl style="padding:4px 9px; font-size:11px;">💾 下载JSON</button>
            <button class="pz-btn" data-ap-toggle style="padding:4px 9px; font-size:11px;">${expanded ? '🔼 收起明细' : `📜 展开明细 (${r.events.length})`}</button>
          </div>
        </div>

        <div style="display:grid; grid-template-columns:repeat(4, minmax(0,1fr)); gap:6px; margin-top:9px; font-size:11px; font-family:var(--pz-mono);">
          <div style="background:#141b20; padding:5px 7px; border:1px solid #25313a;">开火 <strong style="color:#f5d57d;">${r.shotsFired}</strong></div>
          <div style="background:#141b20; padding:5px 7px; border:1px solid #25313a;">承伤 <strong style="color:#ff747d;">${r.damageTakenTotal}</strong></div>
          <div style="background:#141b20; padding:5px 7px; border:1px solid #25313a;">切枪 <strong style="color:#7de2ff;">${r.weaponSwaps}</strong> · 药 <strong>${r.medsUsed}</strong></div>
          <div style="background:#141b20; padding:5px 7px; border:1px solid #25313a;">卡位 <strong style="color:${r.stuckEvents > 0 ? '#ffd966' : '#72e39a'};">${r.stuckEvents}</strong> · 濒死 <strong style="color:${r.downedCount > 0 ? '#ff747d' : '#72e39a'};">${r.downedCount}</strong></div>
          <div style="background:#141b20; padding:5px 7px; border:1px solid #25313a; grid-column:span 2;">远程未开火 <strong style="color:${r.passiveNoFireSec >= 2 ? '#ff9854' : '#72e39a'};">${r.passiveNoFireSec.toFixed(1)}s</strong> · 压制后退未开火 <strong style="color:${r.backpedalUnderFireSec >= 1.5 ? '#ff747d' : '#72e39a'};">${r.backpedalUnderFireSec.toFixed(1)}s</strong></div>
          <div style="background:#141b20; padding:5px 7px; border:1px solid #25313a; grid-column:span 2;">搜刮 <strong>${r.containersLooted}</strong>箱(包${r.corpsesLooted}) · <strong>${r.visitedDistricts}</strong>区/<strong>${r.visitedRooms}</strong>房</div>
        </div>

        ${
          r.diagnostics.length > 0
            ? `<div style="margin-top:8px; padding:7px 9px; background:rgba(255,176,56,0.09); border:1px solid rgba(255,176,56,0.32); font-size:11px; color:#ffd78a; line-height:1.5;">
                ${r.diagnostics.map((d) => `<div>${d}</div>`).join('')}
              </div>`
            : `<div style="margin-top:8px; font-size:11px; color:#72e39a;">✅ 本局未检测到明显风控异常（无长时间未开火/反复卡位）。</div>`
        }

        ${
          topDmg.length > 0
            ? `<div style="margin-top:7px; display:flex; gap:6px; flex-wrap:wrap; font-size:11px; font-family:var(--pz-mono);">
                <span style="color:#8ea1ad;">主要承伤：</span>
                ${topDmg
                  .map(([src, amt]) => {
                    const pct = r.damageTakenTotal > 0 ? Math.round((amt / r.damageTakenTotal) * 100) : 0;
                    return `<span style="background:#1c1618; border:1px solid #44272c; padding:1px 6px; color:#ff9aa1;">${src} -${amt} (${pct}%)</span>`;
                  })
                  .join('')}
              </div>`
            : ''
        }

        <div data-ap-events style="display:${expanded ? 'block' : 'none'}; margin-top:8px; max-height:240px; overflow-y:auto; background:#090c0e; border:1px solid #222d35; padding:7px 9px;">
          ${evRows || '<div style="font-size:11px; color:#7c8f9c;">无事件记录</div>'}
        </div>
      </div>
    `;
  }

  private bindAutoPilotReportActions(host: HTMLElement, r: AutoPilotRaidReport): void {
    const copyBtn = host.querySelector('[data-ap-copy]') as HTMLButtonElement | null;
    const dlBtn = host.querySelector('[data-ap-dl]') as HTMLButtonElement | null;
    const toggleBtn = host.querySelector('[data-ap-toggle]') as HTMLButtonElement | null;
    const evBox = host.querySelector('[data-ap-events]') as HTMLElement | null;

    copyBtn?.addEventListener('click', async () => {
      const text = formatAutoPilotReportText(r);
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = '✅ 已复制战报';
      } catch {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        copyBtn.textContent = '✅ 已复制战报';
      }
      this.sound.playUiClick();
      setTimeout(() => {
        if (copyBtn.isConnected) copyBtn.textContent = '📋 复制战报';
      }, 1600);
    });

    dlBtn?.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(r, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pz-autopilot-${r.zoneId}-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      this.sound.playUiClick();
    });

    toggleBtn?.addEventListener('click', () => {
      if (!evBox) return;
      const open = evBox.style.display === 'none';
      evBox.style.display = open ? 'block' : 'none';
      toggleBtn.textContent = open ? '🔼 收起明细' : `📜 展开明细 (${r.events.length})`;
      this.sound.playUiClick();
    });
  }

  private openHelpManualModal(): void {
    document.getElementById('help-manual-modal')?.remove();
    let activeTab: 'controls' | 'raid' | 'upgrade' | 'base' = 'controls';
    const modal = document.createElement('div');
    modal.id = 'help-manual-modal';
    modal.className = 'raid-overlay-modal';
    modal.style.cssText = 'position:fixed; inset:0; z-index:999; display:flex; align-items:center; justify-content:center; padding:16px;';

    const draw = () => {
      const bodyHtml =
        activeTab === 'controls'
          ? `
            <div class="help-section">
              <div class="help-item"><strong>💻 电脑键鼠操作</strong><br>
                <code>WASD</code> 移动 · <code>Shift</code> 冲刺 · <code>鼠标左键</code> 瞄准射击 · <code>F / E</code> 开门搜刮/一键全拿 · <code>R</code> 换弹排障 · <code>T</code> 切换弹种（常规/穿甲）· <code>Q / 1 / 2</code> 切换主/副/备用武器 · <code>3 / H</code> 智能急救（<code>4</code> 止血 / <code>5</code> 回血 / <code>6</code> 抗辐解毒）· <code>G</code> 手雷 · <code>X</code> 闪光弹 · <code>B</code> 扔螺母冻异象 · <code>M</code> 大地图 · <code>Tab</code> 背包 · <code>P</code> 开关 AI 代打
              </div>
              <div class="help-item"><strong>📱 手机触控操作</strong><br>
                左摇杆走位（撞门自动推开）；右摇杆拖动 360° 瞄准连射（轻点自动锁敌点射）；右侧按钮一键开箱舔包。
              </div>
              <div class="help-item"><strong>🤖 AI 代打脚本模式</strong><br>
                支持三种模式：<strong>正常模式</strong>（自动搜刮战斗选天赋）、<strong>开始撤离模式</strong>（跳过搜箱沿途自卫直奔撤离点）、<strong>正常(手选天赋)</strong>（遇到天赋 3 选 1 暂停等你选择）。
              </div>
            </div>
          `
          : activeTab === 'raid'
            ? `
              <div class="help-section">
                <div class="help-item"><strong>🔍 搜刮与保险箱</strong><br>
                  搜刮保险箱/军火箱/敌人背包，鉴定出红/金/门卡/神器立刻拖入 <strong>🔒 安全箱</strong>，阵亡 100% 保留。
                </div>
                <div class="help-item"><strong>🔩 异象与采摘神器</strong><br>
                  电弧/强酸/引力异象会造成辐射、中毒、流血。采摘神器核需消耗体力并依赖护甲抗性，先按 <strong>[B] 扔免费螺母</strong>冻结异象 7 秒可大幅降低反噬。
                </div>
                <div class="help-item"><strong>🛣️ 特殊地形 & 刷卡密室</strong><br>
                  公路(+10%移速) / 灌木(草外互不可见/热成像透视) / 泥泞(减速) / 碎石(冲刺惊怪) / 铁丝网(重减速刮伤) / 毒液(中毒) / 核尘(辐射)。绿/蓝/红门禁卡极低概率掉落，刷卡开启高爆率密室。
                </div>
                <div class="help-item"><strong>🚨 警报物资、雷达干扰与濒死假血</strong><br>
                  高危物资可能触发三级警铃招来增援/Boss；靠近 Boss 会花屏干扰雷达；闪光弹需转身背闪。血量归零后进入 <strong>10 秒濒死假血</strong>（每秒扣 10%），使用急救包可抢救恢复。
                </div>
              </div>
            `
            : activeTab === 'upgrade'
              ? `
                <div class="help-section">
                  <div class="help-item"><strong>🔧 枪械单项属性强化 (Lv.0→10)</strong><br>
                    改枪工作台 → <strong>强化升级</strong>，可独立强化威力/射速/射程/精准/换弹/弹匣/降噪/机动 8 项属性（单属性最高 10 级），拆装配件不丢强化。
                  </div>
                  <div class="help-item"><strong>🧩 改装配件强化 (+0→+10)</strong><br>
                    每级提升配件所有正面属性 <strong>+8%</strong>（穿甲配件 +7 起额外 +1 穿甲）。支持强化已装与库存配件，拆装与一键最优适配均完整保留 +Lv。
                  </div>
                  <div class="help-item"><strong>✨ 神器 Lv.10 升级与九阶融合</strong><br>
                    九阶品质：<code>碎片 → 部件 → 残破 → 普通 → 精致 → 稀有 → 史诗 → 传说 → 创世</code>。<br>
                    • <strong>同阶融合</strong>：吞噬另一件同品阶神器 → 100% 升阶，<strong>保留两者最低 Lv</strong>。<br>
                    • <strong>材料升阶</strong>：消耗同阶神器 + 军工合金 + 卢布 → 100% 升阶，<strong>保留主神器 Lv</strong>。
                  </div>
                </div>
              `
              : `
                <div class="help-section">
                  <div class="help-item"><strong>⚡ 发电机 / 🔧 军工工作台 / 🌱 水培农场 / 🎯 战术靶场</strong><br>
                    • <strong>发电机</strong>：体力恢复 +10%/级，并提高工作台与农场战后额外产出率（Lv.2 起概率产出神器碎片）。<br>
                    • <strong>军工工作台</strong>：强化卢布消耗 -8%/级；每局结束后自动产部件、螺母、合金与穿甲弹。<br>
                    • <strong>水培农场</strong>：最大生命 +10/级；每局结束后自动产急救包、绷带与抗辐药。<br>
                    • <strong>战术靶场</strong>：负重 +4kg/级、散布 -5%/级、换弹 +4%/级。
                  </div>
                  <div class="help-item"><strong>🔒 安全箱 / 📡 雷达站 / 🏥 医疗床 / 📦 军火库</strong><br>
                    提供安全箱网格扩容（最高 5×4）、神器/保险箱雷达指引、基础最大生命与大仓库容量扩建。
                  </div>
                </div>
              `;

      modal.innerHTML = `
        <div class="panel-card" style="width:min(760px, 95vw); max-height:88vh; overflow-y:auto; padding:18px; border-color:#4b6778;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px;">
            <strong style="font-size:16px; color:#eef5fa;">❓ 口袋禁区 · 生存与系统帮助手册</strong>
            <button class="pz-btn pz-btn-green" id="btn-close-help" style="font-size:12px;">✕ 关闭</button>
          </div>
          <div class="help-tabs">
            <button class="filter-pill ${activeTab === 'controls' ? 'active' : ''}" data-help-tab="controls">🎮 操作与AI模式</button>
            <button class="filter-pill ${activeTab === 'raid' ? 'active' : ''}" data-help-tab="raid">🗺️ 搜打撤与地形</button>
            <button class="filter-pill ${activeTab === 'upgrade' ? 'active' : ''}" data-help-tab="upgrade">⚡ 强化与神器融合</button>
            <button class="filter-pill ${activeTab === 'base' ? 'active' : ''}" data-help-tab="base">🏗️ 基地建设</button>
          </div>
          ${bodyHtml}
        </div>
      `;

      modal.querySelector('#btn-close-help')?.addEventListener('click', () => {
        this.sound.playUiClick();
        modal.remove();
      });
      modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.remove();
      });
      modal.querySelectorAll('[data-help-tab]').forEach((b) => {
        b.addEventListener('click', () => {
          activeTab = (b as HTMLElement).dataset.helpTab as typeof activeTab;
          this.sound.playUiClick();
          draw();
        });
      });
    };

    draw();
    document.body.appendChild(modal);
  }

  private openAutoPilotLogHistoryModal(): void {
    document.getElementById('ap-history-modal')?.remove();
    const history = loadAutoPilotLogHistory();
    let selectedIdx = 0;

    const modal = document.createElement('div');
    modal.id = 'ap-history-modal';
    modal.className = 'raid-overlay-modal';
    modal.style.cssText = 'position:fixed; inset:0; z-index:999; display:flex; align-items:center; justify-content:center; padding:16px;';

    const draw = () => {
      const cur = history[selectedIdx] ?? null;
      modal.innerHTML = `
        <div class="panel-card" style="width:min(820px, 96vw); max-height:90vh; overflow-y:auto; padding:16px; border-color:#3d5668;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
            <strong style="font-size:15px; color:#eef3f6; display:flex; align-items:center; gap:6px;">${pxIcon('ai_bot', 14)} 最近 AI 代打战报（最多保留 5 局）</strong>
            <div style="display:flex; gap:6px;">
              ${history.length > 0 ? `<button class="pz-btn" id="ap-clear-all" style="font-size:11px; color:#ff9aa1;">🗑 清空</button>` : ''}
              <button class="pz-btn pz-btn-green" id="ap-close-modal" style="font-size:12px;">✕ 关闭</button>
            </div>
          </div>
          ${
            history.length === 0
              ? `<div style="padding:24px; text-align:center; color:#8ea1ad; font-size:13px;">暂无 AI 代打战报。进图按 <strong>[P]</strong> 开启代打后，结算时会自动生成分析日志。</div>`
              : `
                <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
                  ${history
                    .map((item, idx) => {
                      const badge =
                        item.outcome === 'extracted' ? '🟢' : item.outcome === 'kia' ? '🔴' : '🟡';
                      return `<button class="pz-btn ${idx === selectedIdx ? 'pz-btn-amber' : ''}" data-ap-idx="${idx}" style="font-size:11px; padding:4px 8px;">${badge} ${item.zoneName} · ${item.createdAt.slice(11, 16)}</button>`;
                    })
                    .join('')}
                </div>
                ${cur ? this.renderAutoPilotReportCardHtml(cur, true) : ''}
              `
          }
        </div>
      `;

      modal.querySelector('#ap-close-modal')?.addEventListener('click', () => {
        this.sound.playUiClick();
        modal.remove();
      });
      modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.remove();
      });
      modal.querySelector('#ap-clear-all')?.addEventListener('click', () => {
        clearAutoPilotLogHistory();
        modal.remove();
        this.renderBunker();
      });
      modal.querySelectorAll('[data-ap-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedIdx = Number((btn as HTMLElement).dataset.apIdx ?? 0);
          this.sound.playUiClick();
          draw();
        });
      });
      if (cur) {
        const card = modal.querySelector('.ap-report-card') as HTMLElement | null;
        if (card) this.bindAutoPilotReportActions(card, cur);
      }
    };

    draw();
    document.body.appendChild(modal);
  }

  // ===================== RAID EXTRACTION / KIA SUMMARY SCREEN =====================
  private renderSummary(): void {
    const s = this.lastSummary;
    if (!s) return;

    const mins = Math.floor(s.durationSec / 60);
    const secs = Math.floor(s.durationSec % 60);

    this.root.innerHTML = `
      <div class="bunker-screen" style="align-items:center; justify-content:center; padding:16px;">
        <div class="panel-card" style="width:min(760px, 96vw); max-height:94vh; overflow-y:auto; padding:20px; border-color:${s.extracted ? '#69c983' : 'var(--pz-red)'}; border-top:3px solid ${s.extracted ? '#69c983' : 'var(--pz-red)'};">
          <div style="text-align:center;">
            <div style="font-size:11px; font-weight:800; color:var(--pz-muted); font-family:var(--pz-mono); letter-spacing:0.8px;">${s.zone.ruName} · ${s.zone.cnName}</div>
            <h1 style="margin:6px 0; font-size:23px; color:${s.extracted ? '#69c983' : '#d95a63'}; letter-spacing:0.6px;">
              ${s.extracted ? '🟢 成功撤离禁区 · EXTRACTION COMPLETE' : '🔴 行动阵亡 · KILLED IN ACTION'}
            </h1>
            <div style="font-size:13px; color:#c8d4cb;">
              ${s.extracted ? `撤离通道：${s.extractName}` : s.deathReason ?? '倒在了禁区深处'}
            </div>
          </div>

          <div style="display:grid; grid-template-columns:repeat(2, 1fr); gap:10px; margin:16px 0;">
            <div class="slot-box" style="text-align:center;">
              <div class="slot-label">本局净带出战利品估值</div>
              <div style="font-size:22px; font-weight:900; color:var(--pz-amber); margin-top:4px;">+₽ ${s.lootedValue.toLocaleString()}</div>
            </div>
            <div class="slot-box" style="text-align:center;">
              <div class="slot-label">🔒 安全箱保底带回估值</div>
              <div style="font-size:22px; font-weight:900; color:var(--pz-cyan); margin-top:4px;">₽ ${s.safeBoxValue.toLocaleString()}</div>
            </div>
          </div>

          <div style="background:#101417; border:1px solid #2d363e; border-radius:1px; padding:11px; display:flex; justify-content:space-around; flex-wrap:wrap; gap:10px; font-size:12px; font-family:var(--pz-mono);">
            <span>🧟 击杀丧尸/变异体：<strong>${s.killsZombies}</strong></span>
            <span>🔫 击毙武装强盗：<strong>${s.killsBandits}</strong></span>
            <span>⏱ 行动耗时：<strong>${mins}分${secs}秒</strong></span>
            <span style="color:var(--pz-green);">🎖️ 经验：<strong>+${s.xpEarned} XP</strong></span>
          </div>

          ${
            s.highlightItems.length > 0
              ? `
            <div style="margin-top:14px;">
              <div style="font-size:12px; font-weight:800; color:var(--pz-amber); margin-bottom:8px;">
                ${s.extracted ? '🏆 本局带回高价值战利品清单：' : '🔒 安全箱为你抢救回来的宝贝：'}
              </div>
              <div class="item-grid">
                ${s.highlightItems
                  .map((hi) => {
                    const def = ITEMS[hi.itemId];
                    if (!def) return '';
                    const rm = RARITY_META[def.rarity];
                    return `
                      <div class="slot-box" style="background:${rm.bg}; border-color:${rm.border}; min-height:60px;">
                        <div style="font-size:12px; font-weight:800; color:${rm.color}; display:flex; align-items:center; gap:5px;">${pxItemIcon(def, 15)} <span>${def.cnName} ${hi.count > 1 ? `×${hi.count}` : ''}</span></div>
                        <div style="display:flex; justify-content:space-between; font-size:11px; margin-top:4px;">
                          <span style="color:var(--pz-amber);">₽${(def.price * hi.count).toLocaleString()}</span>
                          ${hi.inSafeBox ? `<span style="color:var(--pz-cyan);">🔒安全箱</span>` : ''}
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </div>
          `
              : ''
          }

          ${s.autopilotReport ? this.renderAutoPilotReportCardHtml(s.autopilotReport, false) : ''}

          <div style="display:flex; justify-content:center; gap:10px; margin-top:18px; flex-wrap:wrap;">
            <button class="pz-btn pz-btn-green" id="btn-sum-bunker" style="padding:10px 22px; font-size:14px;">🏠 返回地堡整备入库</button>
            ${
              s.extracted
                ? `<button class="pz-btn pz-btn-amber" id="btn-sum-sell" style="padding:10px 18px; font-size:13px;">💰 一键变卖杂物并返回地堡</button>`
                : ''
            }
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-sum-bunker')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.showBunker(
        s.extracted
          ? `🎉 成功从【${s.zone.cnName}】撤离！可点击“一键卸货”或找酒保出售战利品！`
          : '已返回安全地堡，整备装备后再次出发吧！'
      );
    });

    this.root.querySelector('#btn-sum-sell')?.addEventListener('click', () => {
      this.sellAllValuables();
    });

    if (s.autopilotReport) {
      const card = this.root.querySelector('.ap-report-card') as HTMLElement | null;
      if (card) this.bindAutoPilotReportActions(card, s.autopilotReport);
    }
  }
}

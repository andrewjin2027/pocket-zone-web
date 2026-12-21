import { TILE_SIZE } from '../assets/PixelSprites';
import { RaidInputSnapshot } from '../core/RaidInput';
import {
  EffectiveWeaponStats,
  countReserveAmmo,
  getBackpackGridDims
} from '../core/SaveManager';
import { countOccupiedGridCells } from '../core/SpatialGrid';
import { getDistrictAtTile } from '../data/districts';
import { ITEMS } from '../data/items';
import { AutoPilotLogger, AutoPilotRaidReport } from './AutoPilotLogger';
import { GeneratedRaidMap, doesTileBlockBullets, isTileWalkable } from './MapGenerator';
import {
  EnemyKind,
  ExtractionPoint,
  LootContainer,
  PlayerSave,
  RoguelikePerkDef
} from '../types/game';

export type AutoPilotMode = 'normal' | 'extract' | 'normal_pause_perk';

export const AUTOPILOT_MODE_META: Record<
  AutoPilotMode,
  { label: string; shortLabel: string; desc: string }
> = {
  normal: {
    label: '正常模式',
    shortLabel: '正常',
    desc: '深度搜刮探索、自动战斗与自动选天赋'
  },
  extract: {
    label: '开始撤离模式',
    shortLabel: '撤离',
    desc: '跳过搜箱舔包，沿途自卫躲避并直奔撤离点'
  },
  normal_pause_perk: {
    label: '正常模式(手选天赋)',
    shortLabel: '手选天赋',
    desc: '正常探索战斗，但遇到天赋3选1时暂停等你选择'
  }
};

const AP_MODE_STORAGE_KEY = 'pocket_zone_autopilot_mode_v1';

export function loadAutoPilotMode(): AutoPilotMode {
  try {
    const raw = localStorage.getItem(AP_MODE_STORAGE_KEY);
    if (raw === 'normal' || raw === 'extract' || raw === 'normal_pause_perk') {
      return raw;
    }
  } catch {
    // ignore
  }
  return 'normal';
}

export function saveAutoPilotMode(mode: AutoPilotMode): void {
  try {
    localStorage.setItem(AP_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
}

export interface BotEnemyView {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  angle?: number;
  aimWindupTimer?: number;
  hp: number;
  maxHp: number;
  blindTimer: number;
  visible: boolean;
}

export interface BotBulletView {
  x: number;
  y: number;
  vx: number;
  vy: number;
  fromBandit: boolean;
}

export interface BotThrownView {
  kind: 'bolt' | 'grenade' | 'flashbang';
  x: number;
  y: number;
  timer: number;
  fromEnemy?: boolean;
}

export interface BotContext {
  dt: number;
  elapsed: number;
  px: number;
  py: number;
  aimAngle: number;
  hp: number;
  maxHp: number;
  stamina: number;
  radiation: number;
  bleeding: boolean;
  poisoned: boolean;
  medTimer: number;
  reloadTimer: number;
  weaponJammed: boolean;
  raidTimeLeft: number;
  activeMag: number;
  activeEff: EffectiveWeaponStats | null;
  loadedAmmoId?: string;
  hasBackupWeaponWithAmmo: boolean;
  hasLongRangeBackup?: boolean;
  hasBagWeaponWithAmmo: boolean;
  medTotalCount: number;
  hpMedCount?: number;
  armorDur?: number;
  isDowned?: boolean;
  flashbangCount: number;
  grenadeCount: number;
  openContainer: LootContainer | null;
  pendingPerkChoices: RoguelikePerkDef[];
  map: GeneratedRaidMap;
  save: PlayerSave;
  enemies: BotEnemyView[];
  enemyBullets?: BotBulletView[];
  thrown: BotThrownView[];
  hasLineOfSight: (x0: number, y0: number, x1: number, y1: number) => boolean;
  canUnlockDoorTile: (tx: number, ty: number) => boolean;
  lootSafeItem: (uid: string) => void;
  lootAllContainer: () => void;
  autoPackBackpack: () => void;
  closeOverlays: () => void;
  choosePerk: (perkId: string) => void;
  equipBackupWeaponFromBag: () => boolean;
  swapToLongRangeWeapon?: () => boolean;
}

export interface BotDecision {
  input: RaidInputSnapshot;
  aimAngle: number;
  statusText: string;
}

export class RaidAutoPilot {
  private path: Array<{ tx: number; ty: number }> = [];
  private pathIndex = 0;
  private pathRecalcTimer = 0;
  private targetGoalKey = '';
  // Reusable zero-allocation Weighted A* buffers (eliminates 560KB/call GC stutter!)
  private pfCap = 0;
  private pfStamp = 1;
  private pfClosedStamp = new Int32Array(0);
  private pfOpenStamp = new Int32Array(0);
  private pfParent = new Int32Array(0);
  private pfG = new Int32Array(0);
  private pfHeapNodes = new Int32Array(0);
  private pfHeapF = new Int32Array(0);
  private lastCheckX = 0;
  private lastCheckY = 0;
  private stuckTimer = 0;
  private combatStuckTimer = 0;
  private lastCombatX = 0;
  private lastCombatY = 0;
  private stuckStrikes: Record<string, number> = {};
  private strafeDir = 1;
  private strafeSwitchTimer = 1.4;
  private escapeLockTimer = 0;
  private lockedEscX = 0;
  private lockedEscY = 0;
  private smoothMoveX = 0;
  private smoothMoveY = 0;
  private perkDelayTimer = 0;
  private lootedCount = 0;
  private corpsesLootedCount = 0;
  private packedAtFill = false;
  private lastOpenContId: string | null = null;
  private lootReviewTimer = 0;
  private safeStashCooldown = 0;
  private triedSafeUids = new Set<string>();
  private fullContainerHits = 0;
  private lootedAndReadyToClose = false;
  private fireTapToggle = false;
  private fireTapTimer = 0;
  private throwCooldown = 0;
  private boltCooldown = 0;
  private swapCooldown = 0;
  private medRequestCooldown = 0;
  private lastEmergencyLogAt = -999;
  private lastEvadeLogAt = -999;
  private ignoredContainerIds = new Set<string>();
  private visitedRoomIds = new Set<number>();
  private visitedDistrictSlots = new Set<string>();
  public readonly logger = new AutoPilotLogger();
  public mode: AutoPilotMode = loadAutoPilotMode();
  public statusText = '深度战术初始化中';

  public setMode(mode: AutoPilotMode): void {
    this.mode = mode;
    saveAutoPilotMode(mode);
    this.targetGoalKey = '';
    this.pathRecalcTimer = 0;
  }

  public reset(): void {
    this.path = [];
    this.pathIndex = 0;
    this.pathRecalcTimer = 0;
    this.targetGoalKey = '';
    this.lastCheckX = 0;
    this.lastCheckY = 0;
    this.stuckTimer = 0;
    this.combatStuckTimer = 0;
    this.lastCombatX = 0;
    this.lastCombatY = 0;
    this.stuckStrikes = {};
    this.strafeDir = 1;
    this.strafeSwitchTimer = 1.4;
    this.escapeLockTimer = 0;
    this.lockedEscX = 0;
    this.lockedEscY = 0;
    this.smoothMoveX = 0;
    this.smoothMoveY = 0;
    this.perkDelayTimer = 0;
    this.lootedCount = 0;
    this.corpsesLootedCount = 0;
    this.packedAtFill = false;
    this.lastOpenContId = null;
    this.lootReviewTimer = 0;
    this.safeStashCooldown = 0;
    this.triedSafeUids.clear();
    this.fullContainerHits = 0;
    this.lootedAndReadyToClose = false;
    this.fireTapToggle = false;
    this.fireTapTimer = 0;
    this.throwCooldown = 0;
    this.boltCooldown = 0;
    this.swapCooldown = 0;
    this.medRequestCooldown = 0;
    this.lastEmergencyLogAt = -999;
    this.lastEvadeLogAt = -999;
    this.ignoredContainerIds.clear();
    this.visitedRoomIds.clear();
    this.visitedDistrictSlots.clear();
    this.logger.reset();
    this.statusText = '深度战术规划中';
  }

  public getExplorerCounts(): {
    containersLooted: number;
    corpsesLooted: number;
    visitedRooms: number;
    visitedDistricts: number;
  } {
    return {
      containersLooted: this.lootedCount,
      corpsesLooted: this.corpsesLootedCount,
      visitedRooms: this.visitedRoomIds.size,
      visitedDistricts: this.visitedDistrictSlots.size
    };
  }

  public buildRaidReport(params: {
    zoneId: string;
    zoneName: string;
    outcome: 'extracted' | 'kia' | 'mia';
    outcomeReason: string;
    durationSec: number;
    killsZombies: number;
    killsBandits: number;
    killsBoss: number;
  }): AutoPilotRaidReport {
    return this.logger.buildReport({
      ...params,
      ...this.getExplorerCounts()
    });
  }

  public step(ctx: BotContext, baseSnap: RaidInputSnapshot): BotDecision {
    const out: RaidInputSnapshot = {
      ...baseSnap,
      moveX: 0,
      moveY: 0,
      sprint: false,
      firingHeld: false,
      fireJustPressed: false,
      reloadJustPressed: false,
      interactJustPressed: false,
      bagJustPressed: false,
      swapWeaponJustPressed: false,
      smartMedJustPressed: false,
      bandageJustPressed: false,
      healHpJustPressed: false,
      antiradJustPressed: false,
      grenadeJustPressed: false,
      flashbangJustPressed: false,
      boltJustPressed: false,
      mapJustPressed: false,
      escapeJustPressed: false
    };

    let aimAngle = ctx.aimAngle;
    this.pathRecalcTimer = Math.max(0, this.pathRecalcTimer - ctx.dt);
    this.strafeSwitchTimer -= ctx.dt;
    this.escapeLockTimer = Math.max(0, this.escapeLockTimer - ctx.dt);
    this.fireTapTimer -= ctx.dt;
    this.throwCooldown = Math.max(0, this.throwCooldown - ctx.dt);
    this.boltCooldown = Math.max(0, this.boltCooldown - ctx.dt);
    this.swapCooldown = Math.max(0, this.swapCooldown - ctx.dt);
    this.medRequestCooldown = Math.max(0, this.medRequestCooldown - ctx.dt);

    // Track visited rooms & functional districts to drive genuine deep multi-district exploration!
    const curTx = Math.floor(ctx.px / TILE_SIZE);
    const curTy = Math.floor(ctx.py / TILE_SIZE);
    const curRoomId = ctx.map.roomIds[curTy]?.[curTx] ?? -1;
    if (curRoomId >= 0) this.visitedRoomIds.add(curRoomId);
    const curDist = getDistrictAtTile(ctx.map.districts, curTx, curTy);
    if (curDist) this.visitedDistrictSlots.add(curDist.slot);
    if (this.strafeSwitchTimer <= 0) {
      this.strafeDir *= -1;
      this.strafeSwitchTimer = 1.1 + Math.random() * 1.1;
    }

    // 1. Auto-pick Roguelike Perk (or pause and let player pick in 'normal_pause_perk' mode!)
    if (ctx.pendingPerkChoices.length > 0) {
      if (this.mode === 'normal_pause_perk') {
        this.perkDelayTimer = 0;
        this.statusText = '⏸ 天赋3选1：等待你手动选择...';
        this.logger.recordState(ctx.elapsed, this.statusText, ctx.dt, ctx.hp);
        return { input: out, aimAngle, statusText: this.statusText };
      }
      this.statusText = this.mode === 'extract' ? '🧬 快速选天赋并继续撤离...' : '🧬 挑选肉鸽强化中...';
      this.perkDelayTimer += ctx.dt;
      const pickDelay = this.mode === 'extract' ? 0.25 : 0.85;
      if (this.perkDelayTimer >= pickDelay) {
        this.perkDelayTimer = 0;
        const priority = [
          'perk_reactive_shield',
          'perk_vampire',
          'perk_hollow_point',
          'perk_armor_piercer',
          'perk_fast_hands',
          'perk_ghost_step',
          'perk_eagle_eye'
        ];
        const best =
          priority.map((id) => ctx.pendingPerkChoices.find((p) => p.id === id)).find(Boolean) ??
          ctx.pendingPerkChoices[0];
        if (best) {
          ctx.choosePerk(best.id);
          this.logger.recordPerk(ctx.elapsed, best.cnName);
        }
      }
      this.logger.recordState(ctx.elapsed, this.statusText, ctx.dt, ctx.hp);
      return { input: out, aimAngle, statusText: this.statusText };
    }
    this.perkDelayTimer = 0;

    // Track visible & immediate threats
    const visibleEnemies = ctx.enemies
      .filter((e) => e.visible)
      .map((e) => ({ e, d: Math.hypot(e.x - ctx.px, e.y - ctx.py) }))
      .sort((a, b) => a.d - b.d);

    const hasClearBulletPath = (x0: number, y0: number, x1: number, y1: number): boolean => {
      const dist = Math.hypot(x1 - x0, y1 - y0);
      const steps = Math.ceil(dist / 10);
      if (steps <= 1) return true;
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const tx = Math.floor((x0 + (x1 - x0) * t) / TILE_SIZE);
        const ty = Math.floor((y0 + (y1 - y0) * t) / TILE_SIZE);
        const tile = ctx.map.tiles[ty]?.[tx];
        if (!tile || doesTileBlockBullets(tile)) return false;
      }
      return true;
    };

    // Prefer the closest visible enemy that actually has an unobstructed bullet path (avoids dumping mags into sandbags/furniture/corners!)
    const inThreatRange = visibleEnemies.filter((x) => x.d < 390);
    const clearThreat = inThreatRange.find((x) => {
      const ang = Math.atan2(x.e.y - ctx.py, x.e.x - ctx.px);
      const mx = ctx.px + Math.cos(ang) * 20;
      const my = ctx.py + Math.sin(ang) * 20;
      return hasClearBulletPath(mx, my, x.e.x, x.e.y);
    });
    const immediateThreat = clearThreat?.e ?? inThreatRange[0]?.e ?? null;
    const closeDanger = visibleEnemies.find((x) => x.d < 195)?.e ?? null;

    // 2. Smart Open Container Looting (paced deliberately so viewer can clearly see every looted item!)
    if (ctx.openContainer) {
      if (closeDanger || this.mode === 'extract') {
        this.lootReviewTimer = 0;
        this.lootedAndReadyToClose = false;
        ctx.closeOverlays();
      } else {
        const cont = ctx.openContainer;
        if (this.lastOpenContId !== cont.id) {
          this.lastOpenContId = cont.id;
          this.lootReviewTimer = 0;
          this.safeStashCooldown = 0.45;
          this.triedSafeUids.clear();
          this.lootedAndReadyToClose = false;
          this.lootedCount++;
          if (cont.kind === 'corpse_bag' || cont.id.startsWith('boss_loot_')) {
            this.corpsesLootedCount++;
          }
          this.logger.log(ctx.elapsed, 'loot', `开启容器: ${cont.nameCn} (${cont.items.length}件)`, {
            hp: ctx.hp,
            x: ctx.px,
            y: ctx.py
          });
        }
        this.safeStashCooldown = Math.max(0, this.safeStashCooldown - ctx.dt);

        // Move revealed Mythic/Legendary/Keycard/Artifact items into Safe Box ONCE each (never loop forever if Safe Box is full!)
        if (this.safeStashCooldown <= 0 && !this.lootedAndReadyToClose) {
          const rareItem = cont.items.find((st) => {
            if (!st.inspected || this.triedSafeUids.has(st.uid)) return false;
            const def = ITEMS[st.itemId];
            return Boolean(
              def &&
                (def.rarity === 'mythic' ||
                  def.rarity === 'legendary' ||
                  def.category === 'keycard' ||
                  def.category === 'artifact')
            );
          });
          if (rareItem) {
            this.triedSafeUids.add(rareItem.uid);
            const def = ITEMS[rareItem.itemId];
            const prevCount = cont.items.length;
            this.statusText = `🔒 存入安全箱：${def?.cnName ?? '珍稀物资'}`;
            ctx.lootSafeItem(rareItem.uid);
            if (cont.items.length < prevCount) {
              this.safeStashCooldown = 0.4;
              return { input: out, aimAngle, statusText: this.statusText };
            }
            // Safe Box is full / shape doesn't fit — fall through cleanly instead of freezing!
            this.logger.log(
              ctx.elapsed,
              'loot',
              `安全箱空间不足，跳过直存: ${def?.cnName ?? rareItem.itemId}`,
              { hp: ctx.hp }
            );
          }
        }

        const allRevealed = cont.items.every((i) => i.inspected);
        if (cont.items.length === 0) {
          this.lootReviewTimer += ctx.dt;
          this.statusText = `✅ 已搜空：${cont.nameCn}`;
          if (this.lootReviewTimer >= 0.45) {
            this.lootReviewTimer = 0;
            this.lootedAndReadyToClose = false;
            ctx.closeOverlays();
            this.ignoredContainerIds.add(cont.id);
          }
        } else if (this.lootedAndReadyToClose) {
          this.lootReviewTimer += ctx.dt;
          this.statusText = `📦 背包已满，保留剩余物资：${cont.nameCn}`;
          if (this.lootReviewTimer >= 0.55) {
            this.lootReviewTimer = 0;
            this.lootedAndReadyToClose = false;
            this.ignoredContainerIds.add(cont.id);
            ctx.closeOverlays();
          }
        } else if (allRevealed) {
          this.lootReviewTimer += ctx.dt;
          const remain = Math.max(0, 1.25 - this.lootReviewTimer);
          this.statusText = `👀 查看物资：${cont.nameCn} (${remain.toFixed(1)}s后拿取)`;
          if (this.lootReviewTimer >= 1.25) {
            this.lootReviewTimer = 0;
            this.statusText = `♻️ 价值取舍&整理：${cont.nameCn}`;
            ctx.lootAllContainer();
            ctx.autoPackBackpack();
            if (!ctx.openContainer || ctx.openContainer.items.length === 0) {
              this.ignoredContainerIds.add(cont.id);
              this.fullContainerHits = 0;
            } else {
              this.fullContainerHits++;
              this.lootedAndReadyToClose = true;
              this.logger.log(
                ctx.elapsed,
                'loot',
                `容器未完全装下 (${cont.nameCn} 剩${ctx.openContainer.items.length}件, 连续受限:${this.fullContainerHits})`,
                { hp: ctx.hp }
              );
            }
          }
        } else {
          this.lootReviewTimer = 0;
          this.statusText = `🔍 鉴定搜刮：${cont.nameCn}`;
        }
        return { input: out, aimAngle, statusText: this.statusText };
      }
    } else {
      this.lootReviewTimer = 0;
      this.lootedAndReadyToClose = false;
    }

    // 3. Survival Priority: Smart Healing (don't lock yourself out of shooting/sprinting with non-critical meds mid-duel!)
    const hasHpMed = (ctx.hpMedCount ?? ctx.medTotalCount) > 0;
    const hpRatio = ctx.maxHp > 0 ? ctx.hp / ctx.maxHp : 0;
    const inPointBlankDuel = Boolean(
      immediateThreat && Math.hypot(immediateThreat.x - ctx.px, immediateThreat.y - ctx.py) < 150
    );
    const criticalHeal = Boolean(ctx.isDowned) || (hpRatio < 0.45 && hasHpMed) || ctx.poisoned;
    const nonCriticalHeal =
      !inPointBlankDuel &&
      ((ctx.bleeding && ctx.medTotalCount > 0) ||
        (ctx.radiation >= 54 && ctx.medTotalCount > 0) ||
        (hpRatio < 0.62 && hasHpMed));
    const needsMed =
      ctx.medTimer <= 0 &&
      this.medRequestCooldown <= 0 &&
      ctx.medTotalCount > 0 &&
      (criticalHeal || nonCriticalHeal);
    if (needsMed) {
      out.smartMedJustPressed = true;
      this.medRequestCooldown = ctx.isDowned ? 0.35 : 0.9;
      this.logger.recordMed(
        ctx.elapsed,
        `触发智能急救 (HP:${Math.round(ctx.hp)}/${Math.round(ctx.maxHp)}${ctx.isDowned ? ' 濒死' : ''}${ctx.bleeding ? ' 流血' : ''}${ctx.poisoned ? ' 中毒' : ''}${ctx.radiation >= 54 ? ' 高辐射' : ''})`,
        ctx.hp
      );
    }

    // 4. Weapon Maintenance: Unjam / Reload / Swap Secondary OR Backpack Weapon when empty!
    const reserve = ctx.activeEff ? countReserveAmmo(ctx.save, ctx.activeEff.caliber) : 0;
    const activeCompletelyDry = !ctx.activeEff || (ctx.activeMag <= 0 && reserve <= 0);
    if (activeCompletelyDry) {
      if (ctx.hasBackupWeaponWithAmmo) {
        out.swapWeaponJustPressed = true;
        this.statusText = '🔁 当前武器无弹，切换副武器!';
        this.logger.recordSwap(ctx.elapsed, '当前武器耗尽弹药，切换备用武器槽', ctx.hp);
      } else if (ctx.hasBagWeaponWithAmmo) {
        if (ctx.equipBackupWeaponFromBag()) {
          this.statusText = '🎒 主副无弹，已换装背包武器!';
          this.logger.recordSwap(ctx.elapsed, '主副武器耗尽，自动换装背包武器', ctx.hp);
        }
      }
    } else if (ctx.reloadTimer <= 0) {
      if (ctx.weaponJammed) {
        out.reloadJustPressed = true;
      } else if (ctx.activeEff && ctx.activeMag <= 0) {
        if (reserve > 0) {
          out.reloadJustPressed = true;
        }
      } else if (
        ctx.activeEff &&
        !immediateThreat &&
        ctx.activeMag < Math.ceil(ctx.activeEff.magSize * 0.4) &&
        reserve > 0
      ) {
        out.reloadJustPressed = true;
      }
    }

    // 5. Tactical Anti-Flashbang 180° Spin Dodge & Enemy Grenade Evade!
    const incomingFlash = ctx.thrown.find(
      (t) =>
        t.kind === 'flashbang' &&
        t.timer < 0.52 &&
        Math.hypot(t.x - ctx.px, t.y - ctx.py) < 350 &&
        ctx.hasLineOfSight(ctx.px, ctx.py, t.x, t.y)
    );
    if (incomingFlash) {
      // Turn 180 degrees away from the flashbang to pull off a clean "背闪"!
      aimAngle = Math.atan2(ctx.py - incomingFlash.y, ctx.px - incomingFlash.x);
      this.statusText = '🕶️ 战术转身背闪中!';
      out.moveX = Math.cos(aimAngle);
      out.moveY = Math.sin(aimAngle);
      out.sprint = ctx.stamina > 20;
      return { input: out, aimAngle, statusText: this.statusText };
    }
    const incomingGrenade = ctx.thrown.find(
      (t) => t.kind === 'grenade' && t.fromEnemy && Math.hypot(t.x - ctx.px, t.y - ctx.py) < 165
    );
    if (incomingGrenade) {
      const escAng = Math.atan2(ctx.py - incomingGrenade.y, ctx.px - incomingGrenade.x);
      const esc = this.pickBestOpenEscapeVector(ctx, escAng);
      out.moveX = esc.x;
      out.moveY = esc.y;
      out.sprint = ctx.stamina > 8;
      this.statusText = '💣 躲避敌方手雷爆点!';
      this.logger.recordState(ctx.elapsed, this.statusText, ctx.dt, ctx.hp);
      this.applyMoveSmoothing(out, ctx.dt);
      return { input: out, aimAngle, statusText: this.statusText };
    }

    // Compute ammo & emergency retreat flags BEFORE combat so losing fights ALWAYS disengage instead of dying!
    const outOfAmmo =
      ctx.activeMag <= 0 &&
      reserve <= 0 &&
      !ctx.hasBackupWeaponWithAmmo &&
      !ctx.hasBagWeaponWithAmmo;
    // Emergency retreat has NO crate-count gate and checks ACTUAL HP-healing medkits (not bandages/antirad)!
    const lowHpEmergency =
      (hpRatio < 0.44 && !hasHpMed) ||
      (hpRatio < 0.25 && !ctx.isDowned) ||
      Boolean(ctx.isDowned && !hasHpMed);
    if (lowHpEmergency && ctx.elapsed - this.lastEmergencyLogAt >= 4.0) {
      this.lastEmergencyLogAt = ctx.elapsed;
      this.logger.log(
        ctx.elapsed,
        'escape',
        `触发保命撤离 (HP:${Math.round(ctx.hp)}/${Math.round(ctx.maxHp)}, 急救包:${ctx.hpMedCount ?? ctx.medTotalCount}, 濒死:${ctx.isDowned ? '是' : '否'})`,
        { hp: ctx.hp, x: ctx.px, y: ctx.py }
      );
    }
    const threatAcrossWater = (e: BotEnemyView): boolean => {
      const steps = 6;
      for (let s = 1; s < steps; s++) {
        const fx = ctx.px + ((e.x - ctx.px) * s) / steps;
        const fy = ctx.py + ((e.y - ctx.py) * s) / steps;
        const t = ctx.map.tiles[Math.floor(fy / TILE_SIZE)]?.[Math.floor(fx / TILE_SIZE)];
        if (t === 'water') return true;
      }
      return false;
    };

    // 6. Real-Time 60 FPS Combat Engagement & Kiting (skipped when out of ammo / emergency retreating!)
    const shouldFightThreat =
      Boolean(immediateThreat) &&
      !outOfAmmo &&
      !lowHpEmergency &&
      ctx.raidTimeLeft >= 110 &&
      !(
        immediateThreat &&
        threatAcrossWater(immediateThreat) &&
        immediateThreat.kind !== 'bandit' &&
        immediateThreat.kind !== 'exo_sniper' &&
        immediateThreat.kind !== 'spitter_zombie' &&
        immediateThreat.kind !== 'boss_warlord' &&
        Math.hypot(immediateThreat.x - ctx.px, immediateThreat.y - ctx.py) >
          (ctx.activeEff?.rangePx ?? 320) * 0.88
      );

    if (shouldFightThreat && immediateThreat) {
      const rawDx = immediateThreat.x - ctx.px;
      const rawDy = immediateThreat.y - ctx.py;
      const dist = Math.hypot(rawDx, rawDy) || 1;
      const wClass = ctx.activeEff?.weaponClass;
      const ammoTier = ctx.loadedAmmoId ? ITEMS[ctx.loadedAmmoId]?.ammoTier : undefined;
      const ammoSpeedMult = ammoTier?.speedMult ?? 1.0;
      const projSpeed = Math.max(220, (ctx.activeEff?.projectileSpeed ?? 780) * ammoSpeedMult);
      const isSlug = ctx.loadedAmmoId === 'ammo_12g_ap20';
      const evx = immediateThreat.vx ?? 0;
      const evy = immediateThreat.vy ?? 0;

      // 3-step Terrain- & Wall-Aware Velocity Intercept Lead Prediction (saves ammo across mud/corners!)
      const pred = this.predictEnemyIntercept(ctx, immediateThreat, projSpeed, wClass);
      const predX = pred.x;
      const predY = pred.y;

      // Check real bullet clearance from actual muzzle (20px ahead) against walls, doors, sandbags & furniture!
      const rawAng = Math.atan2(rawDy, rawDx);
      const muzzleRawX = ctx.px + Math.cos(rawAng) * 20;
      const muzzleRawY = ctx.py + Math.sin(rawAng) * 20;
      const rawShotClear = hasClearBulletPath(muzzleRawX, muzzleRawY, immediateThreat.x, immediateThreat.y);

      const leadAng = Math.atan2(predY - ctx.py, predX - ctx.px);
      const muzzleLeadX = ctx.px + Math.cos(leadAng) * 20;
      const muzzleLeadY = ctx.py + Math.sin(leadAng) * 20;
      const leadShotClear = hasClearBulletPath(muzzleLeadX, muzzleLeadY, predX, predY);

      // Don't aim into a brick corner at the predicted point — fall back to direct body if only direct is clear!
      const enemySpeed = Math.hypot(evx, evy);
      const useLead = leadShotClear && enemySpeed > 8;
      const targetX = useLead ? predX : immediateThreat.x;
      const targetY = useLead ? predY : immediateThreat.y;
      const shotClear = useLead ? leadShotClear : rawShotClear;
      const dx = targetX - ctx.px;
      const dy = targetY - ctx.py;
      const targetAng = Math.atan2(dy, dx);
      aimAngle = targetAng;

      const isRanged =
        immediateThreat.kind === 'bandit' ||
        immediateThreat.kind === 'exo_sniper' ||
        immediateThreat.kind === 'spitter_zombie' ||
        immediateThreat.kind === 'boss_warlord';
      const isBoss = immediateThreat.kind === 'boss_butcher' || immediateThreat.kind === 'boss_warlord';

      // Auto-swap from buckshot shotgun to an equipped mid/long-range weapon when outranged by bandits/snipers!
      if (
        this.swapCooldown <= 0 &&
        isRanged &&
        wClass === 'shotgun' &&
        !isSlug &&
        dist > 185 &&
        ctx.hasLongRangeBackup &&
        ctx.swapToLongRangeWeapon?.()
      ) {
        this.swapCooldown = 1.6;
        const nx = rawDx / dist;
        const ny = rawDy / dist;
        const perpX = -ny * this.strafeDir;
        const perpY = nx * this.strafeDir;
        out.moveX = perpX * 0.9 + nx * 0.25;
        out.moveY = perpY * 0.9 + ny * 0.25;
        out.sprint = ctx.stamina > 14;
        this.statusText = '🔁 遭远程压制，切换中远距武器反击!';
        this.logger.recordSwap(
          ctx.elapsed,
          `遭远程敌人(${immediateThreat.kind})距${Math.round(dist)}px压制，切至中远距武器`,
          ctx.hp
        );
        this.logger.recordState(ctx.elapsed, this.statusText, ctx.dt, ctx.hp);
        this.applyMoveSmoothing(out, ctx.dt);
        return { input: out, aimAngle, statusText: this.statusText };
      }

      // Class-aware effective-range ammo discipline:
      // Shotguns push close (~145px, or ~225px with AP-20 slugs); Snipers fire comfortably from afar!
      // IMPORTANT: Never refuse to return fire while actively outranged by a gunman/spitter!
      const baseRange = ctx.activeEff?.rangePx ?? 360;
      const maxFireRange =
        wClass === 'shotgun'
          ? isSlug
            ? Math.max(225, baseRange * 1.15)
            : Math.min(165, Math.max(125, baseRange * 0.92))
          : wClass === 'pistol' || wClass === 'smg'
            ? baseRange * 1.18
            : wClass === 'sniper'
              ? baseRange * 1.38
              : baseRange * 1.28;
      const inEffectiveRange = dist <= maxFireRange;
      const canReturnFire =
        isRanged &&
        (wClass === 'shotgun'
          ? dist <= 275
          : dist <= Math.max(360, baseRange * 1.45));
      const allowedToShoot = inEffectiveRange || canReturnFire;

      // Detect wall/riverbank corner pin during strafing and flip direction cleanly!
      if (Math.hypot(ctx.px - this.lastCombatX, ctx.py - this.lastCombatY) < 5) {
        this.combatStuckTimer += ctx.dt;
        if (this.combatStuckTimer > 0.9) {
          this.combatStuckTimer = 0;
          this.strafeDir *= -1;
          this.logger.recordStuck(ctx.elapsed, `战斗横移卡位，反转方向 (vs ${immediateThreat.kind})`, ctx.px, ctx.py);
        }
      } else {
        this.lastCombatX = ctx.px;
        this.lastCombatY = ctx.py;
        this.combatStuckTimer = 0;
      }

      // Strict Aim-Before-Fire Lock (tighter against fast lateral dodgers afar; snappier when enemies rush head-on!)
      let aimDiff = targetAng - ctx.aimAngle;
      while (aimDiff > Math.PI) aimDiff -= Math.PI * 2;
      while (aimDiff < -Math.PI) aimDiff += Math.PI * 2;
      const absAimErr = Math.abs(aimDiff);
      const baseLock =
        wClass === 'sniper' ? 0.075 : wClass === 'shotgun' || wClass === 'smg' ? 0.145 : 0.105;
      const toPlayerDot =
        enemySpeed > 12
          ? ((ctx.px - immediateThreat.x) * evx + (ctx.py - immediateThreat.y) * evy) / (dist * enemySpeed)
          : 1;
      const highLateralDodge = dist > 230 && enemySpeed > 55 && Math.abs(toPlayerDot) < 0.45;
      const lockThreshold =
        isRanged && dist < 165
          ? Math.max(baseLock, 0.19)
          : highLateralDodge
            ? baseLock * 0.68
            : dist > 220
              ? baseLock * 0.78
              : baseLock;
      const isAimLocked = absAimErr <= lockThreshold;

      this.statusText = !shotClear
        ? isRanged
          ? '⚡ 疾跑绕开掩体寻找射界!'
          : '🛡️ 绕开掩体寻找射界 (省弹)'
        : !allowedToShoot
          ? '🏃 拉近有效射程 (省弹)'
          : !isAimLocked
            ? useLead
              ? '🎯 预判锁定移动目标...'
              : '🎯 转身锁定目标中...'
            : isBoss
              ? '☠️ 预判风筝首领交火!'
              : isRanged && wClass === 'shotgun' && !isSlug && dist > 95
                ? '🔥 压制还击并斜向突进!'
                : isRanged
                  ? '⚡ 高速横移对枪压制!'
                  : useLead
                    ? '🔫 预判走位点射清剿'
                    : '🔫 走位风筝清剿变异体';

      // Fire when bullet path is clear + (within optimal range OR returning fire against ranged enemy) + barrel aligned!
      if (
        shotClear &&
        allowedToShoot &&
        isAimLocked &&
        ctx.reloadTimer <= 0 &&
        !ctx.weaponJammed &&
        ctx.medTimer <= 0 &&
        ctx.activeMag > 0
      ) {
        if (ctx.activeEff?.automatic) {
          out.firingHeld = true;
        } else if (this.fireTapTimer <= 0) {
          this.fireTapToggle = !this.fireTapToggle;
          out.fireJustPressed = true;
          out.firingHeld = true;
          this.fireTapTimer = Math.max(0.11, (ctx.activeEff?.fireRate ?? 0.25) * 0.65);
        }
      }

      // Throw flashbang at clustered enemies or dangerous ranged bandits/bosses!
      if (
        this.throwCooldown <= 0 &&
        ctx.flashbangCount > 0 &&
        immediateThreat.blindTimer <= 0 &&
        dist > 145 &&
        dist < 255 &&
        (isBoss || (isRanged && visibleEnemies.length >= 2))
      ) {
        out.flashbangJustPressed = true;
        this.throwCooldown = 8.0;
      }

      // Smart Open-Space Kiting & Swarm Breakaway (never backs blindly into gunfire or corners!)
      const nx = rawDx / dist;
      const ny = rawDy / dist;
      const perpX = -ny * this.strafeDir;
      const perpY = nx * this.strafeDir;
      const acrossWater = threatAcrossWater(immediateThreat);
      // True Multi-Directional Encirclement Check:
      // NEVER panic-flee from 2 enemies standing in front! Only break away when attacked from 2+ flanks (angle spread >= 110°) with >= 3 close enemies, OR a 5+ mob rushing in!
      const closeEnemies = visibleEnemies.filter((x) => x.d < 245);
      let maxAngleSpread = 0;
      for (let i = 0; i < closeEnemies.length; i++) {
        const a1 = Math.atan2(closeEnemies[i].e.y - ctx.py, closeEnemies[i].e.x - ctx.px);
        for (let j = i + 1; j < closeEnemies.length; j++) {
          const a2 = Math.atan2(closeEnemies[j].e.y - ctx.py, closeEnemies[j].e.x - ctx.px);
          let diff = Math.abs(a1 - a2);
          if (diff > Math.PI) diff = Math.PI * 2 - diff;
          if (diff > maxAngleSpread) maxAngleSpread = diff;
        }
      }
      const isSwarmed =
        wClass === 'shotgun'
          ? (closeEnemies.length >= 4 && maxAngleSpread >= 2.27 && ctx.hp < ctx.maxHp * 0.72) ||
            closeEnemies.length >= 6
          : (closeEnemies.length >= 3 && maxAngleSpread >= 1.92) || closeEnemies.length >= 5;
      const unableToFire =
        ctx.reloadTimer > 0 || ctx.weaponJammed || ctx.medTimer > 0 || Boolean(ctx.isDowned);

      // Check real-time incoming bullet trajectories & pre-fire enemy windup telegraphs!
      const bulletDodge = this.computeBulletDodgeVector(ctx, hasClearBulletPath);
      const windupThreat = visibleEnemies.find((x) => {
        const e = x.e;
        if (
          e.kind !== 'exo_sniper' &&
          e.kind !== 'bandit' &&
          e.kind !== 'boss_warlord' &&
          e.kind !== 'spitter_zombie'
        ) {
          return false;
        }
        if ((e.aimWindupTimer ?? 0) <= 0 || (e.aimWindupTimer ?? 0) > (e.kind === 'exo_sniper' ? 0.62 : 0.44)) {
          return false;
        }
        const angToPlayer = Math.atan2(ctx.py - e.y, ctx.px - e.x);
        const eAng = e.angle ?? angToPlayer;
        let diff = angToPlayer - eAng;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        return Math.abs(diff) < 0.42 && hasClearBulletPath(e.x, e.y, ctx.px, ctx.py);
      })?.e ?? null;

      // Don't let an old melee escape-lock keep the bot retreating straight backwards away from a lone gunman!
      if (isRanged && !isSwarmed && !unableToFire) {
        this.escapeLockTimer = 0;
      }
      // Class-aware preferred kiting distance: Shotguns hold point-blank & blast aggressively; Snipers stay far back!
      const closePressure =
        wClass === 'shotgun'
          ? dist < (isSlug ? 85 : 54)
          : wClass === 'sniper'
            ? dist < 215
            : dist < (isRanged ? 145 : 175);
      const wantsCloser =
        wClass === 'shotgun'
          ? dist > (isSlug ? 195 : 112)
          : wClass === 'sniper'
            ? false
            : dist > (wClass === 'pistol' || wClass === 'smg' ? 205 : 265);

      if (bulletDodge) {
        // HIGHEST evasion priority: weave perpendicular out of an incoming bullet's live collision course!
        out.moveX = bulletDodge.x;
        out.moveY = bulletDodge.y;
        out.sprint = ctx.medTimer <= 0 && ctx.stamina > 8;
        this.statusText = '🛡️ 预判弹道轨迹，侧闪规避!';
        if (ctx.elapsed - this.lastEvadeLogAt >= 4.0) {
          this.lastEvadeLogAt = ctx.elapsed;
          this.logger.log(ctx.elapsed, 'combat', '预判来袭弹道，疾跑侧闪规避伤害', { hp: ctx.hp });
        }
      } else if (unableToFire) {
        const coverVec = this.findNearestHardCoverVector(ctx, immediateThreat, hasClearBulletPath);
        if (coverVec) {
          out.moveX = coverVec.x;
          out.moveY = coverVec.y;
          out.sprint = ctx.medTimer <= 0 && ctx.stamina > 12;
          this.statusText = ctx.medTimer > 0 ? '🧱 借掩体急救!' : '🧱 闪入掩体换弹/排障!';
        } else {
          const esc = this.pickBestOpenEscapeVector(ctx, Math.atan2(-ny, -nx));
          out.moveX = esc.x;
          out.moveY = esc.y;
          out.sprint = ctx.medTimer <= 0 && ctx.stamina > 12;
          this.statusText = ctx.isDowned
            ? '💔 濒死脱离战线抢救!'
            : ctx.medTimer > 0
              ? '➕ 边拉扯躲避边急救!'
              : ctx.weaponJammed
                ? '⚠️ 卡壳拉开距离排障!'
                : '🔄 换弹战术拉扯中!';
        }
      } else if (windupThreat && (windupThreat.kind === 'exo_sniper' || ctx.hp < ctx.maxHp * 0.72 || wClass !== 'shotgun')) {
        // Pre-fire anticipation: enemy is actively winding up a shot aimed right at us!
        const coverVec = this.findNearestHardCoverVector(ctx, windupThreat, hasClearBulletPath);
        if (coverVec) {
          out.moveX = coverVec.x;
          out.moveY = coverVec.y;
          out.sprint = ctx.stamina > 10;
          this.statusText = windupThreat.kind === 'exo_sniper' ? '🧱 预判狙击激光，闪入掩体!' : '🧱 预判敌方开枪，借掩体规避!';
        } else {
          const wAng = Math.atan2(ctx.py - windupThreat.y, ctx.px - windupThreat.x);
          const wx = Math.cos(wAng);
          const wy = Math.sin(wAng);
          const dodge = this.pickBetterPerpSide(ctx, wx, wy);
          out.moveX = dodge.x;
          out.moveY = dodge.y;
          out.sprint = ctx.stamina > 10;
          this.statusText = windupThreat.kind === 'exo_sniper' ? '⚡ 横移躲避狙击锁定!' : '⚡ 预判枪线，横移闪避!';
        }
        if (ctx.elapsed - this.lastEvadeLogAt >= 4.0) {
          this.lastEvadeLogAt = ctx.elapsed;
          this.logger.log(
            ctx.elapsed,
            'combat',
            `预判敌方(${windupThreat.kind})开火前摇，执行闪避/入掩体`,
            { hp: ctx.hp }
          );
        }
      } else if (
        isSwarmed ||
        (!isRanged && closePressure && this.combatStuckTimer > 0.25) ||
        (dist < (wClass === 'shotgun' ? (isSlug ? 68 : 48) : 125) && !isRanged)
      ) {
        const esc = this.pickBestOpenEscapeVector(ctx, Math.atan2(-ny, -nx));
        out.moveX = esc.x;
        out.moveY = esc.y;
        out.sprint = (isSwarmed || dist < (wClass === 'shotgun' ? 54 : 130)) && ctx.stamina > 12;
        if (isSwarmed) {
          this.statusText = '🏃 遭多向围攻，向开阔处突围!';
        }
      } else if (!shotClear && !acrossWater) {
        // Enemy is behind sandbag / furniture / doorway corner — strafe briskly to peek an angle!
        out.moveX = perpX * 0.92 + nx * 0.18;
        out.moveY = perpY * 0.92 + ny * 0.18;
        if (isRanged && ctx.stamina > 18) out.sprint = true;
      } else if (!inEffectiveRange && !acrossWater) {
        if (wClass === 'shotgun' && isRanged) {
          // Sprint-charge diagonally into devastating buckshot range while returning suppressing fire!
          out.moveX = nx * 0.78 + perpX * 0.62;
          out.moveY = ny * 0.78 + perpY * 0.62;
          out.sprint = ctx.stamina > 10;
        } else {
          out.moveX = nx * 0.85 + perpX * (isRanged ? 0.52 : 0.22);
          out.moveY = ny * 0.85 + perpY * (isRanged ? 0.52 : 0.22);
          if ((wClass === 'shotgun' && ctx.stamina > 20) || (isRanged && ctx.stamina > 22)) {
            out.sprint = true;
          }
        }
      } else if (acrossWater && dist > (ctx.activeEff?.rangePx ?? 320) * 0.85) {
        // Don't stand on a riverbank staring at an enemy out of range: move sideways along bank toward bridge!
        out.moveX = perpX;
        out.moveY = perpY;
      } else if (closePressure) {
        if (isRanged && wClass !== 'shotgun') {
          // Never walk straight backwards eating bullets! Sprint-strafe hard laterally to dodge shots while firing!
          out.moveX = perpX * 0.92 - nx * 0.35;
          out.moveY = perpY * 0.92 - ny * 0.35;
          out.sprint = ctx.stamina > 14;
          this.statusText = wClass === 'sniper' ? '⚡ 横移拉开狙击射界!' : '⚡ 高速横移躲弹反击!';
        } else if (isRanged && wClass === 'shotgun') {
          // Keep circling aggressively at point-blank instead of backing away!
          out.moveX = perpX * 0.95 - nx * 0.12;
          out.moveY = perpY * 0.95 - ny * 0.12;
          out.sprint = ctx.stamina > 18;
        } else {
          const esc = this.pickBestOpenEscapeVector(
            ctx,
            Math.atan2(-ny * 0.85 + perpY * 0.55, -nx * 0.85 + perpX * 0.55)
          );
          out.moveX = esc.x;
          out.moveY = esc.y;
          out.sprint = dist < (wClass === 'sniper' ? 165 : 115) && ctx.stamina > 22;
          if (wClass === 'sniper') {
            this.statusText = '🎯 狙击拉开安全距离!';
          }
        }
      } else if (isRanged) {
        if (wClass === 'shotgun' && !isSlug && dist > 95) {
          // Close aggressively into lethal buckshot range with diagonal rush!
          out.moveX = nx * 0.72 + perpX * 0.69;
          out.moveY = ny * 0.72 + perpY * 0.69;
          out.sprint = ctx.stamina > 12;
        } else {
          out.moveX = perpX;
          out.moveY = perpY;
          out.sprint = ctx.stamina > 20;
        }
      } else if (wantsCloser && !acrossWater) {
        out.moveX = nx * 0.7 + perpX * 0.4;
        out.moveY = ny * 0.7 + perpY * 0.4;
      }

      // Avoid walking into nearby active anomalies while kiting
      for (const a of ctx.map.anomalies) {
        if (a.disabledTimer > 0) continue;
        const ad = Math.hypot(ctx.px - a.x, ctx.py - a.y);
        if (ad < a.radius + 55 && ad > 1) {
          out.moveX += ((ctx.px - a.x) / ad) * 1.4;
          out.moveY += ((ctx.py - a.y) / ad) * 1.4;
        }
      }
      const mLen = Math.hypot(out.moveX, out.moveY);
      if (mLen > 1) {
        out.moveX /= mLen;
        out.moveY /= mLen;
      }
      const firedThisFrame = Boolean(out.firingHeld || out.fireJustPressed);
      const movingAwayDot = out.moveX * -nx + out.moveY * -ny;
      this.logger.recordCombatTick(
        ctx.dt,
        closeEnemies.length,
        isRanged && dist <= 360,
        firedThisFrame,
        movingAwayDot > 0.5
      );
      this.logger.recordState(ctx.elapsed, this.statusText, ctx.dt, ctx.hp);
      this.applyMoveSmoothing(out, ctx.dt);
      return { input: out, aimAngle, statusText: this.statusText };
    }

    // Run initial Safe Box + Backpack auto-pack optimization right after start so existing valuables are protected!
    if (this.lootedCount === 0 && !this.packedAtFill) {
      this.packedAtFill = true;
      ctx.autoPackBackpack();
    }

    // 7. Strategic Macro Goal: ALWAYS Loot Nearby Enemy Drops FIRST, then Deep Multi-District Exploration!
    const bpDims = getBackpackGridDims(ctx.save);
    const bpCellsTotal = Math.max(1, bpDims.cols * bpDims.rows);
    const bpCellsUsed = countOccupiedGridCells(ctx.save.backpackItems);
    const bpFillRatio = bpCellsUsed / bpCellsTotal;

    // Auto-pack fragmented backpack once when approaching full so we never bail out early!
    if (bpFillRatio >= 0.85 && !this.packedAtFill) {
      ctx.autoPackBackpack();
      this.packedAtFill = true;
    } else if (bpFillRatio < 0.7) {
      this.packedAtFill = false;
    }

    const bagTrulyFull =
      (bpFillRatio >= 0.96 && ctx.save.pocketSlots.length >= 4) ||
      (bpFillRatio >= 0.84 && this.fullContainerHits >= 2) ||
      this.fullContainerHits >= 4;

    let extractReason = '';
    if (this.mode === 'extract') extractReason = '指令撤离';
    else if (ctx.raidTimeLeft < 110) extractReason = '风暴倒计时';
    else if (outOfAmmo) extractReason = '弹药耗尽';
    else if (lowHpEmergency) extractReason = '残血无药';
    else if (bagTrulyFull) extractReason = `背包满(${bpCellsUsed}/${bpCellsTotal})`;
    else if (this.lootedCount >= 28) extractReason = `扫荡达标(${this.lootedCount}箱)`;

    const shouldExtract = extractReason !== '';
    const depthTag = `[${this.lootedCount}箱·${this.corpsesLootedCount}包·${this.visitedDistrictSlots.size}/${ctx.map.districts.length}区·${this.visitedRoomIds.size}/${ctx.map.rooms.length}房]`;

    // Always grab freshly dropped enemy corpse bags & boss loot within 520px right after a fight (unless emergency or extract mode)!
    const nearbyEnemyDrop =
      !shouldExtract && !outOfAmmo && !lowHpEmergency && ctx.raidTimeLeft >= 110
        ? this.pickNearestEnemyDrop(ctx, 520)
        : null;

    let goalX = ctx.px;
    let goalY = ctx.py;
    let goalKey = '';
    let targetContainer: LootContainer | null = null;

    if (nearbyEnemyDrop) {
      targetContainer = nearbyEnemyDrop;
      goalX = nearbyEnemyDrop.x;
      goalY = nearbyEnemyDrop.y;
      goalKey = `cnt:${nearbyEnemyDrop.id}`;
      const dCont = Math.hypot(nearbyEnemyDrop.x - ctx.px, nearbyEnemyDrop.y - ctx.py);
      if (dCont < 54 && ctx.hasLineOfSight(ctx.px, ctx.py, nearbyEnemyDrop.x, nearbyEnemyDrop.y)) {
        aimAngle = Math.atan2(nearbyEnemyDrop.y - ctx.py, nearbyEnemyDrop.x - ctx.px);
        out.interactJustPressed = true;
        this.statusText = `🎒 舔包敌方掉落 ${depthTag}：${nearbyEnemyDrop.nameCn}`;
        return { input: out, aimAngle, statusText: this.statusText };
      }
      this.statusText = `🎒 拾取敌方掉落 ${depthTag} → ${nearbyEnemyDrop.nameCn} (${Math.round(dCont / 18)}m)`;
    } else if (shouldExtract) {
      const ext = this.pickBestExtraction(ctx);
      if (ext) {
        goalX = ext.x;
        goalY = ext.y;
        goalKey = `ext:${ext.id}`;
        const dExt = Math.hypot(ext.x - ctx.px, ext.y - ctx.py);
        if (dExt < ext.radius * 0.7) {
          this.statusText = `🚁 撤离中(${extractReason}) ${depthTag}：${ext.nameCn}`;
          aimAngle = ctx.aimAngle + ctx.dt * 1.4;
          return { input: out, aimAngle, statusText: this.statusText };
        }
        this.statusText = `🟢 撤离(${extractReason}) ${depthTag} → ${ext.nameCn} (${Math.round(dExt / 18)}m)`;
      }
    } else {
      targetContainer = this.pickBestContainer(ctx, bpFillRatio);
      if (targetContainer) {
        goalX = targetContainer.x;
        goalY = targetContainer.y;
        goalKey = `cnt:${targetContainer.id}`;
        const dCont = Math.hypot(targetContainer.x - ctx.px, targetContainer.y - ctx.py);

        if (targetContainer.kind === 'artifact_pod') {
          const activeAnomNearPod = ctx.map.anomalies.find(
            (a) =>
              a.disabledTimer <= 0 &&
              Math.hypot(a.x - targetContainer!.x, a.y - targetContainer!.y) < 230
          );
          const boltWeakened = ctx.map.anomalies.some(
            (a) =>
              a.disabledTimer > 0 &&
              Math.hypot(a.x - targetContainer!.x, a.y - targetContainer!.y) < 230
          );
          const needStamina = boltWeakened ? 26 : 36;
          const armorReady = boltWeakened || (ctx.armorDur ?? 0) >= 12;

          // Throw a free Stalker bolt [B] to freeze the nearby anomaly for 7s before harvesting!
          if (activeAnomNearPod && !boltWeakened && this.boltCooldown <= 0) {
            const da = Math.hypot(activeAnomNearPod.x - ctx.px, activeAnomNearPod.y - ctx.py);
            if (da < 195 && ctx.hasLineOfSight(ctx.px, ctx.py, activeAnomNearPod.x, activeAnomNearPod.y)) {
              const bAng = Math.atan2(activeAnomNearPod.y - ctx.py, activeAnomNearPod.x - ctx.px);
              aimAngle = bAng;
              let diff = bAng - ctx.aimAngle;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              if (Math.abs(diff) < 0.25) {
                out.boltJustPressed = true;
                this.boltCooldown = 1.35;
                this.logger.log(
                  ctx.elapsed,
                  'loot',
                  `投掷螺母冻结异象以采摘神器: ${targetContainer.nameCn}`,
                  { hp: ctx.hp, x: ctx.px, y: ctx.py }
                );
              }
              this.statusText = `🔩 投掷螺母冻结异象 → ${targetContainer.nameCn}`;
              this.logger.recordState(ctx.elapsed, this.statusText, ctx.dt, ctx.hp);
              return { input: out, aimAngle, statusText: this.statusText };
            }
          }

          if (dCont < 56 && ctx.hasLineOfSight(ctx.px, ctx.py, targetContainer.x, targetContainer.y)) {
            aimAngle = Math.atan2(targetContainer.y - ctx.py, targetContainer.x - ctx.px);
            if (!armorReady) {
              // No armor and no frozen anomaly yet — hold briefly for bolt cooldown rather than taking backlash
              this.statusText = `🔩 等待螺母冻结异象 → ${targetContainer.nameCn}`;
              return { input: out, aimAngle, statusText: this.statusText };
            }
            if (ctx.stamina < needStamina) {
              this.statusText = `⚡ 蓄力恢复体力(${Math.round(ctx.stamina)}/${needStamina})准备采摘神器`;
              return { input: out, aimAngle, statusText: this.statusText };
            }
            out.interactJustPressed = true;
            this.statusText = `✨ 采摘异象神器 ${depthTag}：${targetContainer.nameCn}`;
            this.logger.log(ctx.elapsed, 'loot', `尝试采摘异象神器: ${targetContainer.nameCn}`, {
              hp: ctx.hp,
              x: ctx.px,
              y: ctx.py
            });
            return { input: out, aimAngle, statusText: this.statusText };
          }
          this.statusText = `✨ 前往采摘异象神器 ${depthTag} → ${targetContainer.nameCn} (${Math.round(dCont / 18)}m)`;
        } else {
          if (dCont < 56 && ctx.hasLineOfSight(ctx.px, ctx.py, targetContainer.x, targetContainer.y)) {
            aimAngle = Math.atan2(targetContainer.y - ctx.py, targetContainer.x - ctx.px);
            out.interactJustPressed = true;
            this.statusText = `🔍 开启搜刮 ${depthTag}：${targetContainer.nameCn}`;
            return { input: out, aimAngle, statusText: this.statusText };
          }
          this.statusText = `🧭 深度探索 ${depthTag} → ${targetContainer.nameCn} (${Math.round(dCont / 18)}m)`;
        }
      } else {
        const ext = this.pickBestExtraction(ctx);
        if (ext) {
          goalX = ext.x;
          goalY = ext.y;
          goalKey = `ext:${ext.id}`;
          this.statusText = `🟢 全区清扫完毕 ${depthTag} → ${ext.nameCn}`;
        }
      }
    }

    // Opportunistic pass-by grab: never walk right past ANY unlooted outdoor/indoor crate within arm's reach!
    if (!shouldExtract && !out.interactJustPressed && !outOfAmmo && !lowHpEmergency && bpFillRatio < 0.96) {
      for (const c of ctx.map.containers) {
        if (c.openedOnce || c.items.length === 0) continue;
        if (this.ignoredContainerIds.has(c.id)) continue;
        const d = Math.hypot(c.x - ctx.px, c.y - ctx.py);
        if (d < 56 && ctx.hasLineOfSight(ctx.px, ctx.py, c.x, c.y)) {
          if (c.kind === 'artifact_pod') {
            const boltWeakened = ctx.map.anomalies.some(
              (a) => a.disabledTimer > 0 && Math.hypot(a.x - c.x, a.y - c.y) < 230
            );
            const needStam = boltWeakened ? 26 : 36;
            if (ctx.hp < ctx.maxHp * 0.62 || ctx.stamina < needStam) continue;
            if (!boltWeakened && (ctx.armorDur ?? 0) < 12) continue;
          }
          const tx = Math.floor(c.x / TILE_SIZE);
          const ty = Math.floor(c.y / TILE_SIZE);
          const rid = ctx.map.roomIds[ty]?.[tx] ?? -1;
          const room = rid >= 0 ? ctx.map.rooms[rid] : undefined;
          if (room?.lockedCardTier && !this.hasKeycardForTier(ctx.save, room.lockedCardTier)) continue;
          aimAngle = Math.atan2(c.y - ctx.py, c.x - ctx.px);
          out.interactJustPressed = true;
          this.statusText = `🔍 顺手搜刮 ${depthTag}：${c.nameCn}`;
          return { input: out, aimAngle, statusText: this.statusText };
        }
      }
    }

    // 8. Zero-Alloc Weighted A* Pathfinding & Smooth Waypoint Steering
    const hasRemainingPath = this.pathIndex < this.path.length;
    if (goalKey !== this.targetGoalKey || this.pathRecalcTimer <= 0 || (!hasRemainingPath && this.pathRecalcTimer <= 0)) {
      const goalChanged = goalKey !== this.targetGoalKey;
      this.targetGoalKey = goalKey;
      this.path = this.computeTilePath(
        ctx,
        Math.floor(ctx.px / TILE_SIZE),
        Math.floor(ctx.py / TILE_SIZE),
        Math.floor(goalX / TILE_SIZE),
        Math.floor(goalY / TILE_SIZE)
      );
      this.pathIndex = 0;
      // Longer recalc cadence when moving smoothly; backoff if path empty so we NEVER spin every frame!
      this.pathRecalcTimer = this.path.length > 0 ? (goalChanged ? 1.5 : 2.1) : 0.9;
    }

    // Gentle stuck recovery (allows 2.0s doorway/mud maneuvering + 2 strikes before ignoring a container!)
    if (Math.hypot(ctx.px - this.lastCheckX, ctx.py - this.lastCheckY) < 6) {
      this.stuckTimer += ctx.dt;
      if (this.stuckTimer > 2.0) {
        this.stuckTimer = 0;
        if (targetContainer) {
          const strikes = (this.stuckStrikes[targetContainer.id] ?? 0) + 1;
          this.stuckStrikes[targetContainer.id] = strikes;
          if (strikes >= 2) {
            this.ignoredContainerIds.add(targetContainer.id);
          }
        }
        this.path = [];
        this.pathIndex = 0;
        this.pathRecalcTimer = 0;
      }
    } else {
      this.lastCheckX = ctx.px;
      this.lastCheckY = ctx.py;
      this.stuckTimer = 0;
    }

    // Advance along waypoints with O(1) cursor (no Array.shift()!)
    while (this.pathIndex < this.path.length) {
      const wp = this.path[this.pathIndex];
      const wx = (wp.tx + 0.5) * TILE_SIZE;
      const wy = (wp.ty + 0.5) * TILE_SIZE;
      if (Math.hypot(wx - ctx.px, wy - ctx.py) < 22) {
        this.pathIndex++;
      } else {
        break;
      }
    }

    const activeWp = this.pathIndex < this.path.length ? this.path[this.pathIndex] : null;
    const nextX = activeWp ? (activeWp.tx + 0.5) * TILE_SIZE : goalX;
    const nextY = activeWp ? (activeWp.ty + 0.5) * TILE_SIZE : goalY;
    const stepDx = nextX - ctx.px;
    const stepDy = nextY - ctx.py;
    const stepDist = Math.hypot(stepDx, stepDy) || 1;
    out.moveX = stepDx / stepDist;
    out.moveY = stepDy / stepDist;

    // Smoothly look forward along travel direction with gentle tactical sweeping
    const travelAng = Math.atan2(stepDy, stepDx);
    const sweepOffset = Math.sin(ctx.elapsed * 2.1) * 0.24;
    aimAngle = travelAng + sweepOffset;

    // Sprint safely outdoors when stamina is healthy, NOT on barbed wire/rubble, and NOT approaching an artifact pod!
    const footTile = ctx.map.tiles[Math.floor(ctx.py / TILE_SIZE)]?.[Math.floor(ctx.px / TILE_SIZE)];
    const nearArtifactPod =
      targetContainer?.kind === 'artifact_pod' &&
      Math.hypot(targetContainer.x - ctx.px, targetContainer.y - ctx.py) < 175;
    const safeToSprint =
      !nearArtifactPod &&
      ctx.stamina > 38 &&
      footTile !== 'barbed_wire' &&
      footTile !== 'rubble' &&
      stepDist > 55;
    out.sprint = safeToSprint;

    // Swipe keycard door automatically if standing next to an unlockable locked door!
    const ftx = Math.floor((ctx.px + out.moveX * 26) / TILE_SIZE);
    const fty = Math.floor((ctx.py + out.moveY * 26) / TILE_SIZE);
    if (ctx.canUnlockDoorTile(ftx, fty)) {
      out.interactJustPressed = true;
    }

    // Avoid anomalies smoothly
    for (const a of ctx.map.anomalies) {
      if (a.disabledTimer > 0) continue;
      const ad = Math.hypot(ctx.px - a.x, ctx.py - a.y);
      if (ad < a.radius + 64 && ad > 1) {
        out.moveX += ((ctx.px - a.x) / ad) * 1.4;
        out.moveY += ((ctx.py - a.y) / ad) * 1.4;
      }
    }

    // Enemy-Aware Crowd Avoidance while travelling/retreating (NEVER blindly sprint straight through a human wall!)
    let aheadBlocking = 0;
    let avoidX = 0;
    let avoidY = 0;
    for (const e of ctx.enemies) {
      const ex = ctx.px - e.x;
      const ey = ctx.py - e.y;
      const ed = Math.hypot(ex, ey);
      if (ed > 135 || ed < 1) continue;
      const dotAhead = (-ex / ed) * out.moveX + (-ey / ed) * out.moveY;
      if (dotAhead > 0.42 && ed < 125) {
        aheadBlocking++;
      }
      // Strong repulsion + slight sideways slip around standing enemies
      const weight = ((135 - ed) / 135) * 1.85;
      avoidX += (ex / ed) * weight;
      avoidY += (ey / ed) * weight;
    }
    if (aheadBlocking >= 2) {
      const esc = this.pickBestOpenEscapeVector(ctx, Math.atan2(stepDy, stepDx));
      out.moveX = esc.x;
      out.moveY = esc.y;
      out.sprint = ctx.stamina > 18;
    } else if (avoidX !== 0 || avoidY !== 0) {
      // Blend repulsion + tangential slide so waypoint pull and enemy push NEVER cancel out into a tug-of-war!
      const aLen = Math.hypot(avoidX, avoidY) || 1;
      const sideSign = this.strafeDir;
      const tx = (-avoidY / aLen) * sideSign;
      const ty = (avoidX / aLen) * sideSign;
      out.moveX += avoidX * 0.85 + tx * 0.9;
      out.moveY += avoidY * 0.85 + ty * 0.9;
      if (aheadBlocking >= 1 && ctx.stamina > 24) out.sprint = true;
    }

    const norm = Math.hypot(out.moveX, out.moveY);
    if (norm > 1) {
      out.moveX /= norm;
      out.moveY /= norm;
    }
    // Live bullet dodge even while travelling / retreating!
    const travelBulletDodge = this.computeBulletDodgeVector(ctx, (x0, y0, x1, y1) => {
      const d = Math.hypot(x1 - x0, y1 - y0);
      const st = Math.ceil(d / 12);
      for (let i = 1; i < st; i++) {
        const t = i / st;
        const tile = ctx.map.tiles[Math.floor((y0 + (y1 - y0) * t) / TILE_SIZE)]?.[Math.floor((x0 + (x1 - x0) * t) / TILE_SIZE)];
        if (!tile || doesTileBlockBullets(tile)) return false;
      }
      return true;
    });
    if (travelBulletDodge) {
      out.moveX = travelBulletDodge.x;
      out.moveY = travelBulletDodge.y;
      out.sprint = ctx.medTimer <= 0 && ctx.stamina > 8;
      this.statusText = '🛡️ 行进中闪避来袭弹道!';
    }

    // Sprint away hard when retreating from danger with no ammo or critically low HP!
    if ((lowHpEmergency || outOfAmmo) && immediateThreat && ctx.medTimer <= 0 && ctx.stamina > 10) {
      out.sprint = true;
    }
    this.logger.recordState(ctx.elapsed, this.statusText, ctx.dt, ctx.hp);
    this.applyMoveSmoothing(out, ctx.dt);

    return { input: out, aimAngle, statusText: this.statusText };
  }

  /**
   * 3-step terrain- and wall-aware enemy intercept prediction:
   * Accounts for tile slowdown/speedup (mud/barbed wire/road), melee convergence toward player,
   * and clamps against solid walls so shots aren't wasted into brick corners!
   */
  private predictEnemyIntercept(
    ctx: BotContext,
    e: BotEnemyView,
    projSpeed: number,
    wClass: string | undefined
  ): { x: number; y: number } {
    const baseLead =
      wClass === 'sniper' ? 0.96 : wClass === 'shotgun' ? 0.62 : wClass === 'smg' ? 0.80 : 0.88;
    const isMelee =
      e.kind !== 'bandit' &&
      e.kind !== 'exo_sniper' &&
      e.kind !== 'spitter_zombie' &&
      e.kind !== 'boss_warlord';
    let vx = e.vx ?? 0;
    let vy = e.vy ?? 0;
    const spd = Math.hypot(vx, vy);
    // Blend slight chase convergence for melee enemies so turning hounds/zombies still get intercepted cleanly!
    if (isMelee && spd > 10) {
      const dx = ctx.px - e.x;
      const dy = ctx.py - e.y;
      const d = Math.hypot(dx, dy) || 1;
      vx = vx * 0.78 + (dx / d) * spd * 0.22;
      vy = vy * 0.78 + (dy / d) * spd * 0.22;
    }
    const dist0 = Math.hypot(e.x - ctx.px, e.y - ctx.py);
    const totalT = Math.min(0.45, (dist0 / projSpeed) * baseLead);
    const subSteps = 3;
    const dtSub = totalT / subSteps;
    let px = e.x;
    let py = e.y;

    for (let s = 0; s < subSteps; s++) {
      const tile = ctx.map.tiles[Math.floor(py / TILE_SIZE)]?.[Math.floor(px / TILE_SIZE)];
      const tMult =
        tile === 'mud'
          ? 0.68
          : tile === 'barbed_wire'
            ? 0.56
            : tile === 'road' || tile === 'bridge'
              ? 1.08
              : 1.0;
      const nx = px + vx * dtSub * tMult;
      const ny = py + vy * dtSub * tMult;
      const nTile = ctx.map.tiles[Math.floor(ny / TILE_SIZE)]?.[Math.floor(nx / TILE_SIZE)];
      if (nTile && isTileWalkable(nTile)) {
        px = nx;
        py = ny;
      } else {
        // Wall slide along whichever axis remains walkable!
        const xTile = ctx.map.tiles[Math.floor(py / TILE_SIZE)]?.[Math.floor(nx / TILE_SIZE)];
        const yTile = ctx.map.tiles[Math.floor(ny / TILE_SIZE)]?.[Math.floor(px / TILE_SIZE)];
        if (xTile && isTileWalkable(xTile)) px = nx;
        else if (yTile && isTileWalkable(yTile)) py = ny;
        else break;
      }
    }
    return { x: px, y: py };
  }

  /**
   * Evaluates live incoming enemy bullet trajectories and returns an urgent perpendicular
   * dodge vector toward open walkable clearance when any bullet threatens our hitbox!
   */
  private computeBulletDodgeVector(
    ctx: BotContext,
    hasClearPath: (x0: number, y0: number, x1: number, y1: number) => boolean
  ): { x: number; y: number } | null {
    const bullets = ctx.enemyBullets;
    if (!bullets || bullets.length === 0) return null;

    let sumX = 0;
    let sumY = 0;
    let threatCount = 0;

    for (const b of bullets) {
      if (!b.fromBandit) continue;
      const spd2 = b.vx * b.vx + b.vy * b.vy;
      if (spd2 < 100) continue;
      const rx = b.x - ctx.px;
      const ry = b.y - ctx.py;
      const tClosest = -(rx * b.vx + ry * b.vy) / spd2;
      if (tClosest <= 0 || tClosest > 0.72) continue;

      const cx = b.x + b.vx * tClosest;
      const cy = b.y + b.vy * tClosest;
      const dMin = Math.hypot(cx - ctx.px, cy - ctx.py);
      if (dMin > 42) continue;
      // Ignore bullets stopped by a solid wall/sandbag before reaching us!
      if (!hasClearPath(b.x, b.y, ctx.px, ctx.py)) continue;

      const spd = Math.sqrt(spd2);
      const ux = b.vx / spd;
      const uy = b.vy / spd;
      // Choose the perpendicular side with stronger clearance (or opposite miss vector if already offset!)
      const side = this.pickBetterPerpSide(ctx, ux, uy, dMin > 4 ? (ctx.px - cx) * -uy + (ctx.py - cy) * ux : 0);
      const weight = 1 / (tClosest + 0.14);
      sumX += side.x * weight;
      sumY += side.y * weight;
      threatCount++;
    }

    if (threatCount === 0) return null;
    const len = Math.hypot(sumX, sumY);
    if (len < 0.01) return null;
    return { x: sumX / len, y: sumY / len };
  }

  private pickBetterPerpSide(
    ctx: BotContext,
    ux: number,
    uy: number,
    bias = 0
  ): { x: number; y: number } {
    const scoreSide = (sx: number, sy: number) => {
      let sc = 0;
      for (const p of [26, 54, 82]) {
        const tx = Math.floor((ctx.px + sx * p) / TILE_SIZE);
        const ty = Math.floor((ctx.py + sy * p) / TILE_SIZE);
        const tile = ctx.map.tiles[ty]?.[tx];
        if (!tile || !isTileWalkable(tile)) break;
        sc += 30;
      }
      return sc;
    };
    const lx = -uy;
    const ly = ux;
    const rx = uy;
    const ry = -ux;
    const lScore = scoreSide(lx, ly) + (bias > 0 ? 12 : 0) + (this.strafeDir > 0 ? 4 : 0);
    const rScore = scoreSide(rx, ry) + (bias < 0 ? 12 : 0) + (this.strafeDir < 0 ? 4 : 0);
    return lScore >= rScore ? { x: lx, y: ly } : { x: rx, y: ry };
  }

  /**
   * Probes nearby walkable tiles within ~2.4 tiles for real hard cover that breaks
   * line-of-fire from the active ranged threat (walls, sandbags, brick corners).
   */
  private findNearestHardCoverVector(
    ctx: BotContext,
    threat: BotEnemyView,
    hasClearPath: (x0: number, y0: number, x1: number, y1: number) => boolean
  ): { x: number; y: number } | null {
    const ptx = Math.floor(ctx.px / TILE_SIZE);
    const pty = Math.floor(ctx.py / TILE_SIZE);
    let bestD = Infinity;
    let bestVec: { x: number; y: number } | null = null;

    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx === 0 && dy === 0) continue;
        const tx = ptx + dx;
        const ty = pty + dy;
        const tile = ctx.map.tiles[ty]?.[tx];
        if (!tile || !isTileWalkable(tile)) continue;
        const wx = (tx + 0.5) * TILE_SIZE;
        const wy = (ty + 0.5) * TILE_SIZE;
        const dPlayer = Math.hypot(wx - ctx.px, wy - ctx.py);
        if (dPlayer < 16 || dPlayer > 96 || dPlayer >= bestD) continue;
        if (!hasClearPath(threat.x, threat.y, wx, wy)) {
          bestD = dPlayer;
          bestVec = { x: (wx - ctx.px) / dPlayer, y: (wy - ctx.py) / dPlayer };
        }
      }
    }
    return bestVec;
  }

  private applyMoveSmoothing(out: RaidInputSnapshot, dt: number): void {
    const rawLen = Math.hypot(out.moveX, out.moveY);
    if (rawLen < 0.05) {
      this.smoothMoveX *= Math.max(0, 1 - dt * 12);
      this.smoothMoveY *= Math.max(0, 1 - dt * 12);
      return;
    }
    const alpha = Math.min(1, dt * 8.5);
    this.smoothMoveX += (out.moveX - this.smoothMoveX) * alpha;
    this.smoothMoveY += (out.moveY - this.smoothMoveY) * alpha;
    const sLen = Math.hypot(this.smoothMoveX, this.smoothMoveY);
    if (sLen > 0.08) {
      out.moveX = this.smoothMoveX / Math.max(1, sLen);
      out.moveY = this.smoothMoveY / Math.max(1, sLen);
    }
  }

  /**
   * Evaluates 12 radial escape directions for real open-space clearance,
   * distance from nearby enemies, anomaly safety, AND temporal commit-lock + momentum hysteresis
   * (eliminates 60Hz oscillation / self-rubber-banding!).
   */
  private pickBestOpenEscapeVector(
    ctx: BotContext,
    preferAngle: number
  ): { x: number; y: number } {
    // Reuse locked escape vector while valid & clear ahead (prevents frame-to-frame direction flip!)
    if (this.escapeLockTimer > 0 && Math.hypot(this.lockedEscX, this.lockedEscY) > 0.5) {
      const ltx = Math.floor((ctx.px + this.lockedEscX * 30) / TILE_SIZE);
      const lty = Math.floor((ctx.py + this.lockedEscY * 30) / TILE_SIZE);
      const lTile = ctx.map.tiles[lty]?.[ltx];
      if (lTile && isTileWalkable(lTile)) {
        return { x: this.lockedEscX, y: this.lockedEscY };
      }
    }

    let bestScore = -1e9;
    let bestX = Math.cos(preferAngle);
    let bestY = Math.sin(preferAngle);
    const probes = [28, 58, 92];

    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);

      let clearance = 0;
      for (const p of probes) {
        const tx = Math.floor((ctx.px + dx * p) / TILE_SIZE);
        const ty = Math.floor((ctx.py + dy * p) / TILE_SIZE);
        const tile = ctx.map.tiles[ty]?.[tx];
        if (!tile || !isTileWalkable(tile)) break;
        clearance += p === 28 ? 35 : p === 58 ? 28 : 22;
      }
      if (clearance === 0) continue; // Immediately blocked by wall/water

      // Reward moving AWAY from all nearby enemies (especially close swarms!)
      let safety = 0;
      for (const e of ctx.enemies) {
        const ed = Math.hypot(e.x - ctx.px, e.y - ctx.py);
        if (ed > 280) continue;
        const projX = ctx.px + dx * 68;
        const projY = ctx.py + dy * 68;
        const nextD = Math.hypot(e.x - projX, e.y - projY);
        safety += (nextD - ed) * (ed < 130 ? 2.4 : 1.0);
      }

      // Strongly penalize running into anomalies
      let anomPen = 0;
      for (const a of ctx.map.anomalies) {
        if (a.disabledTimer > 0) continue;
        const projD = Math.hypot(ctx.px + dx * 64 - a.x, ctx.py + dy * 64 - a.y);
        if (projD < a.radius + 45) anomPen += 140;
      }

      // Gentle alignment toward desired direction + strong momentum hysteresis toward previous heading
      const align = Math.cos(ang - preferAngle) * 18;
      const momentum = (dx * this.smoothMoveX + dy * this.smoothMoveY) * 34;
      const score = clearance + safety + align + momentum - anomPen;
      if (score > bestScore) {
        bestScore = score;
        bestX = dx;
        bestY = dy;
      }
    }

    this.lockedEscX = bestX;
    this.lockedEscY = bestY;
    this.escapeLockTimer = 0.46;
    return { x: bestX, y: bestY };
  }

  private pickBestExtraction(ctx: BotContext): ExtractionPoint | null {
    let best: ExtractionPoint | null = null;
    let bestD = Infinity;
    for (const ext of ctx.map.extractions) {
      if (ext.costRubles > 0 && ctx.save.rubles < ext.costRubles) continue;
      const d = Math.hypot(ext.x - ctx.px, ext.y - ctx.py);
      if (d < bestD) {
        bestD = d;
        best = ext;
      }
    }
    return best;
  }

  private hasKeycardForTier(save: PlayerSave, tier: 'green' | 'blue' | 'red'): boolean {
    const id = tier === 'red' ? 'keycard_red' : tier === 'blue' ? 'keycard_blue' : 'keycard_green';
    return [...save.pocketSlots, ...save.backpackItems, ...save.safeBoxItems].some(
      (i) => i.itemId === id && i.count > 0
    );
  }

  private pickNearestEnemyDrop(ctx: BotContext, maxRangePx: number): LootContainer | null {
    let best: LootContainer | null = null;
    let bestScore = Infinity;
    for (const c of ctx.map.containers) {
      if (c.openedOnce || c.items.length === 0) continue;
      if (this.ignoredContainerIds.has(c.id)) continue;
      const isBossDrop = c.id.startsWith('boss_loot_') || c.nameCn.includes('首领');
      const isEnemyBag =
        isBossDrop ||
        c.kind === 'corpse_bag' ||
        c.id.startsWith('bandit_bag_') ||
        c.id.startsWith('zom_bag_');
      if (!isEnemyBag) continue;
      const d = Math.hypot(c.x - ctx.px, c.y - ctx.py);
      if (d > (isBossDrop ? maxRangePx * 1.8 : maxRangePx)) continue;
      const score = isBossDrop ? d - 400 : d;
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best;
  }

  private pickBestContainer(ctx: BotContext, bpFillRatio: number): LootContainer | null {
    let best: LootContainer | null = null;
    let bestScore = Infinity;
    const needsMed = ctx.hp < ctx.maxHp * 0.72 || ctx.bleeding || ctx.poisoned || ctx.radiation >= 40;

    for (const c of ctx.map.containers) {
      if (c.openedOnce || c.items.length === 0) continue;
      if (c.kind === 'artifact_pod') {
        // Safely skip high-backlash artifact pods only when low HP; otherwise throw free bolts to weaken & harvest!
        if (ctx.hp < ctx.maxHp * 0.62) continue;
      }
      if (this.ignoredContainerIds.has(c.id)) continue;
      // Only skip wood crates when bag is nearly maxed out (keep sweeping roadside/outdoor crates!)
      if (bpFillRatio >= 0.94 && c.kind === 'wood_crate') continue;

      const tx = Math.floor(c.x / TILE_SIZE);
      const ty = Math.floor(c.y / TILE_SIZE);
      const rid = ctx.map.roomIds[ty]?.[tx] ?? -1;
      const room = rid >= 0 ? ctx.map.rooms[rid] : undefined;
      if (room?.lockedCardTier && !this.hasKeycardForTier(ctx.save, room.lockedCardTier)) continue;

      const d = Math.hypot(c.x - ctx.px, c.y - ctx.py);
      const distObj = getDistrictAtTile(ctx.map.districts, tx, ty);

      let priorityBonus = 0;
      // Strong opportunistic proximity bonus so the bot NEVER walks past nearby outdoor crates!
      if (d < 160) priorityBonus -= 1600;
      else if (d < 300) priorityBonus -= 950;
      else if (d < 460) priorityBonus -= 420;

      if (c.nameCn.includes('首领')) priorityBonus -= 950;
      else if (c.kind === 'iron_safe') priorityBonus -= 850;
      else if (c.kind === 'artifact_pod') priorityBonus -= 780;
      else if (c.kind === 'military_box') priorityBonus -= 340;
      else if (c.kind === 'corpse_bag') priorityBonus -= 260;
      else if (c.kind === 'med_cabinet') priorityBonus -= needsMed ? 310 : 140;

      // Deep exploration bonuses: prefer unvisited rooms, high-value vaults, and unvisited functional districts!
      if (room && !this.visitedRoomIds.has(room.id)) {
        priorityBonus -= room.highValue ? 480 : 220;
      }
      if (room?.lockedCardTier && this.hasKeycardForTier(ctx.save, room.lockedCardTier)) {
        priorityBonus -= 1100; // Prioritize unlocking sealed jackpot rooms when holding the card!
      }
      if (distObj && !this.visitedDistrictSlots.has(distObj.slot)) {
        priorityBonus -= distObj.role === 'core' ? 620 : 480;
      }

      const score = d + priorityBonus;
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best;
  }

  private ensurePfBuffers(total: number, maxHeap: number): void {
    if (this.pfCap < total) {
      this.pfCap = total;
      this.pfClosedStamp = new Int32Array(total);
      this.pfOpenStamp = new Int32Array(total);
      this.pfParent = new Int32Array(total);
      this.pfG = new Int32Array(total);
      this.pfStamp = 1;
    }
    if (this.pfHeapNodes.length < maxHeap) {
      this.pfHeapNodes = new Int32Array(maxHeap);
      this.pfHeapF = new Int32Array(maxHeap);
    }
  }

  private computeTilePath(
    ctx: BotContext,
    sx: number,
    sy: number,
    gx: number,
    gy: number
  ): Array<{ tx: number; ty: number }> {
    const S = ctx.map.width;
    const clamp = (v: number) => Math.max(2, Math.min(S - 3, v));
    const startX = clamp(sx);
    const startY = clamp(sy);
    const goalX = clamp(gx);
    const goalY = clamp(gy);
    if (startX === goalX && startY === goalY) return [];

    // Zero-allocation reusable-buffer Weighted A* (expands ~150-900 tiles instead of 12,000 BFS!)
    const total = S * S;
    const maxExpansions = 4800;
    const maxHeap = 9600;
    this.ensurePfBuffers(total, maxHeap);

    this.pfStamp += 1;
    if (this.pfStamp > 0x70000000) {
      this.pfClosedStamp.fill(0);
      this.pfOpenStamp.fill(0);
      this.pfStamp = 1;
    }
    const stamp = this.pfStamp;
    const closed = this.pfClosedStamp;
    const open = this.pfOpenStamp;
    const parent = this.pfParent;
    const gScore = this.pfG;
    const hNodes = this.pfHeapNodes;
    const hF = this.pfHeapF;
    const tiles = ctx.map.tiles;

    let heapSize = 0;
    const heapPush = (node: number, f: number) => {
      if (heapSize >= maxHeap) return;
      let idx = heapSize++;
      while (idx > 0) {
        const p = (idx - 1) >> 1;
        if (hF[p] <= f) break;
        hNodes[idx] = hNodes[p];
        hF[idx] = hF[p];
        idx = p;
      }
      hNodes[idx] = node;
      hF[idx] = f;
    };
    const heapPop = (): number => {
      const top = hNodes[0];
      const lastNode = hNodes[--heapSize];
      const lastF = hF[heapSize];
      if (heapSize > 0) {
        let idx = 0;
        const half = heapSize >> 1;
        while (idx < half) {
          let child = (idx << 1) + 1;
          const right = child + 1;
          if (right < heapSize && hF[right] < hF[child]) child = right;
          if (lastF <= hF[child]) break;
          hNodes[idx] = hNodes[child];
          hF[idx] = hF[child];
          idx = child;
        }
        hNodes[idx] = lastNode;
        hF[idx] = lastF;
      }
      return top;
    };

    const startIdx = startY * S + startX;
    gScore[startIdx] = 0;
    parent[startIdx] = -1;
    open[startIdx] = stamp;
    let bestIdx = startIdx;
    let bestH = Math.abs(goalX - startX) + Math.abs(goalY - startY);
    heapPush(startIdx, bestH * 14);

    let reached = -1;
    let expansions = 0;

    while (heapSize > 0 && expansions < maxExpansions) {
      const cur = heapPop();
      if (closed[cur] === stamp) continue;
      closed[cur] = stamp;
      expansions++;

      const cx = cur % S;
      const cy = (cur - cx) / S;
      const h = Math.abs(goalX - cx) + Math.abs(goalY - cy);
      if (h < bestH) {
        bestH = h;
        bestIdx = cur;
      }
      if (h <= 1) {
        reached = cur;
        break;
      }

      const nextG = gScore[cur] + 10;
      // Unrolled 4 cardinal neighbors (zero array allocations, zero comparator sorts!)
      for (let d = 0; d < 4; d++) {
        const nx = d === 0 ? cx + 1 : d === 1 ? cx - 1 : cx;
        const ny = d === 2 ? cy + 1 : d === 3 ? cy - 1 : cy;
        if (nx < 2 || ny < 2 || nx >= S - 2 || ny >= S - 2) continue;
        const ni = ny * S + nx;
        if (closed[ni] === stamp) continue;
        const t = tiles[ny][nx];
        if (!(isTileWalkable(t) || t === 'door_closed' || ctx.canUnlockDoorTile(nx, ny))) continue;
        if ((t === 'toxic_sludge' || t === 'barbed_wire') && h > 3) continue;
        const stepCost = t === 'mud' ? 14 : t === 'road' || t === 'bridge' ? 9 : 10;
        const candG = nextG + (stepCost - 10);
        if (open[ni] !== stamp || candG < gScore[ni]) {
          gScore[ni] = candG;
          parent[ni] = cur;
          open[ni] = stamp;
          const nh = Math.abs(goalX - nx) + Math.abs(goalY - ny);
          heapPush(ni, candG + nh * 14);
        }
      }
    }

    const endNode = reached !== -1 ? reached : bestIdx;
    const rev: Array<{ tx: number; ty: number }> = [];
    let cur = endNode;
    let guard = 0;
    while (cur !== -1 && cur !== startIdx && guard++ < 650) {
      const tx = cur % S;
      const ty = (cur - tx) / S;
      rev.push({ tx, ty });
      cur = parent[cur];
    }
    rev.reverse();
    return rev.slice(0, 120);
  }
}

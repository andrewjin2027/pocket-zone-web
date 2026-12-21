export type AutoPilotLogType =
  | 'state'
  | 'combat'
  | 'damage'
  | 'swap'
  | 'weapon'
  | 'med'
  | 'loot'
  | 'perk'
  | 'stuck'
  | 'escape'
  | 'downed'
  | 'death'
  | 'extract';

export interface AutoPilotLogEntry {
  t: number;
  type: AutoPilotLogType;
  msg: string;
  hp?: number;
  x?: number;
  y?: number;
}

export interface AutoPilotRaidReport {
  id: string;
  createdAt: string;
  zoneId: string;
  zoneName: string;
  outcome: 'extracted' | 'kia' | 'mia';
  outcomeReason: string;
  durationSec: number;
  killsZombies: number;
  killsBandits: number;
  killsBoss: number;
  shotsFired: number;
  damageTakenTotal: number;
  damageBySource: Record<string, number>;
  weaponSwaps: number;
  medsUsed: number;
  stuckEvents: number;
  downedCount: number;
  containersLooted: number;
  corpsesLooted: number;
  visitedRooms: number;
  visitedDistricts: number;
  passiveNoFireSec: number;
  backpedalUnderFireSec: number;
  peakCloseEnemies: number;
  perksPicked: string[];
  stateTimeSec: Record<string, number>;
  diagnostics: string[];
  events: AutoPilotLogEntry[];
}

const LOG_STORAGE_KEY = 'pocket_zone_autopilot_logs_v1';
const MAX_SAVED_LOGS = 5;
const MAX_EVENTS = 240;

export function loadAutoPilotLogHistory(): AutoPilotRaidReport[] {
  try {
    const raw = localStorage.getItem(LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAutoPilotReport(report: AutoPilotRaidReport): void {
  try {
    const list = loadAutoPilotLogHistory().filter((r) => r.id !== report.id);
    list.unshift(report);
    if (list.length > MAX_SAVED_LOGS) list.length = MAX_SAVED_LOGS;
    localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Never break gameplay if storage is full or unavailable
  }
}

export function clearAutoPilotLogHistory(): void {
  try {
    localStorage.removeItem(LOG_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function formatAutoPilotReportText(r: AutoPilotRaidReport): string {
  const fmtTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };
  const outcomeCn =
    r.outcome === 'extracted' ? '✅ 成功撤离' : r.outcome === 'kia' ? '💀 行动阵亡(KIA)' : '⚠️ 中途放弃(MIA)';

  const topDmg = Object.entries(r.damageBySource)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([src, amt]) => {
      const pct = r.damageTakenTotal > 0 ? Math.round((amt / r.damageTakenTotal) * 100) : 0;
      return `  - ${src}: ${Math.round(amt)} (${pct}%)`;
    });

  const topStates = Object.entries(r.stateTimeSec)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([st, sec]) => `  - ${st}: ${sec.toFixed(1)}s`);

  const lines: string[] = [
    `=== 口袋禁区 · AI代打战报 [${r.zoneName}] ===`,
    `时间: ${r.createdAt} | 结果: ${outcomeCn} | 时长: ${fmtTime(r.durationSec)}`,
    `原因: ${r.outcomeReason}`,
    `战绩: 丧尸${r.killsZombies} / 强盗${r.killsBandits} / 首领${r.killsBoss} | 搜箱${r.containersLooted}(尸体包${r.corpsesLooted}) | 探索${r.visitedDistricts}区·${r.visitedRooms}房`,
    `战斗统计: 开火${r.shotsFired}次 | 总承伤${Math.round(r.damageTakenTotal)} | 切枪${r.weaponSwaps}次 | 用药${r.medsUsed}次 | 卡位${r.stuckEvents}次 | 濒死${r.downedCount}次 | 峰值近敌${r.peakCloseEnemies}`,
    `风控耗时: 面对远程未开火 ${r.passiveNoFireSec.toFixed(1)}s | 被远程压制后退未开火 ${r.backpedalUnderFireSec.toFixed(1)}s`,
    `肉鸽词条: ${r.perksPicked.length > 0 ? r.perksPicked.join(', ') : '无'}`
  ];

  if (r.diagnostics.length > 0) {
    lines.push('--- 自动诊断 ---');
    for (const d of r.diagnostics) lines.push(`  ${d}`);
  }
  if (topDmg.length > 0) {
    lines.push('--- 承伤来源 ---');
    lines.push(...topDmg);
  }
  if (topStates.length > 0) {
    lines.push('--- 行为耗时分布 ---');
    lines.push(...topStates);
  }
  if (r.events.length > 0) {
    lines.push(`--- 关键事件时间线 (${r.events.length}条) ---`);
    for (const ev of r.events) {
      const hpTag = ev.hp !== undefined ? ` [HP:${Math.round(ev.hp)}]` : '';
      lines.push(`[${fmtTime(ev.t)}][${ev.type}]${hpTag} ${ev.msg}`);
    }
  }
  return lines.join('\n');
}

export class AutoPilotLogger {
  private events: AutoPilotLogEntry[] = [];
  private shotsFired = 0;
  private damageTakenTotal = 0;
  private damageBySource: Record<string, number> = {};
  private weaponSwaps = 0;
  private medsUsed = 0;
  private stuckEvents = 0;
  private downedCount = 0;
  private passiveNoFireSec = 0;
  private backpedalUnderFireSec = 0;
  private peakCloseEnemies = 0;
  private perksPicked: string[] = [];
  private stateTimeSec: Record<string, number> = {};
  private lastStateTag = '';
  private lastStateLogAt = -999;
  private lastDmgLogAt = -999;
  private pendingDmgSum = 0;
  private pendingDmgSource = '';

  public activeInRaid = false;

  public reset(): void {
    this.events = [];
    this.shotsFired = 0;
    this.damageTakenTotal = 0;
    this.damageBySource = {};
    this.weaponSwaps = 0;
    this.medsUsed = 0;
    this.stuckEvents = 0;
    this.downedCount = 0;
    this.passiveNoFireSec = 0;
    this.backpedalUnderFireSec = 0;
    this.peakCloseEnemies = 0;
    this.perksPicked = [];
    this.stateTimeSec = {};
    this.lastStateTag = '';
    this.lastStateLogAt = -999;
    this.lastDmgLogAt = -999;
    this.pendingDmgSum = 0;
    this.pendingDmgSource = '';
    this.activeInRaid = false;
  }

  public log(
    t: number,
    type: AutoPilotLogType,
    msg: string,
    extra?: { hp?: number; x?: number; y?: number }
  ): void {
    if (this.events.length >= MAX_EVENTS) {
      // Preserve earliest 20 context events + latest events
      this.events.splice(20, 1);
    }
    this.events.push({
      t: Number(t.toFixed(1)),
      type,
      msg,
      hp: extra?.hp !== undefined ? Math.round(extra.hp) : undefined,
      x: extra?.x !== undefined ? Math.round(extra.x) : undefined,
      y: extra?.y !== undefined ? Math.round(extra.y) : undefined
    });
  }

  public recordState(t: number, statusText: string, dt: number, hp: number): void {
    const tag = this.simplifyStateTag(statusText);
    this.stateTimeSec[tag] = (this.stateTimeSec[tag] ?? 0) + dt;
    if (tag !== this.lastStateTag && t - this.lastStateLogAt >= 1.2) {
      this.lastStateTag = tag;
      this.lastStateLogAt = t;
      this.log(t, 'state', statusText, { hp });
    }
  }

  public recordCombatTick(
    dt: number,
    closeEnemyCount: number,
    facingRangedInSight: boolean,
    firedThisFrame: boolean,
    movingAwayFromThreat: boolean
  ): void {
    if (closeEnemyCount > this.peakCloseEnemies) {
      this.peakCloseEnemies = closeEnemyCount;
    }
    if (facingRangedInSight && !firedThisFrame) {
      this.passiveNoFireSec += dt;
      if (movingAwayFromThreat) {
        this.backpedalUnderFireSec += dt;
      }
    }
  }

  public recordShot(): void {
    this.shotsFired++;
  }

  public recordSwap(t: number, msg: string, hp?: number): void {
    this.weaponSwaps++;
    this.log(t, 'swap', msg, { hp });
  }

  public recordMed(t: number, msg: string, hp?: number): void {
    this.medsUsed++;
    this.log(t, 'med', msg, { hp });
  }

  public recordStuck(t: number, msg: string, x?: number, y?: number): void {
    this.stuckEvents++;
    this.log(t, 'stuck', msg, { x, y });
  }

  public recordPerk(t: number, perkName: string): void {
    this.perksPicked.push(perkName);
    this.log(t, 'perk', `选择肉鸽词条: ${perkName}`);
  }

  public recordDamage(
    t: number,
    amount: number,
    sourceLabel: string,
    hpAfter: number,
    isDowned: boolean
  ): void {
    if (amount <= 0) return;
    const key = sourceLabel.trim() || '未知伤害';
    this.damageTakenTotal += amount;
    this.damageBySource[key] = (this.damageBySource[key] ?? 0) + amount;

    // Coalesce rapid DoT / pellet bursts within 0.6s so event log stays crisp and readable
    if (t - this.lastDmgLogAt < 0.6 && this.pendingDmgSource === key) {
      this.pendingDmgSum += amount;
      return;
    }
    if (this.pendingDmgSum > 0 && this.pendingDmgSource) {
      this.log(
        this.lastDmgLogAt,
        'damage',
        `${isDowned ? '[假血]' : ''}累计受击 ${this.pendingDmgSource} -${Math.round(this.pendingDmgSum)}`,
        { hp: hpAfter }
      );
      this.pendingDmgSum = 0;
    }
    this.lastDmgLogAt = t;
    this.pendingDmgSource = key;
    this.log(t, 'damage', `${isDowned ? '[假血]' : ''}受击 ${key} -${Math.round(amount)}`, { hp: hpAfter });
  }

  public recordDowned(t: number, reason: string, x: number, y: number): void {
    this.downedCount++;
    this.log(t, 'downed', `进入濒死假血状态: ${reason}`, { hp: 0, x, y });
  }

  public buildReport(params: {
    zoneId: string;
    zoneName: string;
    outcome: 'extracted' | 'kia' | 'mia';
    outcomeReason: string;
    durationSec: number;
    killsZombies: number;
    killsBandits: number;
    killsBoss: number;
    containersLooted: number;
    corpsesLooted: number;
    visitedRooms: number;
    visitedDistricts: number;
  }): AutoPilotRaidReport {
    if (this.pendingDmgSum > 0 && this.pendingDmgSource) {
      this.log(this.lastDmgLogAt, 'damage', `累计受击 ${this.pendingDmgSource} -${Math.round(this.pendingDmgSum)}`);
      this.pendingDmgSum = 0;
    }
    if (params.outcome === 'extracted') {
      this.log(params.durationSec, 'extract', `撤离成功: ${params.outcomeReason}`);
    } else {
      this.log(params.durationSec, 'death', `${params.outcome === 'kia' ? '阵亡' : '放弃'}: ${params.outcomeReason}`);
    }

    const diagnostics: string[] = [];
    if (this.passiveNoFireSec >= 2.5) {
      diagnostics.push(
        `⚠️ 面对远程敌人累计 ${this.passiveNoFireSec.toFixed(1)}s 未开火，可检查射程、弹药、瞄准锁或掩体阻挡`
      );
    }
    if (this.backpedalUnderFireSec >= 1.5) {
      diagnostics.push(
        `⚠️ 遭远程火力压制时累计 ${this.backpedalUnderFireSec.toFixed(1)}s 后退且未开火，易白白吃弹`
      );
    }
    if (this.stuckEvents >= 3) {
      diagnostics.push(`⚠️ 战斗/移动中触发 ${this.stuckEvents} 次卡位翻向，可检查寻路或窄门绕行`);
    }
    if (this.weaponSwaps >= 6) {
      diagnostics.push(`🔁 本局切枪 ${this.weaponSwaps} 次偏频繁，建议检查备弹与切枪冷却`);
    }
    if (this.downedCount > 0) {
      diagnostics.push(`💔 进入濒死假血 ${this.downedCount} 次，可结合承伤来源评估走位与护甲`);
    }
    const topDmgEntry = Object.entries(this.damageBySource).sort((a, b) => b[1] - a[1])[0];
    if (topDmgEntry && this.damageTakenTotal >= 30) {
      const pct = Math.round((topDmgEntry[1] / this.damageTakenTotal) * 100);
      diagnostics.push(`💥 主要承伤来源：${topDmgEntry[0]}（-${Math.round(topDmgEntry[1])}，占 ${pct}%）`);
    }

    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const createdAt = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
      now.getHours()
    )}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

    const roundedStateTime: Record<string, number> = {};
    for (const [k, v] of Object.entries(this.stateTimeSec)) {
      if (v >= 0.2) roundedStateTime[k] = Number(v.toFixed(1));
    }

    return {
      id: `ap_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      createdAt,
      zoneId: params.zoneId,
      zoneName: params.zoneName,
      outcome: params.outcome,
      outcomeReason: params.outcomeReason,
      durationSec: Number(params.durationSec.toFixed(1)),
      killsZombies: params.killsZombies,
      killsBandits: params.killsBandits,
      killsBoss: params.killsBoss,
      shotsFired: this.shotsFired,
      damageTakenTotal: Math.round(this.damageTakenTotal),
      damageBySource: Object.fromEntries(
        Object.entries(this.damageBySource).map(([k, v]) => [k, Math.round(v)])
      ),
      weaponSwaps: this.weaponSwaps,
      medsUsed: this.medsUsed,
      stuckEvents: this.stuckEvents,
      downedCount: this.downedCount,
      containersLooted: params.containersLooted,
      corpsesLooted: params.corpsesLooted,
      visitedRooms: params.visitedRooms,
      visitedDistricts: params.visitedDistricts,
      passiveNoFireSec: Number(this.passiveNoFireSec.toFixed(1)),
      backpedalUnderFireSec: Number(this.backpedalUnderFireSec.toFixed(1)),
      peakCloseEnemies: this.peakCloseEnemies,
      perksPicked: [...this.perksPicked],
      stateTimeSec: roundedStateTime,
      diagnostics,
      events: [...this.events]
    };
  }

  private simplifyStateTag(s: string): string {
    if (s.includes('突围')) return '多向突围';
    if (s.includes('斜向突进')) return '霰弹斜向突进';
    if (s.includes('高速横移')) return '远程横移对枪';
    if (s.includes('绕开掩体')) return '绕掩体找射界';
    if (s.includes('拉近有效射程')) return '拉近射程';
    if (s.includes('锁定')) return '瞄准锁定';
    if (s.includes('首领')) return '首领交火';
    if (s.includes('切换')) return '切换武器';
    if (s.includes('风筝') || s.includes('点射') || s.includes('清剿')) return '风筝清剿';
    if (s.includes('背闪')) return '转身背闪';
    if (s.includes('搜空') || s.includes('鉴定') || s.includes('价值取舍') || s.includes('安全箱') || s.includes('查看物资'))
      return '搜刮整理';
    if (s.includes('撤离')) return '撤离途中';
    if (s.includes('肉鸽')) return '挑选词条';
    return '探索推进';
  }
}

import { RaidEventModifier, RoguelikePerkDef } from '../types/game';

export const ROGUELIKE_PERKS: RoguelikePerkDef[] = [
  {
    id: 'perk_rapid_fire',
    cnName: '轻量化扳机',
    icon: '🔥',
    rarity: 'rare',
    maxStacks: 2,
    summary: '射速 +8% ｜ 散布 -7%',
    detail: '精调击发组件：本局武器射速小幅提升 8%，连续射击散布收紧 7%。'
  },
  {
    id: 'perk_hollow_point',
    cnName: '达姆弹头',
    icon: '💥',
    rarity: 'rare',
    maxStacks: 2,
    summary: '枪械伤害 +8% ｜ 暴击率 +7%',
    detail: '本局子弹基础伤害提升 8%，并获得 +7% 弱点暴击概率（暴击造成 1.4× 伤害）。'
  },
  {
    id: 'perk_ap_rounds',
    cnName: '钨芯穿甲弹',
    icon: '🎯',
    rarity: 'epic',
    maxStacks: 1,
    summary: '全武器穿甲 +1级 ｜ 有效射程 +10%',
    detail: '本局枪械穿甲等级 +1（更易击穿重甲丧尸与军阀护甲），有效射程 +10%。'
  },
  {
    id: 'perk_explosive_tip',
    cnName: '微装药破片弹',
    icon: '🧨',
    rarity: 'mythic',
    maxStacks: 1,
    summary: '12% 命中触发小型破片溅射',
    detail: '【稀有战术突变】子弹命中目标有 12% 概率爆裂，对 55px 内邻近敌人造成 28% 破片溅射。'
  },
  {
    id: 'perk_frost_ammo',
    cnName: '低温迟滞弹',
    icon: '❄️',
    rarity: 'epic',
    maxStacks: 1,
    summary: '命中减速敌人 22% (持续 1.5秒)',
    detail: '子弹附带轻微低温迟滞效应，被击中的盲犬与丧尸短暂减速，便于拉开安全射击距离。'
  },
  {
    id: 'perk_vampire',
    cnName: '肾上腺素刺激',
    icon: '💉',
    rarity: 'epic',
    maxStacks: 2,
    summary: '击杀回复 +4 HP',
    detail: '每次亲手击杀敌人触发微量肾上腺素回复 +4 点生命（仍需绷带止血与药品维持续航）。'
  },
  {
    id: 'perk_fast_hands',
    cnName: '熟练战术手',
    icon: '⚡',
    rarity: 'uncommon',
    maxStacks: 2,
    summary: '换弹速度 +15% ｜ 搜刮鉴定 +18%',
    detail: '装填弹匣提速 15%，开箱网格鉴定搜索进度同步提速 18%。'
  },
  {
    id: 'perk_ammo_saver',
    cnName: '省弹直觉',
    icon: '♾️',
    rarity: 'epic',
    maxStacks: 1,
    summary: '12% 概率开火不消耗弹匣子弹',
    detail: '每发射击有 12% 概率免费触发不耗弹，缓解长时间深入禁区的备弹压力。'
  },
  {
    id: 'perk_ghost_step',
    cnName: '轻装潜行步',
    icon: '👻',
    rarity: 'uncommon',
    maxStacks: 2,
    summary: '移速 +6% ｜ 冲刺耗体 -18%',
    detail: '小幅提升战术移动速度 +6%，冲刺体力消耗减少 18%，方便留体力采神器与撤离。'
  },
  {
    id: 'perk_reactive_shield',
    cnName: '便携缓冲力场',
    icon: '🛡️',
    rarity: 'legendary',
    maxStacks: 1,
    summary: '每 26 秒生成 16 点缓冲护盾',
    detail: '周期性在体表生成一层轻薄缓冲力场，抵消一次冷枪流弹或异象擦伤的 16 点伤害。'
  },
  {
    id: 'perk_berserker',
    cnName: '困兽反击',
    icon: '🩸',
    rarity: 'rare',
    maxStacks: 1,
    summary: '血量越低伤害越高（最高 +22%）',
    detail: '生命值越低求生爆发力越强，残血状态下最高获得 +22% 枪械伤害加成。'
  },
  {
    id: 'perk_eagle_eye',
    cnName: '夜鹰战术视野',
    icon: '🦅',
    rarity: 'uncommon',
    maxStacks: 1,
    summary: '扇形视野 +65px ｜ 近距神器感知',
    detail: '拓宽手电筒前向视野 +65px、近身感知 +20px，并辅助感应附近的神器结晶核方向。'
  },
  {
    id: 'perk_golden_eye',
    cnName: '摸金勘探直觉',
    icon: '💎',
    rarity: 'legendary',
    maxStacks: 1,
    summary: '未开保险箱 +1件物资 ｜ 鉴定 +25%',
    detail: '敏锐察觉暗格：本局尚未开启的铁皮保险箱额外补刷 1 件战利品，且鉴定速度 +25%。'
  },
  {
    id: 'perk_anomaly_attune',
    cnName: '禁区耐受体质',
    icon: '☢️',
    rarity: 'rare',
    maxStacks: 1,
    summary: '抗辐射 +25% ｜ 异象伤 -25%',
    detail: '对禁区辐射与力场产生适应：辐射积累 -25%、异象伤害 -25%，并立刻清除 20 点辐射。'
  },
  {
    id: 'perk_demo_expert',
    cnName: '工兵破片包',
    icon: '💣',
    rarity: 'rare',
    maxStacks: 1,
    summary: '手雷伤害 +20% 范围 +15% ｜ 赠 1 颗手雷',
    detail: '立刻补充 1 颗 F-1 破片手雷，且手雷爆炸威力 +20%、杀伤半径 +15%。'
  },
  {
    id: 'perk_smuggler_bounty',
    cnName: '走私抽成协议',
    icon: '💰',
    rarity: 'legendary',
    maxStacks: 1,
    summary: '成功撤离额外发放 +10% 卢布奖金',
    detail: '本局成功撤离时，酒保按本局带出物资净值额外发放 +10% 现金分红。'
  }
];

export const RAID_EVENT_MODIFIERS: RaidEventModifier[] = [
  {
    id: 'ev_clear_patrol',
    cnName: '晴朗高压日',
    icon: '☀️',
    color: '#63e688',
    description: '能见度极佳（扇形视野 +50px），适合稳健搜刮与远程点杀。',
    lootMultBonus: 1.0,
    xpMultBonus: 1.0,
    visionDeltaPx: 50,
    extraSafes: 0,
    extraMilBoxes: 1,
    extraAnomalies: 0,
    extraHounds: 0,
    extraBandits: 0,
    ambientRadBonus: 0
  },
  {
    id: 'ev_rad_fog',
    cnName: '放射性浓雾',
    icon: '🌫️',
    color: '#c8ff4d',
    description: '视野略微收窄（-50px）且空气略带微弱辐射，但全图高价值爆率 ×1.25！',
    lootMultBonus: 1.25,
    xpMultBonus: 1.12,
    visionDeltaPx: -50,
    extraSafes: 0,
    extraMilBoxes: 1,
    extraAnomalies: 1,
    extraHounds: 0,
    extraBandits: 0,
    ambientRadBonus: 0.16
  },
  {
    id: 'ev_convoy_wreck',
    cnName: '走私军火车队遇袭',
    icon: '🚚',
    color: '#ffd24c',
    description: '中/高阶地图额外刷新 +1 座机密保险箱，全图新增军火残骸补给，但强盗增援 +4 人！',
    lootMultBonus: 1.18,
    xpMultBonus: 1.12,
    visionDeltaPx: 0,
    extraSafes: 1,
    extraMilBoxes: 2,
    extraAnomalies: 0,
    extraHounds: 0,
    extraBandits: 4,
    ambientRadBonus: 0
  },
  {
    id: 'ev_hound_pack',
    cnName: '变异盲犬猎群',
    icon: '🐺',
    color: '#ff7a59',
    description: '盲犬数量增多（+5只），但本局全部击杀与撤离经验 ×1.3！',
    lootMultBonus: 1.05,
    xpMultBonus: 1.3,
    visionDeltaPx: 0,
    extraSafes: 0,
    extraMilBoxes: 0,
    extraAnomalies: 0,
    extraHounds: 5,
    extraBandits: 0,
    ambientRadBonus: 0
  },
  {
    id: 'ev_artifact_bloom',
    cnName: '异象能量潮汐',
    icon: '✨',
    color: '#5cf2ff',
    description: '稀有移动异象必刷且多刷 +1 个，同步多刷高价异象神器结晶核！',
    lootMultBonus: 1.2,
    xpMultBonus: 1.1,
    visionDeltaPx: 0,
    extraSafes: 0,
    extraMilBoxes: 0,
    extraAnomalies: 1,
    extraHounds: 0,
    extraBandits: 0,
    ambientRadBonus: 0.1
  },
  {
    id: 'ev_blood_moon',
    cnName: '赤红排放预警',
    icon: '🔴',
    color: '#ff4d63',
    description: '高危肉鸽红月事件！敌人攻速与密度上升，战利品爆率 ×1.35、经验 ×1.25！',
    lootMultBonus: 1.35,
    xpMultBonus: 1.25,
    visionDeltaPx: -30,
    extraSafes: 1,
    extraMilBoxes: 1,
    extraAnomalies: 1,
    extraHounds: 3,
    extraBandits: 3,
    ambientRadBonus: 0.2
  }
];

export function rollRoguelikePerkChoices(
  currentStacks: Record<string, number>,
  count = 3,
  excludeIds: string[] = []
): RoguelikePerkDef[] {
  let eligible = ROGUELIKE_PERKS.filter(
    (p) => (currentStacks[p.id] ?? 0) < p.maxStacks && !excludeIds.includes(p.id)
  );
  // Infinite mutation stacking: once all perks hit soft maxStacks, allow endless stacking from the full pool!
  if (eligible.length < count) {
    eligible = ROGUELIKE_PERKS.filter((p) => !excludeIds.includes(p.id));
  }
  const pool = [...eligible];
  const chosen: RoguelikePerkDef[] = [];
  while (chosen.length < count && pool.length > 0) {
    const idx = Math.floor(Math.random() * pool.length);
    chosen.push(pool.splice(idx, 1)[0]);
  }
  return chosen;
}

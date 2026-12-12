import { RaidEventModifier, RoguelikePerkDef } from '../types/game';

export const ROGUELIKE_PERKS: RoguelikePerkDef[] = [
  {
    id: 'perk_rapid_fire',
    cnName: '狂热扳机',
    icon: '🔥',
    rarity: 'rare',
    maxStacks: 3,
    summary: '射速 +16% ｜ 散布 -12%',
    detail: '本局所有武器射速提升 16%、射击散布缩减 12%，近中距火力倾泻更凶猛。'
  },
  {
    id: 'perk_hollow_point',
    cnName: '重弹增压',
    icon: '💥',
    rarity: 'rare',
    maxStacks: 3,
    summary: '枪械伤害 +16% ｜ 暴击率 +12%',
    detail: '本局子弹基础伤害提升 16%，并获得 +12% 致命暴击概率（暴击造成 1.65× 伤害）。'
  },
  {
    id: 'perk_ap_rounds',
    cnName: '钨芯穿甲弹',
    icon: '🎯',
    rarity: 'epic',
    maxStacks: 2,
    summary: '全武器穿甲 +1级 ｜ 有效射程 +18%',
    detail: '本局所有枪械穿甲等级永久 +1（轻松洞穿重甲丧尸与首领），有效射程延伸 +18%。'
  },
  {
    id: 'perk_explosive_tip',
    cnName: '高爆破片弹头',
    icon: '🧨',
    rarity: 'mythic',
    maxStacks: 2,
    summary: '24% 命中引爆小型破片溅射',
    detail: '【肉鸽核心词条】子弹命中敌人有 24%（叠加至 42%）概率引发小型爆炸，对 72px 周围敌人造成 45% 溅射伤害！'
  },
  {
    id: 'perk_frost_ammo',
    cnName: '液氮冰霜弹丸',
    icon: '❄️',
    rarity: 'epic',
    maxStacks: 2,
    summary: '命中减速敌人 42% (持续 2.4秒)',
    detail: '子弹附带低温冻伤，命中的丧尸、盲犬与首领移速大幅降低，风筝拉扯神技！'
  },
  {
    id: 'perk_vampire',
    cnName: '嗜血潜行者',
    icon: '🧛',
    rarity: 'epic',
    maxStacks: 3,
    summary: '击杀回复 +8 HP 并概率止血',
    detail: '每击杀一名敌人立刻回复 +8 点生命，且有 50% 概率直接治愈当前流血状态！'
  },
  {
    id: 'perk_fast_hands',
    cnName: '神速换弹手',
    icon: '⚡',
    rarity: 'uncommon',
    maxStacks: 3,
    summary: '换弹速度 +30% ｜ 搜刮鉴定 +35%',
    detail: '装填弹匣速度加快 30%，开箱放大镜搜刮鉴定速度同步加快 35%！'
  },
  {
    id: 'perk_ammo_saver',
    cnName: '无限弹链直觉',
    icon: '♾️',
    rarity: 'epic',
    maxStacks: 2,
    summary: '25% 概率开火不消耗弹匣子弹',
    detail: '每发子弹射击时有 25%（满层 44%）概率免费触发，双管猎枪也能连喷不停！'
  },
  {
    id: 'perk_ghost_step',
    cnName: '幽灵疾步',
    icon: '👻',
    rarity: 'uncommon',
    maxStacks: 3,
    summary: '移速 +12% ｜ 冲刺耗体 -35%',
    detail: '全地形基础移动速度 +12%，冲刺体力消耗降低 35%，进退拉扯更加丝滑！'
  },
  {
    id: 'perk_reactive_shield',
    cnName: '反应力场护盾',
    icon: '🛡️',
    rarity: 'legendary',
    maxStacks: 2,
    summary: '每 13 秒生成可吸收 28 伤害护盾',
    detail: '周期性在体表生成一层青色能量护盾，优先吸收突袭流弹或异象爆发伤害！'
  },
  {
    id: 'perk_berserker',
    cnName: '绝境狂战士',
    icon: '🩸',
    rarity: 'rare',
    maxStacks: 2,
    summary: '血量越低枪械伤害越高（最高 +45%）',
    detail: '生命值越低火力越狂暴，残血反杀强盗与重甲首领的绝境爆发天赋！'
  },
  {
    id: 'perk_eagle_eye',
    cnName: '夜鹰战术视野',
    icon: '🦅',
    rarity: 'uncommon',
    maxStacks: 2,
    summary: '扇形视野 +110px ｜ 近身感知扩大',
    detail: '大幅拓展手电与视野探测距离 +110px，并提前感知墙后附近的保险箱与异象核。'
  },
  {
    id: 'perk_golden_eye',
    cnName: '摸金校尉之眼',
    icon: '💎',
    rarity: 'legendary',
    maxStacks: 2,
    summary: '未搜容器 +1件额外战利品 ｜ 搜刮极速',
    detail: '立刻为地图上所有未搜刮的保险箱与军火箱注入额外战利品，且鉴定速度 +55%！'
  },
  {
    id: 'perk_anomaly_attune',
    cnName: '异象同调体质',
    icon: '☢️',
    rarity: 'rare',
    maxStacks: 2,
    summary: '防辐射 +45% ｜ 受到异象伤害减半',
    detail: '体内产生禁区抗体：辐射累计减缓 45%，异象伤害减半且立刻清除 35 点当前辐射。'
  },
  {
    id: 'perk_demo_expert',
    cnName: '爆破工兵补给',
    icon: '💣',
    rarity: 'rare',
    maxStacks: 2,
    summary: '手雷威力 +40% 范围 +30% ｜ 立刻赠 2 颗手雷',
    detail: '当场补给 2 颗 F-1 破片手雷，且所有破片手雷爆炸范围与毁伤暴涨！'
  },
  {
    id: 'perk_smuggler_bounty',
    cnName: '黑市走私赏金',
    icon: '💰',
    rarity: 'legendary',
    maxStacks: 2,
    summary: '成功撤离额外发放 +25% 卢布奖金',
    detail: '只要本局活着撤出禁区，酒保额外按带出物资净值的 +25% 结算现金赏金！'
  }
];

export const RAID_EVENT_MODIFIERS: RaidEventModifier[] = [
  {
    id: 'ev_clear_patrol',
    cnName: '晴朗高压日',
    icon: '☀️',
    color: '#63e688',
    description: '能见度极佳（扇形视野 +65px），适合稳健搜刮与远程点杀。',
    lootMultBonus: 1.0,
    xpMultBonus: 1.0,
    visionDeltaPx: 65,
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
    description: '视野略微收窄（-55px）且空气略带微弱辐射，但全图保险箱大红与高价值爆率 ×1.35！',
    lootMultBonus: 1.35,
    xpMultBonus: 1.15,
    visionDeltaPx: -55,
    extraSafes: 0,
    extraMilBoxes: 1,
    extraAnomalies: 1,
    extraHounds: 0,
    extraBandits: 0,
    ambientRadBonus: 0.18
  },
  {
    id: 'ev_convoy_wreck',
    cnName: '走私军火车队遇袭',
    icon: '🚚',
    color: '#ffd24c',
    description: '地图额外刷新 +1 座机密保险箱与 +3 个军火箱，但强盗增援 +4 人！',
    lootMultBonus: 1.25,
    xpMultBonus: 1.15,
    visionDeltaPx: 0,
    extraSafes: 1,
    extraMilBoxes: 3,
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
    description: '盲犬数量增多（+6只），但本局全部击杀与撤离经验 ×1.45！',
    lootMultBonus: 1.05,
    xpMultBonus: 1.45,
    visionDeltaPx: 0,
    extraSafes: 0,
    extraMilBoxes: 0,
    extraAnomalies: 0,
    extraHounds: 6,
    extraBandits: 0,
    ambientRadBonus: 0
  },
  {
    id: 'ev_artifact_bloom',
    cnName: '异象能量潮汐',
    icon: '✨',
    color: '#5cf2ff',
    description: '移动异象多刷 +2 个（同步多刷 +2 枚高价异象神器结晶核！），神器爆率提升！',
    lootMultBonus: 1.3,
    xpMultBonus: 1.1,
    visionDeltaPx: 0,
    extraSafes: 0,
    extraMilBoxes: 0,
    extraAnomalies: 2,
    extraHounds: 0,
    extraBandits: 0,
    ambientRadBonus: 0.1
  },
  {
    id: 'ev_blood_moon',
    cnName: '赤红排放预警',
    icon: '🔴',
    color: '#ff4d63',
    description: '高危肉鸽红月事件！强盗与变异体更密集，但战利品爆率 ×1.5、经验 ×1.35！',
    lootMultBonus: 1.5,
    xpMultBonus: 1.35,
    visionDeltaPx: -35,
    extraSafes: 1,
    extraMilBoxes: 2,
    extraAnomalies: 1,
    extraHounds: 3,
    extraBandits: 3,
    ambientRadBonus: 0.22
  }
];

export function rollRoguelikePerkChoices(
  currentStacks: Record<string, number>,
  count = 3
): RoguelikePerkDef[] {
  const pool = ROGUELIKE_PERKS.filter((p) => (currentStacks[p.id] ?? 0) < p.maxStacks);
  const picked: RoguelikePerkDef[] = [];
  const available = [...pool];
  while (picked.length < count && available.length > 0) {
    const idx = Math.floor(Math.random() * available.length);
    picked.push(available[idx]);
    available.splice(idx, 1);
  }
  return picked;
}

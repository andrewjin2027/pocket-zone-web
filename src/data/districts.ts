import { TileKind, ZoneId } from '../types/game';

export type DistrictSlot = 'core' | 'nw' | 'ne' | 'sw' | 'se';
export type DistrictRole = 'core' | 'military' | 'medical' | 'industrial' | 'residential' | 'hazard';

export interface TerrainPatchRule {
  kind: TileKind;
  density: number; // relative patch count scaled by map area
  minR: number;
  maxR: number;
}

export interface DistrictBlueprint {
  slot: DistrictSlot;
  icon: string;
  nameCn: string;
  shortTag: string; // e.g. "医疗药品多" / "军火·强盗多"
  role: DistrictRole;
  accentColor: string;
  concretePref: number; // 0..1 probability buildings use concrete/tile instead of brick/wood
  buildingNames: string[];
  terrains: TerrainPatchRule[];
  wireStrips?: number; // barbed wire barricade strips inside this district
}

export interface MapDistrictRect {
  slot: DistrictSlot;
  icon: string;
  nameCn: string;
  shortTag: string;
  role: DistrictRole;
  accentColor: string;
  x0: number; // tile inclusive
  y0: number;
  x1: number; // tile exclusive
  y1: number;
}

export const ZONE_DISTRICT_BLUEPRINTS: Record<ZoneId, DistrictBlueprint[]> = {
  // ================= 1. 外围封锁线 (128×128 低阶) =================
  cordon: [
    {
      slot: 'core',
      icon: '★',
      nameCn: '中央·边境指挥所',
      shortTag: '核心哨所·军火箱',
      role: 'core',
      accentColor: '#ffd24c',
      concretePref: 0.8,
      buildingNames: ['边境军区指挥所', '中央通讯调度室', '主干道装甲哨卡'],
      terrains: [{ kind: 'tall_grass', density: 2, minR: 2, maxR: 3 }]
    },
    {
      slot: 'nw',
      icon: '🏥',
      nameCn: '西北·战地诊所村',
      shortTag: '医疗急救物资多',
      role: 'medical',
      accentColor: '#5cf2b8',
      concretePref: 0.25,
      buildingNames: ['村口急救诊所', '公路战地医务室', '赤脚医生木屋', '卫生防疫站', '红十字物资棚'],
      terrains: [{ kind: 'tall_grass', density: 4, minR: 2, maxR: 4 }]
    },
    {
      slot: 'ne',
      icon: '🎖️',
      nameCn: '东北·边防军卡区',
      shortTag: '军火补给·强盗巡逻',
      role: 'military',
      accentColor: '#ff9d5c',
      concretePref: 0.65,
      buildingNames: ['前哨守卫木屋', '哨卡检查站', '后勤弹药仓', '边防雷达小屋', '北侧军营值班房'],
      terrains: [{ kind: 'tall_grass', density: 3, minR: 2, maxR: 3 }]
    },
    {
      slot: 'sw',
      icon: '🌾',
      nameCn: '西南·集体农庄区',
      shortTag: '民居杂物·新手友好',
      role: 'residential',
      accentColor: '#9be870',
      concretePref: 0.15,
      buildingNames: ['集体农庄宿舍', '旧粮仓仓库', '林间猎人小屋', '拖拉机修理棚', '废弃农机库房'],
      terrains: [{ kind: 'tall_grass', density: 5, minR: 2, maxR: 4 }]
    },
    {
      slot: 'se',
      icon: '🔧',
      nameCn: '东南·变电走私库',
      shortTag: '五金零件·走私箱',
      role: 'industrial',
      accentColor: '#8ad8ff',
      concretePref: 0.55,
      buildingNames: ['废弃变电站', '走私客隐蔽屋', '机电维修库房', '旧油料中转站', '铁皮杂货仓'],
      terrains: [{ kind: 'tall_grass', density: 3, minR: 2, maxR: 4 }]
    }
  ],

  // ================= 2. 迷雾沼泽 (192×192 低阶) =================
  swamp: [
    {
      slot: 'core',
      icon: '★',
      nameCn: '中央·水闸主泵站',
      shortTag: '沼泽疫医·核心库',
      role: 'core',
      accentColor: '#ffd24c',
      concretePref: 0.85,
      buildingNames: ['水闸中央泵站库', '主泄洪闸控制房', '泵站备件库'],
      terrains: [{ kind: 'mud', density: 4, minR: 2, maxR: 4 }]
    },
    {
      slot: 'nw',
      icon: '🏥',
      nameCn: '西北·隔离检疫区',
      shortTag: '抗辐解毒·医疗多',
      role: 'medical',
      accentColor: '#5cf2b8',
      concretePref: 0.35,
      buildingNames: ['泥潭战地医务棚', '毒雾隔离帐篷区', '生态考察营房', '防疫洗消木屋', '湿地医疗补给点'],
      terrains: [
        { kind: 'tall_grass', density: 6, minR: 3, maxR: 5 },
        { kind: 'mud', density: 3, minR: 2, maxR: 4 }
      ]
    },
    {
      slot: 'ne',
      icon: '🎖️',
      nameCn: '东北·走私船坞区',
      shortTag: '黑市军火·强盗多',
      role: 'military',
      accentColor: '#ff9d5c',
      concretePref: 0.45,
      buildingNames: ['走私船坞仓库', '沼泽黑市接头屋', '芦苇渡口哨所', '浮桥武装收费亭', '暗道军械棚'],
      terrains: [
        { kind: 'tall_grass', density: 5, minR: 3, maxR: 5 },
        { kind: 'mud', density: 5, minR: 3, maxR: 5 }
      ]
    },
    {
      slot: 'sw',
      icon: '🎣',
      nameCn: '西南·废弃渔村',
      shortTag: '渔村搜刮·芦苇潜行',
      role: 'residential',
      accentColor: '#9be870',
      concretePref: 0.15,
      buildingNames: ['渔村高脚木屋', '泥地船具修配房', '防洪物资囤积屋', '沼泽猎人庇护所', '旧鱼干腌制棚'],
      terrains: [
        { kind: 'tall_grass', density: 9, minR: 3, maxR: 5 },
        { kind: 'mud', density: 5, minR: 2, maxR: 5 }
      ]
    },
    {
      slot: 'se',
      icon: '☢️',
      nameCn: '东南·沉没教堂泥沼',
      shortTag: '深泥异象·神器多',
      role: 'hazard',
      accentColor: '#c8ff4d',
      concretePref: 0.5,
      buildingNames: ['教堂废墟地下室', '锈蚀抽水机房', '废弃水文监测站', '沉陷修道院遗屋', '泥沼观测塔基'],
      terrains: [
        { kind: 'mud', density: 11, minR: 3, maxR: 6 },
        { kind: 'tall_grass', density: 5, minR: 2, maxR: 4 }
      ]
    }
  ],

  // ================= 3. 铁锈军工仓库 (256×256 中阶) =================
  depot: [
    {
      slot: 'core',
      icon: '★',
      nameCn: '中央·重甲核心金库',
      shortTag: '重甲屠夫·稀缺保险箱',
      role: 'core',
      accentColor: '#ffd24c',
      concretePref: 0.95,
      buildingNames: ['重工主车间保险库', '厂长机密档案室', '核心总控调度楼'],
      terrains: [{ kind: 'rubble', density: 5, minR: 2, maxR: 4 }],
      wireStrips: 4
    },
    {
      slot: 'nw',
      icon: '☣️',
      nameCn: '西北·危化油料罐区',
      shortTag: '毒液泄区·异象高危',
      role: 'hazard',
      accentColor: '#b8ff47',
      concretePref: 0.85,
      buildingNames: ['油料泵房库', '工业废水处理间', '危化储罐值班室', '变配电控制室', '废液过滤车间'],
      terrains: [
        { kind: 'toxic_sludge', density: 12, minR: 2, maxR: 4 },
        { kind: 'mud', density: 7, minR: 3, maxR: 5 }
      ],
      wireStrips: 4
    },
    {
      slot: 'ne',
      icon: '🎖️',
      nameCn: '东北·苏军军械兵营',
      shortTag: '军火武器·铁丝网/强盗',
      role: 'military',
      accentColor: '#ff9d5c',
      concretePref: 0.85,
      buildingNames: ['苏军军械保管库', '安保装甲哨卡', '弹药整备值班楼', '战术通讯铁皮房', '警卫连营房'],
      terrains: [
        { kind: 'rubble', density: 7, minR: 3, maxR: 5 },
        { kind: 'tall_grass', density: 5, minR: 2, maxR: 4 }
      ],
      wireStrips: 12
    },
    {
      slot: 'sw',
      icon: '🏥',
      nameCn: '西南·厂区战地急救站',
      shortTag: '医疗急救·灌木隐蔽',
      role: 'medical',
      accentColor: '#5cf2b8',
      concretePref: 0.55,
      buildingNames: ['厂区战地急救站', '职工医院门诊楼', '工人集体宿舍', '防化洗消值班室', '应急药械库'],
      terrains: [
        { kind: 'tall_grass', density: 12, minR: 3, maxR: 5 },
        { kind: 'mud', density: 5, minR: 2, maxR: 4 }
      ],
      wireStrips: 3
    },
    {
      slot: 'se',
      icon: '🚂',
      nameCn: '东南·铁路编组厂房',
      shortTag: '重工零件·瓦砾泥泞',
      role: 'industrial',
      accentColor: '#8ad8ff',
      concretePref: 0.8,
      buildingNames: ['机车检修厂房', '铸造分厂车间', '铁路调度值班楼', '钢铁原料仓库', '装卸货台值班房', '重型机床组装间'],
      terrains: [
        { kind: 'rubble', density: 14, minR: 3, maxR: 5 },
        { kind: 'mud', density: 9, minR: 3, maxR: 5 }
      ],
      wireStrips: 5
    }
  ],

  // ================= 4. 普里皮亚季 (256×256 中阶) =================
  pripyat: [
    {
      slot: 'core',
      icon: '★',
      nameCn: '中央·黑鸦军管中心',
      shortTag: '黑鸦上校·核心保险箱',
      role: 'core',
      accentColor: '#ffd24c',
      concretePref: 0.95,
      buildingNames: ['普里皮亚季黑鸦指挥部', '银行金库营业厅', '市委大楼地下室'],
      terrains: [{ kind: 'rubble', density: 6, minR: 2, maxR: 4 }],
      wireStrips: 6
    },
    {
      slot: 'nw',
      icon: '🏥',
      nameCn: '西北·鬼城中央医院区',
      shortTag: '高阶医疗·药房诊所',
      role: 'medical',
      accentColor: '#5cf2b8',
      concretePref: 0.85,
      buildingNames: ['鬼城中央医院', '老城药房诊所', '126号急救住院部', '放射科检验楼', '传染病隔离楼'],
      terrains: [
        { kind: 'tall_grass', density: 9, minR: 3, maxR: 5 },
        { kind: 'rubble', density: 7, minR: 2, maxR: 4 }
      ],
      wireStrips: 3
    },
    {
      slot: 'ne',
      icon: '🎖️',
      nameCn: '东北·市局警械武装区',
      shortTag: '重火力箱·铁丝网街垒',
      role: 'military',
      accentColor: '#ff9d5c',
      concretePref: 0.9,
      buildingNames: ['市公安局武器库', '军管临时指挥亭', '市政档案馆', '消防特勤车库', '戒严卡口岗亭'],
      terrains: [{ kind: 'rubble', density: 9, minR: 3, maxR: 5 }],
      wireStrips: 11
    },
    {
      slot: 'sw',
      icon: '🏢',
      nameCn: '西南·赫鲁晓夫居民区',
      shortTag: '公寓商超·荒草潜行',
      role: 'residential',
      accentColor: '#9be870',
      concretePref: 0.75,
      buildingNames: ['赫鲁晓夫居民公寓', '列宁大道百货楼', '废弃超级市场', '中学体育馆废墟', '高层住宅值班室', '社区供暖锅炉房'],
      terrains: [
        { kind: 'tall_grass', density: 14, minR: 3, maxR: 5 },
        { kind: 'rubble', density: 9, minR: 3, maxR: 5 }
      ],
      wireStrips: 3
    },
    {
      slot: 'se',
      icon: '☢️',
      nameCn: '东南·文化宫核尘广场',
      shortTag: '核尘热斑·高价大红/异象',
      role: 'hazard',
      accentColor: '#ffd24c',
      concretePref: 0.85,
      buildingNames: ['文化宫演出大厅', '波利西亚酒店楼', '红星邮政通讯楼', '儿童乐园售票站', '公交总站调度室'],
      terrains: [
        { kind: 'rad_hotspot', density: 12, minR: 2, maxR: 4 },
        { kind: 'rubble', density: 10, minR: 3, maxR: 5 }
      ],
      wireStrips: 4
    }
  ],

  // ================= 5. X-4 地下核子实验室 (320×320 高阶) =================
  lab_x4: [
    {
      slot: 'core',
      icon: '★',
      nameCn: '中央·生物核心实验区',
      shortTag: 'X-4暴君·绝密保险箱',
      role: 'core',
      accentColor: '#ff5c66',
      concretePref: 1.0,
      buildingNames: ['X-4 生物核心实验机房', '幽能实验观测室', '首席研究员密室'],
      terrains: [{ kind: 'rad_hotspot', density: 6, minR: 2, maxR: 4 }],
      wireStrips: 5
    },
    {
      slot: 'nw',
      icon: '☣️',
      nameCn: '西北·生化冷库泄毒区',
      shortTag: '剧毒废液·防化捷径/异象',
      role: 'hazard',
      accentColor: '#b8ff47',
      concretePref: 1.0,
      buildingNames: ['生化样本冷库', '危化品密封仓', '基因培养档案室', '毒剂合成实验室', '地下排污处理厅'],
      terrains: [
        { kind: 'toxic_sludge', density: 20, minR: 3, maxR: 5 },
        { kind: 'mud', density: 9, minR: 3, maxR: 5 }
      ],
      wireStrips: 5
    },
    {
      slot: 'ne',
      icon: '🎖️',
      nameCn: '东北·特勤安保武装区',
      shortTag: '特种军械·重兵铁丝网',
      role: 'military',
      accentColor: '#ff9d5c',
      concretePref: 1.0,
      buildingNames: ['军方武装警卫室', '特勤小队整备间', '安防监控中控台', '地下通道闸口室', '重型枪械测试间'],
      terrains: [{ kind: 'rubble', density: 13, minR: 3, maxR: 5 }],
      wireStrips: 15
    },
    {
      slot: 'sw',
      icon: '🏥',
      nameCn: '西南·隔离洗消医疗区',
      shortTag: '抗辐针剂·科研补给',
      role: 'medical',
      accentColor: '#5cf2b8',
      concretePref: 0.95,
      buildingNames: ['隔离洗消医务室', '科研人员宿舍区', '后勤装备补给库', '辐射病抢救手术室', '生命维持药械间'],
      terrains: [
        { kind: 'rubble', density: 10, minR: 3, maxR: 5 },
        { kind: 'mud', density: 6, minR: 2, maxR: 4 }
      ],
      wireStrips: 4
    },
    {
      slot: 'se',
      icon: '☢️',
      nameCn: '东南·核废高压主机区',
      shortTag: '强辐射热斑·绝密数据',
      role: 'hazard',
      accentColor: '#ffd24c',
      concretePref: 1.0,
      buildingNames: ['放射性废物处理间', '高压配电控制厅', '数据磁带主机房', '通风过滤泵站', '应急发电室'],
      terrains: [
        { kind: 'rad_hotspot', density: 19, minR: 3, maxR: 5 },
        { kind: 'rubble', density: 10, minR: 3, maxR: 5 },
        { kind: 'toxic_sludge', density: 8, minR: 2, maxR: 4 }
      ],
      wireStrips: 5
    }
  ],

  // ================= 6. 4号反应堆石棺 (320×320 高阶) =================
  cnpp: [
    {
      slot: 'core',
      icon: '★',
      nameCn: '中央·4号机组石棺核心',
      shortTag: '石棺守望者·绝密保险箱',
      role: 'core',
      accentColor: '#ff2e63',
      concretePref: 1.0,
      buildingNames: ['4号机组石棺核心控制室', '反应堆大厅掩体', '石棺铅墙指挥所'],
      terrains: [{ kind: 'rad_hotspot', density: 9, minR: 3, maxR: 5 }],
      wireStrips: 7
    },
    {
      slot: 'nw',
      icon: '☢️',
      nameCn: '西北·石墨核尘焦土区',
      shortTag: '极高辐射·顶级大红/神器',
      role: 'hazard',
      accentColor: '#ffd24c',
      concretePref: 1.0,
      buildingNames: ['石墨残骸封存库', '核燃料转运厅', '辐射剂量监测站', '残骸屏蔽掩体', '北侧废墟机房'],
      terrains: [
        { kind: 'rad_hotspot', density: 24, minR: 3, maxR: 6 },
        { kind: 'rubble', density: 14, minR: 3, maxR: 6 }
      ],
      wireStrips: 6
    },
    {
      slot: 'ne',
      icon: '🎖️',
      nameCn: '东北·石棺重甲卫戍区',
      shortTag: '外骨骼军械·重兵铁丝网',
      role: 'military',
      accentColor: '#ff9d5c',
      concretePref: 1.0,
      buildingNames: ['石棺重甲警卫室', '机动防空掩体库', '特种外骨骼整备间', '军方弹药转运库', '东部防线指挥亭'],
      terrains: [{ kind: 'rubble', density: 14, minR: 3, maxR: 5 }],
      wireStrips: 16
    },
    {
      slot: 'sw',
      icon: '🏥',
      nameCn: '西南·防辐射洗消医疗站',
      shortTag: '急救抗辐·战备中转',
      role: 'medical',
      accentColor: '#5cf2b8',
      concretePref: 0.95,
      buildingNames: ['防辐射急救清洗站', '核灾应急医疗地堡', '清理人休整站', '防化装备补给仓', '地下急救通道口'],
      terrains: [
        { kind: 'mud', density: 11, minR: 3, maxR: 5 },
        { kind: 'rubble', density: 10, minR: 3, maxR: 5 }
      ],
      wireStrips: 4
    },
    {
      slot: 'se',
      icon: '☣️',
      nameCn: '东南·主循环冷却毒渠区',
      shortTag: '毒泥冷却渠·防化穿插',
      role: 'hazard',
      accentColor: '#b8ff47',
      concretePref: 1.0,
      buildingNames: ['主循环冷却泵房', '涡轮发电机大厅', '重水泄放车间', '冷却塔检修室', '废水沉淀控制楼'],
      terrains: [
        { kind: 'toxic_sludge', density: 20, minR: 3, maxR: 5 },
        { kind: 'mud', density: 12, minR: 3, maxR: 5 },
        { kind: 'rad_hotspot', density: 10, minR: 2, maxR: 4 }
      ],
      wireStrips: 5
    }
  ]
};

/**
 * Build the 5 fixed-orientation functional districts (Center Core + NW/NE/SW/SE)
 * with slight local boundary jitter (±3%) so macro map knowledge stays 100% learnable
 * while each raid feels organic.
 */
export function buildMapDistricts(zoneId: ZoneId, S: number): MapDistrictRect[] {
  const bps = ZONE_DISTRICT_BLUEPRINTS[zoneId];
  const jitter = Math.max(2, Math.floor(S * 0.025));
  const midX = Math.floor(S * 0.5) + Math.floor((Math.random() * 2 - 1) * jitter);
  const midY = Math.floor(S * 0.5) + Math.floor((Math.random() * 2 - 1) * jitter);
  const coreHalf = Math.max(15, Math.floor(S * 0.17));

  const rects: Record<DistrictSlot, { x0: number; y0: number; x1: number; y1: number }> = {
    core: {
      x0: Math.max(10, midX - coreHalf),
      y0: Math.max(10, midY - coreHalf),
      x1: Math.min(S - 10, midX + coreHalf),
      y1: Math.min(S - 10, midY + coreHalf)
    },
    nw: { x0: 4, y0: 4, x1: midX, y1: midY },
    ne: { x0: midX, y0: 4, x1: S - 4, y1: midY },
    sw: { x0: 4, y0: midY, x1: midX, y1: S - 4 },
    se: { x0: midX, y0: midY, x1: S - 4, y1: S - 4 }
  };

  return bps.map((bp) => ({
    slot: bp.slot,
    icon: bp.icon,
    nameCn: bp.nameCn,
    shortTag: bp.shortTag,
    role: bp.role,
    accentColor: bp.accentColor,
    ...rects[bp.slot]
  }));
}

export function getDistrictAtTile(
  districts: MapDistrictRect[],
  tx: number,
  ty: number
): MapDistrictRect | null {
  // Check Center Core first because it overlaps the inner corners of the 4 quadrants!
  const core = districts.find((d) => d.slot === 'core');
  if (core && tx >= core.x0 && tx < core.x1 && ty >= core.y0 && ty < core.y1) {
    return core;
  }
  for (const d of districts) {
    if (d.slot === 'core') continue;
    if (tx >= d.x0 && tx < d.x1 && ty >= d.y0 && ty < d.y1) {
      return d;
    }
  }
  return core ?? districts[0] ?? null;
}

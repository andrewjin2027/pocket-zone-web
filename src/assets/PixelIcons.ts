import { WeaponClass } from '../types/game';

/**
 * Crisp 16x16 integer-grid pixel-art SVG icon set for Pocket Zone: Extraction.
 * Zero external asset dependencies; renders razor-sharp with shape-rendering="crispEdges".
 */
const PIXEL_PATHS: Record<string, string> = {
  // Vitals & Status
  heart: `
    <rect x="3" y="3" width="4" height="3" fill="#d95a63"/>
    <rect x="9" y="3" width="4" height="3" fill="#d95a63"/>
    <rect x="2" y="4" width="12" height="4" fill="#e66a73"/>
    <rect x="3" y="8" width="10" height="2" fill="#c94952"/>
    <rect x="5" y="10" width="6" height="2" fill="#b33d46"/>
    <rect x="7" y="12" width="2" height="2" fill="#993039"/>
    <rect x="3" y="4" width="2" height="1" fill="#ffc2c6"/>
  `,
  shield: `
    <rect x="3" y="2" width="10" height="2" fill="#639cd6"/>
    <rect x="2" y="4" width="12" height="5" fill="#4f88c2"/>
    <rect x="3" y="9" width="10" height="2" fill="#3f72a6"/>
    <rect x="5" y="11" width="6" height="2" fill="#315d8a"/>
    <rect x="7" y="13" width="2" height="1" fill="#26496e"/>
    <rect x="4" y="4" width="2" height="4" fill="#9cc7f2"/>
  `,
  energy_shield: `
    <rect x="7" y="1" width="2" height="2" fill="#8cf2ff"/>
    <rect x="5" y="3" width="6" height="2" fill="#5fd6e6"/>
    <rect x="3" y="5" width="10" height="6" fill="#44b4c4"/>
    <rect x="5" y="11" width="6" height="2" fill="#2d8c99"/>
    <rect x="7" y="13" width="2" height="2" fill="#1e6873"/>
    <rect x="6" y="5" width="4" height="4" fill="#c9fbff"/>
  `,
  bolt: `
    <rect x="7" y="1" width="4" height="3" fill="#f0c85c"/>
    <rect x="5" y="4" width="5" height="3" fill="#e6b44c"/>
    <rect x="4" y="7" width="8" height="2" fill="#ffd970"/>
    <rect x="6" y="9" width="5" height="3" fill="#e6b44c"/>
    <rect x="5" y="12" width="3" height="3" fill="#c99432"/>
  `,
  rad: `
    <rect x="2" y="2" width="12" height="12" fill="none" stroke="#c8d94c" stroke-width="1" opacity="0.25"/>
    <rect x="4" y="2" width="3" height="4" fill="#d4e64e"/>
    <rect x="9" y="2" width="3" height="4" fill="#d4e64e"/>
    <rect x="3" y="4" width="3" height="3" fill="#b8cc37"/>
    <rect x="10" y="4" width="3" height="3" fill="#b8cc37"/>
    <rect x="6" y="9" width="4" height="5" fill="#d4e64e"/>
    <rect x="7" y="7" width="2" height="2" fill="#14181b"/>
    <rect x="6" y="6" width="4" height="1" fill="#e8f57d"/>
  `,
  bleed: `
    <rect x="7" y="2" width="2" height="3" fill="#e8646e"/>
    <rect x="5" y="5" width="6" height="3" fill="#d94550"/>
    <rect x="4" y="8" width="8" height="4" fill="#c4333e"/>
    <rect x="6" y="12" width="4" height="2" fill="#99232c"/>
    <rect x="6" y="6" width="1" height="3" fill="#ffb8be"/>
  `,
  poison: `
    <rect x="4" y="3" width="8" height="6" fill="#99d64f"/>
    <rect x="5" y="9" width="6" height="3" fill="#7cb835"/>
    <rect x="5" y="5" width="2" height="2" fill="#1a2112"/>
    <rect x="9" y="5" width="2" height="2" fill="#1a2112"/>
    <rect x="7" y="8" width="2" height="1" fill="#1a2112"/>
    <rect x="6" y="12" width="1" height="2" fill="#a8e35b"/>
    <rect x="9" y="12" width="1" height="2" fill="#a8e35b"/>
  `,

  // Telemetry & Utility
  clock: `
    <rect x="4" y="2" width="8" height="12" fill="#2c353d"/>
    <rect x="2" y="4" width="12" height="8" fill="#2c353d"/>
    <rect x="4" y="3" width="8" height="10" fill="#14181c"/>
    <rect x="3" y="4" width="10" height="8" fill="#14181c"/>
    <rect x="7" y="4" width="2" height="4" fill="#e6b44c"/>
    <rect x="7" y="7" width="4" height="2" fill="#e6b44c"/>
    <rect x="5" y="1" width="6" height="1" fill="#738694"/>
  `,
  weight: `
    <rect x="5" y="2" width="6" height="2" fill="#8fa0ab"/>
    <rect x="6" y="4" width="4" height="2" fill="#5e707d"/>
    <rect x="3" y="6" width="10" height="2" fill="#788b99"/>
    <rect x="2" y="8" width="12" height="6" fill="#4f606b"/>
    <rect x="4" y="10" width="8" height="1" fill="#8fa0ab"/>
  `,
  compass: `
    <rect x="4" y="2" width="8" height="12" fill="#28382e"/>
    <rect x="2" y="4" width="12" height="8" fill="#28382e"/>
    <rect x="4" y="3" width="8" height="10" fill="#111a14"/>
    <rect x="3" y="4" width="10" height="8" fill="#111a14"/>
    <rect x="7" y="4" width="2" height="4" fill="#69c983"/>
    <rect x="7" y="8" width="2" height="4" fill="#4b6154"/>
    <rect x="7" y="7" width="2" height="2" fill="#e6edf2"/>
  `,
  pin: `
    <rect x="5" y="2" width="6" height="2" fill="#e6b44c"/>
    <rect x="4" y="4" width="8" height="4" fill="#d9a13b"/>
    <rect x="5" y="8" width="6" height="2" fill="#b8842a"/>
    <rect x="7" y="10" width="2" height="4" fill="#8fa0ab"/>
    <rect x="7" y="5" width="2" height="2" fill="#1a1f24"/>
  `,
  extract: `
    <rect x="2" y="11" width="12" height="2" fill="#69c983"/>
    <rect x="4" y="6" width="8" height="4" fill="#4fb06a"/>
    <rect x="6" y="4" width="4" height="2" fill="#8be0a2"/>
    <rect x="7" y="2" width="2" height="2" fill="#d9ffe3"/>
    <rect x="2" y="3" width="12" height="1" fill="#69c983" opacity="0.5"/>
  `,
  map: `
    <rect x="2" y="3" width="4" height="10" fill="#5e707d"/>
    <rect x="6" y="4" width="4" height="10" fill="#3f4d57"/>
    <rect x="10" y="2" width="4" height="10" fill="#5e707d"/>
    <rect x="3" y="6" width="2" height="2" fill="#69c983"/>
    <rect x="7" y="8" width="2" height="2" fill="#e6b44c"/>
    <rect x="11" y="5" width="2" height="2" fill="#67c4d1"/>
  `,
  bag: `
    <rect x="5" y="2" width="6" height="2" fill="#8f7248"/>
    <rect x="3" y="4" width="10" height="10" fill="#705836"/>
    <rect x="2" y="7" width="2" height="5" fill="#544228"/>
    <rect x="12" y="7" width="2" height="5" fill="#544228"/>
    <rect x="5" y="6" width="6" height="3" fill="#8c6f46"/>
    <rect x="7" y="8" width="2" height="2" fill="#e6b44c"/>
  `,
  sound_on: `
    <rect x="2" y="6" width="3" height="4" fill="#8fa0ab"/>
    <rect x="5" y="4" width="3" height="8" fill="#b7c6d1"/>
    <rect x="10" y="5" width="1" height="6" fill="#69c983"/>
    <rect x="12" y="3" width="1" height="10" fill="#69c983"/>
  `,
  sound_off: `
    <rect x="2" y="6" width="3" height="4" fill="#6d7a82"/>
    <rect x="5" y="4" width="3" height="8" fill="#808e96"/>
    <rect x="10" y="5" width="2" height="2" fill="#d95a63"/>
    <rect x="12" y="7" width="2" height="2" fill="#d95a63"/>
    <rect x="10" y="9" width="2" height="2" fill="#d95a63"/>
    <rect x="12" y="5" width="2" height="2" fill="#d95a63"/>
  `,
  abort: `
    <rect x="3" y="2" width="2" height="12" fill="#8fa0ab"/>
    <rect x="5" y="3" width="8" height="5" fill="#d95a63"/>
    <rect x="7" y="5" width="4" height="1" fill="#f7b5ba"/>
  `,
  ai_bot: `
    <rect x="7" y="1" width="2" height="2" fill="#67c4d1"/>
    <rect x="3" y="3" width="10" height="9" fill="#3a4c57"/>
    <rect x="4" y="4" width="8" height="7" fill="#1c272e"/>
    <rect x="5" y="6" width="2" height="2" fill="#67c4d1"/>
    <rect x="9" y="6" width="2" height="2" fill="#67c4d1"/>
    <rect x="6" y="9" width="4" height="1" fill="#8fa0ab"/>
    <rect x="4" y="12" width="8" height="2" fill="#4f6370"/>
  `,
  ai_stop: `
    <rect x="3" y="3" width="10" height="10" fill="#2c353d"/>
    <rect x="5" y="5" width="6" height="6" fill="#d95a63"/>
  `,
  rubles: `
    <rect x="5" y="2" width="5" height="2" fill="#e6b44c"/>
    <rect x="5" y="4" width="2" height="10" fill="#e6b44c"/>
    <rect x="9" y="4" width="2" height="4" fill="#e6b44c"/>
    <rect x="3" y="7" width="7" height="2" fill="#e6b44c"/>
    <rect x="3" y="10" width="6" height="1" fill="#c99432"/>
  `,
  medal: `
    <rect x="4" y="1" width="3" height="5" fill="#d95a63"/>
    <rect x="9" y="1" width="3" height="5" fill="#4f88c2"/>
    <rect x="5" y="6" width="6" height="6" fill="#e6b44c"/>
    <rect x="6" y="7" width="4" height="4" fill="#ffd970"/>
    <rect x="7" y="12" width="2" height="2" fill="#b8842a"/>
  `,
  dna: `
    <rect x="4" y="2" width="2" height="3" fill="#a882e8"/>
    <rect x="10" y="2" width="2" height="3" fill="#67c4d1"/>
    <rect x="6" y="5" width="4" height="2" fill="#d1bcf5"/>
    <rect x="5" y="7" width="6" height="2" fill="#8fa8d9"/>
    <rect x="4" y="10" width="2" height="4" fill="#67c4d1"/>
    <rect x="10" y="10" width="2" height="4" fill="#a882e8"/>
  `,
  warn: `
    <rect x="7" y="2" width="2" height="3" fill="#e6b44c"/>
    <rect x="5" y="5" width="6" height="3" fill="#e6b44c"/>
    <rect x="3" y="8" width="10" height="4" fill="#d99d36"/>
    <rect x="2" y="12" width="12" height="2" fill="#b87e24"/>
    <rect x="7" y="6" width="2" height="4" fill="#181c20"/>
    <rect x="7" y="11" width="2" height="1" fill="#181c20"/>
  `,

  // Weather
  cloud: `
    <rect x="5" y="5" width="5" height="2" fill="#b8c4cc"/>
    <rect x="3" y="7" width="10" height="4" fill="#9fb0ba"/>
    <rect x="2" y="9" width="12" height="2" fill="#7d8f99"/>
  `,
  sun: `
    <rect x="7" y="1" width="2" height="2" fill="#e6b44c"/>
    <rect x="7" y="13" width="2" height="2" fill="#e6b44c"/>
    <rect x="1" y="7" width="2" height="2" fill="#e6b44c"/>
    <rect x="13" y="7" width="2" height="2" fill="#e6b44c"/>
    <rect x="5" y="5" width="6" height="6" fill="#ffd261"/>
    <rect x="6" y="6" width="4" height="4" fill="#fff0b0"/>
  `,
  moon: `
    <rect x="6" y="2" width="5" height="2" fill="#c7d8f0"/>
    <rect x="4" y="4" width="4" height="8" fill="#a8bede"/>
    <rect x="6" y="12" width="5" height="2" fill="#8aa3c7"/>
    <rect x="8" y="4" width="2" height="2" fill="#c7d8f0"/>
    <rect x="8" y="10" width="2" height="2" fill="#a8bede"/>
  `,
  dusk: `
    <rect x="5" y="5" width="6" height="4" fill="#e68d4c"/>
    <rect x="2" y="9" width="12" height="2" fill="#c9653c"/>
    <rect x="3" y="12" width="10" height="1" fill="#6b5070"/>
  `,
  rain: `
    <rect x="4" y="3" width="8" height="4" fill="#80929e"/>
    <rect x="2" y="5" width="12" height="3" fill="#697b87"/>
    <rect x="4" y="10" width="1" height="3" fill="#67c4d1"/>
    <rect x="8" y="11" width="1" height="3" fill="#67c4d1"/>
    <rect x="11" y="9" width="1" height="3" fill="#67c4d1"/>
  `,

  // Hotbar & Weapons
  gun: `
    <rect x="1" y="5" width="11" height="3" fill="#9aa8b2"/>
    <rect x="12" y="6" width="3" height="2" fill="#6d7b85"/>
    <rect x="2" y="8" width="4" height="4" fill="#6e5638"/>
    <rect x="7" y="8" width="2" height="4" fill="#4f5b63"/>
    <rect x="1" y="6" width="2" height="1" fill="#c7d2d9"/>
  `,
  pistol: `
    <rect x="3" y="4" width="9" height="3" fill="#a8b5bf"/>
    <rect x="12" y="5" width="2" height="1" fill="#707e87"/>
    <rect x="4" y="7" width="3" height="5" fill="#4d575e"/>
    <rect x="7" y="7" width="2" height="2" fill="#707e87"/>
  `,
  smg: `
    <rect x="1" y="6" width="2" height="3" fill="#546069"/>
    <rect x="3" y="5" width="8" height="3" fill="#8d9ba6"/>
    <rect x="11" y="6" width="4" height="1" fill="#626f78"/>
    <rect x="6" y="8" width="2" height="5" fill="#3e474f"/>
    <rect x="3" y="8" width="2" height="3" fill="#4d575e"/>
  `,
  shotgun: `
    <rect x="1" y="7" width="3" height="3" fill="#7a5230"/>
    <rect x="4" y="6" width="11" height="2" fill="#8d9aa3"/>
    <rect x="6" y="8" width="5" height="2" fill="#8c5f38"/>
    <rect x="12" y="8" width="2" height="1" fill="#5b666e"/>
  `,
  ar: `
    <rect x="1" y="6" width="3" height="3" fill="#755233"/>
    <rect x="4" y="5" width="8" height="3" fill="#8c99a3"/>
    <rect x="12" y="6" width="3" height="1" fill="#5a656e"/>
    <rect x="7" y="8" width="2" height="4" fill="#6e4b2e"/>
    <rect x="4" y="8" width="2" height="3" fill="#434d54"/>
  `,
  sniper: `
    <rect x="1" y="7" width="3" height="3" fill="#525f4d"/>
    <rect x="4" y="6" width="7" height="2" fill="#72806d"/>
    <rect x="11" y="6" width="4" height="1" fill="#9aa8b2"/>
    <rect x="5" y="4" width="5" height="2" fill="#2e363c"/>
    <rect x="6" y="4" width="1" height="1" fill="#67c4d1"/>
    <rect x="6" y="8" width="2" height="3" fill="#424a3f"/>
  `,
  lmg: `
    <rect x="1" y="6" width="3" height="3" fill="#59503e"/>
    <rect x="4" y="5" width="9" height="3" fill="#7e8c96"/>
    <rect x="13" y="6" width="2" height="1" fill="#59646b"/>
    <rect x="6" y="8" width="4" height="4" fill="#6b5e3d"/>
    <rect x="11" y="8" width="1" height="4" fill="#464f57"/>
    <rect x="13" y="8" width="1" height="4" fill="#464f57"/>
  `,
  ammo: `
    <rect x="3" y="6" width="3" height="7" fill="#d4a442"/>
    <rect x="4" y="3" width="1" height="3" fill="#a87c2b"/>
    <rect x="7" y="5" width="3" height="8" fill="#e6b44c"/>
    <rect x="8" y="2" width="1" height="3" fill="#a87c2b"/>
    <rect x="11" y="7" width="2" height="6" fill="#c99432"/>
  `,
  medkit: `
    <rect x="2" y="4" width="12" height="10" fill="#d9e0e6"/>
    <rect x="5" y="2" width="6" height="2" fill="#8f9ba3"/>
    <rect x="7" y="6" width="2" height="6" fill="#d95a63"/>
    <rect x="5" y="8" width="6" height="2" fill="#d95a63"/>
  `,
  bandage: `
    <rect x="3" y="6" width="10" height="5" fill="#e6e1d5"/>
    <rect x="6" y="6" width="4" height="5" fill="#d9898f"/>
    <rect x="4" y="5" width="8" height="1" fill="#b8b2a5"/>
    <rect x="7" y="7" width="2" height="3" fill="#d95a63"/>
  `,
  antirad: `
    <rect x="5" y="2" width="6" height="2" fill="#8fa0ab"/>
    <rect x="6" y="4" width="4" height="2" fill="#c8d94c"/>
    <rect x="4" y="6" width="8" height="8" fill="#6d8f4a"/>
    <rect x="6" y="8" width="4" height="4" fill="#d4e64e"/>
  `,
  grenade: `
    <rect x="6" y="2" width="4" height="2" fill="#8fa0ab"/>
    <rect x="10" y="2" width="2" height="4" fill="#e6b44c"/>
    <rect x="4" y="5" width="8" height="8" fill="#4f6647"/>
    <rect x="5" y="4" width="6" height="10" fill="#5e7855"/>
    <rect x="4" y="8" width="8" height="1" fill="#32402d"/>
    <rect x="7" y="5" width="1" height="8" fill="#32402d"/>
  `,
  flash: `
    <rect x="5" y="2" width="6" height="2" fill="#8fa0ab"/>
    <rect x="5" y="4" width="6" height="10" fill="#cfd6db"/>
    <rect x="5" y="7" width="6" height="3" fill="#e6b44c"/>
    <rect x="6" y="8" width="4" height="1" fill="#fff3b0"/>
  `,
  nut: `
    <rect x="5" y="3" width="6" height="2" fill="#67c4d1"/>
    <rect x="3" y="5" width="10" height="6" fill="#599da8"/>
    <rect x="5" y="11" width="6" height="2" fill="#467c85"/>
    <rect x="6" y="6" width="4" height="4" fill="#14181c"/>
  `,
  wrench: `
    <rect x="10" y="2" width="4" height="4" fill="#9fb0ba"/>
    <rect x="12" y="3" width="2" height="2" fill="#181c20"/>
    <rect x="8" y="6" width="3" height="2" fill="#80929e"/>
    <rect x="6" y="8" width="3" height="2" fill="#80929e"/>
    <rect x="4" y="10" width="3" height="3" fill="#697b87"/>
    <rect x="2" y="12" width="3" height="2" fill="#e6b44c"/>
  `,
  crate: `
    <rect x="2" y="3" width="12" height="10" fill="#755a36"/>
    <rect x="2" y="3" width="12" height="2" fill="#997748"/>
    <rect x="2" y="11" width="12" height="2" fill="#544026"/>
    <rect x="7" y="5" width="2" height="6" fill="#e6b44c"/>
  `,
  shop: `
    <rect x="2" y="3" width="12" height="3" fill="#b85c4f"/>
    <rect x="3" y="6" width="10" height="8" fill="#5e6c75"/>
    <rect x="5" y="8" width="6" height="4" fill="#181c20"/>
    <rect x="6" y="9" width="4" height="2" fill="#e6b44c"/>
  `,
  hideout: `
    <rect x="7" y="2" width="2" height="2" fill="#9fb0ba"/>
    <rect x="4" y="4" width="8" height="2" fill="#788b99"/>
    <rect x="2" y="6" width="12" height="8" fill="#46545e"/>
    <rect x="6" y="9" width="4" height="5" fill="#181c20"/>
    <rect x="7" y="11" width="2" height="1" fill="#e6b44c"/>
  `,
  deploy: `
    <rect x="3" y="2" width="10" height="12" fill="#2e3b33"/>
    <rect x="5" y="4" width="6" height="6" fill="#69c983"/>
    <rect x="6" y="6" width="4" height="2" fill="#d9ffe3"/>
    <rect x="7" y="11" width="2" height="2" fill="#e6b44c"/>
  `,
  keycard: `
    <rect x="2" y="4" width="12" height="8" fill="#498fa3"/>
    <rect x="3" y="5" width="4" height="3" fill="#e6b44c"/>
    <rect x="8" y="6" width="5" height="1" fill="#d6f2f7"/>
    <rect x="8" y="9" width="4" height="1" fill="#96d4e0"/>
  `
};

export type PixelIconName = keyof typeof PIXEL_PATHS;

export function pxIcon(name: string, size = 14, extraClass = ''): string {
  const body = PIXEL_PATHS[name] ?? PIXEL_PATHS.crate;
  return `<svg class="px-icon ${extraClass}" width="${size}" height="${size}" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
}

export function weatherIconName(emoji: string): string {
  if (emoji.includes('🌙') || emoji.includes('🌑')) return 'moon';
  if (emoji.includes('🌇') || emoji.includes('🌅')) return 'dusk';
  if (emoji.includes('🌧') || emoji.includes('⛈')) return 'rain';
  if (emoji.includes('☀')) return 'sun';
  return 'cloud';
}

export interface WeaponClassTacticalMeta {
  code: string;
  color: string;
  roleCn: string;
  traitTag: string;
  traitDetail: string;
  icon: string;
}

export const WEAPON_CLASS_META: Record<WeaponClass, WeaponClassTacticalMeta> = {
  pistol: {
    code: 'HG',
    color: '#b8c4cc',
    roleCn: '快拔副武器',
    traitTag: '移动稳 · 快拔',
    traitDetail: '移动散布惩罚极低，首发射击精准，适合残弹救急与侧翼转点',
    icon: 'pistol'
  },
  smg: {
    code: 'SMG',
    color: '#67c4d1',
    roleCn: '近战泼水',
    traitTag: '高射速 · 肉伤+',
    traitDetail: '奔跑扫射惩罚极小，近距(10m内)对无甲丧尸/变异犬伤害+12%',
    icon: 'smg'
  },
  shotgun: {
    code: 'SG',
    color: '#e68f4c',
    roleCn: '破门击退',
    traitTag: '击退 · 中心定弹',
    traitDetail: '必含中心弹丸，命中强力击退打断扑咬，贴脸(7m内)伤害+18%',
    icon: 'shotgun'
  },
  ar: {
    code: 'AR',
    color: '#69c983',
    roleCn: '全能点射',
    traitTag: '前3发激光',
    traitDetail: '点射前3发散布缩至72%，持续泼水后坐递增，鼓励短点射控枪',
    icon: 'ar'
  },
  sniper: {
    code: 'DMR',
    color: '#e6b44c',
    roleCn: '穿甲贯通',
    traitTag: '穿1敌 · 凝神+35%',
    traitDetail: '弹丸可穿透首名敌人(75%续伤)；静止≥0.35s触发凝神暴击(+35%)',
    icon: 'sniper'
  },
  lmg: {
    code: 'LMG',
    color: '#d96e76',
    roleCn: '重火力压制',
    traitTag: '越打越稳 · 压制',
    traitDetail: '连射4发后散布反向收紧至76%，命中敌人附加短暂压制减速',
    icon: 'lmg'
  }
};

import {
  ContainerKind,
  ContainerVisualStyle,
  EnemyKind,
  MapTheme,
  TileKind,
  WorldPropKind
} from '../types/game';

export const TILE_SIZE = 40; // High-detail 32x32 painterly pixel art scaled crisp to 40px!
const ART_GRID = 32;

const tileCache = new Map<string, HTMLCanvasElement>();
const propCache = new Map<string, HTMLCanvasElement>();

function makeArtCanvas(
  drawFn: (g: CanvasRenderingContext2D) => void,
  w = ART_GRID,
  h = ART_GRID
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  drawFn(g);
  return c;
}

// Deterministic micro-PRNG for rich painterly pixel dithering inside cached sprites
function makeSeededRand(seed: number): () => number {
  let s = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function getTileSprite(
  kind: TileKind,
  theme: MapTheme,
  variant: number
): HTMLCanvasElement {
  const v = variant & 3;
  const key = `${kind}_${theme}_${v}`;
  const cached = tileCache.get(key);
  if (cached) return cached;

  const rnd = makeSeededRand(
    v * 977 +
      kind.charCodeAt(0) * 131 +
      kind.charCodeAt(kind.length - 1) * 53 +
      theme.charCodeAt(0) * 31
  );

  const sprite = makeArtCanvas((g) => {
    if (kind === 'grass') {
      // Painterly Liminaut/STALKER overgrown turf with layered grass blades, moss & autumn tufts!
      const palette: Record<MapTheme, [string, string, string, string, string]> = {
        grassland: ['#313c26', '#3d4c2f', '#26301e', '#586939', '#736c3e'],
        swamp: ['#233326', '#2e4531', '#1a271d', '#466942', '#5c6b3a'],
        industrial: ['#2f352e', '#3a4238', '#242924', '#4d5742', '#61563d'],
        urban: ['#313630', '#3d443b', '#262a26', '#525c47', '#69583c'],
        laboratory: ['#232a2e', '#2d373b', '#1b2024', '#3d4f49', '#4f5744'],
        sarcophagus: ['#292727', '#353130', '#1f1d1e', '#4d4137', '#6b4d38']
      };
      const [base, mid, dark, blade, dry] = palette[theme];
      g.fillStyle = base;
      g.fillRect(0, 0, 32, 32);

      // Soft organic dither patches
      for (let i = 0; i < 24; i++) {
        g.fillStyle = i % 2 === 0 ? mid : dark;
        g.fillRect(Math.floor(rnd() * 30), Math.floor(rnd() * 30), 2 + Math.floor(rnd() * 3), 2);
      }
      // Fine swaying pixel grass tufts
      for (let i = 0; i < 18; i++) {
        const bx = Math.floor(rnd() * 30) + 1;
        const by = Math.floor(rnd() * 27) + 2;
        g.fillStyle = dark;
        g.fillRect(bx, by + 3, 2, 1);
        g.fillStyle = i % 4 === 0 ? dry : blade;
        g.fillRect(bx, by, 1, 3);
        if (rnd() < 0.55) g.fillRect(bx + 1, by + 1, 1, 2);
      }
      // Occasional tiny fallen autumn leaf speck on grassland/urban/industrial
      if (theme === 'grassland' || theme === 'urban' || theme === 'industrial') {
        if (v === 1 || v === 3) {
          g.fillStyle = '#a86b32';
          g.fillRect(Math.floor(rnd() * 26) + 3, Math.floor(rnd() * 26) + 3, 2, 1);
          g.fillStyle = '#c98a3b';
          g.fillRect(Math.floor(rnd() * 26) + 3, Math.floor(rnd() * 26) + 3, 1, 1);
        }
      }
    } else if (kind === 'dirt') {
      const dirtBase = theme === 'swamp' ? '#3a3426' : theme === 'sarcophagus' ? '#38302d' : '#453a2c';
      const dirtMid = theme === 'swamp' ? '#47402f' : theme === 'sarcophagus' ? '#473d39' : '#544636';
      const dirtDark = '#2c241b';
      g.fillStyle = dirtBase;
      g.fillRect(0, 0, 32, 32);
      for (let i = 0; i < 22; i++) {
        g.fillStyle = i % 3 === 0 ? dirtDark : dirtMid;
        g.fillRect(Math.floor(rnd() * 29), Math.floor(rnd() * 29), 2 + Math.floor(rnd() * 4), 2);
      }
      // Tiny pebbles & worn wheel tracks
      g.fillStyle = '#6b5e4c';
      for (let i = 0; i < 6; i++) {
        g.fillRect(Math.floor(rnd() * 30), Math.floor(rnd() * 30), 1, 1);
      }
    } else if (kind === 'road') {
      // Cracked Soviet asphalt highway with weathered cracks & fallen golden autumn leaves!
      g.fillStyle = theme === 'urban' ? '#2e3338' : theme === 'sarcophagus' ? '#28292e' : '#2a2e32';
      g.fillRect(0, 0, 32, 32);
      for (let i = 0; i < 20; i++) {
        g.fillStyle = i % 2 === 0 ? '#353b40' : '#222629';
        g.fillRect(Math.floor(rnd() * 30), Math.floor(rnd() * 30), 2 + Math.floor(rnd() * 3), 2);
      }
      // Jagged asphalt fissure crack
      g.fillStyle = '#181b1e';
      let cx = 6 + v * 6;
      for (let y = 3; y < 24; y += 3) {
        g.fillRect(cx, y, 1, 3);
        if (rnd() < 0.5) cx += rnd() < 0.5 ? 1 : -1;
      }
      // Tiny moss/weed sprouting in road crack
      if (v === 2) {
        g.fillStyle = '#4f6338';
        g.fillRect(cx - 1, 14, 2, 2);
      }
      // Faded lane stripe
      if (v === 0) {
        g.fillStyle = theme === 'sarcophagus' ? '#a66537' : '#8a7e4a';
        g.fillRect(15, 5, 2, 18);
        g.fillStyle = '#2a2e32';
        g.fillRect(15, 11, 1, 2);
      }
      // Scattered fallen autumn leaves on road shoulders
      if (v === 1 || v === 3) {
        g.fillStyle = '#b57b33';
        g.fillRect(3 + v * 2, 7, 2, 1);
        g.fillRect(25 - v, 22, 2, 1);
        g.fillStyle = '#d6a244';
        g.fillRect(4 + v * 2, 8, 1, 1);
      }
    } else if (kind === 'bridge') {
      // Weathered timber/steel pontoon bridge planks with rivets & moss edge
      g.fillStyle = '#4f3823';
      g.fillRect(0, 0, 32, 32);
      for (let y = 1; y < 31; y += 5) {
        g.fillStyle = y % 10 === 1 ? '#6b4c30' : '#5e4228';
        g.fillRect(3, y, 26, 4);
        g.fillStyle = '#332214';
        g.fillRect(0, y + 4, 32, 1);
      }
      // Steel guard rails & bolts
      g.fillStyle = '#3d2a19';
      g.fillRect(0, 0, 3, 32);
      g.fillRect(29, 0, 3, 32);
      g.fillStyle = '#8d999e';
      g.fillRect(3, 3 + v * 6, 2, 1);
      g.fillRect(27, 4 + ((v + 1) & 3) * 6, 2, 1);
    } else if (kind === 'floor_wood') {
      g.fillStyle = '#523e2c';
      g.fillRect(0, 0, 32, 32);
      for (let y = 0; y < 32; y += 6) {
        g.fillStyle = '#3d2d1f';
        g.fillRect(0, y, 32, 1);
        g.fillStyle = y % 12 === 0 ? '#5f4833' : '#4b3827';
        g.fillRect(1, y + 1, 30, 4);
      }
      // Plank seams & dust grime
      g.fillStyle = '#2e2116';
      g.fillRect(10 + v * 4, 1, 1, 5);
      g.fillRect(22 - v * 3, 13, 1, 5);
      if (v === 3) {
        g.fillStyle = '#3b4a2c'; // indoor corner moss creeping through floor crack
        g.fillRect(2, 24, 5, 4);
      }
    } else if (kind === 'floor_tile') {
      // Liminaut-style Soviet clinic / bunker weathered concrete & checkerboard tiles!
      g.fillStyle = '#404a4d';
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = '#343d40';
      g.fillRect(0, 0, 16, 16);
      g.fillRect(16, 16, 16, 16);
      // Grout lines
      g.fillStyle = '#272f32';
      g.fillRect(0, 0, 32, 1);
      g.fillRect(0, 16, 32, 1);
      g.fillRect(0, 0, 1, 32);
      g.fillRect(16, 0, 1, 32);
      // Grime, cracked tile edge & subtle moss tuft
      g.fillStyle = '#2c3336';
      g.fillRect(4 + v * 5, 6, 4, 2);
      g.fillRect(19, 22 - v * 2, 5, 2);
      if (v === 2) {
        g.fillStyle = '#445938';
        g.fillRect(14, 14, 4, 3);
      }
    } else if (kind === 'wall_brick') {
      // 2.5D Top-Down Brick Wall: Roof Parapet Cap + Textured Brick Facade + Ivy Vines!
      // Upper parapet roof lip (top 9px)
      g.fillStyle = '#332520';
      g.fillRect(0, 0, 32, 9);
      g.fillStyle = '#4f3830';
      g.fillRect(0, 1, 32, 6);
      g.fillStyle = '#221714';
      g.fillRect(0, 8, 32, 2);

      // Lower 2.5D south-facing brick facade (rows 10..31)
      g.fillStyle = '#6b3b2e';
      g.fillRect(0, 10, 32, 22);
      g.fillStyle = '#7e4839';
      for (let y = 11; y < 30; y += 4) {
        const shift = ((y - 11) / 4) % 2 === 0 ? 0 : 4;
        for (let x = shift; x < 32; x += 8) {
          g.fillRect(x, y, 7, 3);
        }
      }
      g.fillStyle = '#3b1f18';
      for (let y = 14; y < 32; y += 4) g.fillRect(0, y, 32, 1);
      // Ground base ambient occlusion shadow
      g.fillStyle = '#241410';
      g.fillRect(0, 29, 32, 3);

      // Boarded / cracked window on variant 1
      if (v === 1) {
        g.fillStyle = '#1b2429';
        g.fillRect(9, 13, 14, 11);
        g.fillStyle = '#394f59';
        g.fillRect(10, 14, 5, 9);
        g.fillRect(17, 14, 5, 9);
        g.fillStyle = '#5c4128'; // wooden sill & board
        g.fillRect(8, 24, 16, 2);
        g.fillRect(9, 18, 14, 2);
      }
      // Overgrown climbing emerald ivy vines on variants 2 & 3 (classic Liminaut overgrown ruins!)
      if (v === 2 || v === 3) {
        const vx = v === 2 ? 3 : 18;
        g.fillStyle = '#1f361e';
        g.fillRect(vx, 8, 10, 16);
        g.fillStyle = '#385e31';
        g.fillRect(vx + 1, 9, 8, 14);
        g.fillStyle = '#558541';
        g.fillRect(vx + 2, 10, 3, 5);
        g.fillRect(vx + 6, 15, 3, 6);
        g.fillRect(vx + 1, 20, 4, 4);
      }
    } else if (kind === 'wall_concrete') {
      // 2.5D Soviet Concrete Panel Wall + Roof Lip + Grime Streaks + Ivy Vines!
      g.fillStyle = '#2e3438';
      g.fillRect(0, 0, 32, 9);
      g.fillStyle = '#576166';
      g.fillRect(0, 1, 32, 6);
      g.fillStyle = '#202528';
      g.fillRect(0, 8, 32, 2);

      // South-facing concrete slab
      g.fillStyle = '#4d5559';
      g.fillRect(0, 10, 32, 22);
      g.fillStyle = '#5d666b';
      g.fillRect(1, 11, 14, 17);
      g.fillRect(17, 11, 14, 17);
      // Vertical panel seam & weather streaks
      g.fillStyle = '#343a3d';
      g.fillRect(15, 10, 2, 22);
      g.fillRect(0, 29, 32, 3);

      if (v === 1) {
        // Soviet yellow-black hazard stripe OR grime window
        if (theme === 'laboratory' || theme === 'sarcophagus' || theme === 'industrial') {
          g.fillStyle = '#b88d2c';
          g.fillRect(3, 21, 26, 4);
          g.fillStyle = '#1e2124';
          for (let sx = 5; sx < 27; sx += 6) g.fillRect(sx, 21, 3, 4);
        } else {
          g.fillStyle = '#192226';
          g.fillRect(8, 13, 16, 11);
          g.fillStyle = '#334852';
          g.fillRect(9, 14, 6, 9);
          g.fillRect(17, 14, 6, 9);
        }
      } else if (v === 2 || (v === 3 && theme !== 'laboratory')) {
        // Cascading moss & ivy vines over ruined Soviet concrete!
        const vx = v === 2 ? 2 : 19;
        g.fillStyle = '#1e331f';
        g.fillRect(vx, 7, 11, 18);
        g.fillStyle = '#355930';
        g.fillRect(vx + 1, 8, 9, 15);
        g.fillStyle = '#548241';
        g.fillRect(vx + 2, 9, 4, 5);
        g.fillRect(vx + 5, 16, 4, 6);
        g.fillRect(vx + 2, 21, 3, 5);
      }
    } else if (kind === 'door_closed') {
      g.fillStyle = '#3b2d20';
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = '#735032';
      g.fillRect(2, 9, 28, 14);
      g.fillStyle = '#523620';
      g.fillRect(2, 9, 28, 3);
      g.fillRect(2, 21, 28, 2);
      g.fillStyle = '#8a623f';
      g.fillRect(4, 13, 10, 6);
      g.fillRect(17, 13, 10, 6);
      g.fillStyle = '#d9b543'; // brass handle
      g.fillRect(25, 15, 3, 3);
    } else if (kind === 'door_open') {
      g.fillStyle = '#443526';
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = '#735032';
      g.fillRect(1, 2, 5, 25);
      g.fillStyle = '#2e2217';
      g.fillRect(0, 14, 32, 3);
    } else if (kind === 'door_locked_green' || kind === 'door_locked_blue' || kind === 'door_locked_red') {
      const ledColor =
        kind === 'door_locked_red' ? '#ff3850' : kind === 'door_locked_blue' ? '#38b6ff' : '#42f57b';
      const trimColor =
        kind === 'door_locked_red' ? '#7a202b' : kind === 'door_locked_blue' ? '#1f4d78' : '#1e5c35';
      g.fillStyle = '#262c30';
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = '#495459';
      g.fillRect(2, 6, 28, 20);
      g.fillStyle = '#65737a';
      g.fillRect(3, 7, 26, 4);
      g.fillStyle = '#1b2024';
      g.fillRect(2, 23, 28, 3);
      g.fillStyle = trimColor;
      g.fillRect(4, 14, 15, 6);
      // Electronic Keycard Reader Panel + Glowing LED!
      g.fillStyle = '#10161a';
      g.fillRect(21, 9, 8, 13);
      g.fillStyle = ledColor;
      g.fillRect(23, 11, 4, 3);
      g.fillStyle = '#d8e6ed';
      g.fillRect(23, 16, 4, 4);
    } else if (kind === 'fence') {
      g.fillStyle = theme === 'grassland' ? '#313c26' : '#2c332d';
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = '#6d787d';
      g.fillRect(0, 12, 32, 5);
      g.fillStyle = '#414a4d';
      for (let x = 2; x < 30; x += 5) g.fillRect(x, 11, 1, 7);
      g.fillStyle = '#8e9ba1';
      g.fillRect(0, 9, 4, 12);
      g.fillRect(28, 9, 4, 12);
    } else if (kind === 'sandbag') {
      g.fillStyle = '#333026';
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = '#211e18';
      g.fillRect(2, 23, 28, 4); // drop shadow
      g.fillStyle = '#8f805d';
      g.fillRect(2, 7, 13, 8);
      g.fillRect(16, 7, 14, 8);
      g.fillRect(6, 15, 19, 8);
      g.fillStyle = '#a89872';
      g.fillRect(3, 8, 11, 3);
      g.fillRect(17, 8, 12, 3);
      g.fillRect(7, 16, 17, 3);
      g.fillStyle = '#63573d';
      g.fillRect(2, 14, 28, 1);
      g.fillRect(6, 22, 19, 1);
    } else if (kind === 'furniture') {
      const isTech = theme === 'laboratory' || theme === 'sarcophagus';
      g.fillStyle = isTech ? '#364042' : '#473726';
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(4, 26, 26, 4);
      g.fillStyle = isTech ? '#566b70' : '#705136';
      g.fillRect(3, 4, 26, 22);
      g.fillStyle = isTech ? '#748e94' : '#876342';
      g.fillRect(4, 5, 24, 5);
      g.fillStyle = isTech ? (theme === 'sarcophagus' ? '#ff9c3b' : '#3bf0ff') : '#382719';
      g.fillRect(6, 9, 8, 6);
      g.fillStyle = '#241d17';
      g.fillRect(3, 23, 26, 3);
    } else if (kind === 'water') {
      if (theme === 'swamp') {
        g.fillStyle = '#192e22';
        g.fillRect(0, 0, 32, 32);
        g.fillStyle = '#264733';
        g.fillRect(4, 7 + v * 2, 11, 3);
        g.fillRect(15, 20 - v * 2, 11, 3);
        g.fillStyle = '#6ec45e';
        g.fillRect(11 + v * 3, 14, 3, 3);
      } else if (theme === 'sarcophagus') {
        g.fillStyle = '#152736';
        g.fillRect(0, 0, 32, 32);
        g.fillStyle = '#224159';
        g.fillRect(3, 6 + v * 2, 12, 3);
        g.fillRect(14, 20 - v * 2, 12, 3);
        g.fillStyle = '#5cf2ff';
        g.fillRect(10 + v * 3, 14, 3, 2);
      } else {
        g.fillStyle = '#182d36';
        g.fillRect(0, 0, 32, 32);
        g.fillStyle = '#254452';
        g.fillRect(4, 7 + v * 2, 12, 3);
        g.fillRect(14, 20 - v * 2, 12, 3);
        g.fillStyle = '#4f8291';
        g.fillRect(9 + v * 3, 13, 5, 2);
      }
    } else if (kind === 'mud') {
      g.fillStyle = theme === 'swamp' ? '#292418' : '#33291f';
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = theme === 'swamp' ? '#1d1a11' : '#241c15';
      g.fillRect(3, 5 + v * 2, 18, 8);
      g.fillRect(10, 17 + (v & 1) * 2, 18, 8);
      g.fillStyle = '#4a3d2d';
      g.fillRect(6 + v * 2, 8, 7, 2);
      g.fillRect(14, 21, 8, 2);
      g.fillStyle = theme === 'swamp' ? '#3f5945' : '#4a5e5e';
      g.fillRect(8, 10 + (v & 1), 5, 1);
      g.fillRect(18 - v * 2, 22, 5, 1);
    } else if (kind === 'tall_grass') {
      // Lush waist-high Liminaut-style swaying overgrown meadow grass & ferns!
      g.fillStyle = theme === 'swamp' ? '#1c2e1f' : theme === 'urban' ? '#273025' : '#25331e';
      g.fillRect(0, 0, 32, 32);
      const bladeA = theme === 'swamp' ? '#36633b' : theme === 'grassland' ? '#4f6932' : '#425936';
      const bladeB = theme === 'swamp' ? '#589452' : theme === 'grassland' ? '#7b8f43' : '#657d4a';
      const tip = theme === 'grassland' ? '#a6a656' : '#85ab63';
      const shadow = '#141f13';
      for (let i = 0; i < 20; i++) {
        const bx = Math.floor(rnd() * 28) + 2;
        const by = Math.floor(rnd() * 22) + 3;
        g.fillStyle = shadow;
        g.fillRect(bx, by + 5, 3, 2);
        g.fillStyle = i % 2 === 0 ? bladeA : bladeB;
        g.fillRect(bx, by + 1, 1, 5);
        g.fillRect(bx + 1, by, 1, 6);
        if (i % 3 === 0) {
          g.fillStyle = tip;
          g.fillRect(bx + 1, by, 1, 2);
        }
      }
    } else if (kind === 'rubble') {
      g.fillStyle = theme === 'sarcophagus' ? '#2c292b' : '#333638';
      g.fillRect(0, 0, 32, 32);
      for (let i = 0; i < 8; i++) {
        const rx = Math.floor(rnd() * 24) + 2;
        const ry = Math.floor(rnd() * 24) + 2;
        const rw = 4 + Math.floor(rnd() * 5);
        const rh = 3 + Math.floor(rnd() * 4);
        g.fillStyle = '#202224';
        g.fillRect(rx + 1, ry + 2, rw, rh);
        g.fillStyle = i % 3 === 0 ? '#784637' : '#565c5e';
        g.fillRect(rx, ry, rw, rh);
        g.fillStyle = '#747c80';
        g.fillRect(rx, ry, rw - 1, 1);
      }
      // Glinting shattered glass shards
      g.fillStyle = '#9fe2f0';
      g.fillRect(11 + v * 2, 12, 2, 1);
      g.fillRect(23, 24 - v * 2, 2, 2);
    } else if (kind === 'barbed_wire') {
      g.fillStyle = theme === 'sarcophagus' ? '#2d2827' : '#38322a';
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = '#593e26';
      g.fillRect(3, 3, 3, 6);
      g.fillRect(26, 22, 3, 6);
      g.fillStyle = '#8b969c';
      for (let i = 0; i < 26; i += 3) {
        g.fillRect(3 + i, 4 + ((i + v * 3) % 22), 3, 1);
        g.fillRect(27 - i, 5 + ((i + 7) % 21), 3, 1);
      }
      g.fillStyle = '#b55f3c';
      g.fillRect(8, 11 + v * 2, 3, 2);
      g.fillRect(20, 17 - v * 2, 3, 2);
      g.fillStyle = '#dce6eb';
      g.fillRect(14, 9, 1, 1);
      g.fillRect(17, 21, 1, 1);
    } else if (kind === 'toxic_sludge') {
      g.fillStyle = '#182415';
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = '#2a471c';
      g.fillRect(2, 3, 28, 26);
      g.fillStyle = '#548c25';
      g.fillRect(5, 6 + (v & 1) * 2, 21, 18);
      g.fillStyle = '#a4e838';
      g.fillRect(8 + v * 3, 10, 6, 3);
      g.fillRect(16 - v * 2, 18, 7, 3);
      g.fillStyle = '#e0ff66';
      g.fillRect(10 + v * 3, 11, 2, 1);
      g.fillRect(19 - v * 2, 19, 2, 2);
    } else if (kind === 'rad_hotspot') {
      g.fillStyle = '#221f22';
      g.fillRect(0, 0, 32, 32);
      g.fillStyle = '#362e31';
      g.fillRect(3, 3, 26, 26);
      g.fillStyle = '#141215';
      g.fillRect(5 + v * 2, 6, 6, 5);
      g.fillRect(18, 19 - v * 2, 7, 6);
      g.fillStyle = '#c8d63a';
      g.fillRect(8, 14 + v * 2, 3, 2);
      g.fillRect(22 - v * 2, 8, 3, 2);
      g.fillStyle = '#ffae38';
      g.fillRect(14 + v * 2, 22, 3, 2);
      g.fillStyle = '#5cf2ff';
      g.fillRect(7 + v * 3, 24, 2, 1);
    }
  });

  tileCache.set(key, sprite);
  return sprite;
}

/**
 * High-Detail Cached 2.5D Scenic Pixel Props (Pine Trees, Autumn Maples, Wrecked Soviet Cars,
 * Street Lamps & Vine-Covered Billboards — rendered once and blitted at 60FPS!)
 */
export function getPropSprite(kind: WorldPropKind, theme: MapTheme, variant: number): HTMLCanvasElement {
  const v = variant & 3;
  const key = `prop_${kind}_${theme}_${v}`;
  const cached = propCache.get(key);
  if (cached) return cached;

  const rnd = makeSeededRand(v * 571 + kind.charCodeAt(0) * 89 + theme.charCodeAt(0) * 19);

  if (kind === 'pine_tree') {
    const sprite = makeArtCanvas((g) => {
      // Soft ground shadow ellipse at base
      g.fillStyle = 'rgba(0, 0, 0, 0.36)';
      g.fillRect(14, 72, 36, 10);
      g.fillRect(18, 70, 28, 13);

      // Sturdy dark bark trunk
      g.fillStyle = '#2e2017';
      g.fillRect(28, 56, 8, 22);
      g.fillStyle = '#453022';
      g.fillRect(29, 58, 3, 18);

      // 5 Tiered Siberian spruce bough layers (deep dark-teal pine needles!)
      const dark = theme === 'sarcophagus' ? '#141c1a' : '#13241f';
      const mid = theme === 'sarcophagus' ? '#1f2b27' : '#1d382f';
      const hi = theme === 'sarcophagus' ? '#2e3e37' : '#2d5243';
      const rim = theme === 'sarcophagus' ? '#435449' : '#416e57';

      const tiers = [
        { y: 54, halfW: 25, h: 15 },
        { y: 42, halfW: 22, h: 15 },
        { y: 30, halfW: 18, h: 14 },
        { y: 19, halfW: 13, h: 13 },
        { y: 8, halfW: 8, h: 13 }
      ];
      for (const tier of tiers) {
        for (let row = 0; row < tier.h; row++) {
          const frac = row / tier.h;
          const w = Math.max(2, Math.round(tier.halfW * (0.28 + frac * 0.85)));
          const jag = Math.round((rnd() - 0.5) * 4);
          g.fillStyle = row > tier.h * 0.65 ? dark : mid;
          g.fillRect(32 - w + jag, tier.y + row, w * 2, 2);
          // Sunlit upper-left needle tufts
          if (row < tier.h * 0.65) {
            g.fillStyle = hi;
            g.fillRect(32 - w + 1, tier.y + row, Math.max(2, Math.floor(w * 1.1)), 1);
          }
          if (row < tier.h * 0.32 && w > 5) {
            g.fillStyle = rim;
            g.fillRect(32 - Math.floor(w * 0.8), tier.y + row, Math.floor(w * 0.7), 1);
          }
        }
      }
      // Crown spire tip
      g.fillStyle = hi;
      g.fillRect(31, 3, 2, 7);
    }, 64, 86);
    propCache.set(key, sprite);
    return sprite;
  }

  if (kind === 'autumn_maple') {
    const sprite = makeArtCanvas((g) => {
      // Ground shadow + scattered fallen orange leaves around roots!
      g.fillStyle = 'rgba(0, 0, 0, 0.34)';
      g.fillRect(14, 68, 40, 11);
      for (let i = 0; i < 14; i++) {
        g.fillStyle = i % 2 === 0 ? '#b86228' : '#db8c32';
        g.fillRect(12 + Math.floor(rnd() * 44), 68 + Math.floor(rnd() * 12), 2, 1);
      }

      // Gnarled warm brown trunk & forked branches
      g.fillStyle = '#362318';
      g.fillRect(30, 48, 8, 25);
      g.fillRect(26, 42, 5, 10);
      g.fillRect(37, 43, 5, 9);
      g.fillStyle = '#523826';
      g.fillRect(31, 50, 3, 22);

      // Lush autumn canopy clusters (deep rust -> burnt orange -> glowing amber gold!)
      const clusters = [
        { cx: 34, cy: 32, r: 22 },
        { cx: 21, cy: 36, r: 15 },
        { cx: 47, cy: 37, r: 15 },
        { cx: 28, cy: 20, r: 14 },
        { cx: 42, cy: 22, r: 13 }
      ];
      // Base dark crimson/rust silhouette
      g.fillStyle = '#632919';
      for (const cl of clusters) {
        for (let dy = -cl.r; dy <= cl.r; dy += 2) {
          const span = Math.floor(Math.sqrt(Math.max(0, cl.r * cl.r - dy * dy)));
          g.fillRect(cl.cx - span, cl.cy + dy, span * 2, 2);
        }
      }
      // Mid burnt-orange foliage puffs
      for (let i = 0; i < 85; i++) {
        const ang = rnd() * Math.PI * 2;
        const dist = Math.sqrt(rnd()) * 23;
        const px = Math.round(34 + Math.cos(ang) * dist * 1.12);
        const py = Math.round(31 + Math.sin(ang) * dist * 0.85);
        g.fillStyle = py < 28 ? '#d66e29' : '#9c431f';
        g.fillRect(px, py, 3 + Math.floor(rnd() * 3), 2 + Math.floor(rnd() * 2));
      }
      // Warm golden sunlight highlights on upper crown!
      for (let i = 0; i < 42; i++) {
        const px = 14 + Math.floor(rnd() * 38);
        const py = 10 + Math.floor(rnd() * 24);
        g.fillStyle = i % 3 === 0 ? '#f5ba4c' : '#e88b35';
        g.fillRect(px, py, 2 + Math.floor(rnd() * 2), 2);
      }
    }, 68, 82);
    propCache.set(key, sprite);
    return sprite;
  }

  if (kind === 'wrecked_car') {
    const sprite = makeArtCanvas((g) => {
      const paintDark = v % 2 === 0 ? '#27434a' : '#3d4534';
      const paintMid = v % 2 === 0 ? '#3a626b' : '#535e47';
      const paintHi = v % 2 === 0 ? '#54828c' : '#6c7a5c';
      // Drop shadow
      g.fillStyle = 'rgba(0, 0, 0, 0.42)';
      g.fillRect(6, 26, 64, 15);
      // Wheels
      g.fillStyle = '#141718';
      g.fillRect(14, 30, 12, 9);
      g.fillRect(50, 30, 12, 9);
      g.fillStyle = '#474f52';
      g.fillRect(17, 33, 6, 4);
      g.fillRect(53, 33, 6, 4);
      // Lower chassis
      g.fillStyle = paintDark;
      g.fillRect(7, 17, 62, 16);
      g.fillStyle = paintMid;
      g.fillRect(9, 15, 58, 12);
      // Cabin roof & smashed dark windshield
      g.fillStyle = paintDark;
      g.fillRect(20, 6, 34, 12);
      g.fillStyle = paintHi;
      g.fillRect(23, 7, 26, 5);
      // Broken windows
      g.fillStyle = '#141e24';
      g.fillRect(22, 11, 11, 7);
      g.fillRect(36, 11, 14, 7);
      g.fillStyle = '#4c6d7a';
      g.fillRect(23, 12, 3, 2);
      g.fillRect(45, 12, 4, 2);
      // Rust patches & open ajar door
      g.fillStyle = '#753c22';
      g.fillRect(10, 18, 9, 5);
      g.fillRect(54, 17, 10, 6);
      g.fillStyle = paintMid;
      g.fillRect(35, 25, 13, 8); // ajar flung-open door!
      // Cracked headlight & bumper
      g.fillStyle = '#c4baa0';
      g.fillRect(66, 20, 3, 5);
      g.fillStyle = '#262b2e';
      g.fillRect(5, 27, 66, 3);
    }, 76, 44);
    propCache.set(key, sprite);
    return sprite;
  }

  if (kind === 'street_lamp') {
    const sprite = makeArtCanvas((g) => {
      // Base shadow & concrete plinth
      g.fillStyle = 'rgba(0, 0, 0, 0.35)';
      g.fillRect(8, 67, 12, 6);
      g.fillStyle = '#384045';
      g.fillRect(11, 62, 6, 10);
      // Tall weathered iron pole
      g.fillStyle = '#4a5459';
      g.fillRect(13, 10, 3, 55);
      g.fillStyle = '#657278';
      g.fillRect(13, 10, 1, 52);
      // Curved lamp arm & Soviet hood
      g.fillStyle = '#4a5459';
      g.fillRect(14, 8, 10, 3);
      g.fillStyle = '#323a3e';
      g.fillRect(19, 10, 8, 4);
      // Warm glass bulb housing
      g.fillStyle = '#ffe596';
      g.fillRect(21, 13, 4, 2);
      // Ivy creeping up pole base
      g.fillStyle = '#395e32';
      g.fillRect(11, 52, 4, 10);
      g.fillStyle = '#538243';
      g.fillRect(12, 48, 3, 6);
    }, 28, 76);
    propCache.set(key, sprite);
    return sprite;
  }

  // ruin_sign: Weathered overgrown Zone billboard / road sign wrapped in ivy!
  const sprite = makeArtCanvas((g) => {
    g.fillStyle = 'rgba(0, 0, 0, 0.35)';
    g.fillRect(10, 49, 40, 7);
    // Two rusted support posts
    g.fillStyle = '#3d2f24';
    g.fillRect(15, 28, 4, 25);
    g.fillRect(41, 28, 4, 25);
    // Board frame & weathered face
    g.fillStyle = '#4f3828';
    g.fillRect(5, 6, 50, 26);
    g.fillStyle = '#6b573e';
    g.fillRect(7, 8, 46, 22);
    // Faded stencil stripes / warning lettering
    g.fillStyle = '#382a1e';
    g.fillRect(11, 13, 38, 4);
    g.fillRect(15, 20, 28, 3);
    g.fillStyle = '#b5742f';
    g.fillRect(12, 14, 14, 2);
    // Creeping ivy vines over corner & post
    g.fillStyle = '#2d5228';
    g.fillRect(36, 7, 14, 15);
    g.fillRect(40, 22, 6, 24);
    g.fillStyle = '#4f803c';
    g.fillRect(38, 9, 8, 8);
    g.fillRect(41, 26, 4, 12);
  }, 60, 58);
  propCache.set(key, sprite);
  return sprite;
}

export interface WeaponVisualMods {
  silenced?: boolean;
  optic?: boolean;
  laser?: boolean;
  drum?: boolean;
}

/**
 * Draws the Top-Down Pixel Stalker Player with animated boots, armor suit, gas mask & modded Soviet weapon!
 */
export function drawPixelStalker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  aimAngle: number,
  walkPhase: number,
  isMoving: boolean,
  suitColor: string,
  accentColor: string,
  weaponStyle: 'pistol' | 'revolver' | 'shotgun' | 'smg' | 'ak' | 'sniper' | 'vss' | 'lmg',
  muzzleFlash: boolean,
  hurtFlash: boolean,
  visMods?: WeaponVisualMods
): void {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));

  // Ground drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.beginPath();
  ctx.arc(0, 3, 13, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(aimAngle);

  const stride = isMoving ? Math.sin(walkPhase) * 5 : 0;

  // 1. Animated pixel combat boots
  ctx.fillStyle = '#1b1d1e';
  ctx.fillRect(Math.round(stride) - 4, -9, 7, 5);
  ctx.fillRect(Math.round(-stride) - 4, 4, 7, 5);

  // 2. Backpack on back (-X)
  ctx.fillStyle = '#3e4738';
  ctx.fillRect(-13, -8, 6, 16);
  ctx.fillStyle = '#293025';
  ctx.fillRect(-13, -5, 2, 10);

  // 3. Torso & Shoulders (reflects equipped armor!)
  ctx.fillStyle = hurtFlash ? '#ff4d57' : suitColor;
  ctx.fillRect(-8, -11, 15, 22);
  ctx.fillStyle = hurtFlash ? '#ff858d' : accentColor;
  ctx.fillRect(-5, -8, 10, 16);

  // 4. Weapon & Hands extending along +X (with live visual attachments!)
  drawHeldWeaponPixel(ctx, weaponStyle, muzzleFlash, visMods);

  // 5. Stalker Hood & Gas Mask Head
  ctx.fillStyle = hurtFlash ? '#ff6b72' : suitColor;
  ctx.fillRect(-6, -7, 13, 14);
  // Gas mask facepiece
  ctx.fillStyle = '#2a2e30';
  ctx.fillRect(2, -6, 6, 12);
  // Reflective gas mask lenses!
  ctx.fillStyle = suitColor === '#d96b27' ? '#5cf2ff' : '#8fd9a8';
  ctx.fillRect(5, -5, 3, 3);
  ctx.fillRect(5, 2, 3, 3);
  // Gas mask filter canister
  ctx.fillStyle = '#4c594e';
  ctx.fillRect(7, -2, 3, 4);

  ctx.restore();
}

function drawHeldWeaponPixel(
  ctx: CanvasRenderingContext2D,
  style: 'pistol' | 'revolver' | 'shotgun' | 'smg' | 'ak' | 'sniper' | 'vss' | 'lmg',
  muzzleFlash: boolean,
  visMods?: WeaponVisualMods
): void {
  // Gloved hands
  ctx.fillStyle = '#262422';
  let tipX = 19;

  if (style === 'pistol') {
    ctx.fillRect(6, 1, 5, 5);
    ctx.fillStyle = '#7e878c';
    ctx.fillRect(9, 2, 9, 3);
    tipX = 18;
  } else if (style === 'revolver') {
    ctx.fillRect(6, 1, 5, 5);
    ctx.fillStyle = '#4a4e54';
    ctx.fillRect(8, 1, 5, 5); // heavy cylinder
    ctx.fillStyle = '#a4b0ba';
    ctx.fillRect(12, 2, 10, 4); // heavy 12.7 bull barrel
    tipX = 22;
  } else if (style === 'shotgun') {
    ctx.fillRect(5, 3, 5, 4);
    ctx.fillRect(13, 1, 4, 4);
    ctx.fillStyle = '#6e4526'; // walnut stock
    ctx.fillRect(4, 2, 8, 4);
    ctx.fillStyle = '#373c40'; // double barrel
    ctx.fillRect(11, 2, 14, 3);
    tipX = 25;
  } else if (style === 'smg') {
    ctx.fillRect(5, 3, 5, 4);
    ctx.fillRect(12, 1, 4, 4);
    ctx.fillStyle = '#2d3136';
    ctx.fillRect(6, 2, 15, 4);
    ctx.fillStyle = '#474e54';
    ctx.fillRect(10, 1, 8, 2);
    tipX = 21;
  } else if (style === 'ak') {
    ctx.fillRect(5, 3, 5, 4);
    ctx.fillRect(13, 1, 4, 4);
    ctx.fillStyle = '#784824'; // wood handguard
    ctx.fillRect(5, 2, 10, 4);
    ctx.fillStyle = '#2f3438'; // barrel & receiver
    ctx.fillRect(13, 2, 12, 3);
    ctx.fillStyle = visMods?.drum ? '#3e4640' : '#d96926'; // Drum or AK-74 Bakelite orange mag!
    ctx.fillRect(11, 5, visMods?.drum ? 6 : 4, visMods?.drum ? 5 : 4);
    tipX = 25;
  } else if (style === 'lmg') {
    ctx.fillRect(5, 3, 5, 4);
    ctx.fillRect(15, 1, 4, 4);
    ctx.fillStyle = '#634124';
    ctx.fillRect(4, 2, 10, 5);
    ctx.fillStyle = '#3d4f38'; // green PKM/RPK ammo box drum
    ctx.fillRect(10, 5, 7, 6);
    ctx.fillStyle = '#2b3036'; // heavy long barrel + bipod
    ctx.fillRect(13, 2, 17, 4);
    ctx.fillStyle = '#565e66';
    ctx.fillRect(24, 0, 2, 8);
    tipX = 30;
  } else if (style === 'sniper') {
    ctx.fillRect(5, 3, 5, 4);
    ctx.fillRect(14, 1, 4, 4);
    ctx.fillStyle = '#784a28';
    ctx.fillRect(4, 2, 11, 4);
    ctx.fillStyle = '#363b40';
    ctx.fillRect(14, 2, 16, 3);
    ctx.fillStyle = '#5c666e'; // PSO-1 optic
    ctx.fillRect(7, 0, 8, 2);
    tipX = 30;
  } else if (style === 'vss') {
    ctx.fillRect(5, 3, 5, 4);
    ctx.fillRect(13, 1, 4, 4);
    ctx.fillStyle = '#59332e'; // plum stock
    ctx.fillRect(4, 2, 8, 4);
    ctx.fillStyle = '#23272b'; // thick matte integral suppressor!
    ctx.fillRect(11, 1, 17, 5);
    ctx.fillStyle = '#606a73'; // scope
    ctx.fillRect(7, 0, 8, 2);
    tipX = 28;
  }

  // Render Attached Suppressor Cylinder on Barrel Tip!
  if (visMods?.silenced && style !== 'vss') {
    ctx.fillStyle = '#1f2326';
    ctx.fillRect(tipX, 1, 6, 4);
    tipX += 6;
  }
  // Render Attached Top Optic Sight!
  if (visMods?.optic && style !== 'sniper' && style !== 'vss') {
    ctx.fillStyle = '#4e5861';
    ctx.fillRect(8, 0, 6, 2);
    ctx.fillStyle = '#5cf2ff';
    ctx.fillRect(13, 0, 1, 2);
  }
  // Render Side Laser Module!
  if (visMods?.laser) {
    ctx.fillStyle = '#2a332c';
    ctx.fillRect(14, 5, 4, 2);
    ctx.fillStyle = '#48ff7a';
    ctx.fillRect(18, 5, 1, 2);
  }

  if (muzzleFlash) {
    if (visMods?.silenced || style === 'vss') {
      // Subtle suppressed gas puff instead of giant bright flash!
      ctx.fillStyle = 'rgba(180, 235, 255, 0.55)';
      ctx.fillRect(tipX, 1, 4, 4);
    } else {
      ctx.fillStyle = '#fff3a1';
      ctx.fillRect(tipX, 0, 7, 7);
      ctx.fillStyle = '#ff9d2e';
      ctx.fillRect(tipX + 3, -2, 6, 11);
    }
  }
}

/**
 * Draws Zombies, Mutant Blind-Hounds, Armed Bandits & Zone Bosses in crisp top-down pixel art!
 */
export function drawPixelEnemy(
  ctx: CanvasRenderingContext2D,
  kind: EnemyKind,
  x: number,
  y: number,
  angle: number,
  walkPhase: number,
  hitFlash: boolean,
  hpRatio: number,
  muzzleFlash = false,
  isFrosted = false
): void {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));

  const isBoss = kind === 'boss_butcher' || kind === 'boss_warlord';
  const scale = kind === 'boss_butcher' ? 1.48 : kind === 'boss_warlord' ? 1.42 : 1.0;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.beginPath();
  ctx.arc(0, 3, (kind === 'fast_hound' ? 11 : 13) * scale, 0, Math.PI * 2);
  ctx.fill();

  if (isFrosted) {
    ctx.strokeStyle = 'rgba(110, 232, 255, 0.78)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 15 * scale, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.save();
  ctx.scale(scale, scale);
  ctx.rotate(angle);

  const swing = Math.sin(walkPhase) * 4;

  if (kind === 'fast_hound') {
    // Mutated Chernobyl Pseudodog / Blind-Hound
    ctx.fillStyle = hitFlash ? '#ff5c66' : isFrosted ? '#4d7c8a' : '#5e3d33';
    // Hind & front legs
    ctx.fillRect(-10 + swing, -8, 5, 3);
    ctx.fillRect(-10 - swing, 5, 5, 3);
    ctx.fillRect(4 - swing, -8, 5, 3);
    ctx.fillRect(4 + swing, 5, 5, 3);
    // Muscular torso & mutated pale spine ridge
    ctx.fillRect(-10, -6, 18, 12);
    ctx.fillStyle = '#8c4b45';
    ctx.fillRect(-6, -2, 10, 4);
    // Snout & fangs
    ctx.fillStyle = hitFlash ? '#ff8c94' : '#4a2e26';
    ctx.fillRect(6, -5, 8, 10);
    ctx.fillStyle = '#f2e8dc';
    ctx.fillRect(13, -4, 2, 2);
    ctx.fillRect(13, 2, 2, 2);
  } else if (kind === 'boss_warlord') {
    // Heavy Armored Exo-Warlord Boss with LMG & Crimson Visor!
    ctx.fillStyle = '#181a1f';
    ctx.fillRect(swing - 4, -10, 7, 5);
    ctx.fillRect(-swing - 4, 5, 7, 5);

    // Exo-frame dorsal power pack
    ctx.fillStyle = '#2d323a';
    ctx.fillRect(-13, -9, 6, 18);
    ctx.fillStyle = '#ff9d2e';
    ctx.fillRect(-12, -4, 3, 8);

    // Heavy titanium chestplate + gold/red pauldrons
    ctx.fillStyle = hitFlash ? '#ff5c66' : isFrosted ? '#4d788f' : '#2a2f38';
    ctx.fillRect(-9, -12, 16, 24);
    ctx.fillStyle = '#9e2a2b';
    ctx.fillRect(-6, -12, 9, 4);
    ctx.fillRect(-6, 8, 9, 4);
    ctx.fillStyle = '#d4af37';
    ctx.fillRect(-4, -11, 5, 2);
    ctx.fillRect(-4, 9, 5, 2);

    drawHeldWeaponPixel(ctx, 'lmg', muzzleFlash, { optic: true, drum: true });

    // Heavy Altyn-style armored helmet + glowing red visor
    ctx.fillStyle = '#1f2329';
    ctx.fillRect(-5, -7, 12, 14);
    ctx.fillStyle = '#3b424d';
    ctx.fillRect(-3, -5, 8, 10);
    ctx.fillStyle = '#ff2a38';
    ctx.fillRect(5, -4, 3, 8);
  } else if (kind === 'bandit') {
    // Armed Wasteland Scav Bandit with Balaclava & AK!
    ctx.fillStyle = '#1c1c1e';
    ctx.fillRect(swing - 3, -9, 6, 4);
    ctx.fillRect(-swing - 3, 5, 6, 4);

    ctx.fillStyle = hitFlash ? '#ff5c66' : '#323842'; // dark track-jacket
    ctx.fillRect(-8, -10, 14, 20);
    ctx.fillStyle = '#8f96a0'; // Gopnik/Bandit shoulder stripes!
    ctx.fillRect(-4, -10, 6, 2);
    ctx.fillRect(-4, 8, 6, 2);

    drawHeldWeaponPixel(ctx, 'ak', muzzleFlash);

    // Balaclava ski-mask head
    ctx.fillStyle = '#202226';
    ctx.fillRect(-5, -6, 12, 12);
    ctx.fillStyle = '#d9b396'; // eye slit
    ctx.fillRect(4, -4, 3, 8);
    ctx.fillStyle = '#ff3838';
    ctx.fillRect(5, -3, 2, 2);
    ctx.fillRect(5, 1, 2, 2);
  } else if (kind === 'exo_sniper') {
    // Hooded Monolith Marksman with glowing cyan visor & long sniper rifle!
    ctx.fillStyle = '#15191f';
    ctx.fillRect(swing - 3, -9, 6, 4);
    ctx.fillRect(-swing - 3, 5, 6, 4);

    // Charcoal tactical cloak + shoulder rig
    ctx.fillStyle = hitFlash ? '#ff5c66' : isFrosted ? '#4d788f' : '#242c33';
    ctx.fillRect(-9, -11, 15, 22);
    ctx.fillStyle = '#384652';
    ctx.fillRect(-7, -9, 8, 18);
    ctx.fillStyle = '#5cf2ff';
    ctx.fillRect(-5, -10, 4, 2);
    ctx.fillRect(-5, 8, 4, 2);

    drawHeldWeaponPixel(ctx, 'sniper', muzzleFlash, { optic: true, silenced: true });

    // Hooded helmet + electric cyan targeting visor
    ctx.fillStyle = '#1c242b';
    ctx.fillRect(-6, -7, 13, 14);
    ctx.fillStyle = '#6df7ff';
    ctx.fillRect(4, -4, 3, 8);
  } else if (kind === 'spitter_zombie') {
    // Acid-bloated Toxic Spitter mutant with glowing lime sacs!
    ctx.fillStyle = '#1d261a';
    ctx.fillRect(swing - 3, -9, 6, 4);
    ctx.fillRect(-swing - 3, 5, 6, 4);

    ctx.fillStyle = hitFlash ? '#ff5c66' : '#354f2b';
    ctx.fillRect(-9, -12, 16, 24);
    // Pulsing acid dorsal sacs
    ctx.fillStyle = '#6dff52';
    ctx.fillRect(-7, -8, 6, 6);
    ctx.fillRect(-7, 2, 6, 6);
    ctx.fillStyle = '#c4ff7a';
    ctx.fillRect(-5, -6, 2, 2);
    ctx.fillRect(-5, 4, 2, 2);

    // Dripping acid claws
    ctx.fillStyle = hitFlash ? '#ff8f96' : '#6b9454';
    ctx.fillRect(5, -10, 9 + swing * 0.35, 4);
    ctx.fillRect(5, 6, 9 - swing * 0.35, 4);

    // Head with toxic jaw glow
    ctx.fillStyle = '#4c6e3b';
    ctx.fillRect(-4, -6, 11, 12);
    ctx.fillStyle = '#8cff47';
    ctx.fillRect(5, -4, 3, 8);
  } else if (kind === 'boom_zombie') {
    // Volatile Crimson-Orange Bloater that explodes on proximity or death!
    const pulse = 0.55 + Math.sin(walkPhase * 2.2) * 0.45;
    ctx.fillStyle = `rgba(255, 110, 40, ${0.18 + pulse * 0.25})`;
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#241717';
    ctx.fillRect(swing - 3, -9, 6, 4);
    ctx.fillRect(-swing - 3, 5, 6, 4);

    ctx.fillStyle = hitFlash ? '#fff2b2' : '#5e2420';
    ctx.fillRect(-10, -13, 18, 26);
    // Glowing volatile cysts
    ctx.fillStyle = pulse > 0.65 ? '#ffdf6b' : '#ff5a2e';
    ctx.fillRect(-6, -8, 8, 7);
    ctx.fillRect(-4, 2, 7, 7);
    ctx.fillStyle = '#fff5b8';
    ctx.fillRect(-3, -6, 3, 3);

    // Head
    ctx.fillStyle = '#7a332b';
    ctx.fillRect(-4, -6, 11, 12);
    ctx.fillStyle = '#ffdf5e';
    ctx.fillRect(5, -4, 2, 2);
    ctx.fillRect(5, 2, 2, 2);
  } else if (kind === 'psi_stalker') {
    // Translucent Psi-Electro Phantom with orbiting lightning arcs!
    ctx.globalAlpha = 0.8 + Math.sin(walkPhase * 3.1) * 0.16;
    ctx.strokeStyle = 'rgba(105, 232, 255, 0.78)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 15, walkPhase, walkPhase + Math.PI * 0.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 15, walkPhase + Math.PI, walkPhase + Math.PI * 1.7);
    ctx.stroke();

    ctx.fillStyle = hitFlash ? '#ffffff' : '#2f2957';
    ctx.fillRect(-8, -11, 14, 22);
    ctx.fillStyle = '#7a6bff';
    ctx.fillRect(-4, -7, 7, 14);
    ctx.fillStyle = '#7cf7ff';
    ctx.fillRect(5, -10, 9 + swing * 0.4, 3);
    ctx.fillRect(5, 7, 9 - swing * 0.4, 3);
    // Spectral mask
    ctx.fillStyle = '#1b1d36';
    ctx.fillRect(-4, -6, 11, 12);
    ctx.fillStyle = '#7cf7ff';
    ctx.fillRect(5, -4, 3, 2);
    ctx.fillRect(5, 2, 3, 2);
    ctx.globalAlpha = 1;
  } else {
    // Zombies (common zombie, armored military zombie, or Boss Butcher)
    const coat =
      kind === 'boss_butcher'
        ? '#452424'
        : kind === 'armored_zombie'
          ? '#3d4a3a'
          : '#4b5244';
    const skin = kind === 'boss_butcher' ? '#8fb87d' : '#7b946e';

    ctx.fillStyle = '#1f211e';
    ctx.fillRect(swing - 3, -9, 6, 4);
    ctx.fillRect(-swing - 3, 5, 6, 4);

    // Torso
    ctx.fillStyle = hitFlash ? '#ff5c66' : coat;
    ctx.fillRect(-8, -11, 14, 22);
    // Bloodstains / glowing core on Boss
    ctx.fillStyle = isBoss ? '#59ff7a' : '#7a1c22';
    ctx.fillRect(-2, -5, 6, 8);

    // Outstretched zombie claws!
    ctx.fillStyle = hitFlash ? '#ff8f96' : skin;
    ctx.fillRect(5, -10, 10 + swing * 0.4, 4);
    ctx.fillRect(5, 6, 10 - swing * 0.4, 4);
    ctx.fillStyle = '#3b1014';
    ctx.fillRect(14, -10, 3, 4);
    ctx.fillRect(14, 6, 3, 4);

    if (isBoss) {
      // Heavy rusted cleaver / rebar club in right claw!
      ctx.fillStyle = '#78828a';
      ctx.fillRect(11, 6, 13, 5);
      ctx.fillStyle = '#a31d24';
      ctx.fillRect(19, 6, 5, 5);
    }

    // Head
    ctx.fillStyle = kind === 'armored_zombie' ? '#2e3b2b' : skin;
    ctx.fillRect(-4, -6, 11, 12);
    // Glowing infected eyes
    ctx.fillStyle = isBoss ? '#ff2a38' : '#d8ff6b';
    ctx.fillRect(5, -4, 2, 2);
    ctx.fillRect(5, 2, 2, 2);
  }

  ctx.restore();

  // Crisp tactical overhead HP bar when damaged (or always for Boss)
  if (hpRatio < 0.999 || isBoss) {
    const barW = isBoss ? 44 : 26;
    const barH = isBoss ? 5 : 4;
    const barY = isBoss ? -28 : -20;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.fillRect(-barW / 2 - 1, barY - 1, barW + 2, barH + 2);
    ctx.fillStyle = isBoss ? '#ff3b47' : hpRatio > 0.45 ? '#5ce06e' : '#ff9d2e';
    ctx.fillRect(-barW / 2, barY, Math.max(2, Math.round(barW * hpRatio)), barH);
  }

  ctx.restore();
}

/**
 * Draws Raid Loot Containers (Wooden Crate, Soviet Military Ammo Box, Med Cabinet, Iron Safe, Corpse Bag, Artifact Pod)
 */
export function drawPixelContainer(
  ctx: CanvasRenderingContext2D,
  kind: ContainerKind,
  x: number,
  y: number,
  hasUninspected: boolean,
  isHighlighted: boolean,
  time: number,
  visualStyle?: ContainerVisualStyle
): void {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));

  // Determine exact silhouette bounds for Liminaut-style crisp white pixel outline highlight!
  let bx = -13;
  let by = -12;
  let bw = 26;
  let bh = 24;
  if (visualStyle === 'nurse_desk') {
    bx = -20;
    by = -12;
    bw = 40;
    bh = 24;
  } else if (visualStyle === 'hospital_bed') {
    bx = -18;
    by = -11;
    bw = 36;
    bh = 22;
  } else if (visualStyle === 'waiting_bench') {
    bx = -19;
    by = -9;
    bw = 38;
    bh = 18;
  } else if (visualStyle === 'metal_shelf' || visualStyle === 'weapon_rack') {
    bx = -16;
    by = -13;
    bw = 32;
    bh = 26;
  } else if (visualStyle === 'office_desk') {
    bx = -17;
    by = -11;
    bw = 34;
    bh = 22;
  } else if (kind === 'military_box') {
    bx = -15;
    by = -11;
    bw = 30;
    bh = 22;
  } else if (kind === 'iron_safe') {
    bx = -14;
    by = -14;
    bw = 28;
    bh = 28;
  } else if (kind === 'corpse_bag') {
    bx = -12;
    by = -10;
    bw = 24;
    bh = 20;
  }

  // Drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.fillRect(bx + 2, by + 4, bw, bh);

  // Liminaut-style crisp pure-white pixel contour outline around nearby interactable furniture!
  if (isHighlighted) {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(bx - 3, by - 3, bw + 6, bh + 6);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(bx - 1.5, by - 1.5, bw + 3, bh + 3);
    ctx.restore();
  }

  // 1. Rich Liminaut-Style Soviet Ruin Furniture Visual Styles
  if (visualStyle === 'metal_shelf') {
    // Tall steel industrial storage rack with boxes & cans on 3 tiers!
    ctx.fillStyle = '#333b40';
    ctx.fillRect(-15, -12, 30, 24);
    ctx.fillStyle = '#57656e';
    ctx.fillRect(-15, -12, 30, 3);
    ctx.fillRect(-15, -3, 30, 2);
    ctx.fillRect(-15, 6, 30, 2);
    // Steel uprights
    ctx.fillStyle = '#798b96';
    ctx.fillRect(-15, -12, 2, 24);
    ctx.fillRect(13, -12, 2, 24);
    // Assorted scav boxes & tin cans on shelves
    ctx.fillStyle = '#87633e';
    ctx.fillRect(-11, -9, 9, 6);
    ctx.fillStyle = '#486b4a';
    ctx.fillRect(1, -9, 10, 6);
    ctx.fillStyle = '#a37b4b';
    ctx.fillRect(-11, 0, 12, 6);
    ctx.fillStyle = '#b54545';
    ctx.fillRect(4, 1, 6, 5);
  } else if (visualStyle === 'nurse_desk') {
    // Soviet clinic reception counter (curved L-counter with files & medical monitor!)
    ctx.fillStyle = '#6f7c80';
    ctx.fillRect(-19, -11, 38, 22);
    ctx.fillStyle = '#9aaab0';
    ctx.fillRect(-19, -11, 38, 5);
    ctx.fillStyle = '#4c575c';
    ctx.fillRect(-19, 8, 38, 3);
    // Counter recess & patient records / keyboard
    ctx.fillStyle = '#2d363b';
    ctx.fillRect(-11, -4, 22, 10);
    ctx.fillStyle = '#d4e0de';
    ctx.fillRect(-9, -3, 7, 6); // paper chart
    ctx.fillStyle = '#2e596e';
    ctx.fillRect(2, -4, 8, 6); // old CRT monitor
    ctx.fillStyle = '#d9323a'; // tiny clinic cross sticker
    ctx.fillRect(-16, -2, 4, 2);
    ctx.fillRect(-15, -3, 2, 4);
  } else if (visualStyle === 'hospital_bed') {
    // Weathered iron clinic cot with rumpled teal sheet, pillow & IV stand!
    ctx.fillStyle = '#576369';
    ctx.fillRect(-17, -10, 34, 20);
    ctx.fillStyle = '#7e8f96';
    ctx.fillRect(-17, -10, 3, 20); // iron headboard
    ctx.fillRect(14, -10, 3, 20); // iron footboard
    // Rumpled teal clinic mattress & blanket
    ctx.fillStyle = '#3a6b6e';
    ctx.fillRect(-14, -8, 28, 16);
    ctx.fillStyle = '#4e8a8d';
    ctx.fillRect(-6, -7, 19, 14);
    // Off-white pillow
    ctx.fillStyle = '#cfd9d6';
    ctx.fillRect(-13, -6, 6, 12);
    // Tiny med kit resting on bed
    ctx.fillStyle = '#d93842';
    ctx.fillRect(2, -3, 6, 6);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(4, -2, 2, 4);
  } else if (visualStyle === 'weapon_rack') {
    // Olive Soviet armory locker & rifle rack!
    ctx.fillStyle = '#2c3b29';
    ctx.fillRect(-15, -12, 30, 24);
    ctx.fillStyle = '#42573d';
    ctx.fillRect(-14, -11, 28, 19);
    ctx.fillStyle = '#1e291c';
    ctx.fillRect(-12, -8, 24, 14);
    // Vertical rifle silhouettes racked inside
    ctx.fillStyle = '#7a6242';
    ctx.fillRect(-9, -6, 3, 10);
    ctx.fillRect(-1, -6, 3, 10);
    ctx.fillRect(7, -6, 3, 10);
    ctx.fillStyle = '#8b999e';
    ctx.fillRect(-8, -7, 1, 6);
    ctx.fillRect(0, -7, 1, 6);
    ctx.fillRect(8, -7, 1, 6);
    // Stenciled amber armory stripe
    ctx.fillStyle = '#d9b23b';
    ctx.fillRect(-13, 8, 26, 2);
  } else if (visualStyle === 'office_desk') {
    // Heavy Soviet bureau / archive desk with drawers, folder & glowing lamp/terminal!
    ctx.fillStyle = '#4d3a29';
    ctx.fillRect(-16, -10, 32, 20);
    ctx.fillStyle = '#694f38';
    ctx.fillRect(-15, -9, 30, 16);
    ctx.fillStyle = '#33251a';
    ctx.fillRect(-16, 7, 32, 3);
    // Left drawer unit & manila dossier
    ctx.fillStyle = '#3d2d20';
    ctx.fillRect(-14, -7, 9, 13);
    ctx.fillStyle = '#d6c59c';
    ctx.fillRect(-2, -5, 8, 7);
    // Vintage Soviet green banker's lamp / CRT terminal
    ctx.fillStyle = '#3a8f5e';
    ctx.fillRect(8, -7, 5, 5);
    ctx.fillStyle = '#7dffb3';
    ctx.fillRect(9, -6, 3, 2);
  } else if (visualStyle === 'waiting_bench') {
    // Row of 3 dusty teal clinic / station plastic waiting seats with tucked duffle bag!
    ctx.fillStyle = '#252c30';
    ctx.fillRect(-18, -7, 36, 14);
    for (const sx of [-15, -4, 7]) {
      ctx.fillStyle = '#2f5c66';
      ctx.fillRect(sx, -8, 9, 14);
      ctx.fillStyle = '#457e8a';
      ctx.fillRect(sx + 1, -7, 7, 5);
      ctx.fillStyle = '#1f3e45';
      ctx.fillRect(sx + 1, 0, 7, 5);
    }
    // Scavenged canvas pack left on middle seat
    ctx.fillStyle = '#877250';
    ctx.fillRect(-3, -4, 7, 7);
  } else if (kind === 'wood_crate') {
    ctx.fillStyle = '#7d5935';
    ctx.fillRect(-12, -12, 24, 24);
    ctx.fillStyle = '#573c22';
    ctx.fillRect(-12, -12, 24, 3);
    ctx.fillRect(-12, 9, 24, 3);
    ctx.fillRect(-12, -12, 3, 24);
    ctx.fillRect(9, -12, 3, 24);
    ctx.fillRect(-9, -2, 18, 3);
  } else if (kind === 'military_box') {
    ctx.fillStyle = '#3c4f37';
    ctx.fillRect(-14, -10, 28, 20);
    ctx.fillStyle = '#293825';
    ctx.fillRect(-14, -10, 28, 3);
    ctx.fillRect(-10, -10, 3, 20);
    ctx.fillRect(7, -10, 3, 20);
    // Yellow Soviet stencil star/stripe
    ctx.fillStyle = '#d9b23b';
    ctx.fillRect(-4, -2, 8, 4);
  } else if (kind === 'med_cabinet') {
    ctx.fillStyle = '#cfd9d6';
    ctx.fillRect(-11, -11, 22, 22);
    ctx.fillStyle = '#8fa19c';
    ctx.fillRect(-11, -11, 22, 3);
    ctx.fillStyle = '#d9323a'; // Red cross!
    ctx.fillRect(-2, -6, 4, 12);
    ctx.fillRect(-6, -2, 12, 4);
  } else if (kind === 'iron_safe') {
    // High-value Iron Safe (大红高爆率保险箱!)
    ctx.fillStyle = '#3b424a';
    ctx.fillRect(-13, -13, 26, 26);
    ctx.fillStyle = '#56606b';
    ctx.fillRect(-11, -11, 22, 20);
    // Golden combination dial!
    ctx.fillStyle = '#f0c430';
    ctx.fillRect(-3, -3, 7, 7);
    ctx.fillStyle = '#1f2328';
    ctx.fillRect(-1, -1, 3, 3);
    ctx.fillStyle = '#9aa6b2';
    ctx.fillRect(6, -5, 2, 10);
  } else if (kind === 'corpse_bag') {
    ctx.fillStyle = '#4f4639';
    ctx.fillRect(-11, -9, 22, 18);
    ctx.fillStyle = '#332d24';
    ctx.fillRect(-11, -2, 22, 3);
    ctx.fillStyle = '#9e8b6b';
    ctx.fillRect(-3, -3, 6, 5);
  } else if (kind === 'artifact_pod') {
    const pulse = 0.7 + Math.sin(time * 5) * 0.3;
    ctx.fillStyle = `rgba(92, 242, 255, ${0.28 * pulse})`;
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5cf2ff';
    ctx.fillRect(-5, -5, 10, 10);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-2, -2, 4, 4);
  }

  // Subtle unsearched glint dot so players spot unlooted furniture clearly
  if (hasUninspected) {
    const alpha = 0.55 + Math.sin(time * 4.5) * 0.35;
    ctx.fillStyle = kind === 'iron_safe' ? `rgba(255, 92, 102, ${alpha})` : `rgba(255, 214, 76, ${alpha})`;
    ctx.fillRect(-3, by - 6, 6, 4);
  }

  // Compact crisp white "[F]" floating interact tag right above highlighted furniture!
  if (isHighlighted) {
    ctx.fillStyle = 'rgba(14, 18, 20, 0.88)';
    ctx.fillRect(-13, by - 19, 26, 13);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.strokeRect(-13, by - 19, 26, 13);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('[F]', 0, by - 10);
  }

  ctx.restore();
}

/**
 * Draws Soviet BTR-80 Armored Extraction Vehicle + Green Smoke Signal Flare at Extraction Zones!
 */
export function drawPixelExtractionZone(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  nameCn: string,
  paidCost: number,
  time: number,
  activeProgress: number // 0..1 when player is extracting inside!
): void {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));

  const pulse = 0.5 + 0.5 * Math.sin(time * 3.5);
  const strokeCol = paidCost > 0 ? '#ffd24c' : '#4dff88';

  // Pulsing tactical extraction zone perimeter
  ctx.strokeStyle = strokeCol;
  ctx.lineWidth = activeProgress > 0 ? 3.5 : 2;
  ctx.setLineDash([10, 6]);
  ctx.lineDashOffset = -time * 18;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle =
    paidCost > 0
      ? `rgba(255, 210, 76, ${0.07 + pulse * 0.06})`
      : `rgba(77, 255, 136, ${0.08 + pulse * 0.07})`;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();

  // Pixel BTR-80 Armored Personnel Carrier parked inside the extract!
  ctx.save();
  ctx.translate(0, -14);
  // 8 wheels
  ctx.fillStyle = '#181a1c';
  for (const wx of [-26, -10, 6, 22]) {
    ctx.fillRect(wx, -18, 10, 4);
    ctx.fillRect(wx, 14, 10, 4);
  }
  // Armored olive hull
  ctx.fillStyle = '#3b4d38';
  ctx.fillRect(-30, -14, 62, 28);
  ctx.fillStyle = '#4c6148';
  ctx.fillRect(-22, -10, 46, 20);
  // BTR turret & heavy KPVT barrel
  ctx.fillStyle = '#2d3b2a';
  ctx.fillRect(-6, -7, 14, 14);
  ctx.fillStyle = '#1f2421';
  ctx.fillRect(8, -2, 18, 4);
  // Headlights
  ctx.fillStyle = '#d8ff9c';
  ctx.fillRect(30, -11, 3, 4);
  ctx.fillRect(30, 7, 3, 4);
  ctx.restore();

  // Green/Gold signal flare canister & rising smoke puffs!
  ctx.fillStyle = '#d93838';
  ctx.fillRect(-10, 14, 6, 3);
  for (let i = 0; i < 3; i++) {
    const puffT = ((time * 0.9 + i * 0.33) % 1);
    const r = 5 + puffT * 11;
    ctx.fillStyle =
      paidCost > 0
        ? `rgba(255, 205, 70, ${(1 - puffT) * 0.45})`
        : `rgba(85, 255, 140, ${(1 - puffT) * 0.48})`;
    ctx.beginPath();
    ctx.arc(-7 + Math.sin(time * 2 + i) * 5, 13 - puffT * 24, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // World floating label
  ctx.font = 'bold 12px "Segoe UI", "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(8, 12, 10, 0.82)';
  ctx.fillRect(-68, 24, 136, 20);
  ctx.fillStyle = strokeCol;
  ctx.fillText(paidCost > 0 ? `🚁 ${nameCn} (₽${paidCost})` : `🟢 ${nameCn}`, 0, 38);

  ctx.restore();
}

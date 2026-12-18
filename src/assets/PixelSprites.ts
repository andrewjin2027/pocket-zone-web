import { ContainerKind, EnemyKind, MapTheme, TileKind } from '../types/game';

export const TILE_SIZE = 40; // 20x20 pixel art grid scaled 2x crisp!
const ART_GRID = 20;

const tileCache = new Map<string, HTMLCanvasElement>();

function makeArtCanvas(drawFn: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = ART_GRID;
  c.height = ART_GRID;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  drawFn(g);
  return c;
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

  const sprite = makeArtCanvas((g) => {
    if (kind === 'grass') {
      const palette: Record<MapTheme, [string, string, string]> = {
        grassland: ['#353d29', '#434d33', '#2a3020'],
        swamp: ['#283629', '#344732', '#1e291f'],
        industrial: ['#333630', '#3e423b', '#282b26'],
        urban: ['#363834', '#434540', '#2b2d29'],
        laboratory: ['#252a2e', '#2e353a', '#1d2226'],
        sarcophagus: ['#2b2829', '#383335', '#211e20']
      };
      const [base, fleck1, fleck2] = palette[theme];
      g.fillStyle = base;
      g.fillRect(0, 0, 20, 20);
      g.fillStyle = fleck1;
      g.fillRect((v * 5 + 2) % 17, (v * 7 + 3) % 17, 2, 1);
      g.fillRect((v * 9 + 6) % 17, (v * 3 + 11) % 17, 1, 2);
      if (theme === 'grassland') {
        g.fillStyle = '#575938'; // dry autumn Chernobyl stalk grass
        g.fillRect((v * 7 + 4) % 16, (v * 5 + 8) % 16, 1, 2);
      } else if (theme === 'swamp') {
        g.fillStyle = '#4f6b3d'; // marsh reeds & moss
        g.fillRect((v * 5 + 3) % 16, (v * 7 + 4) % 16, 1, 3);
        g.fillRect((v * 7 + 11) % 16, (v * 3 + 12) % 16, 2, 1);
      } else if (theme === 'urban') {
        g.fillStyle = '#4d504a'; // cracked concrete pavement weed
        g.fillRect((v * 5 + 1) % 17, (v * 9 + 2) % 17, 3, 1);
      } else if (theme === 'sarcophagus') {
        g.fillStyle = '#4d3a32'; // scorched graphite/ash debris
        g.fillRect((v * 7 + 2) % 16, (v * 5 + 6) % 16, 2, 2);
      }
      g.fillStyle = fleck2;
      g.fillRect((v * 11 + 1) % 18, (v * 5 + 14) % 18, 2, 2);
    } else if (kind === 'dirt') {
      const dirtBase = theme === 'swamp' ? '#3d3629' : theme === 'sarcophagus' ? '#3b3330' : '#473c2e';
      const dirtHi = theme === 'swamp' ? '#4a4232' : theme === 'sarcophagus' ? '#4a403c' : '#544737';
      g.fillStyle = dirtBase;
      g.fillRect(0, 0, 20, 20);
      g.fillStyle = dirtHi;
      g.fillRect(2 + v * 2, 4, 4, 2);
      g.fillRect(10, 12 + v, 5, 2);
      g.fillStyle = '#302820';
      g.fillRect(6, 8 + v, 3, 2);
    } else if (kind === 'road') {
      g.fillStyle = theme === 'urban' ? '#32363a' : theme === 'sarcophagus' ? '#2a2b30' : '#2d3033';
      g.fillRect(0, 0, 20, 20);
      g.fillStyle = '#3a3f44';
      g.fillRect(1, 3 + v * 3, 3, 2);
      g.fillRect(13, 11 + v * 2, 4, 2);
      g.fillStyle = '#222528';
      g.fillRect(7 + v, 6, 1, 4); // asphalt crack
      if (v === 0) {
        g.fillStyle = theme === 'sarcophagus' ? '#b86e3b' : '#8c7e4a'; // faded road stripe
        g.fillRect(9, 4, 2, 11);
      }
    } else if (kind === 'bridge') {
      // Walkable timber/steel pontoon bridge planks over river/swamp water!
      g.fillStyle = '#5c422a';
      g.fillRect(0, 0, 20, 20);
      g.fillStyle = '#735336';
      for (let y = 1; y < 19; y += 4) {
        g.fillRect(2, y, 16, 3);
      }
      g.fillStyle = '#3b2919';
      for (let y = 4; y < 20; y += 4) {
        g.fillRect(0, y, 20, 1);
      }
      // Side guard rails & rusted bolts
      g.fillStyle = '#47321f';
      g.fillRect(0, 0, 2, 20);
      g.fillRect(18, 0, 2, 20);
      g.fillStyle = '#9aa3a8';
      g.fillRect(2, 2 + v * 4, 1, 1);
      g.fillRect(17, 2 + ((v + 1) & 3) * 4, 1, 1);
    } else if (kind === 'floor_wood') {
      g.fillStyle = '#5c4632';
      g.fillRect(0, 0, 20, 20);
      g.fillStyle = '#473525';
      for (let y = 0; y < 20; y += 5) {
        g.fillRect(0, y, 20, 1);
      }
      g.fillStyle = '#6b523b';
      g.fillRect(2, 2 + (v % 3) * 5, 14, 2);
      g.fillStyle = '#2e2218';
      g.fillRect(1, 2, 1, 1);
      g.fillRect(18, 7, 1, 1);
    } else if (kind === 'floor_tile') {
      g.fillStyle = '#434b4d';
      g.fillRect(0, 0, 20, 20);
      g.fillStyle = '#363d3f';
      g.fillRect(0, 0, 10, 10);
      g.fillRect(10, 10, 10, 10);
      g.fillStyle = '#2a3032';
      g.fillRect(0, 0, 20, 1);
      g.fillRect(0, 0, 1, 20);
    } else if (kind === 'wall_brick') {
      g.fillStyle = '#6b382c';
      g.fillRect(0, 0, 20, 20);
      // Top highlight cap (3D top-down depth!)
      g.fillStyle = '#8a4c3e';
      g.fillRect(0, 0, 20, 4);
      // Mortar lines
      g.fillStyle = '#3d211a';
      for (let y = 4; y < 20; y += 4) {
        g.fillRect(0, y, 20, 1);
        const offset = (y / 4) % 2 === 0 ? 0 : 5;
        g.fillRect(offset + 4, y, 1, 4);
        g.fillRect(offset + 13, y, 1, 4);
      }
      g.fillStyle = '#261410';
      g.fillRect(0, 18, 20, 2);
    } else if (kind === 'wall_concrete') {
      g.fillStyle = '#555b5e';
      g.fillRect(0, 0, 20, 20);
      g.fillStyle = '#70787c';
      g.fillRect(0, 0, 20, 4);
      g.fillStyle = '#383d40';
      g.fillRect(0, 4, 20, 1);
      g.fillRect(0, 17, 20, 3);
      g.fillRect(9, 4, 1, 13);
      if (v === 1) {
        // Soviet hazard stripe
        g.fillStyle = '#b88c28';
        g.fillRect(2, 11, 16, 3);
        g.fillStyle = '#222';
        g.fillRect(5, 11, 3, 3);
        g.fillRect(12, 11, 3, 3);
      }
    } else if (kind === 'door_closed') {
      g.fillStyle = '#473525';
      g.fillRect(0, 0, 20, 20);
      g.fillStyle = '#7d5634';
      g.fillRect(1, 6, 18, 8);
      g.fillStyle = '#523720';
      g.fillRect(1, 6, 18, 2);
      g.fillRect(1, 13, 18, 1);
      g.fillStyle = '#d4af37'; // brass handle
      g.fillRect(15, 9, 2, 2);
    } else if (kind === 'door_open') {
      g.fillStyle = '#4e3d2c';
      g.fillRect(0, 0, 20, 20);
      g.fillStyle = '#7d5634'; // swung door leaf against side jamb
      g.fillRect(1, 1, 3, 16);
      g.fillStyle = '#382a1e';
      g.fillRect(0, 9, 20, 2);
    } else if (kind === 'door_locked_green' || kind === 'door_locked_blue' || kind === 'door_locked_red') {
      // Reinforced Steel Electronic Keycard Bulkhead Door!
      const ledColor =
        kind === 'door_locked_red' ? '#ff3850' : kind === 'door_locked_blue' ? '#38b6ff' : '#42f57b';
      const trimColor =
        kind === 'door_locked_red' ? '#7a202b' : kind === 'door_locked_blue' ? '#1f4d78' : '#1e5c35';
      g.fillStyle = '#2c3336';
      g.fillRect(0, 0, 20, 20);
      // Heavy steel slab
      g.fillStyle = '#4a5459';
      g.fillRect(1, 4, 18, 12);
      g.fillStyle = '#637078';
      g.fillRect(2, 5, 16, 3);
      g.fillStyle = '#202629';
      g.fillRect(1, 14, 18, 2);
      // Colored security stripe across door
      g.fillStyle = trimColor;
      g.fillRect(2, 9, 10, 4);
      // Electronic Keycard Reader Box + Glowing LED!
      g.fillStyle = '#141a1d';
      g.fillRect(13, 6, 5, 8);
      g.fillStyle = ledColor;
      g.fillRect(14, 7, 3, 2);
      g.fillStyle = '#d4e2e8';
      g.fillRect(14, 10, 3, 3);
    } else if (kind === 'fence') {
      g.fillStyle = theme === 'grassland' ? '#353d29' : '#313530';
      g.fillRect(0, 0, 20, 20);
      // Chain-link mesh & steel posts
      g.fillStyle = '#6c767a';
      g.fillRect(0, 8, 20, 3);
      g.fillStyle = '#474f52';
      for (let x = 2; x < 19; x += 4) {
        g.fillRect(x, 7, 1, 5);
      }
      g.fillStyle = '#8d999e';
      g.fillRect(0, 6, 3, 7);
      g.fillRect(17, 6, 3, 7);
    } else if (kind === 'sandbag') {
      g.fillStyle = '#3b372c';
      g.fillRect(0, 0, 20, 20);
      g.fillStyle = '#8c7d5b';
      g.fillRect(1, 4, 8, 5);
      g.fillRect(10, 4, 9, 5);
      g.fillRect(4, 10, 11, 5);
      g.fillStyle = '#6b5e42';
      g.fillRect(1, 8, 18, 1);
      g.fillRect(4, 14, 11, 1);
    } else if (kind === 'furniture') {
      const isTech = theme === 'laboratory' || theme === 'sarcophagus';
      g.fillStyle = isTech ? '#3c4547' : '#4f3d2b';
      g.fillRect(0, 0, 20, 20);
      g.fillStyle = isTech ? '#5e7378' : '#735438';
      g.fillRect(2, 3, 16, 14);
      g.fillStyle = isTech ? (theme === 'sarcophagus' ? '#ff9c3b' : '#3bf0ff') : '#3d2b1c';
      g.fillRect(4, 5, 5, 4);
      g.fillStyle = '#29221c';
      g.fillRect(2, 15, 16, 2);
    } else if (kind === 'water') {
      if (theme === 'swamp') {
        g.fillStyle = '#1e3326';
        g.fillRect(0, 0, 20, 20);
        g.fillStyle = '#2e523a';
        g.fillRect(3, 5 + v, 6, 2);
        g.fillRect(10, 13 - v, 6, 2);
        g.fillStyle = '#6ec45e'; // radioactive marsh bubble
        g.fillRect(7 + v * 2, 9, 2, 2);
      } else if (theme === 'sarcophagus') {
        g.fillStyle = '#182b3b';
        g.fillRect(0, 0, 20, 20);
        g.fillStyle = '#24455e';
        g.fillRect(2, 4 + v, 7, 2);
        g.fillRect(9, 13 - v, 7, 2);
        g.fillStyle = '#5cf2ff'; // Cherenkov cooling canal shimmer
        g.fillRect(6 + v * 2, 9, 2, 2);
      } else {
        g.fillStyle = '#1c323b';
        g.fillRect(0, 0, 20, 20);
        g.fillStyle = '#294b57';
        g.fillRect(3, 5 + v, 7, 2);
        g.fillRect(9, 13 - v, 7, 2);
        g.fillStyle = '#4d7c8a'; // river ripple
        g.fillRect(6 + v * 2, 8, 3, 1);
      }
    } else if (kind === 'mud') {
      // Deep boggy mud & waterlogged ruts (slows movement & increases sprint fatigue)
      g.fillStyle = theme === 'swamp' ? '#2c271b' : '#362c22';
      g.fillRect(0, 0, 20, 20);
      g.fillStyle = theme === 'swamp' ? '#211e14' : '#261e17';
      g.fillRect(2, 3 + v, 11, 5);
      g.fillRect(7, 11 + (v & 1), 11, 5);
      g.fillStyle = '#4d4131';
      g.fillRect(4 + v, 5, 4, 1);
      g.fillRect(10, 13, 5, 1);
      // Wet puddle sheen
      g.fillStyle = theme === 'swamp' ? '#3d5442' : '#4a5a59';
      g.fillRect(5, 6 + (v & 1), 3, 1);
      g.fillRect(12 - v, 14, 3, 1);
    } else if (kind === 'tall_grass') {
      // Dense reeds / waist-high wasteland shrubs (grants stealth concealment!)
      g.fillStyle = theme === 'swamp' ? '#203322' : theme === 'urban' ? '#2c3329' : '#2a3622';
      g.fillRect(0, 0, 20, 20);
      const bladeA = theme === 'swamp' ? '#3e6e42' : theme === 'grassland' ? '#576b36' : '#4a5e3c';
      const bladeB = theme === 'swamp' ? '#5e9656' : theme === 'grassland' ? '#7a8a46' : '#657a4d';
      const dark = '#192418';
      for (let i = 0; i < 6; i++) {
        const bx = (i * 3 + v * 2) % 17 + 1;
        const by = (i * 5 + v * 3) % 13 + 2;
        g.fillStyle = dark;
        g.fillRect(bx, by + 3, 2, 2);
        g.fillStyle = i % 2 === 0 ? bladeA : bladeB;
        g.fillRect(bx, by, 1, 4);
        g.fillRect(bx + 1, by + 1, 1, 3);
      }
      g.fillStyle = bladeB;
      g.fillRect(3 + v * 3, 2, 1, 3);
      g.fillRect(14 - v * 2, 12, 1, 4);
    } else if (kind === 'rubble') {
      // Broken concrete slabs, rebar & shattered glass (slows slightly & loud when sprinting!)
      g.fillStyle = theme === 'sarcophagus' ? '#2e2b2d' : '#353738';
      g.fillRect(0, 0, 20, 20);
      g.fillStyle = '#535759';
      g.fillRect(2 + v, 3, 5, 4);
      g.fillRect(11 - v, 11, 6, 4);
      g.fillStyle = '#6c7275';
      g.fillRect(3 + v, 3, 3, 2);
      g.fillRect(12 - v, 11, 4, 2);
      // Cracked brick / rust rebar
      g.fillStyle = '#7a4536';
      g.fillRect(12, 4 + v, 4, 3);
      g.fillRect(4, 13, 3, 3);
      // Glinting shattered glass shards
      g.fillStyle = '#9fe2f0';
      g.fillRect(8 + v, 8, 2, 1);
      g.fillRect(15, 16 - v, 1, 2);
    } else if (kind === 'barbed_wire') {
      // Coiled Soviet concertina razor wire over dirt (heavy slow; sprinting tears & causes bleed!)
      g.fillStyle = theme === 'sarcophagus' ? '#302b2a' : '#3a342c';
      g.fillRect(0, 0, 20, 20);
      // Wooden stakes
      g.fillStyle = '#5c4128';
      g.fillRect(2, 2, 2, 4);
      g.fillRect(16, 14, 2, 4);
      // Coiled wire diagonals
      g.fillStyle = '#8b9599';
      for (let i = 0; i < 16; i += 2) {
        g.fillRect(2 + i, 2 + ((i + v * 2) % 14), 2, 1);
        g.fillRect(17 - i, 3 + ((i + 5) % 13), 2, 1);
      }
      // Rust barbs & metallic glint
      g.fillStyle = '#b55f3c';
      g.fillRect(5, 7 + v, 2, 2);
      g.fillRect(13, 10 - v, 2, 2);
      g.fillStyle = '#cfd8dc';
      g.fillRect(9, 5, 1, 1);
      g.fillRect(11, 13, 1, 1);
    } else if (kind === 'toxic_sludge') {
      // Bubbling chemical waste / acid spill (walkable shortcut, corrodes & poisons unless wearing Hazmat!)
      g.fillStyle = '#1b2618';
      g.fillRect(0, 0, 20, 20);
      g.fillStyle = '#2e4a1f';
      g.fillRect(1, 2, 18, 16);
      g.fillStyle = '#598f28';
      g.fillRect(3, 4 + (v & 1), 13, 11);
      g.fillStyle = '#a4e838'; // glowing chemical swirls
      g.fillRect(5 + v * 2, 6, 4, 2);
      g.fillRect(10 - v, 11, 5, 2);
      g.fillStyle = '#dcff66'; // bright acid bubbles
      g.fillRect(6 + v * 3, 7, 1, 1);
      g.fillRect(12 - v * 2, 12, 2, 1);
    } else if (kind === 'rad_hotspot') {
      // Scorched graphite & nuclear fallout dust (high Geiger radiation hotspot!)
      g.fillStyle = '#242124';
      g.fillRect(0, 0, 20, 20);
      g.fillStyle = '#383033';
      g.fillRect(2, 2, 16, 16);
      // Dark graphite chunks
      g.fillStyle = '#161417';
      g.fillRect(3 + v, 4, 4, 3);
      g.fillRect(11, 12 - v, 5, 4);
      // Glowing radioactive amber/yellow-green fallout dust & Cherenkov specks
      g.fillStyle = '#c8d63a';
      g.fillRect(5, 9 + v, 2, 1);
      g.fillRect(14 - v, 5, 2, 2);
      g.fillStyle = '#ffae38';
      g.fillRect(9 + v, 14, 2, 1);
      g.fillStyle = '#5cf2ff';
      g.fillRect(4 + v * 2, 15, 1, 1);
    }
  });

  tileCache.set(key, sprite);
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
  time: number
): void {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));

  if (isHighlighted) {
    ctx.strokeStyle = '#ffd24c';
    ctx.lineWidth = 2;
    ctx.strokeRect(-16, -15, 32, 30);
  }

  // Drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillRect(-13, -10, 28, 24);

  if (kind === 'wood_crate') {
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

  // Subtle unsearched glint dot so players spot unlooted boxes clearly
  if (hasUninspected) {
    const alpha = 0.55 + Math.sin(time * 4.5) * 0.35;
    ctx.fillStyle = kind === 'iron_safe' ? `rgba(255, 92, 102, ${alpha})` : `rgba(255, 214, 76, ${alpha})`;
    ctx.fillRect(-3, -18, 6, 4);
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

/**
 * The palettes: one per run. Each gives the primes their colours (an ordered
 * scale, so a bigger prime is always brighter or warmer) and gives the city its
 * light (sky, haze, windows, neon, streetlights). The first run of a page load
 * is always Ink and vermilion; each restart after a wipeout picks another.
 *
 * Plain data and plain functions, no Three.js, so the tests can check every
 * palette's scale (see test/palettes.test.ts).
 */
import { primeIndex } from '../sim/primes';
import { HUGE_FROM, hugeHex } from './hugeColours';

export interface Palette {
  /** for `?palette=` and the debug panel */
  id: string;
  name: string;
  /** the primes 2, 3, 5 … 37, in order: each brighter or warmer than the one before */
  primes: readonly string[];
  /** what the primes 41 to 59 brighten towards, a step closer with each (from 61 up each prime has its own colour: hugeColours.ts) */
  beyond: string;
  /** the sky, from overhead down to the glow on the horizon (six stops) */
  sky: readonly string[];
  /** the background and the fog */
  night: string;
  haze: string;
  /** the ground beyond the barriers */
  ground: string;
  /** tower structure and roofs */
  steel: string;
  roof: string;
  /** lit windows, the commonest first */
  windows: readonly string[];
  /** neon: tower edges and bands, the strips on the masts, the signs */
  neon: readonly string[];
  /** the light strips along the left and right barriers */
  edge: readonly [string, string];
  /** the streetlights */
  sodium: string;
  /** the sky light and ground bounce that light the bikes and obstacles */
  hemi: readonly [string, string];
  /** multiplies the road surface: white leaves it as it is */
  road: string;
  /** if set, the beams between your bikes and the glow under them use this rather than the prime colours */
  accent?: string;
  /**
   * The hazard colour: what obstacles carry so they stand out (glowing edge strips, hazard
   * chevrons, a rim that reads through the haze). It sits opposite the palette's own hues, so no
   * prime, building, sign or road light is that colour (checked in test/palettes.test.ts).
   */
  hazard: string;
}

/**
 * The one colour the edges of hyperspace's roads are lit in, at every level (Ed, 2026-12-23: "The same colour at all levels.
 * Drawn from the palette."): of a palette's two `edge` colours the one further from the hazard's red, by how much red there is in
 * it against the rest, in linear light. A palette's own, so while one drifts into the next the colour goes straight from the one to the other.
 */
export function roadEdge(p: Palette): string {
  if (ROAD_EDGE.violet && p.id === 'violet') return p.edge[1];
  const red = (hex: string): number => {
    const [r, g, b] = [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
    return r / Math.max(1e-6, g + b);
  };
  return red(p.edge[0]) <= red(p.edge[1]) ? p.edge[0] : p.edge[1];
}

/** Ed's choice 745: in Violet and aurora the road's edges the palette's violet, where its teal is that of its middle primes' trails */
export const ROAD_EDGE = { violet: false };

export const PALETTES: readonly Palette[] = [
  {
    id: 'ink',
    name: 'Ink and vermilion',
    primes: ['#2c3aa8', '#6640b3', '#9345b6', '#b0439d', '#c94285', '#dd426d', '#e4555d', '#ea654d', '#f07537', '#f6923d', '#f7b358', '#f6d474'],
    beyond: '#fff6e0',
    sky: ['#04030a', '#0b0814', '#150f22', '#1e1428', '#4e1c2c', '#b4442a'],
    night: '#0b0814',
    haze: '#221630',
    ground: '#06040a',
    steel: '#100c1a',
    roof: '#08060e',
    windows: ['#ffcf8a', '#ffb070', '#ff7a5a', '#fff0d0', '#b8a0ff'],
    neon: ['#ff4b2b', '#e8b04a', '#ff4b2b', '#e8b04a', '#b898ff'],
    edge: ['#ff4b2b', '#e8b04a'],
    sodium: '#ffb050',
    hemi: ['#4a3a78', '#1a0e14'],
    road: '#f4eef0',
    hazard: '#ff0000', // pure red, every palette (Ed, 2026-12-14, question 641)
  },
  {
    id: 'steel',
    name: 'Steel to ember',
    primes: ['#2b4a7a', '#416593', '#537da9', '#6797c1', '#90afc7', '#aeb9bd', '#c1bcb2', '#cdb29f', '#dda281', '#ec8953', '#e96537', '#e03c22'],
    beyond: '#fff0e0',
    sky: ['#04070f', '#0a1020', '#111a2c', '#1a2438', '#2c3448', '#6a5040'],
    night: '#0a1020',
    haze: '#1c2840',
    ground: '#05070c',
    steel: '#0d1424',
    roof: '#080c16',
    windows: ['#ffc27a', '#bfe0ff', '#ffe0b0', '#8fc4ff', '#ff9a60'],
    neon: ['#6fb8ff', '#ff7a45', '#6fb8ff', '#ffb070', '#a8d4ff'],
    edge: ['#6fb8ff', '#ff7a45'],
    sodium: '#ff9a3a',
    hemi: ['#3a5a90', '#10141c'],
    road: '#e8eef8',
    hazard: '#ff0000', // pure red, every palette (Ed, 2026-12-14, question 641)
  },
  {
    id: 'jade',
    name: 'Sodium and jade',
    primes: ['#1a447c', '#1b567a', '#166479', '#0e7178', '#17817a', '#1c937b', '#25a87c', '#5cbb7c', '#85d27c', '#b9e184', '#e6ee8f', '#fff4c0'],
    beyond: '#fffbe8',
    sky: ['#030a08', '#07130f', '#0c1c16', '#14261f', '#2a3424', '#7a5a2a'],
    night: '#07130f',
    haze: '#16261e',
    ground: '#040806',
    steel: '#0c1612',
    roof: '#060c0a',
    windows: ['#ffc870', '#ffdc96', '#8ff0c8', '#fff0c8', '#ffb050'],
    neon: ['#2fe0b0', '#ffcf7a', '#2fe0b0', '#ffb050', '#7af0d0'],
    edge: ['#2fe0b0', '#ffcf7a'],
    sodium: '#ffa838',
    hemi: ['#3a6a5a', '#141a10'],
    road: '#f0eee0',
    hazard: '#ff0000', // pure red, every palette (Ed, 2026-12-14, question 641)
  },
  {
    id: 'dusk',
    name: 'Dusk to dawn',
    primes: ['#3a2ab8', '#7024b2', '#9727aa', '#b82fa2', '#d33f9c', '#e95496', '#ff6890', '#ff8a95', '#ffa99a', '#ffc9a4', '#ffe8bd', '#fffcd8'],
    beyond: '#fffaf4',
    sky: ['#06030c', '#0d0716', '#170b22', '#24112e', '#5a1e4a', '#c45a7a'],
    night: '#0d0716',
    haze: '#2a1236',
    ground: '#08040c',
    steel: '#140a1c',
    roof: '#0a0612',
    windows: ['#ffb0d8', '#ff8ac0', '#ffd0e8', '#ffc0a0', '#d0a0ff'],
    neon: ['#ff5fc8', '#ff8ad8', '#ff5fc8', '#ffb0e0', '#c070ff'],
    edge: ['#ff5fc8', '#ffb0e0'],
    sodium: '#ffb0a0',
    hemi: ['#6a3a8a', '#1a0a18'],
    road: '#f4e8f0',
    hazard: '#ff0000', // pure red, every palette (Ed, 2026-12-14, question 641)
    accent: '#5fe8ff',
  },
  {
    id: 'acid',
    name: 'Acid on graphite',
    primes: ['#34465f', '#34525d', '#325c5a', '#306a56', '#39794c', '#408c40', '#60a13a', '#82b930', '#acd635', '#dff649', '#f3fc9d', '#fbffd0'],
    beyond: '#ffffff',
    sky: ['#050606', '#0b0d0e', '#121518', '#1a1e22', '#262c26', '#3e4a2a'],
    night: '#0b0d0e',
    haze: '#1c2022',
    ground: '#050606',
    steel: '#14171a',
    roof: '#0a0c0e',
    windows: ['#e8f0d8', '#c8ff70', '#d8e0e8', '#f0f8c0', '#a0b0b8'],
    neon: ['#b6ff3a', '#e8ff60', '#b6ff3a', '#ff9a2a', '#d0d8e0'],
    edge: ['#b6ff3a', '#ff9a2a'],
    sodium: '#e8f0c0',
    hemi: ['#4a5450', '#121410'],
    road: '#e8ece8',
    hazard: '#ff0000', // pure red, every palette (Ed, 2026-12-14, question 641)
  },
  {
    id: 'moon',
    name: 'Moonlight and ice',
    primes: ['#4a2cb0', '#3c4ac4', '#2b62d2', '#2a79d6', '#218fdb', '#35a8e1', '#47c0e6', '#79daed', '#b8eef3', '#d7f1e7', '#ebf1d8', '#fff0c8'],
    beyond: '#ffffff',
    sky: ['#020308', '#060a16', '#0c1426', '#152036', '#2a3a5a', '#7a90b8'],
    night: '#060a16',
    haze: '#18243a',
    ground: '#03050a',
    steel: '#0e1422',
    roof: '#080c16',
    windows: ['#d8ecff', '#a8d8ff', '#f0f6ff', '#c0c8ff', '#8ab8e8'],
    neon: ['#9fdcff', '#e8f4ff', '#7ab8ff', '#c8d8ff', '#9fdcff'],
    edge: ['#9fdcff', '#e8f4ff'],
    sodium: '#d8e8ff',
    hemi: ['#4a5a90', '#0a0e18'],
    road: '#e0e8f4',
    hazard: '#ff0000', // pure red, every palette (Ed, 2026-12-14, question 641)
  },
  {
    id: 'lantern',
    name: 'Paper lantern',
    primes: ['#841a4e', '#961a3e', '#af2135', '#cd2a2e', '#df452c', '#e96330', '#f37f37', '#fa9d4e', '#feb964', '#ffd397', '#ffe8c4', '#fff8e8'],
    beyond: '#ffffff',
    sky: ['#060302', '#0e0806', '#18100a', '#22140e', '#4a2010', '#a8401c'],
    night: '#0e0806',
    haze: '#28160e',
    ground: '#070403',
    steel: '#160e0a',
    roof: '#0c0806',
    windows: ['#ffe8c0', '#ffd090', '#ff6a40', '#fff4e0', '#ffb070'],
    neon: ['#e8382c', '#fff1d6', '#e8382c', '#ffb060', '#ff6040'],
    edge: ['#e8382c', '#fff1d6'],
    sodium: '#ffc070',
    hemi: ['#6a4030', '#1a0c08'],
    road: '#f8eee4',
    hazard: '#ff0000', // pure red, every palette (Ed, 2026-12-14, question 641)
  },
  {
    // (from a photograph Ed chose, 2026-12-22: burnt orange poppies on deep teal, a bronze seed head)
    id: 'poppy',
    name: 'Poppy and verdigris',
    primes: ['#0b545c', '#127072', '#1c8b8b', '#5ba98a', '#418c69', '#a0925a', '#b87230', '#df5d0b', '#f07a14', '#fb9a2a', '#ffbe58', '#ffe2a6'],
    beyond: '#fff6e4',
    sky: ['#021114', '#032025', '#053137', '#084249', '#0d595f', '#b04a14'],
    night: '#03181c',
    haze: '#083439',
    ground: '#010708',
    steel: '#06191c',
    roof: '#030e10',
    windows: ['#ffc070', '#ff9440', '#9fd8cc', '#ffe6bc', '#4fb0ac'],
    neon: ['#ff7a1a', '#2fb8b4', '#ff7a1a', '#ffb35c', '#7fd8cc'],
    edge: ['#ff7a1a', '#2fb8b4'],
    sodium: '#ff9a3c',
    hemi: ['#1f6066', '#140c08'],
    road: '#e4f0ee',
    hazard: '#ff0000', // pure red, every palette (Ed, 2026-12-14, question 641)
  },
  {
    // (from a photograph Ed chose, 2026-12-22: an aurora, violet through blue to mint)
    id: 'violet',
    name: 'Violet and aurora',
    primes: ['#692190', '#6a4e9d', '#4e5ebd', '#2f74ae', '#2585a9', '#0f9aa8', '#04b2ac', '#09cbb1', '#05ecb4', '#36dc7c', '#94fcb2', '#d8ffd8'],
    beyond: '#ffffff',
    sky: ['#0a0518', '#120a2a', '#1a1240', '#1c2354', '#17406a', '#0f7a7c'],
    night: '#100a26',
    haze: '#1b1f4c',
    ground: '#05030c',
    steel: '#120e24',
    roof: '#0a0816',
    windows: ['#a8ffe0', '#90c8ff', '#c8a4ff', '#e8fff4', '#40d8b8'],
    neon: ['#01efac', '#9a5cff', '#01efac', '#40a8e8', '#b884ff'],
    edge: ['#01efac', '#9a5cff'],
    sodium: '#8cf4d4',
    hemi: ['#4a3a90', '#0a1014'],
    road: '#e8e8f8',
    hazard: '#ff0000', // pure red, every palette (Ed, 2026-12-14, question 641)
  },
  {
    // (from a photograph Ed chose, 2026-12-22: pink cloud over a blue lake at dusk)
    id: 'lake',
    name: 'Still water and rose',
    primes: ['#0a4582', '#2a5fa4', '#3f7cc0', '#6e7fb8', '#8b74a3', '#a7799b', '#bd8690', '#cf9186', '#e6af9a', '#fbbc8c', '#eed2ae', '#fff2dc'],
    beyond: '#ffffff',
    sky: ['#020a18', '#041530', '#08244a', '#123a68', '#3c4a7c', '#b06a7c'],
    night: '#04132a',
    haze: '#17305a',
    ground: '#02060e',
    steel: '#0a1426',
    roof: '#060c18',
    windows: ['#ffd0b4', '#a0c8f8', '#ffaeb0', '#e8dcf4', '#b494cc'],
    neon: ['#ff93a4', '#4a9cf0', '#ff93a4', '#ffc49c', '#a98ad8'],
    edge: ['#4a9cf0', '#ff93a4'],
    sodium: '#ffb09c',
    hemi: ['#3a5a9c', '#1a1018'],
    road: '#ece8f4',
    hazard: '#ff0000', // pure red, every palette (Ed, 2026-12-14, question 641)
  },
  {
    // (from a film's title card Ed chose, 2026-12-22: one signal orange over a grey city in fog)
    id: 'signal',
    name: 'Signal and slate',
    primes: ['#3f4d58', '#526672', '#66808c', '#8c9a98', '#7d7468', '#a0604a', '#c04c34', '#ec4a29', '#f7744c', '#ffa27c', '#ffc8ac', '#fff0e4'],
    beyond: '#ffffff',
    sky: ['#05080b', '#0b1115', '#131b20', '#1e282c', '#2f3b3d', '#58635f'],
    night: '#0b1115',
    haze: '#26312f',
    ground: '#040608',
    steel: '#0d1317',
    roof: '#080b0e',
    windows: ['#b4c0c0', '#8a9aa0', '#d8dcd4', '#6c7c84', '#ff6a3c'],
    neon: ['#ff5a2c', '#8fa0a6', '#ff5a2c', '#c4ccc8', '#ff7a4c'],
    edge: ['#ff5a2c', '#aebabc'],
    sodium: '#d4dcd4',
    hemi: ['#4c5a60', '#101214'],
    road: '#e4e8e8',
    hazard: '#ff0000', // pure red, every palette (Ed, 2026-12-14, question 641)
  },
  {
    // (from a picture Ed chose, 2026-12-23: burgundy and butter yellow clothes)
    id: 'cabernet',
    name: 'Cabernet and butter',
    primes: ['#703333', '#912d47', '#b34261', '#b8626a', '#c27e74', '#c5967a', '#d1a876', '#e5be69', '#e9db82', '#fadca4', '#fff8c0', '#fffbe8'],
    beyond: '#fffdf4',
    sky: ['#0a0306', '#14060c', '#200a13', '#30101c', '#4e1828', '#c89a50'],
    night: '#14060c',
    haze: '#2e101a',
    ground: '#070204',
    steel: '#180a10',
    roof: '#0c0508',
    windows: ['#ffe49a', '#fff2c8', '#e0506c', '#ffd070', '#b43a58'],
    neon: ['#ffe08a', '#c8305a', '#ffe08a', '#fff0b8', '#e85a7c'],
    edge: ['#c8305a', '#ffe08a'],
    sodium: '#ffe2a0',
    hemi: ['#6a2c40', '#1a0c08'],
    road: '#f6ecec',
    hazard: '#ff0000', // pure red, every palette (Ed, 2026-12-14, question 641)
  },
  {
    // (from a picture Ed chose, 2026-12-23: grapes against the sun)
    id: 'vine',
    name: 'Vine and aubergine',
    primes: ['#5b407d', '#813c79', '#9c3a6a', '#b93c4a', '#cf5c4c', '#df8058', '#eca06c', '#ebc177', '#c0d54a', '#f7e46d', '#eff5a1', '#fbf7cc'],
    beyond: '#ffffff',
    sky: ['#0a0612', '#150c22', '#201434', '#2c1d3b', '#3e3040', '#8a9a3a'],
    night: '#150c22',
    haze: '#2c1d3b',
    ground: '#06040a',
    steel: '#140e1e',
    roof: '#0b0812',
    windows: ['#ffe0a0', '#d8e060', '#ff9c80', '#fbf7cc', '#b078d8'],
    neon: ['#c8e03c', '#b04ad0', '#c8e03c', '#ffc070', '#e05070'],
    edge: ['#c8e03c', '#b04ad0'],
    sodium: '#ffe09a',
    hemi: ['#54386c', '#14100a'],
    road: '#f0ecf4',
    hazard: '#ff0000', // pure red, every palette (Ed, 2026-12-14, question 641)
  },
  {
    // (from a picture Ed chose, 2026-12-23: a tunnel lit in pale colours)
    id: 'pastel',
    name: 'Pastel and black',
    primes: ['#4a5566', '#616e7f', '#6a86a0', '#86a4b0', '#93ab7c', '#c0cb8b', '#c8a0a8', '#eb8eb9', '#efabbb', '#f6cdda', '#edd9d3', '#fff7e9'],
    beyond: '#ffffff',
    sky: ['#020203', '#050507', '#0a0a0d', '#121216', '#201c24', '#86607a'],
    night: '#070709',
    haze: '#1a181e',
    ground: '#030304',
    steel: '#101014',
    roof: '#09090b',
    windows: ['#e4dfd2', '#b0e4f4', '#f6abc2', '#b4c386', '#ffffff'],
    neon: ['#a8e4f8', '#f8a4c0', '#b8d880', '#f4f0e8', '#a8e4f8'],
    edge: ['#a8e4f8', '#f8a4c0'],
    sodium: '#f4ecd8',
    hemi: ['#50505c', '#121012'],
    road: '#ece8ec',
    hazard: '#ff0000', // pure red, every palette (Ed, 2026-12-14, question 641)
  },
  {
    // (from a picture Ed chose, 2026-12-23: a navy room with a pink neon sign)
    id: 'neon',
    name: 'Midnight and neon',
    primes: ['#303e88', '#2e5585', '#2a6ab7', '#657eb6', '#8a7fae', '#ae7899', '#cd748c', '#ec5272', '#ff798c', '#ff9f9a', '#ffc0b0', '#ffe6da'],
    beyond: '#ffffff',
    sky: ['#03060f', '#060c1e', '#0a1430', '#0f1e48', '#1c2c60', '#c04a62'],
    night: '#060c1e',
    haze: '#122250',
    ground: '#02040a',
    steel: '#0a1022',
    roof: '#060a16',
    windows: ['#ffb0a8', '#ffd0a0', '#6a9adf', '#ff6f8c', '#fff0e4'],
    neon: ['#ff4a74', '#ff96a0', '#ff4a74', '#4a7ae0', '#ffb0a0'],
    edge: ['#ff4a74', '#4a7ae0'],
    sodium: '#ff9c98',
    hemi: ['#2c4a94', '#1c0c10'],
    road: '#e8e8f6',
    hazard: '#ff0000', // pure red, every palette (Ed, 2026-12-14, question 641)
  },
  {
    // (from a picture Ed chose, 2026-12-23: a dead tree in the desert at dusk)
    id: 'mesa',
    name: 'Mesa and magenta',
    primes: ['#0e5381', '#475996', '#6d5fb6', '#905ba4', '#a83185', '#bb497b', '#cf678f', '#e17888', '#ec9690', '#f5b4a0', '#fad2ba', '#fff0e0'],
    beyond: '#ffffff',
    sky: ['#060818', '#0c1432', '#162650', '#2c3c74', '#64508e', '#d0708e'],
    night: '#0c1230',
    haze: '#2a2a58',
    ground: '#080306',
    steel: '#160e1c',
    roof: '#0c0812',
    windows: ['#ffc0a0', '#f088a0', '#8ab0e0', '#ffe0cc', '#c86ab8'],
    neon: ['#e04aa8', '#f08898', '#e04aa8', '#3a90d8', '#ffa88c'],
    edge: ['#e04aa8', '#3a90d8'],
    sodium: '#ffa890',
    hemi: ['#4a4c94', '#241010'],
    road: '#f4e6e8',
    hazard: '#ff0000', // pure red, every palette (Ed, 2026-12-14, question 641)
  },
  {
    // (from a picture Ed chose, 2026-12-23: five stripes, wine to ice blue)
    id: 'mulberry',
    name: 'Mulberry and ice',
    primes: ['#7a2449', '#8c4a60', '#516186', '#35788f', '#1a7ab4', '#2891b5', '#58acd4', '#8dbaed', '#a1cfe7', '#cdd7ee', '#dff2fc', '#fcf9f5'],
    beyond: '#ffffff',
    sky: ['#04070e', '#0a1220', '#122034', '#1c3048', '#304a64', '#8a3a60'],
    night: '#0a1220',
    haze: '#2a1a34',
    ground: '#03050a',
    steel: '#0e1622',
    roof: '#080d16',
    windows: ['#c4daf5', '#8cc4f0', '#e06a94', '#f4f8ff', '#3aa0d0'],
    neon: ['#1cace4', '#d43c80', '#1cace4', '#c4daf5', '#e878a4'],
    edge: ['#d43c80', '#1cace4'],
    sodium: '#cfe2fa',
    hemi: ['#3a5a7c', '#180a12'],
    road: '#e6ecf6',
    hazard: '#ff0000', // pure red, every palette (Ed, 2026-12-14, question 641)
  },
  {
    // (from a picture Ed chose, 2026-12-23: pink clouds over a dark sea)
    id: 'coral',
    name: 'Coral and stormcloud',
    primes: ['#355759', '#566f72', '#5c7c8f', '#82a9b8', '#a89098', '#c48a8e', '#ed937d', '#f794a0', '#ffb4a4', '#f3cac7', '#ffe6da', '#fffbf9'],
    beyond: '#ffffff',
    sky: ['#060e10', '#0a181a', '#10262a', '#1e3e42', '#4c646c', '#f08078'],
    night: '#0a181a',
    haze: '#1c3438',
    ground: '#030708',
    steel: '#0c1618',
    roof: '#070e10',
    windows: ['#ffcec4', '#a0cce0', '#ff9890', '#fff0ea', '#7898a4'],
    neon: ['#ff8a88', '#7cc0dc', '#ff8a88', '#ffcfc4', '#8ab4c4'],
    edge: ['#ff8a88', '#7cc0dc'],
    sodium: '#ffc8b8',
    hemi: ['#4a6c78', '#181010'],
    road: '#eceef0',
    hazard: '#ff0000', // pure red, every palette (Ed, 2026-12-14, question 641)
  },
];

/** The colours of the city's light: windows, neon, barrier strips, streetlights, the sky's glow, and the accent if any. */
export function cityLights(palette: Palette): string[] {
  return [
    ...palette.windows, ...palette.neon, ...palette.edge, palette.sodium, palette.sky[palette.sky.length - 1],
    ...(palette.accent ? [palette.accent] : []),
  ];
}

/** The first run of every page load. */
export const FIRST_PALETTE = 'ink';

export function paletteById(id: string): Palette | undefined {
  return PALETTES.find((p) => p.id === id);
}

const parse = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const hex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

/**
 * A prime's colour in a palette, as '#rrggbb'. Primes 2 to 37 take the scale in
 * order; the next five (41 to 59) take the top colour a step closer to `beyond`
 * (a fifth of the remaining way per prime), so it keeps getting brighter.
 * Below 61, anything that is not a prime takes the colour of the prime just below it.
 * From 61 up, every number takes a colour of its own from the palette's family,
 * worked out from the number itself (hugeColours.ts).
 */
export function primeHex(palette: Palette, p: number): string {
  if (p >= HUGE_FROM) return hugeHex(palette, p);
  const idx = primeIndex(Math.max(2, p));
  const scale = palette.primes;
  if (idx < scale.length) return scale[idx];
  const k = 1 - 0.8 ** (idx - scale.length + 1);
  const a = parse(scale[scale.length - 1]);
  const b = parse(palette.beyond);
  return hex(a.map((v, i) => v + (b[i] - v) * k));
}

/**
 * Chooses each run's palette: the first is always Ink and vermilion; after that,
 * each restart draws from a shuffled bag of the others, so every palette comes
 * round before any repeats, and never the one just used.
 */
export class PaletteChooser {
  private bag: string[] = [];
  private last: string | null = null;

  /** @param random 0..1, Math.random in the game, seeded in the tests */
  constructor(private random: () => number = Math.random, private ids: readonly string[] = PALETTES.map((p) => p.id)) {}

  /**
   * @param showing the palette on screen now, if the drift has moved on from the one this
   *   chooser last gave: never picked, so a restart always visibly changes palette
   */
  next(showing?: string): string {
    if (this.last === null) return (this.last = FIRST_PALETTE);
    if (!this.bag.length) this.refill();
    let id = this.bag.pop()!;
    if (id === showing) {
      // Put it back for later and take the next one (from a fresh round if this one is used up).
      if (!this.bag.length) this.refill(showing);
      const other = this.bag.pop();
      if (other !== undefined) {
        this.bag.unshift(id);
        id = other;
      }
    }
    this.last = id;
    return id;
  }

  private refill(skip?: string): void {
    this.bag = this.ids.filter((id) => id !== this.last && id !== skip);
    // Fisher-Yates
    for (let i = this.bag.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
    }
  }
}

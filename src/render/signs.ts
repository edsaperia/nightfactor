/**
 * Neon signage for the city: shop signs, road signs and big advertising
 * screens, lettered in Chinese. All of it is drawn at start-up; there are no
 * image files. If the device has no Chinese font, made-up glyphs stand in.
 */
import * as THREE from 'three';
import { makeRng, pick, range, type Rng } from '../sim/rng';

const FONT = `'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', 'Noto Sans CJK SC', 'Microsoft YaHei', 'Heiti SC', sans-serif`;

/** Shop and street signs. */
const SHOP_WORDS = [
  '霓虹', '夜市', '酒吧', '面馆', '茶楼', '药房', '银行', '旅馆', '电玩', '机车', '修理', '当铺', '网吧',
  '烧烤', '火锅', '饺子', '拉面', '大排档', '龙', '凤', '福', '质数', '因数', '速度', '未来', '电子', '黑市',
];
/** Road signs over the carriageway. */
const ROAD_WORDS = ['出口', '高速', '机场', '港口', '市中心', '隧道', '匝道', '北', '南', '东', '西'];
/** Big screens. */
const SCREEN_WORDS = ['质数', '极速', '未来', '龙', '新世界', '因数分解', '霓虹'];

const NEON = ['#ff2bd6', '#00e5ff', '#ffd23a', '#ff3b30', '#7dff5a', '#ff8a1f', '#b388ff'];

let cjk: boolean | null = null;
/** Can this device draw Chinese characters? (Compare one with a character no font has.) */
export function cjkWorks(): boolean {
  if (cjk !== null) return cjk;
  try {
    const draw = (ch: string) => {
      const c = document.createElement('canvas');
      c.width = c.height = 32;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.font = `28px ${FONT}`;
      g.textBaseline = 'top';
      g.fillText(ch, 2, 2);
      return Array.from(g.getImageData(0, 0, 32, 32).data).join(',');
    };
    cjk = draw('龙') !== draw('￿') && draw('龙') !== draw('福');
  } catch {
    cjk = false;
  }
  return cjk;
}

/** Draw one character, or a made-up glyph of a few strokes if Chinese can't be drawn. */
function drawGlyph(g: CanvasRenderingContext2D, ch: string, cx: number, cy: number, size: number, r: Rng): void {
  if (cjkWorks()) {
    g.font = `900 ${size}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(ch, cx, cy + size * 0.04);
    return;
  }
  g.lineWidth = size * 0.11;
  g.lineCap = 'square';
  g.strokeStyle = g.fillStyle;
  const at = (n: number) => (n - 1) * size * 0.34;
  for (let k = 0; k < 5; k++) {
    const x1 = Math.floor(range(r, 0, 3));
    const y1 = Math.floor(range(r, 0, 3));
    const across = range(r, 0, 1) < 0.5;
    g.beginPath();
    g.moveTo(cx + at(x1), cy + at(y1));
    g.lineTo(cx + at(across ? Math.floor(range(r, 0, 3)) : x1), cy + at(across ? y1 : Math.floor(range(r, 0, 3))));
    g.stroke();
  }
}

export interface Sign {
  material: THREE.MeshBasicMaterial;
  /** width divided by height */
  aspect: number;
}

function finish(c: HTMLCanvasElement, bright: number): Sign {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return {
    material: new THREE.MeshBasicMaterial({
      map: tex, transparent: true, side: THREE.DoubleSide, color: new THREE.Color(bright, bright, bright),
    }),
    aspect: c.width / c.height,
  };
}

/** A neon shop sign: glowing characters in a neon frame on a dark plate. */
function neonSign(text: string, vertical: boolean, color: string, r: Rng): Sign {
  const chars = [...text];
  const cell = 116;
  const pad = 26;
  const long = chars.length * cell + pad * 2;
  const c = document.createElement('canvas');
  c.width = vertical ? cell + pad * 2 : long;
  c.height = vertical ? long : cell + pad * 2;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(6,3,14,0.88)';
  g.fillRect(0, 0, c.width, c.height);
  // Neon frame.
  g.strokeStyle = color;
  g.shadowColor = color;
  g.shadowBlur = 18;
  g.lineWidth = 6;
  g.strokeRect(10, 10, c.width - 20, c.height - 20);
  // Characters: a wide glow, then a hot core.
  chars.forEach((ch, i) => {
    const cx = vertical ? c.width / 2 : pad + cell * (i + 0.5);
    const cy = vertical ? pad + cell * (i + 0.5) : c.height / 2;
    const seedState = r.s;
    g.shadowBlur = 26;
    g.fillStyle = color;
    drawGlyph(g, ch, cx, cy, 96, r);
    r.s = seedState; // same strokes again for the core
    g.shadowBlur = 6;
    g.fillStyle = '#fff6ee';
    g.globalAlpha = 0.6;
    drawGlyph(g, ch, cx, cy, 96, r);
    g.globalAlpha = 1;
  });
  return finish(c, 1.12);
}

/** A road sign: white on blue, with an arrow. */
function roadSign(text: string, r: Rng): Sign {
  const chars = [...text];
  const c = document.createElement('canvas');
  c.width = 96 + chars.length * 100;
  c.height = 150;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0a3a78';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = '#e8f2ff';
  g.lineWidth = 6;
  g.strokeRect(8, 8, c.width - 16, c.height - 16);
  g.fillStyle = '#f2f8ff';
  // Arrow pointing up (straight on).
  g.beginPath();
  g.moveTo(48, 34);
  g.lineTo(74, 76);
  g.lineTo(58, 76);
  g.lineTo(58, 118);
  g.lineTo(38, 118);
  g.lineTo(38, 76);
  g.lineTo(22, 76);
  g.closePath();
  g.fill();
  chars.forEach((ch, i) => drawGlyph(g, ch, 96 + 100 * (i + 0.5) - 6, 75, 84, r));
  return finish(c, 1.15);
}

/** Text for an advertising screen: white on clear, to be lit by the screen's shader. */
function screenText(text: string, r: Rng): THREE.Texture {
  const chars = [...text];
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  const size = Math.min(210, 440 / chars.length);
  chars.forEach((ch, i) => drawGlyph(g, ch, 128, 256 + (i - (chars.length - 1) / 2) * size * 1.05, size, r));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * An advertising screen: slow washes of colour and rising bars behind large
 * characters, with scan lines and the odd flicker. `uTime` is shared.
 */
function screenMaterial(text: THREE.Texture, time: { value: number }, seed: number, a: THREE.Color, b: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: time, uSeed: { value: seed }, tText: { value: text }, uA: { value: a }, uB: { value: b },
      uFog: { value: new THREE.Color(0x1a0a2a) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vDepth = -mvPosition.z;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeed;
      uniform sampler2D tText;
      uniform vec3 uA;
      uniform vec3 uB;
      uniform vec3 uFog;
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        float t = uTime * 0.6 + uSeed;
        // Background: two colours washing through each other, with bars climbing the screen.
        float wash = 0.5 + 0.5 * sin(vUv.y * 5.0 + t * 1.3 + sin(vUv.x * 4.0 + t));
        float bars = step(0.72, fract(vUv.y * 7.0 - t * 0.7)) * 0.5;
        vec3 col = mix(uA, uB, wash) * (0.32 + bars);
        // The characters, pulsing gently.
        float ink = texture2D(tText, vUv).a;
        col = mix(col, vec3(1.0, 0.97, 0.92) * (1.3 + 0.3 * sin(t * 3.0)), ink);
        // Scan lines, and a flicker now and then.
        col *= 0.8 + 0.2 * step(0.5, fract(vUv.y * 110.0));
        col *= 0.9 + 0.1 * step(0.08, fract(sin(floor(t * 9.0) * 12.9898) * 43758.5453));
        col = mix(col * 1.5, uFog, smoothstep(70.0, 340.0, vDepth));
        gl_FragColor = vec4(col * 0.45, 1.0);
      }
    `,
    side: THREE.DoubleSide,
  });
}

export interface SignSet {
  /** tall shop signs, lettered top to bottom */
  tall: Sign[];
  /** wide shop signs */
  wide: Sign[];
  /** road signs for gantries */
  road: Sign[];
  /** advertising screens (their materials animate with `time`) */
  screens: THREE.ShaderMaterial[];
  time: { value: number };
}

export function makeSigns(seed = 2077): SignSet {
  const r = makeRng(seed);
  const time = { value: 0 };
  const words = [...SHOP_WORDS];
  const take = () => words.splice(Math.floor(range(r, 0, words.length)), 1)[0] ?? '霓虹';
  const colours = NEON.map((c) => new THREE.Color(c));
  return {
    tall: Array.from({ length: 14 }, () => neonSign(take(), true, pick(r, NEON), r)),
    wide: Array.from({ length: 6 }, () => neonSign(take(), false, pick(r, NEON), r)),
    road: ROAD_WORDS.map((w) => roadSign(w, r)),
    screens: SCREEN_WORDS.map((w, i) =>
      screenMaterial(screenText(w, r), time, i * 7.3, colours[i % colours.length], colours[(i + 3) % colours.length]),
    ),
    time,
  };
}

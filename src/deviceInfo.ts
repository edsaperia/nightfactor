/**
 * The browser, operating system and kind of device, short, for the pause screen's copied debug text
 * (Ed, 2026-12-08, question 504: "Chrome 131 · Windows · desktop", "Safari 18 · iOS 18 · iPhone"), next to
 * the graphics chip. Nothing is sent anywhere: it only appears in the text the player copies.
 *
 * From navigator.userAgentData where the browser has it (Chrome, Edge, Opera: only its low-entropy, synchronous
 * part), else a short parse of the user-agent string. Pure, so it is tested on a few real strings.
 */

/** The low-entropy part of navigator.userAgentData (Chromium browsers). */
export interface UAData {
  brands?: readonly { brand: string; version: string }[];
  mobile?: boolean;
  platform?: string;
}

export interface DeviceHints {
  /** navigator.maxTouchPoints */
  touchPoints?: number;
  /** the main pointer is coarse (a finger), from matchMedia('(pointer: coarse)') */
  coarse?: boolean;
}

const major = (v: string | undefined) => (v ? v.split(/[._]/)[0] : '');

function browserFrom(ua: string, data?: UAData): string {
  const brands = data?.brands?.filter((b) => !/not.?a.?brand/i.test(b.brand) && b.brand !== 'Chromium') ?? [];
  if (brands.length) {
    const named = brands.find((b) => b.brand !== 'Google Chrome') ?? brands[0];
    const name = named.brand.replace(/^Google /, '').replace(/^Microsoft /, '');
    return `${name} ${major(named.version)}`.trim();
  }
  const tests: [RegExp, string][] = [
    [/EdgiOS\/([\d.]+)/, 'Edge'], [/EdgA?\/([\d.]+)/, 'Edge'], [/OPR\/([\d.]+)/, 'Opera'],
    [/SamsungBrowser\/([\d.]+)/, 'Samsung Internet'], [/FxiOS\/([\d.]+)/, 'Firefox'], [/Firefox\/([\d.]+)/, 'Firefox'],
    [/CriOS\/([\d.]+)/, 'Chrome'], [/Chrome\/([\d.]+)/, 'Chrome'], [/Version\/([\d.]+).*Safari/, 'Safari'],
  ];
  for (const [re, name] of tests) {
    const hit = re.exec(ua);
    if (hit) return `${name} ${major(hit[1])}`;
  }
  return /Safari/.test(ua) ? 'Safari' : 'browser ?';
}

function systemFrom(ua: string, data: UAData | undefined, ipadAsMac: boolean): string {
  const ios = /(?:iPhone|iPad|iPod).*? OS (\d+)/.exec(ua);
  if (ios) return `iOS ${ios[1]}`;
  if (ipadAsMac) return 'iPadOS';
  const android = /Android (\d+)/.exec(ua);
  if (android) return `Android ${android[1]}`;
  if (/Android/.test(ua)) return 'Android';
  const p = data?.platform;
  if (p) return p === 'Chrome OS' ? 'ChromeOS' : p;
  if (/Windows/.test(ua)) return 'Windows';
  if (/CrOS/.test(ua)) return 'ChromeOS';
  if (/Mac OS X|Macintosh/.test(ua)) return 'macOS';
  if (/Linux/.test(ua)) return 'Linux';
  return 'system ?';
}

function kindFrom(ua: string, data: UAData | undefined, ipadAsMac: boolean): string {
  if (/iPhone|iPod/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || ipadAsMac) return 'iPad';
  if (/Android/.test(ua)) return data?.mobile || /Mobile/.test(ua) ? 'phone' : 'tablet';
  if (data?.mobile) return 'phone';
  return 'desktop';
}

/** "Chrome 131 · Windows · desktop · mouse", or "Safari 18 · iOS 18 · iPhone · touch". */
export function describeDevice(ua: string, uaData?: UAData, hints: DeviceHints = {}): string {
  // No iOS browser has userAgentData; one claiming to (an emulator) is not to be believed over the string.
  const data = /iPhone|iPad|iPod/.test(ua) ? undefined : uaData;
  // iPadOS asks for desktop sites, so an iPad says "Macintosh"; only its touch screen gives it away.
  const ipadAsMac = /Macintosh/.test(ua) && (hints.touchPoints ?? 0) > 1;
  const parts = [browserFrom(ua, data), systemFrom(ua, data, ipadAsMac), kindFrom(ua, data, ipadAsMac)];
  if (hints.coarse !== undefined) parts.push(hints.coarse ? 'touch' : 'mouse');
  return parts.join(' · ');
}

/** This browser's description (once). */
let described: string | null = null;
export function deviceNow(): string {
  if (described !== null) return described;
  try {
    const nav = navigator as Navigator & { userAgentData?: UAData };
    let coarse: boolean | undefined;
    try {
      coarse = matchMedia('(pointer: coarse)').matches;
    } catch {
      coarse = undefined;
    }
    described = describeDevice(nav.userAgent, nav.userAgentData, { touchPoints: nav.maxTouchPoints, coarse });
  } catch {
    described = 'device ?';
  }
  return described;
}

/**
 * Apple's WebKit: every browser on an iPhone or iPad (all of them are WebKit underneath; an iPad asks for the desktop
 * site as a Mac with touch), and Safari on a Mac. These are where the full warm-up's drawing crashed the game
 * (2026-12-07) and where the music drawn ahead is not used (Ed, 2026-12-10).
 */
/** Firefox's engine, Gecko, by its user agent ("Gecko/20100101"; Chrome, Safari and Firefox on iPhones say "like Gecko"). */
export function gecko(ua: string): boolean {
  return /\bGecko\/\d/.test(ua) && !/like Gecko/.test(ua);
}

export function appleWebKit(ua: string, maxTouchPoints = 0): boolean {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  const safari = /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|Firefox|Android/.test(ua);
  return ios || safari;
}

/**
 * Whether the music is drawn ahead (src/audio/ahead.ts) or played live. `?ahead=0` plays it live anywhere and
 * `?ahead=1` draws it ahead anywhere; otherwise it is drawn ahead everywhere but Apple's WebKit (Ed, 2026-12-10: "Live
 * on iPhone"). Every one of his iPhone's deaths that day came after 155 to 190 bars drawn ahead, whatever the number
 * or the graphics memory: each bar its own OfflineAudioContext and about 2.5 MB of audio, which the game cannot free.
 */
export function musicDrawnAhead(param: string | null, ua: string, maxTouchPoints = 0): boolean {
  if (param === '0') return false;
  if (param === '1') return true;
  return !appleWebKit(ua, maxTouchPoints);
}

import { describe, expect, it } from 'vitest';
import { describeDevice } from '../src/deviceInfo';

// Real user-agent strings, one per common setup (Ed, 2026-12-08, question 504).
const UA = {
  chromeWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  edgeWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70',
  firefoxWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
  safariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  safariIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  chromeIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  chromeAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.81 Mobile Safari/537.36',
  samsungTablet: 'Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Safari/537.36',
  chromebook: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

describe('the debug line names the browser, system and device', () => {
  it('reads the user-agent string', () => {
    expect(describeDevice(UA.chromeWin)).toBe('Chrome 131 · Windows · desktop');
    expect(describeDevice(UA.edgeWin)).toBe('Edge 131 · Windows · desktop');
    expect(describeDevice(UA.firefoxWin)).toBe('Firefox 133 · Windows · desktop');
    expect(describeDevice(UA.safariMac)).toBe('Safari 18 · macOS · desktop');
    expect(describeDevice(UA.safariIphone)).toBe('Safari 18 · iOS 18 · iPhone');
    expect(describeDevice(UA.chromeIphone)).toBe('Chrome 131 · iOS 17 · iPhone');
    expect(describeDevice(UA.chromeAndroid)).toBe('Chrome 131 · Android 14 · phone');
    expect(describeDevice(UA.samsungTablet)).toBe('Samsung Internet 26 · Android 13 · tablet');
    expect(describeDevice(UA.chromebook)).toBe('Chrome 131 · ChromeOS · desktop');
  });

  it('tells an iPad asking for the desktop site by its touch screen', () => {
    expect(describeDevice(UA.safariMac, undefined, { touchPoints: 5, coarse: true })).toBe('Safari 18 · iPadOS · iPad · touch');
    expect(describeDevice(UA.safariMac, undefined, { touchPoints: 0, coarse: false })).toBe('Safari 18 · macOS · desktop · mouse');
  });

  it('prefers userAgentData where the browser has it', () => {
    const data = {
      brands: [{ brand: 'Not_A Brand', version: '8' }, { brand: 'Chromium', version: '131' }, { brand: 'Google Chrome', version: '131' }],
      mobile: false,
      platform: 'Windows',
    };
    expect(describeDevice(UA.chromeWin, data, { coarse: false })).toBe('Chrome 131 · Windows · desktop · mouse');
    const edge = { ...data, brands: [...data.brands.slice(0, 2), { brand: 'Microsoft Edge', version: '131' }] };
    expect(describeDevice(UA.edgeWin, edge)).toBe('Edge 131 · Windows · desktop');
    expect(describeDevice(UA.chromeAndroid, { ...data, mobile: true, platform: 'Android' }, { coarse: true })).toBe('Chrome 131 · Android 14 · phone · touch');
  });
});

describe('an iPhone string wins over userAgentData', () => {
  it('ignores Chromium brands next to an iOS string (an emulator)', () => {
    const data = { brands: [{ brand: 'HeadlessChrome', version: '158' }], mobile: true, platform: 'Linux' };
    expect(describeDevice(UA.safariIphone, data, { coarse: true })).toBe('Safari 18 · iOS 18 · iPhone · touch');
  });
});

describe('the music drawn ahead or live (Ed, 2026-12-10: live on iPhone)', async () => {
  const { musicDrawnAhead } = await import('../src/deviceInfo');
  it('is live on every iPhone browser, an iPad asking for the desktop site, and Safari on a Mac', () => {
    expect(musicDrawnAhead(null, UA.safariIphone, 5)).toBe(false);
    expect(musicDrawnAhead(null, UA.chromeIphone, 5)).toBe(false);
    expect(musicDrawnAhead(null, UA.safariMac, 5)).toBe(false);
    expect(musicDrawnAhead(null, UA.safariMac, 0)).toBe(false);
  });
  it('is drawn ahead elsewhere', () => {
    for (const ua of [UA.chromeWin, UA.edgeWin, UA.firefoxWin, UA.chromeAndroid, UA.samsungTablet, UA.chromebook]) expect(musicDrawnAhead(null, ua)).toBe(true);
  });
  it('follows ?ahead= over the device', () => {
    expect(musicDrawnAhead('1', UA.safariIphone, 5)).toBe(true);
    expect(musicDrawnAhead('0', UA.chromeWin)).toBe(false);
  });
});

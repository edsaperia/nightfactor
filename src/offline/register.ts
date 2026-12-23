/**
 * The page's side of playing offline (Ed, question 716, 2026-12-21): registers the service worker (sw.js, made by the
 * build: vite-offline.ts and src/offline/sw.template.js) once the loading screen has handed over, so it never holds up
 * the first load, and shows the title card's notes:
 *
 * - "Ready to play offline": once, when the first copy has finished caching (the worker had not been installed before);
 * - "New version: tap to update": when a newer copy has finished caching behind the running one. Tapping it lets the
 *   new worker take over and reloads the page. It sits in the title card, so it is never seen, nor tapped, mid-run.
 *   Left alone, the new version takes over the next time the game is launched with no copy of it open.
 *
 * `?nosw` unregisters the worker and deletes its caches (this page then loads from the network, as before it). Under
 * automation (navigator.webdriver: the frame scripts, the benchmarks, the soak) no worker is registered unless the
 * address has `?sw`, so measurements stay as they were. Only in the site's build (`vite build`): not in `vite` dev, nor the
 * single-file builds, which have no sw.js.
 * Docs: docs/DEVELOPING.md (Playing offline).
 */

import { levels } from '../levelsOn';

/** What the worker is doing, for the pause screen's debug text. */
let status = 'not started';
export const offlineStatus = (): string => status;

const PREFIX = 'nf-';

/** Unregister every worker of this site and delete its caches (?nosw). */
async function remove(): Promise<void> {
  const regs = await navigator.serviceWorker.getRegistrations();
  await Promise.all(regs.map((r) => r.unregister()));
  const keys = await caches.keys();
  await Promise.all(keys.filter((k) => k.startsWith(PREFIX)).map((k) => caches.delete(k)));
}

function note(text: string, onTap?: () => void): void {
  const el = document.getElementById('update') as HTMLButtonElement | null;
  if (!el) return;
  el.textContent = text;
  el.hidden = false;
  el.disabled = !onTap;
  el.classList.toggle('tap', !!onTap);
  el.onclick = onTap
    ? () => {
        el.disabled = true;
        el.textContent = 'Updating…';
        onTap();
      }
    : null;
  if (!onTap) window.setTimeout(() => el.textContent === text && (el.hidden = true), 6000);
}

/** A newer version has finished caching and waits: offer it on the title card. */
function offer(waiting: ServiceWorker): void {
  status = 'new version waiting';
  note('New version: tap to update', () => {
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded) return;
      reloaded = true;
      location.reload();
    });
    waiting.postMessage('nf-skip-waiting');
  });
}

/**
 * Start it: `whenSettled` resolves once the page has finished its own loading (the loading screen handed over), so the
 * worker's downloads never compete with the first load.
 */
export function startOffline(params: URLSearchParams, whenSettled: Promise<void>): void {
  if (!('serviceWorker' in navigator) || typeof caches === 'undefined') {
    status = 'not supported by this browser';
    return;
  }
  if (params.has('nosw')) {
    status = 'off (?nosw): worker removed';
    void remove().catch(() => {});
    return;
  }
  if (import.meta.env.MODE !== 'production') {
    status = `off (${import.meta.env.MODE} build: no worker)`;
    return;
  }
  if (navigator.webdriver && !params.has('sw')) {
    status = 'off (automation; ?sw to turn on)';
    return;
  }
  const controlled = !!navigator.serviceWorker.controller;
  status = controlled ? 'playing from the offline copy' : 'playing from the network';
  void whenSettled.then(async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
      // (the levels' files are kept offline only for those who ride them: sw.template.js LATER)
      if (levels.on) for (const w of [reg.active, reg.waiting, reg.installing]) w?.postMessage('nf-levels');
      const first = !reg.active && !controlled;
      const watched = new Set<ServiceWorker>();
      const watch = (w: ServiceWorker | null) => {
        if (!w || watched.has(w)) return;
        watched.add(w);
        status = first ? 'caching for offline' : 'caching a new version';
        const seen = () => {
          if (w.state === 'installed') {
            if (navigator.serviceWorker.controller) offer(w);
            else status = 'offline copy cached';
          } else if (w.state === 'activated' && first) {
            status = 'offline copy ready (from the next launch)';
            note('Ready to play offline');
          } else if (w.state === 'redundant' && reg.waiting !== w && reg.active !== w) {
            status = 'caching failed (will try again on a later visit)';
          }
        };
        w.addEventListener('statechange', seen);
        seen();
      };
      // (the first install's updatefound can come before register() resolves: the worker installing is taken up here)
      watch(reg.installing);
      if (reg.waiting && controlled) offer(reg.waiting);
      reg.addEventListener('updatefound', () => watch(reg.installing));
    } catch (e) {
      // (offline, the check for a new version fails: the copy playing is still whole)
      const why = e instanceof Error ? e.message : String(e);
      status = controlled ? 'playing from the offline copy (no check for a new version: offline?)' : `could not register: ${why}`;
    }
  });
}

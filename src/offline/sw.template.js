/* Night Factor's service worker: the game played with no network (Ed, question 716, 2026-12-21).
 *
 * The build fills in PRECACHE and VERSION (vite-offline.ts): every file the game needs to play a whole run, each with a
 * revision (the start of its SHA-256). How it works, and how to bypass it, is docs/DEVELOPING.md (Playing offline).
 *
 * - Install (in the background, never holding up the page): every file is put into a cache of this version's own,
 *   nf-<VERSION>. A file whose revision an older cache already holds is copied from there; the rest are downloaded,
 *   past the browser's HTTP cache where the name is not hashed, and each is checked against its revision. One wrong or
 *   missing file and the install fails (the old version carries on; the browser tries again on a later visit), so a
 *   copy is never half one deploy and half another.
 * - It never takes over a page that is open: a new version waits until the game is next launched, or until the title
 *   card's note is tapped (src/offline/register.ts asks it to by the 'nf-skip-waiting' message, then the page reloads).
 * - Activate: caches of other versions are deleted, but for the one before this (a page still open on it may fetch
 *   a lazy chunk of its own).
 * - Fetch: the game's page (the site's root, or index.html, with any address switches: ?replay= and the rest), the
 *   hyperspace page, and every other precached file (asked for by its exact address) come
 *   from this version's cache. Anything else (the test pages, anything with a different address) goes to the network
 *   untouched and is never stored.
 */
const PRECACHE = self.__NF_PRECACHE__;
/** the files of hyperspace's levels, while they are behind `?levels=1` (vite-offline.ts levelsOnly): kept only once a page has asked for them
 * ('nf-levels', src/offline/register.ts), and from then on by every version after, so that they too are played with no network */
const LATER = self.__NF_LATER__;
const VERSION = self.__NF_VERSION__;
const PREFIX = 'nf-';
const CACHE = PREFIX + VERSION;
/** a cache's list of what it holds, by revision, kept in the cache itself */
const REVS = '__nf-revs__';
/** ... and of LATER, there only where they are kept */
const LATER_REVS = '__nf-later__';

const scope = new URL(self.registration.scope);
const url = (name) => new URL(name, scope).href;
/** names Vite hashed (their content cannot change under the same name): the HTTP cache may serve them */
const hashed = (name) => /^assets\//.test(name);
const revOf = new Map(PRECACHE.map(([name, rev]) => [url(name), rev]));
const laterOf = new Map(LATER.map(([name, rev]) => [url(name), rev]));

async function sha(buffer) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
  return Array.from(d.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** An older cache's copy of `href` at revision `rev`, if one has it. */
async function older(href, rev, olds) {
  for (const old of olds) {
    if (old.revs[href] !== rev) continue;
    const r = await old.cache.match(href);
    if (r) return r;
  }
  return null;
}

/** What older caches hold, by revision; `later`: the levels' files among it. */
async function oldCaches() {
  const names = (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE);
  const olds = [];
  for (const n of names) {
    const cache = await caches.open(n);
    const r = await cache.match(REVS);
    const l = await cache.match(LATER_REVS);
    if (r) olds.push({ cache, revs: { ...(await r.json()), ...(l ? await l.json() : {}) }, later: !!l });
  }
  return olds;
}

async function install() {
  const olds = await oldCaches();
  const cache = await caches.open(CACHE);
  await keep(cache, PRECACHE, olds);
  await noteRevs(cache, REVS, revOf);
  if (olds.some((o) => o.later)) await keepLater(cache, olds);
}

/** Keep the levels' files too. */
async function keepLater(cache, olds) {
  await keep(cache, LATER, olds);
  await noteRevs(cache, LATER_REVS, laterOf);
}

async function noteRevs(cache, name, of) {
  const revs = {};
  for (const [href, rev] of of) revs[href] = rev;
  await cache.put(name, new Response(JSON.stringify(revs), { headers: { 'content-type': 'application/json', date: new Date().toUTCString() } }));
}

/** Put every file of a list into the cache: an older cache's copy, or downloaded and checked. */
async function keep(cache, list, olds) {
  const queue = list.slice();
  const work = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const [name, rev] = item;
      const href = url(name);
      const kept = await older(href, rev, olds);
      if (kept) {
        await cache.put(href, kept);
        continue;
      }
      let res = null;
      for (let attempt = 0; attempt < 3 && !res; attempt++) {
        try {
          const r = await fetch(href, { cache: hashed(name) && attempt === 0 ? 'default' : 'no-cache', credentials: 'same-origin' });
          if (!r.ok) throw new Error(`${name}: ${r.status}`);
          const body = await r.arrayBuffer();
          if ((await sha(body)) !== rev) throw new Error(`${name}: not revision ${rev}`);
          const headers = new Headers();
          for (const h of ['content-type', 'last-modified', 'etag']) if (r.headers.has(h)) headers.set(h, r.headers.get(h));
          res = new Response(body, { status: 200, headers });
        } catch (e) {
          if (attempt === 2) throw e;
        }
      }
      await cache.put(href, res);
    }
  };
  // a few at a time: in the background, leaving the network to the page
  await Promise.all([work(), work(), work(), work()]);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    install().catch(async (e) => {
      // (a failed install leaves nothing behind)
      await caches.delete(CACHE);
      throw e;
    }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE);
      // Keep the newest other cache (the version just replaced) for a page still open on it; delete the rest.
      const dated = [];
      for (const k of keys) {
        const r = await (await caches.open(k)).match(REVS);
        dated.push([k, r ? Date.parse(r.headers.get('date') || '') || 0 : 0]);
      }
      dated.sort((a, b) => b[1] - a[1]);
      await Promise.all(dated.slice(1).map(([k]) => caches.delete(k)));
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'nf-skip-waiting') self.skipWaiting();
  else if (event.data === 'nf-levels') {
    // (if they cannot be had now, the next page with the levels asks again)
    event.waitUntil((async () => {
      const cache = await caches.open(CACHE);
      if (!(await cache.match(LATER_REVS))) await keepLater(cache, await oldCaches());
    })().catch(() => {}));
  } else if (event.data === 'nf-version' && event.source) event.source.postMessage({ nfVersion: VERSION });
});

/** A page in the precache (the game's, or the hyperspace page), by its address without the switches: a folder is its index.html. */
function pageOf(u) {
  const bare = u.origin + u.pathname;
  const page = bare.endsWith('/') ? bare + 'index.html' : bare;
  return revOf.has(page) && page.endsWith('.html') ? page : null;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin !== scope.origin) return;
  let key = null;
  if (req.mode === 'navigate' || req.destination === 'document') {
    key = pageOf(u);
  } else if (!u.search && (revOf.has(u.origin + u.pathname) || laterOf.has(u.origin + u.pathname))) {
    key = u.origin + u.pathname;
  }
  if (!key) return; // not ours: the network, untouched
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = (await cache.match(key)) || (await caches.match(key));
      if (hit) return hit;
      return fetch(req);
    })(),
  );
});

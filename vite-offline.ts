/**
 * Playing offline (Ed, question 716, 2026-12-21): the site's build writes sw.js, the service worker
 * (src/offline/sw.template.js with the precache list filled in), and manifest.webmanifest, the web app manifest.
 *
 * The precache list is made here from what the build actually wrote, so it cannot fall out of date: index.html, every
 * file reachable from it (its scripts, the chunks they import, eagerly or lazily, and the assets those name: the fonts,
 * the whisper's script), every file in public/whisper/ and public/ending/ (fetched during play), the hyperspace page, the
 * manifest and the icons. Each entry carries a revision: the first 16 hex digits of the file's SHA-256, which the worker
 * checks against what it downloads before it keeps anything. Docs: docs/DEVELOPING.md (Playing offline).
 *
 * The test pages (the garage, the showroom, the labs, compare, the workshop, cruise) are not in it: they stay online-only.
 */
// @ts-ignore: no Node types in this project; the config runs in Node all the same
import { createHash } from 'node:crypto';
// @ts-ignore: as above
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
// @ts-ignore: as above
import { join, relative, basename } from 'node:path';

/** what is played, under public/: every file in these folders goes in, as served */
const PUBLIC_DIRS = ['whisper', 'ending', 'icons'];
/** single files under public/ that go in too */
const PUBLIC_FILES = ['hyperspace/index.html'];

/** the manifest's colours: the page's background (index.html, html and body) */
const BACKGROUND = '#07040d';

export const MANIFEST = {
  name: 'Night Factor',
  short_name: 'Night Factor',
  description: 'The Riemann Hypothesis for Humans. Ride a whole number through a neon city.',
  id: './',
  start_url: './',
  scope: './',
  display: 'standalone',
  orientation: 'portrait',
  background_color: BACKGROUND,
  theme_color: BACKGROUND,
  icons: [
    { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};

type Bytes = { length: number };
interface OutFile {
  type: 'chunk' | 'asset';
  fileName: string;
  code?: string;
  source?: string | Bytes;
  imports?: string[];
  dynamicImports?: string[];
  viteMetadata?: { importedCss?: Set<string>; importedAssets?: Set<string> };
}

const rev = (data: string | Bytes) => createHash('sha256').update(data as string).digest('hex').slice(0, 16);
const text = (f: OutFile) => (f.type === 'chunk' ? f.code ?? '' : typeof f.source === 'string' ? f.source : new TextDecoder().decode(f.source as unknown as Uint8Array));

/** The files reachable from index.html: by the chunk graph, and by name (any bundle file whose name a reached file mentions). */
export function reachable(bundle: Record<string, OutFile>, start = 'index.html'): string[] {
  const seen = new Set<string>();
  const names = Object.keys(bundle).filter((n) => n !== start);
  const queue = [start];
  const add = (n: string | undefined) => {
    if (n && bundle[n] && !seen.has(n)) {
      seen.add(n);
      queue.push(n);
    }
  };
  seen.add(start);
  while (queue.length) {
    const f = bundle[queue.shift()!];
    if (!f) continue;
    for (const n of f.imports ?? []) add(n);
    for (const n of f.dynamicImports ?? []) add(n);
    for (const n of f.viteMetadata?.importedCss ?? []) add(n);
    for (const n of f.viteMetadata?.importedAssets ?? []) add(n);
    if (/\.(html|js|css|json)$/.test(f.fileName)) {
      const body = text(f);
      for (const n of names) if (!seen.has(n) && body.includes(basename(n))) add(n);
    }
  }
  return [...seen].sort();
}

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n: string) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

export function offline() {
  let publicDir = 'public';
  let template = '';
  return {
    name: 'nf-offline',
    apply: 'build' as const,
    configResolved(config: { publicDir: string; root: string }) {
      publicDir = config.publicDir;
      template = readFileSync(join(config.root, 'src/offline/sw.template.js'), 'utf8');
    },
    // (after Vite's own: index.html is in the bundle by then, as written, its font preloads and all)
    generateBundle: { order: 'post' as const, handler(_opts: unknown, bundle: Record<string, OutFile>) {
      const manifest = JSON.stringify(MANIFEST, null, 2);
      // (this.emitFile: the manifest and the worker are part of the bundle Vite writes)
      const self = this as unknown as { emitFile(f: { type: 'asset'; fileName: string; source: string }): void };
      const entries: [string, string][] = [];
      for (const n of reachable(bundle)) entries.push([n, rev(n === 'index.html' ? text(bundle[n]) : bundle[n].type === 'chunk' ? bundle[n].code! : bundle[n].source!)]);
      for (const d of PUBLIC_DIRS)
        for (const p of walk(join(publicDir, d))) {
          const name = relative(publicDir, p).split('\\').join('/');
          if (!basename(name).startsWith('.')) entries.push([name, rev(readFileSync(p))]);
        }
      for (const name of PUBLIC_FILES) if (existsSync(join(publicDir, name))) entries.push([name, rev(readFileSync(join(publicDir, name)))]);
      entries.push(['manifest.webmanifest', rev(manifest)]);
      entries.sort((a, b) => (a[0] < b[0] ? -1 : 1));
      const version = rev(JSON.stringify(entries));
      self.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: manifest });
      const sw = template.replace('self.__NF_PRECACHE__', JSON.stringify(entries)).replace('self.__NF_VERSION__', JSON.stringify(version));
      self.emitFile({ type: 'asset', fileName: 'sw.js', source: sw });
    } },
  };
}

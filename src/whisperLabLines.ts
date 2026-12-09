/**
 * The first lines' sound built into the lab's single file (`npm run build:whisperlab`): opened from a download, a page
 * can't fetch the lines from the site (Ed, 2026-12-08: "couldn't load l002"). Only imported in that build.
 */
const files = import.meta.glob('../public/whisper/l0{0[1-9],1[0-9],19b,20}.m4a', { query: '?inline', import: 'default', eager: true }) as Record<string, string>;

/** Each line's file as bytes, by id. */
export const embedded = new Map<string, ArrayBuffer>();
for (const [path, url] of Object.entries(files)) {
  const id = path.replace(/^.*\/(l\d+[a-z]?)\.m4a$/, '$1');
  const bin = atob(url.slice(url.indexOf(',') + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  embedded.set(id, bytes.buffer);
}

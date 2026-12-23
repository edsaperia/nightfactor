/**
 * Free large arrays at once, not when the browser next clears up. An array's numbers lie outside the JavaScript heap, and a browser is in
 * no hurry to collect them: riding hyperspace, the arrays of tiles already copied to the card stood at 40 MB and more before it did (2026-12-23).
 * Moving a buffer out to a length of nothing gives its memory back there and then, and leaves the arrays on it empty.
 *
 * Only for arrays nothing will read again, each the only one on its buffer or done with together. Where the browser cannot (Safari
 * before 17.4, Firefox before 122) they wait for the collector as before.
 */
export function letGo(...arrays: (ArrayBufferView | undefined)[]): void {
  for (const a of arrays) {
    const b = a?.buffer as (ArrayBuffer & { transfer?: (length: number) => ArrayBuffer }) | undefined;
    if (b?.byteLength && typeof b.transfer === 'function') b.transfer(0);
  }
}

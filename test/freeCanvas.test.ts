/** A painted texture's canvas is let go once the card has it (src/render/freeCanvas.ts; Ed, 2026-12-14, the memory creep). */
import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import { freeCanvasOnceUploaded, freedCanvases, repaintFreed } from '../src/render/freeCanvas';

/** A stand-in for a canvas texture: three.js calls onUpdate after each upload of the current version. */
function fake(w = 1024, h = 512) {
  const canvas = { width: w, height: h, getContext: () => null };
  const tex = { image: canvas, version: 1, onUpdate: null as null | ((t: unknown) => void) };
  const upload = () => tex.onUpdate?.(tex);
  return { canvas, tex: tex as unknown as THREE.Texture, raw: tex, upload };
}

describe('freeing a canvas texture\'s canvas', () => {
  it('empties the canvas at its first upload, and counts what it freed', () => {
    const { canvas, tex, upload } = fake();
    const before = { ...freedCanvases };
    freeCanvasOnceUploaded(tex);
    expect(canvas.width).toBe(1024);
    upload();
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
    expect(freedCanvases.count).toBe(before.count + 1);
    expect(freedCanvases.bytes).toBe(before.bytes + 1024 * 512 * 4);
    upload();
    expect(freedCanvases.count).toBe(before.count + 1);
  });

  it('is painted again when lost graphics come back, if it says how, and let go again', () => {
    const one = fake(), other = fake(), again = fake();
    freeCanvasOnceUploaded(one.tex, false, () => again.tex);
    freeCanvasOnceUploaded(other.tex);
    one.upload();
    other.upload();
    expect(one.canvas.width).toBe(0);
    repaintFreed();
    expect(one.raw.image).toBe(again.canvas);
    expect((one.raw as unknown as { needsUpdate: boolean }).needsUpdate).toBe(true);
    expect(other.canvas.width).toBe(0);
    one.upload();
    expect(again.canvas.width).toBe(0);
  });

  it('with a repaint to come, keeps the canvas until that repaint is on the card', () => {
    const { canvas, raw, tex, upload } = fake();
    const painted = freeCanvasOnceUploaded(tex, true);
    upload();
    expect(canvas.width).toBe(1024);
    // the font arrives: painted again, needsUpdate (a new version), and only then settled
    raw.version = 2;
    painted();
    expect(canvas.width).toBe(1024);
    upload();
    expect(canvas.width).toBe(0);
  });

  it('settled before any upload (the font was already in), it frees at the first upload', () => {
    const { canvas, tex, upload } = fake();
    freeCanvasOnceUploaded(tex, true)();
    expect(canvas.width).toBe(1024);
    upload();
    expect(canvas.width).toBe(0);
  });

  it('keeps an upload hook that was already there', () => {
    const { raw, tex, upload } = fake();
    let called = 0;
    raw.onUpdate = () => called++;
    freeCanvasOnceUploaded(tex);
    upload();
    expect(called).toBe(1);
  });
});

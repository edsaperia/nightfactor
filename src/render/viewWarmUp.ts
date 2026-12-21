/**
 * The View's shader warm-up behind the loading screen: compiling every program the game can draw with (compileAhead,
 * warmUp), drawing each pipeline once so the first frames do not stall (drawOnce, drawAhead), and the memory report.
 * The View keeps the state (warmState, drawnAhead, quadShape); these functions take it as `v`.
 */
import { shareReport } from './geometryShare';
import * as THREE from 'three';
import { lensSwitches } from './lens';
import { generateBike } from './bike';
import { hugeColours } from './hugeColours';
import { PALETTES } from './palettes';
import { aside, livePrime, primeTier } from './colors';
import { Trail } from './trail';
import { perfEnd, perfStart } from '../perf';
import { shareUnder } from './programShare';
import { begin as loadBegin, count as loadCount, doing as loadDoing, end as loadEnd } from '../loadProfile';
import { WARM_SEEN, WARM_REFLECTED, WARM_HURRY_MS, WARM_DRAW_BATCH, AHEAD_DRAW_BATCH, pipelineKey, WARM_BIKES, placeholder, keepPlaceholders } from './warmKeys';
import type { View } from './view';
import { RIDER_MERGE, mergeSamples, riderMergeTidy, withPartsHidden, forgetMergesUnder } from './riderMerge';

/** Full-screen passes' materials compiled aside, for the buffer bound now (a pass is drawn as a scene of its own, unlit). */
export function compileQuads(v: View, materials: THREE.Material[]): Promise<unknown> {
  if (!v.quadShape) {
    v.quadShape = new THREE.BufferGeometry();
    v.quadShape.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
    v.quadShape.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
  }
  return Promise.all(materials.map((m) => v.renderer.compileAsync(new THREE.Mesh(v.quadShape!, m), v.camera)));
}

/**
 * The scene's own programs compiled aside, for the buffer bound now. A shape's attributes are part of which shader it
 * needs. Anything in the scene still waiting for its shape, or holding a placeholder without normals, would be compiled
 * for that placeholder: a program nothing ever draws with (its real shape has normals), while its material on the
 * stand-in gets the one that is drawn. So for the compile such a mesh borrows the stand-in's shape, and has its own
 * back straight after (three.js picks the programs as compileAsync is called; only the linking is waited for).
 */
export function compileScene(v: View, stub: THREE.BufferGeometry): Promise<unknown> {
  const borrowed: [THREE.Mesh, THREE.BufferGeometry][] = [];
  v.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry || mesh === (v.runups as unknown as { mesh?: THREE.Mesh }).mesh) return;
    if (mesh.geometry.getAttribute('position') && mesh.geometry.getAttribute('normal')) return;
    const lit = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).some((m) => m && !(m as THREE.MeshBasicMaterial).isMeshBasicMaterial && !(m as THREE.ShaderMaterial).isShaderMaterial);
    if (!lit && mesh.geometry.getAttribute('position')) return;
    borrowed.push([mesh, mesh.geometry]);
    mesh.geometry = stub;
  });
  const done = withPartsHidden(() => v.renderer.compileAsync(v.scene, v.camera));
  for (const [mesh, shape] of borrowed) mesh.geometry = shape;
  return done;
}

/**
 * Before the first frame is drawn, behind the loading screen: the programs it will draw with, compiled aside (Ed,
 * 2026-12-16, question 683: "Fix first-visit jerks"). Drawn straight away, each program was compiled and linked as
 * it was first drawn with, the graphics process held for each one: with a cold shader cache the loading screen's
 * curve stalled seven to nine times for over 100 ms, 0.5 s at worst (the laptop's REPORT 6, issue #494). Compiled
 * aside they are worked on off the graphics process's own thread, a few at a time (compileQueue.ts), and the first
 * frame is drawn once they are in. Call after one render with nothing drawn (holdPicture), so the scene is as the
 * first frame will find it. The scene's programs and the passes' (the bloom, the flare, the lens or the output);
 * what it cannot reach (the shadows' depth programs) is compiled at the first draw as before.
 */
export function compileAhead(v: View): Promise<void> {
  loadDoing('compile ahead');
  const stub = new THREE.BufferGeometry();
  stub.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  stub.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  stub.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
  stub.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
  shareUnder(v.scene);
  const was = v.renderer.getRenderTarget();
  v.renderer.setRenderTarget(v.mirrorTarget);
  // (every material a pass holds, one level down: the bloom's blurs are in a list)
  // (the last pass is drawn to the screen, tone-mapped: another program than into a buffer. Not the output pass: it
  // sets its own switches at its first draw, so compiled now it would be a program nothing draws with.)
  lensSwitches(v.lens, v.renderer);
  const enabled = v.composer.passes.filter((x) => x.enabled);
  const last = enabled[enabled.length - 1];
  const inner = new Set<THREE.Material>();
  const outer = new Set<THREE.Material>();
  let found = inner;
  const take = (v: unknown) => {
    if (v && (v as THREE.Material).isMaterial) found.add(v as THREE.Material);
  };
  for (const pass of enabled) {
    if (pass === v.output) continue;
    found = pass === last ? outer : inner;
    for (const v of Object.values(pass as unknown as Record<string, unknown>)) {
      take(v);
      if (Array.isArray(v)) v.forEach(take);
      else if (v && typeof v === 'object' && (v as { material?: unknown }).material) take((v as { material?: unknown }).material);
    }
  }
  const done = aside(() => {
    const buffered = [v.compileScene(stub), v.compileQuads([...inner])];
    v.renderer.setRenderTarget(null);
    return Promise.all([...buffered, v.compileQuads([...outer])]);
  });
  v.renderer.setRenderTarget(was);
  return done
    .then(() => v.compilesSettled())
    .then(
      () => undefined,
      () => undefined,
    );
}

/**
 * `gate`: the draw waits for it (the title card: the loading screen gone, so its smooth frames are not held up).
 * `budgetMs`: behind the title card, each frame's draw stops once it has taken this long (at least one copy a
 * frame), so the city behind the card keeps moving; 0, a batch of WARM_DRAW_BATCH a frame (behind the loading screen).
 * `compiled` (if given) is told once the shaders are compiled, before the draw.
 */
export function warmUp(v: View, spread: boolean, draw = true, opts: { gate?: Promise<unknown>; budgetMs?: number; compiled?: () => void } = {}): Promise<void> {
  v.warmState = spread ? 'going' : 'done';
  v.warmHurry = false;
  let stage!: THREE.Group;
  let stub!: THREE.BufferGeometry;
  const steps: (() => void)[] = [
    () => {
      stage = new THREE.Group();
      stub = new THREE.BufferGeometry();
      stub.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
      stub.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
      stub.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
      stub.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
      stage.add(
        ...v.obstacles.warmUpSamples(stub),
        ...v.walls.warmUpSamples(stub),
        ...v.ramps.warmUpSamples(stub, v.glowTex),
        // The run-ups' strip has positions alone (a geometry without normals is another shader).
        v.runups.warmUpSample(new THREE.BufferGeometry().setAttribute('position', stub.getAttribute('position'))),
        ...v.bursts.warmUpSamples(stub),
        ...v.world.warmUpSamples(),
        // A broken deck's edge, warnings and far side in their real shapes (Metal finishes a pipeline for the shape).
        ...v.brokenDecks.warmUpSamples(),
        // A bike's trail: from the title card the first is made as play begins, and was compiled then.
        new Trail(0xffffff).mesh,
      );
      // Anything in the scene still waiting for its shape (a broken deck is built when one is planned):
      // its material on the stand-in, as a shape's attributes are part of which shader it needs.
      v.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && !mesh.geometry.getAttribute('position')) stage.add(new THREE.Mesh(stub, mesh.material));
      });
    },
    // Bikes come in many kinds (helmets, face gear, frames), each kind its own set of shaders. Each with a
    // blank jacket: a jacket of a number would go in the jackets' cache, which play would then find.
    ...WARM_BIKES.map(([prime, era, head]) => () => {
      const base = livePrime(prime).baseColor;
      const bike = generateBike(prime, { tier: primeTier(prime), era, headSeed: head, neonColor: base.getHex(), paint: base.getHex() });
      bike.setJacket(' ', base);
      stage.add(bike.group);
    }),
    // Every palette's colours for huge primes, worked out now rather than the first time the drift reaches it.
    ...PALETTES.map((p) => () => void hugeColours(p)),
  ];
  // Compiled into a render target, as the scene and its reflection are drawn, so the shaders are the very
  // ones play uses; aside too, should compiling make anything with an id of its own.
  const compile = (): Promise<unknown> => {
    // (every sample bike, yours and the enemies', drawn merged as in play: riderMerge.ts)
    mergeSamples(stage);
    // (the switches that change nothing drawn evened out first, so what is compiled is what is drawn: programShare.ts)
    shareUnder(stage);
    shareUnder(v.scene);
    const was = v.renderer.getRenderTarget();
    v.renderer.setRenderTarget(v.mirrorTarget);
    loadDoing('warm-up textures');
    for (const texture of v.world.warmUpTextures()) v.renderer.initTexture(texture);
    loadDoing('warm-up compile');
    // A shape's attributes are part of which shader it needs. Anything in the scene still waiting for its shape, or
    // holding a placeholder without normals, would be compiled for that placeholder: a program nothing ever draws
    // with (its real shape has normals), while its material on the stand-in above gets the one that is drawn. So
    // for the compile such a mesh borrows the stand-in's shape, and has its own back straight after (three.js picks
    // the programs as compileAsync is called; only the linking is waited for).
    // (the samples' placeholders on the stand-in too, as compileScene does the scene's: keepPlaceholders)
    const borrowed: [THREE.Mesh, THREE.BufferGeometry][] = [];
    if (!keepPlaceholders) stage.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh || !placeholder(o)) return;
      borrowed.push([o as THREE.Mesh, (o as THREE.Mesh).geometry]);
      (o as THREE.Mesh).geometry = stub;
    });
    const done = aside(() => Promise.all([
      withPartsHidden(() => v.renderer.compileAsync(stage, v.camera, v.scene)),
      v.compileScene(stub),
    ]));
    for (const [mesh, shape] of borrowed) mesh.geometry = shape;
    // The last pass to the screen is the lens at quality 2 and over and the plain output below it (updateQuality);
    // whichever is not in use now was compiled in play, the first time the quality ladder crossed 2. Each is drawn
    // once here, into a scrap of a target, so both programs exist before play.
    // Spread behind the loading screen, each is compiled aside first and drawn only once everything asked for is in:
    // drawn at once it waited behind every program just asked for, and held the graphics process the whole time, the
    // loading screen's curve with it (1.1 s on Intel UHD with a cold shader cache: the laptop's REPORT 6, issue #494).
    const scrap = new THREE.WebGLRenderTarget(4, 4);
    const drawPasses = () => {
      loadDoing('spare passes drawn');
      const before = v.renderer.getRenderTarget();
      for (const pass of [v.lens, v.output]) {
        const toScreen = pass.renderToScreen;
        pass.renderToScreen = false;
        pass.render(v.renderer, scrap, v.composer.readBuffer, 0, false);
        pass.renderToScreen = toScreen;
      }
      scrap.dispose();
      v.renderer.setRenderTarget(before);
    };
    if (!spread) {
      drawPasses();
      v.renderer.setRenderTarget(was);
      return done;
    }
    // (not the output pass: it sets its own switches at its first draw, so compiled now it would be another program)
    lensSwitches(v.lens, v.renderer);
    v.renderer.setRenderTarget(scrap);
    const passes = aside(() => v.compileQuads([v.lens.material]));
    v.renderer.setRenderTarget(was);
    return Promise.all([done, passes]).then(() => v.compilesSettled()).then(drawPasses, drawPasses);
  };
  if (!spread) {
    for (const step of steps) aside(step);
    void compile();
    opts.compiled?.();
    if (draw) v.drawOnce(stage, false);
    return Promise.resolve();
  }
  // Yield between CPU batches so the loader can paint. A busy GPU can hold animation frames
  // for seconds, but building the next bike needs no completed draw. The GPU batches below
  // still wait for frames to bound the number of new pipelines per frame on mobile.
  // (each part timed for the load profile, src/loadProfile.ts)
  loadBegin('samples');
  loadDoing('warm-up samples');
  const finished = new Promise<void>((resolve) => {
    const run = () => {
      const t0 = performance.now();
      while (steps.length && performance.now() - t0 < 12) aside(steps.shift()!);
      if (steps.length) setTimeout(run, 0);
      else {
        loadEnd('samples');
        loadBegin('compile');
        const compiled = () => {
          loadEnd('compile');
          opts.compiled?.();
        };
        compile().then(
          () => {
            compiled();
            // Once compiled, the draw (the next frame, so the curve keeps drawing), once the gate opens.
            if (!draw) resolve();
            else {
              const done = () => {
                loadEnd('draw');
                resolve();
              };
              const go = () => {
                loadBegin('draw');
                requestAnimationFrame(() => void v.drawOnce(stage, true, opts.budgetMs ?? 0).then(done, done));
              };
              (opts.gate ?? Promise.resolve()).then(go, go);
            }
          },
          () => {
            compiled();
            resolve();
          },
        );
      }
    };
    setTimeout(run, 0);
  });
  return finished.then(() => {
    v.warmState = 'done';
  });
}

/**
 * Before the first frame, after compileAhead: one copy of each distinct pipeline the scene shows now is drawn
 * offscreen, two a frame (Ed, 2026-12-16, question 685; the laptop's REPORT 7 in issue #494: with its programs
 * compiled aside the first frame still held the curve 278 ms on a cold Intel UHD). A program's first draw is not
 * free even when it is linked: the driver finishes it for the shape and the buffer it is drawn with, and its
 * textures are uploaded. Drawn in one frame, all of that was one stretch; a couple a frame, each stretch is short and
 * the loading screen's curve is shown between them. The warm-up's own draw (drawOnce) then leaves these out.
 */
export function drawAhead(v: View): Promise<void> {
  loadDoing('draw ahead');
  return v.drawOnce(null, true);
}

export function drawOnce(v: View, stage: THREE.Group | null, spread: boolean, budgetMs = 0): Promise<void> {
  // (no stage: before the first frame, only what the scene shows now, a couple a frame: drawAhead)
  const ahead = stage === null;
  // (the bikes waiting to be merged, merged first, so their parts are not drawn ahead: riderMerge.ts)
  riderMergeTidy();
  const copies: THREE.Object3D[] = [];
  // One copy for each distinct pipeline: the same materials on a shape with the same attributes, drawn the same
  // way, make the same shader and the same graphics state, so a thousand lamp posts need drawing once, not a
  // thousand times (Ed's laptop's 30 s load, 2026-12-09: every mesh was drawn, 8 a frame, 20 s here).
  const seen = new Set<string>();
  const programOf = (m: THREE.Material): string | undefined => {
    const p = (v.renderer.properties.get(m) as { currentProgram?: { cacheKey?: string; id?: number } }).currentProgram;
    return p ? `p${p.id}` : undefined;
  };
  aside(() => {
    const add = (o: THREE.Object3D) => {
      const r = o as THREE.Mesh;
      if (!(r.isMesh || (o as THREE.Sprite).isSprite || (o as THREE.Points).isPoints || (o as THREE.Line).isLine)) return;
      // (a placeholder draws nothing, and its program is one play never draws with: keepPlaceholders)
      if (!keepPlaceholders && placeholder(o)) return;
      // (?ridermerge=1: a bike's merged parts are on no layer, drawn by their merged meshes: riderMerge.ts)
      if (RIDER_MERGE && o.layers.mask === 0) return;
      const key = pipelineKey(o, programOf);
      if (seen.has(key) || v.drawnAhead.has(key)) return;
      seen.add(key);
      if (ahead) v.drawnAhead.add(key);
      let c: THREE.Object3D;
      try {
        c = o.clone(false);
      } catch {
        return; // something that cannot be copied this way: it is compiled, only not drawn ahead
      }
      c.visible = true;
      c.frustumCulled = false;
      // Seen by the warm-up's cameras alone (so a draw is of its copies, not the whole scene again), each copy by the
      // ones that see the original: the camera's layer, and the reflection's where the reflection shows it.
      c.layers.mask = (1 << WARM_SEEN) | (o.layers.test(v.mirrorCam.layers) ? 1 << WARM_REFLECTED : 0);
      copies.push(c);
    };
    if (ahead) v.scene.traverseVisible(add);
    else v.scene.traverse(add);
    stage?.traverse(add);
  });
  loadCount(ahead ? 'ahead' : 'draws', copies.length);
  const scene = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(16, 16) });
  const mirror = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
  // A layer mask filters draws, but Three still walks and updates the whole city twice per batch
  // (often just one copy). Give the samples their own small scene with the same fog and light types
  // so they exercise the same programs without touching the live lights.
  const samples = aside(() => {
    const world = new THREE.Scene();
    world.fog = v.scene.fog;
    world.environment = v.scene.environment;
    v.scene.traverseVisible((o) => {
      if (!(o as THREE.Light).isLight) return;
      const light = o.clone(false);
      light.layers.mask = (1 << WARM_SEEN) | (1 << WARM_REFLECTED);
      world.add(light);
    });
    return world;
  });
  const drawBatch = (batch: THREE.Object3D[]) => {
    const t0 = perfStart();
    aside(() => {
      samples.add(...batch);
      const was = v.renderer.getRenderTarget();
      const autoClear = v.renderer.autoClear;
      const cameraMask = v.camera.layers.mask;
      const mirrorMask = v.mirrorCam.layers.mask;
      try {
        v.camera.layers.set(WARM_SEEN);
        v.mirrorCam.layers.set(WARM_REFLECTED);
        v.renderer.setRenderTarget(scene);
        v.renderer.render(samples, v.camera);
        v.renderer.setRenderTarget(mirror);
        v.renderer.render(samples, v.mirrorCam);
      } finally {
        samples.remove(...batch);
        v.camera.layers.mask = cameraMask;
        v.mirrorCam.layers.mask = mirrorMask;
        v.renderer.setRenderTarget(was);
        v.renderer.autoClear = autoClear;
      }
    });
    perfEnd(t0, 'warm-up draw');
  };
  const finish = () => {
    aside(() => {
      scene.dispose();
      mirror.dispose();
      if (!stage) return;
      forgetMergesUnder(stage);
      // The samples' own shapes (a stand-in, the thrown-away bikes) are let go again on the graphics card;
      // their materials are kept, so their shaders stay compiled.
      const inScene = new Set<THREE.BufferGeometry>();
      v.scene.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (g) inScene.add(g); });
      stage.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (g && !inScene.has(g)) g.dispose(); });
      // The output pass, as the last pass to the screen (under the loading screen, or overdrawn by the next frame).
      const toScreen = v.output.renderToScreen;
      v.output.renderToScreen = true;
      v.output.render(v.renderer, null as unknown as THREE.WebGLRenderTarget, v.composer.readBuffer, 0, false);
      v.output.renderToScreen = toScreen;
    });
  };
  if (!spread) {
    drawBatch(copies);
    finish();
    return Promise.resolve();
  }
  // Behind the loading screen, a few copies a frame (Ed's iPhone, 2026-12-07: the live game crashed
  // after loading once the warm-up drew everything in one frame, every graphics pipeline made at once;
  // spread out, no frame makes more than a handful).
  // Behind the title card, by time instead: copies until the frame's budget is spent (at least one), so the city
  // behind it keeps moving; much more a frame once the player has pressed Play (hurryWarmUp), though still in frames,
  // so the button's pulse shows.
  return new Promise((resolve) => {
    const run = () => {
      const budget = v.warmHurry ? WARM_HURRY_MS : budgetMs;
      if (ahead) drawBatch(copies.splice(0, AHEAD_DRAW_BATCH));
      else if (budget <= 0) drawBatch(copies.splice(0, WARM_DRAW_BATCH));
      else {
        const t0 = performance.now();
        do drawBatch(copies.splice(0, 1));
        while (copies.length && performance.now() - t0 < budget);
      }
      if (copies.length) requestAnimationFrame(run);
      else {
        finish();
        resolve();
      }
    };
    requestAnimationFrame(run);
  });
}

/**
 * What the crash report's breadcrumb carries about memory beyond the renderer's counts: your riders, the bikes
 * kept for the next (yours and the enemy riders'), the obstacle visuals kept, and the vertex and index data of
 * every shape the scene holds, MB (what the graphics card holds for it, give or take; Safari tells no heap).
 */
export function memoryReport(v: View): string {
  let pooled = 0;
  for (const l of v.bikePool.values()) pooled += l.length;
  let riders = 0;
  for (const s of v.slots) riders += s.pack.length;
  const seen = new Set<THREE.BufferGeometry>();
  let bytes = 0;
  v.scene.traverse((o) => {
    const g = (o as THREE.Mesh).geometry;
    if (!g || seen.has(g)) return;
    seen.add(g);
    for (const a of Object.values(g.attributes)) bytes += (a as THREE.BufferAttribute).array?.byteLength ?? 0;
    if (g.index) bytes += g.index.array.byteLength;
  });
  const sp = v.obstacles.spares;
  const sh = shareReport();
  return `riders ${riders}, bikes pooled ${pooled}, enemy bikes pooled ${sp.bikes}, obstacle visuals pooled ${sp.visuals}, scene shapes ${seen.size} (${(bytes / 1048576).toFixed(0)} MB), bike shapes shared ${sh.live} (${sh.mb.toFixed(0)} MB, ${sh.saved} copies saved)`;
}

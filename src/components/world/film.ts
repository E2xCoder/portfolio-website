import {
  BufferAttribute,
  BufferGeometry,
  HalfFloatType,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type Material,
  type PerspectiveCamera,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { RECORD } from './reel';
import * as glsl from './shaders';
import { add, now, screen, surface } from './surface';

/** One triangle that covers the picture. */
export const cover = new BufferGeometry();
cover.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));

/** Of the picture, in pixels. */
export const size = { value: new Vector2(1, 1) };
/** How the picture is finished: darkening behind text and how much of the picture is there (0 = black). For `uStill` and `uCoarse` see `shine` in the shaders. */
export const picture = {
  uStill: { value: null as Texture | null },
  uShade: { value: new Vector4() },
  uFoot: { value: new Vector2() },
  uHead: { value: new Vector2() },
  uDim: { value: 0 },
  uFade: { value: 1 },
  uCoarse: { value: 1 },
  uCrop: { value: new Vector4(0, 0, 1, 1) },
};
/** Drawn over the finished picture. */
export const air = new Scene();

/** Layers of the world. What glows and moves is there twice: as a part of the moving picture, and as light over a picture that stands still. */
export const MOVING = 1;
export const LIVE = 2;

/** The same surface once more. It gives only the light that moves. */
export const glowing = ({ uniforms, defines, vertexShader, fragmentShader, side }: ShaderMaterial, look?: object) =>
  new ShaderMaterial({ uniforms: { ...uniforms, ...picture }, defines: { ...defines, LIVE: 1 }, vertexShader, fragmentShader, side, ...screen, ...look });

const SUN = new Vector3(0, 0.035, -1).normalize();
/** Fewer pixels of the picture for each pixel of the page would look soft. */
const LEAST = 0.75;
/** The same where the processor draws, but only while something moves. */
const FEW = 0.3;
/** With a smaller part of the screen's pixels than this, a picture that stands still looks blurred. */
const SOFT = 0.65;

/** Scene, then lens blur, then light that spills over, then film. */
export class Film {
  /** Pixels of the picture for each pixel of the page, across. Chosen in the first view, because new textures hold up the picture for a moment. */
  private ratio = 0;
  private full = 1;
  private area = 0;
  private chosen = false;
  private place = 0;
  /** For every view, and one for all flights: how much of the picture's width and height the scene fills, and the most it may fill for now. `still` = too much to be sharp and move, `coarse` = then even its lights have fewer pixels. */
  private sizes: Record<number, { scale: number; most: number; still?: boolean; coarse?: boolean }> = {};
  private size: (typeof this.sizes)[number] = { scale: 1, most: 1 };
  /** The same at this moment. It glides to the one of the view, so that the picture comes into focus instead of jumping. */
  private scale = 0;
  private part = new Vector2();
  private costs: number[] = [];
  private before = 0;
  private larger = 0;
  private settled = false;
  private timer?: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private query: WebGLQuery | null = null;
  private asked = false;
  private flat = new Scene();
  private eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad = new Mesh(cover);
  private sharp = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 2, resolveDepthBuffer: false });
  private half = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false });
  private soft = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
  private haze = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false });
  private shrink = new ShaderMaterial({ uniforms: { uMap: { value: this.sharp.texture }, uTexel: { value: new Vector2() }, uPart: { value: this.part } }, vertexShader: glsl.screenVertex, fragmentShader: glsl.shrinkFragment });
  private bokeh = new ShaderMaterial({ uniforms: { uMap: { value: this.half.texture }, uTexel: { value: new Vector2() }, uSize: { value: 8 } }, vertexShader: glsl.screenVertex, fragmentShader: glsl.bokehFragment });
  private sun = new Vector3();
  private bloom = new ShaderMaterial({ uniforms: { uSoft: { value: this.soft.texture }, uTexel: { value: new Vector2() }, uSun: { value: this.sun } }, vertexShader: glsl.screenVertex, fragmentShader: glsl.bloomFragment });
  private ray = new Vector4();
  private finish = new ShaderMaterial({
    uniforms: {
      uMap: { value: this.sharp.texture }, uSoft: { value: this.soft.texture }, uBloom: { value: this.haze.texture }, uTexel: { value: new Vector2() }, uPart: { value: this.part },
      ...surface, ...picture,
    },
    defines: { NOISE: RECORD ? '.004' : 'mix(.022, .004, uRest)' },
    vertexShader: glsl.screenVertex,
    fragmentShader: glsl.filmFragment,
  });
  /** The finished picture that stands still, and its lights if they are drawn apart from it. */
  private kept = new WebGLRenderTarget(4, 4, { depthBuffer: false });
  private lights = new WebGLRenderTarget(4, 4, { depthBuffer: false });
  private copy = new ShaderMaterial({ uniforms: { uKept: { value: this.kept.texture }, uLights: { value: this.lights.texture }, uCoarse: picture.uCoarse, uTime: surface.uTime }, vertexShader: glsl.screenVertex, fragmentShader: glsl.copyFragment });
  private camera = { value: new Matrix4() };
  private touch = new ShaderMaterial({
    uniforms: { ...surface, uStill: picture.uStill, uKept: { value: this.kept.texture }, uRay: { value: this.ray }, uGlow: surface.uAsk, uCamera: this.camera },
    vertexShader: glsl.screenVertex, fragmentShader: glsl.touchFragment, ...add, depthTest: false,
  });

  /** A picture with all pixels that the processor has not finished yet. */
  private drawing?: WebGLSync;

  /** Not even the smallest picture moves smoothly. */
  stuck = false;

  /** `slow` = there is no graphics chip, or it is too weak for a sharp moving picture. */
  constructor(public slow: boolean) {
    this.quad.frustumCulled = false;
    this.flat.add(this.quad);
    for (const m of [this.shrink, this.bokeh, this.bloom, this.finish, this.copy]) m.depthTest = m.depthWrite = false;
  }

  /** Has all shaders made while the film plays. Otherwise the page would stop for a second before the first live picture. */
  warm(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
    const passes = new Scene();
    for (const m of [this.shrink, this.bokeh, this.bloom, this.finish, this.copy, this.touch]) passes.add(new Mesh(cover, m));
    return Promise.all([scene, air, passes].map((s) => gl.compileAsync(s, camera)));
  }

  /** This view has fewer pixels while it moves, and is drawn once more with all of them as soon as nothing moves. */
  rests(place: number) {
    return this.slow || !!this.sizes[place]?.still;
  }

  private fit(gl: WebGLRenderer, dt: number, place: number, rest: boolean) {
    this.timer ??= gl.getContext().getExtension('EXT_disjoint_timer_query_webgl2');
    this.place = place;
    this.full = Math.max(LEAST, Math.min(window.devicePixelRatio, 2));
    const area = window.innerWidth * window.innerHeight;
    if (Math.abs(area / this.area - 1) > 0.25) {
      this.area = area;
      this.sizes = {};
      this.chosen = this.settled = false;
      this.ratio = this.slow ? Math.max(FEW, Math.sqrt(4e5 / area)) : Math.max(LEAST, Math.sqrt((this.timer ? 1.3e6 : 2.5e6) / area));
    }
    this.ratio = Math.min(this.ratio, this.full);
    const ratio = rest ? this.full : this.ratio;
    if (gl.getPixelRatio() !== ratio) gl.setPixelRatio(ratio);
    const { width: w, height: h } = gl.domElement;
    size.value.set(w, h);
    if (this.sharp.width !== w || this.sharp.height !== h) {
      const x = Math.round(w * 0.4), y = Math.round(h * 0.4);
      this.sharp.samples = rest ? (w * h < 4e6 ? 4 : 2) : this.slow ? 0 : 2;
      this.sharp.setSize(w, h);
      this.half.setSize(x, y);
      this.soft.setSize(x, y);
      this.haze.setSize(x >> 1, y >> 1);
      for (const m of [this.shrink, this.bokeh, this.bloom]) m.uniforms.uTexel.value.set(1 / x, 1 / y);
      this.bokeh.uniforms.uSize.value = y * 0.021;
    }
    if (now.rest) this.kept.setSize(w, h);

    this.size = this.sizes[place] ??= { scale: this.sizes[place - 1]?.scale ?? (place < 0 && !this.slow ? 0.8 : 1), most: 1 };
    const way = this.size.scale - this.scale;
    this.scale = this.scale && Math.abs(way) > 0.004 ? this.scale + way * (1 - Math.exp((way < 0 ? -20 : -5) * dt)) : this.size.scale;
    const scale = rest ? 1 : this.scale;
    const x = Math.round(w * scale), y = Math.round(h * scale);
    this.sharp.viewport.set(0, 0, x, y);
    this.part.set(x / w, y / h);
    this.finish.uniforms.uTexel.value.set(1 / x, 1 / y);
  }

  /** The middle one of `n` values, once there are that many. A single slow frame, such as the first one in a new size, does not count. */
  private middle(value: number, n: number) {
    if (this.costs.push(value) < n) return;
    const sorted = this.costs.sort((a, b) => a - b);
    this.costs = [];
    return sorted[n >> 1];
  }

  /**
   * Gives every view as many pixels as fit into 60 frames per second.
   * What was too much is not tried again soon, otherwise the picture would swing between sharp and soft.
   */
  private tune(ms: number) {
    const { size } = this;
    if (this.scale !== size.scale) this.costs = [];
    const cost = this.middle(ms, 7);
    if (!cost) return;
    size.most = Math.min(1, size.most * 1.005);
    // Later the picture itself grows only if no view so far has needed less, because a larger one costs more in all of them.
    const room = this.chosen ? cost < 7.5 && Object.values(this.sizes).every((s) => s.scale === 1) : cost < 10.5;
    if (this.place >= 0 && size.scale === 1 && ((room && this.ratio < this.full) || (cost > 13.5 && !this.chosen && this.ratio > LEAST))) {
      this.ratio = Math.max(LEAST, this.ratio * Math.sqrt(11.5 / cost));
      return;
    }
    this.chosen ||= surface.uOn.value === 1;
    if (cost > 13.5) {
      size.most = Math.max(0.6, size.scale * 0.96);
      size.scale = Math.max(0.6, Math.min(size.scale * Math.sqrt(11.5 / cost), size.most));
    } else if (cost < 10.5 && size.scale < 1) {
      const next = Math.min(size.scale * Math.min(Math.sqrt(11.5 / cost), 1.12), size.most);
      if (next > size.scale * 1.04 || next === 1) size.scale = next;
    } else if (cost < 4 && this.sharp.samples < 4) {
      this.sharp.dispose();
      this.sharp.samples = 4;
    }
    // A view starts with the size of the one before it. Only when it cannot grow from there is it too much.
    if (this.chosen && cost > 10.5 && this.ratio * size.scale < SOFT * this.full) size.still = true;
  }

  /** Without the chip's clock (Safari) only a low frame rate tells. If half the pixels do not raise it, the browser holds it down: go back. */
  private guess(dt: number) {
    if (this.settled || dt > 0.2 || surface.uOn.value < 1) return;
    const time = this.middle(dt, 45);
    if (!time) return;
    if (this.before && time > this.before * 0.9) {
      this.ratio = this.larger;
      this.settled = true;
    } else if (time > 0.021 && this.ratio > LEAST) {
      this.larger = this.ratio;
      this.ratio = Math.max(LEAST, this.ratio * Math.SQRT1_2);
      this.before = time;
    } else {
      if (this.ratio < SOFT * this.full) this.slow = true;
      this.before = 0;
    }
  }

  /** The processor draws: as many pixels as leave about 30 frames per second. */
  private pace(dt: number) {
    const time = dt < 1 && this.middle(dt, 15);
    if (!time) return;
    if (time > 0.04 && this.ratio > FEW) this.ratio = Math.max(FEW, this.ratio * 0.8);
    else if (time > 0.09) this.stuck = true;
    else if (time < 0.024) this.ratio = Math.min(LEAST, this.ratio * 1.2);
  }

  /** Asks the graphics chip how long a frame takes. The answer comes a few frames later. */
  private measure(gl: WebGLRenderer, timer: NonNullable<Film['timer']>, draw: () => void) {
    const g = gl.getContext() as WebGL2RenderingContext;
    if (this.asked) {
      draw();
      if (!g.getQueryParameter(this.query!, g.QUERY_RESULT_AVAILABLE)) return;
      if (!g.getParameter(timer.GPU_DISJOINT_EXT)) this.tune(g.getQueryParameter(this.query!, g.QUERY_RESULT) / 1e6);
      this.asked = false;
      return;
    }
    this.query ??= g.createQuery();
    g.beginQuery(timer.TIME_ELAPSED_EXT, this.query!);
    draw();
    g.endQuery(timer.TIME_ELAPSED_EXT);
    this.asked = true;
  }

  private pass(gl: WebGLRenderer, material: Material, target: WebGLRenderTarget | null) {
    this.quad.material = material;
    gl.setRenderTarget(target);
    gl.render(this.flat, this.eye);
  }

  /** The processor draws lights over a picture that stands still. If that is slow they get a quarter of the pixels, and below 14 frames per second they would only stutter. */
  private follow(dt: number) {
    const time = this.middle(dt, 15);
    if (!time || time < 0.04) return;
    if (!this.size.coarse) this.size.coarse = true;
    else if (time > 0.07) now.quiet = now.stir = true;
  }

  /**
   * `place` = number of the view, -1 in flight. `rest` = nothing moves, so this picture has all pixels. `done` = it is there already.
   * `filmed` = the film covers it until it is finished, so the page does not have to wait. Returns whether it is on the screen.
   */
  render(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, dt: number, { place, rest, done, filmed }: { place: number; rest: boolean; done: boolean; filmed: boolean }) {
    this.fit(gl, dt, place, rest || RECORD);
    picture.uStill.value = this.sharp.texture;

    const p = camera.projectionMatrix.elements;
    this.ray.set(1 / p[0], 1 / p[5], p[8], p[9]);

    // The light at the end of the street sends rays past everything that stands in front of it.
    this.sun.copy(SUN).transformDirection(camera.matrixWorldInverse);
    const { x, y, z } = this.sun;
    this.sun.set(((p[0] * x + p[8] * z) / -z) * 0.5 + 0.5, ((p[5] * y + p[9] * z) / -z) * 0.5 + 0.5, z < -0.3 ? surface.uAir.value.y : 0);

    const draw = () => {
      camera.layers.set(0);
      if (!now.rest) camera.layers.enable(MOVING);
      gl.setRenderTarget(this.sharp);
      gl.render(scene, camera);
      camera.layers.set(0);
      this.pass(gl, this.shrink, this.half);
      this.pass(gl, this.bokeh, this.soft);
      this.pass(gl, this.bloom, this.haze);
      this.pass(gl, this.finish, now.rest ? this.kept : null);
      if (now.rest) return;
      gl.autoClear = false;
      gl.render(air, camera);
      gl.autoClear = true;
    };
    if (now.rest) {
      const moving = [surface.uHand.value, surface.uWave.value, surface.uAsk.value];
      const g = gl.getContext() as WebGL2RenderingContext;
      if (done) {
        if (this.drawing) {
          if (g.getSyncParameter(this.drawing, g.SYNC_STATUS) !== g.SIGNALED) return false;
          g.deleteSync(this.drawing);
          this.drawing = undefined;
        }
        this.follow(dt);
      } else {
        // What stays in the picture must not hold a light that moves on.
        const on = moving.map((light) => light.w);
        for (const light of moving) light.w = 0;
        draw();
        moving.forEach((light, i) => (light.w = on[i]));
        if (filmed) {
          this.drawing = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
          g.flush();
          return false;
        }
      }
      this.camera.value = camera.matrixWorld;
      const { coarse } = this.size;
      picture.uCoarse.value = coarse ? 2 : 1;
      const light = () => {
        camera.layers.set(LIVE);
        gl.render(scene, camera);
        camera.layers.set(0);
        gl.render(air, camera);
      };
      if (coarse) {
        size.value.multiplyScalar(0.5).ceil();
        this.lights.setSize(size.value.x, size.value.y);
        gl.setRenderTarget(this.lights);
        const alpha = gl.getClearAlpha();
        gl.setClearAlpha(0);
        gl.clear();
        gl.setClearAlpha(alpha);
        gl.autoClear = false;
        light();
        gl.autoClear = true;
      }
      this.pass(gl, this.copy, null);
      gl.autoClear = false;
      if (moving.some((light) => light.w > 0.02)) this.pass(gl, this.touch, null);
      if (!coarse) light();
      gl.autoClear = true;
      return true;
    }
    if (this.timer && !rest && !RECORD) this.measure(gl, this.timer, draw);
    else {
      draw();
      if (rest || RECORD) return true;
      if (this.slow) this.pace(dt);
      else this.guess(dt);
    }
    return true;
  }
}

import {
  BufferAttribute,
  BufferGeometry,
  HalfFloatType,
  LinearMipmapLinearFilter,
  MathUtils,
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
  type WebGLRenderer,
} from 'three';
import * as glsl from './shaders';
import { surface } from './surface';

/** One triangle that covers the picture. */
export const cover = new BufferGeometry();
cover.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));

export const dim = { value: 0 };
/** Drawn over the finished picture. */
export const air = new Scene();

const SUN = new Vector3(0, 0.035, -1).normalize();
/** Fewer pixels of the picture for each pixel of the page would look soft. */
const LEAST = 0.75;
/** The same where the processor draws, but only while something moves. */
const FEW = 0.3;
/** With a smaller part of the screen's pixels than this, a picture that stands still looks blurred. */
const SOFT = 0.65;

/** Scene, then lens blur, then light that spills over, then motion blur and film. */
export class Film {
  /** Pixels of the picture for each pixel of the page, across. Chosen in the first view, because new textures hold up the picture for a moment. */
  private ratio = 0;
  private full = 1;
  private area = 0;
  private chosen = false;
  private place = 0;
  /** For every view, and one for all flights: how much of the picture's width and height the scene fills, and the most it may fill for now. `still` = too much to be sharp and move. */
  private sizes: Record<number, { scale: number; most: number; still?: boolean }> = {};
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
  shade = new Vector4();
  foot = new Vector2();
  head = new Vector2();
  /** How much of the picture is there: 0 = black. */
  fade = { value: 1 };
  private past = new Matrix4();
  private last = new Matrix4();
  private ray = new Vector4();
  private moving = { value: 0 };
  private finish = new ShaderMaterial({
    uniforms: {
      uMap: { value: this.sharp.texture }, uSoft: { value: this.soft.texture }, uBloom: { value: this.haze.texture }, uTexel: { value: new Vector2() }, uPart: { value: this.part },
      uTime: surface.uTime, uOn: surface.uOn, uLens: surface.uLens, uFocus: surface.uFocus, uDim: dim,
      uShade: { value: this.shade }, uFoot: { value: this.foot }, uHead: { value: this.head }, uFade: this.fade,
      uPast: { value: this.past }, uRay: { value: this.ray }, uMoving: this.moving,
    },
    vertexShader: glsl.screenVertex,
    fragmentShader: glsl.filmFragment,
  });

  /** Not even the smallest picture moves smoothly. */
  stuck = false;

  /** `slow` = there is no graphics chip, or it is too weak for a sharp moving picture. */
  constructor(public slow: boolean) {
    this.quad.frustumCulled = false;
    this.flat.add(this.quad);
    for (const m of [this.shrink, this.bokeh, this.bloom, this.finish]) m.depthTest = m.depthWrite = false;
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
    if (this.sharp.width !== w || this.sharp.height !== h) {
      const x = Math.round(w * 0.4), y = Math.round(h * 0.4);
      this.sharp.samples = rest && w * h < 4e6 ? 4 : 2;
      this.sharp.setSize(w, h);
      this.half.setSize(x, y);
      this.soft.setSize(x, y);
      this.haze.setSize(x >> 1, y >> 1);
      for (const m of [this.shrink, this.bokeh, this.bloom]) m.uniforms.uTexel.value.set(1 / x, 1 / y);
      this.bokeh.uniforms.uSize.value = y * 0.021;
    }

    const { scale: start, most } = this.sizes[place - 1] ?? { scale: place < 0 && !this.slow ? 0.8 : 1, most: 1 };
    this.size = this.sizes[place] ??= { scale: start, most };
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
    if (this.place >= 0 && size.scale === 1 && ((cost < (this.chosen ? 7.5 : 10.5) && this.ratio < this.full) || (cost > 13.5 && !this.chosen && this.ratio > LEAST))) {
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
    if (this.chosen && this.ratio * size.scale < SOFT * this.full) size.still = true;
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

  /** `cut` = the camera jumped, so there is no movement to blur. `place` = number of the view, -1 in flight. `rest` = nothing moves, so this picture has all pixels. */
  render(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, dt: number, cut: boolean, place: number, rest: boolean) {
    this.fit(gl, dt, place, rest);

    // Where every point was one frame ago.
    const p = camera.projectionMatrix.elements;
    this.ray.set(1 / p[0], 1 / p[5], p[8], p[9]);
    this.past.multiplyMatrices(this.last, camera.matrixWorld);
    this.last.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.moving.value = cut || rest ? 0 : 0.6;

    // The light at the end of the street sends rays past everything that stands in front of it.
    this.sun.copy(SUN).transformDirection(camera.matrixWorldInverse);
    const { x, y, z } = this.sun;
    this.sun.set(((p[0] * x + p[8] * z) / -z) * 0.5 + 0.5, ((p[5] * y + p[9] * z) / -z) * 0.5 + 0.5, z < -0.3 ? surface.uAir.value.y : 0);

    const draw = () => {
      gl.setRenderTarget(this.sharp);
      gl.render(scene, camera);
      this.pass(gl, this.shrink, this.half);
      this.pass(gl, this.bokeh, this.soft);
      this.pass(gl, this.bloom, this.haze);
      this.pass(gl, this.finish, null);
      gl.autoClear = false;
      gl.render(air, camera);
      gl.autoClear = true;
    };
    if (this.timer && !rest) return this.measure(gl, this.timer, draw);
    draw();
    if (rest) return;
    if (this.slow) this.pace(dt);
    else this.guess(dt);
  }
}

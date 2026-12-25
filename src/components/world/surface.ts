import { CustomBlending, Matrix4, OneFactor, OneMinusSrcAlphaFactor, SrcAlphaFactor, Vector2, Vector3, Vector4, ZeroFactor, type IUniform, type Texture } from 'three';
import type { View } from './path';

export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** Shared by every surface. */
export const surface = {
  uTime: { value: 0 },
  uOn: { value: 0 },
  uLens: { value: 1 },
  uFocus: { value: 20 },
  uRig: { value: new Vector2() },
  uAir: { value: new Vector3() },
  uHand: { value: new Vector4(0, 4, 0, 0) },
  uWave: { value: new Vector4() },
  uAsk: { value: new Vector4(0, 0, 0, 0) },
  uLight: { value: null as Texture | null },
  uNoise: { value: null as Texture | null },
  uPanelMap: { value: null as Texture | null },
  uPanel: { value: new Matrix4() },
  uPanelOn: { value: 0 },
};
export const uniforms = surface as Record<string, IUniform>;

/** The lens needs the blur value in alpha, so blended surfaces must leave it alone. */
const keepBlur = { blending: CustomBlending, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor, transparent: true, depthWrite: false } as const;
export const over = { ...keepBlur, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor } as const;
export const add = { ...keepBlur, blendSrc: OneFactor, blendDst: OneFactor } as const;
/** Adds its own light and lets a part of what lies behind through. */
export const glass = { ...keepBlur, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor } as const;

/** The camera in this frame. The Director writes it before anything else runs. */
export const now = {
  view: undefined as View | undefined,
  eye: new Vector3(),
  focus: new Vector3(),
  mouse: new Vector2(),
  /** Seconds since the start, and how far the opening has come. */
  age: 0,
  open: 0,
  /** Past the network: the second tunnel and everything after it. */
  later: false,
  /** Something moves or has changed. Whatever moves sets it in every frame, and the Director takes it back. */
  stir: true,
};

/** Bright pictures that the board mirrors. The strongest one wins. */
export const panels: { back: Matrix4; map: Texture; on: number }[] = [];

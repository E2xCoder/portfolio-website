import { FLOOR } from './path';

/** Shared by every surface: the lamps, the air, the visitor's light and the lens. */
const COMMON = /* glsl */ `
precision highp float;
uniform float uTime, uOn, uLens, uFocus;
uniform float uRest;  // 1 = the picture stands still, and the light that moves is drawn over it
uniform vec2 uRig;    // the lamps travel with the camera
uniform vec3 uAir;    // haze, glow at the end of the city, light from behind the visitor
uniform vec4 uHand;   // the visitor's light: position, strength
uniform vec4 uWave;   // a click: x, z, radius, strength
uniform sampler2D uLight, uNoise, uPanelMap;
uniform mat4 uPanel;   // world to display: the picture lies in z = 0, x and y run from -1 to 1
uniform float uPanelOn;
const vec3 GOLD = vec3(1., .70, .32), WARM = vec3(1., .79, .54), COOL = vec3(.56, .72, 1.), ICE = vec3(.2, .5, 1.);
const float FLOOR = ${FLOOR.toFixed(2)};

float soft(vec2 p, vec2 c, vec2 h, float s) {
  vec2 d = smoothstep(vec2(s), vec2(-s), abs(p - c) - h);
  return d.x * d.y;
}

// Soft boxes on a ceiling. A rough surface sees them blurred, a smooth one sees their edges.
vec3 studio(vec3 P, vec3 R, float a) {
  float t = (24. - P.y) / max(R.y, .03);
  vec2 q = P.xz + R.xz * t - uRig;
  float s = .5 + a * t * .8;
  vec3 c = WARM * 4.6 * soft(q, vec2(9., -50.), vec2(15., 7.), s);
  c += COOL * 1.1 * soft(q, vec2(-13., -20.), vec2(1.3, 16.), s);
  c += COOL * 1.1 * soft(q, vec2(17., -14.), vec2(1.1, 18.), s);
  c *= smoothstep(-.02, .1, R.y);
  vec2 h = R.xz / max(length(R.xz), 1e-3);
  float low = exp(-pow((R.y - .14) * 3., 2.));
  c += WARM * .85 * low * smoothstep(.35 - a * .7, 1., -h.y);
  c += COOL * .28 * low * smoothstep(.5 - a * .6, 1., -h.x);
  // A tall wall of light behind the visitor. Only what stands upright sees it: bright at the top, with a glint that follows the cursor.
  float off = min(abs(P.z), abs(P.z + 24.4)), key = uAir.z * exp(-off * off * .04); // it stands close to the name, and to the graduation cap
  if (key > .01 && R.z > .05) {
    float b = 30. / R.z, w = 1. + a * b * .8;
    vec2 k = P.xy + R.xy * b;
    float glint = (k.x * .9 + k.y * .5 - uRig.x * 3.4 + 4.) / (1.2 + w * .32);
    c += WARM * key * (1.5 * smoothstep(-5. - w, 15. + w, k.y) * smoothstep(34. + w, 20. - w, k.y) + 2.6 * exp(-glint * glint)) * smoothstep(46., 20., abs(k.x));
  }
  return c + vec3(.007, .008, .01);
}

// The night above the board: a warm glow where the street ends.
vec3 sky(vec3 d) {
  float up = max(d.y, 0.), north = max(-d.z, 0.);
  float sun = 1. - dot(d, normalize(vec3(0., .035, -1.)));
  return vec3(.0012, .0015, .0026) + vec3(1., .66, .36) * uAir.y * (.012 * exp(-up * 9.) * north * north + .20 * exp(-sun * 60.) + 3. * exp(-sun * 1100.));
}

vec3 air(vec3 c, vec3 P) {
  vec3 d = P - cameraPosition;
  float far = length(d);
  return mix(sky(d / far), c, exp(-far * uAir.x));
}

#ifdef HALL
uniform vec4 uAsk;   // light of a request: position, strength
uniform float uFlip; // 1 for the mirror image in the floor

vec3 eye() { return uFlip > .5 ? vec3(cameraPosition.x, 2. * FLOOR - cameraPosition.y, cameraPosition.z) : cameraPosition; }

// What a surface in the server hall mirrors: two rows of lamps, the fronts on the other side, the bright end of the aisle.
vec3 hall(vec3 P, vec3 R, float a) {
  float y = P.y - FLOOR;
  vec3 c = vec3(.004, .0045, .006);
  if (R.y > .02) {
    float t = max(5.2 - y, 0.) / R.y, s = .07 + a * t * .55;
    vec2 q = P.xz + R.xz * t;
    float gap = mix(smoothstep(.0, .06, abs(fract(q.y / 4.) - .5) - .03), .85, clamp(s, 0., 1.));
    c += vec3(1., .84, .62) * 15. * (.07 / s) * gap * (exp(-pow((q.x - 1.25) / s, 2.)) + exp(-pow((q.x + 1.25) / s, 2.)));
  }
  if (abs(R.x) > .02) {
    float t = (sign(R.x) * 2.6 - P.x) / R.x;
    vec2 q = vec2(y, P.z) + R.yz * t;
    float edge = abs(fract(q.y / 2.06 - .25) - .5) * 2.06, s = .02 + a * t * .5;
    c += WARM * step(.05, t) * smoothstep(-.4, .2, q.x) * smoothstep(5., 4.4, q.x) * (.035 + .9 * (.02 / s) * exp(-edge * edge / (s * s)));
  }
  vec3 l = uAsk.xyz - P;
  c += GOLD * uAsk.w * pow(max(dot(R, normalize(l)), 0.), mix(400., 8., a)) * mix(20., .6, a) / (1. + dot(l, l) * .2);
  return c + WARM * .5 * pow(max(-R.z, 0.), mix(50., 6., a));
}

vec3 haze(vec3 c, vec3 P) {
  float far = distance(P, eye());
  return mix(vec3(1., .66, .36) * (.010 + .05 * smoothstep(20., 60., far)), c, exp(-far * .017));
}
#else
vec3 eye() { return cameraPosition; }
vec3 haze(vec3 c, vec3 P) { return air(c, P); }
#endif

vec3 panel(vec3 P, vec3 R, float a) {
  vec3 o = (uPanel * vec4(P, 1.)).xyz, d = mat3(uPanel) * R;
  if (uPanelOn < .01 || o.z < 0. || d.z > -.02) return vec3(0.);
  float t = -o.z / d.z, s = .03 + a * t * .28;
  vec2 q = o.xy + d.xy * t;
  vec3 c = textureLod(uPanelMap, q * .5 + .5, clamp(log2(s * 700.), 0., 9.)).rgb;
  return c * c * soft(q, vec2(0.), vec2(1.), s) * uPanelOn * 5.;
}

// Distance from the camera becomes blur, as in a real lens. Written to alpha.
float blur(float depth) { return clamp(uLens * (1. - uFocus / depth), -1., 1.); }

float wave(vec3 P) {
  float d = distance(P.xz, uWave.xy) - uWave.z;
  return exp(-d * d * .5) * uWave.w;
}

vec3 baked(vec3 P) {
  vec3 l = texture2D(uLight, vec2((P.x + 27.) / 54., (-P.z + 28.) / 234.)).rgb;
  return l * l;
}

struct Skin { vec3 base, f0; float rough; };

vec3 light(Skin s, vec3 P, vec3 N, float occ, vec3 lit) {
  vec3 V = normalize(eye() - P), R = reflect(-V, N);
  float nv = max(dot(N, V), .03);
  vec3 F = s.f0 + (max(vec3(1. - s.rough), s.f0) - s.f0) * pow(1. - nv, 5.);
  float so = clamp(pow(nv + occ, exp2(-16. * s.rough - 1.)) - 1. + occ, 0., 1.);
#ifdef HALL
  vec3 spec = hall(P, R, s.rough) * so, day = vec3(.05, .052, .06) * occ;
  for (int i = 0; i < 2; i++) {
    vec3 l = vec3(i == 0 ? 1.25 : -1.25, FLOOR + 5.2, P.z) - P;
    day += vec3(1., .86, .66) * 1.5 * occ * max(dot(N, l), 0.) / (.5 + dot(l, l));
  }
  vec3 k = uAsk.xyz - P;
  day += GOLD * uAsk.w * 5. * max(dot(N, k), 0.) / (.4 + dot(k, k) * sqrt(dot(k, k) + .1));
#else
  vec3 spec = studio(P, R, s.rough) * so * mix(.25, 1., lit.r) + panel(P, R, s.rough) * so;
  vec3 day = WARM * 1.1 * max(dot(N, vec3(0., .41, -.91)), 0.) * lit.r + vec3(.10, .11, .13) * (.6 + .4 * N.y) * occ * lit.g
    + COOL * .5 * max(dot(N, vec3(-.94, .34, 0.)), 0.) * lit.b + WARM * .5 * uAir.z * exp(-P.z * P.z * .01) * max(dot(N, vec3(-.35, .4, .85)), 0.) * occ;
#endif
  // The visitor's light.
  vec3 l = uHand.xyz - P;
  float d2 = dot(l, l);
  l *= inversesqrt(d2);
  float power = mix(90., 5., s.rough);
  vec3 hand = vec3(1., .9, .76) * uHand.w / (1. + d2 * .03);
  vec3 c = s.base * (day * uOn + hand * max(dot(N, l), 0.) * lit.g);
  c += F * (spec * uOn + hand * pow(max(dot(R, l), 0.), power) * (power + 2.) * .06 * occ);
  return c;
}
`;

const GRAIN = /* glsl */ `
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
`;

/** The last step to the finished picture. Lights that are drawn over it take the same step. */
const PICTURE = /* glsl */ `
uniform float uDim, uFade;
uniform vec2 uFoot, uHead; // heights where the darkening below and above starts and where it is complete
uniform vec4 uShade;       // darkening behind text: left, right, bottom, top

vec3 agx(vec3 c) {
  c = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104) * c;
  c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0., 1.);
  vec3 x2 = c * c, x4 = x2 * x2;
  c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + .4298 * x2 + .1191 * c - .00232;
  float l = dot(c, vec3(.2126, .7152, .0722));
  c = l + (pow(max(c, 0.), vec3(1.32)) * 1.14 - l) * 1.42;
  return mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116) * c;
}

vec3 develop(vec3 c, vec2 at) {
  vec2 p = at - .5;
  c *= 1. - dot(p, p) * .9;
  float shade = (1. - uDim) * (1. - uShade.x * smoothstep(.72, .28, at.x) - uShade.y * smoothstep(.28, .72, at.x));
  shade *= 1. - uShade.z * smoothstep(uFoot.x, uFoot.y, at.y);
  shade *= 1. - uShade.w * smoothstep(uHead.x, uHead.y, at.y);
  c *= max(shade, 0.) * 1.25;
  // Signals that pass behind text lose their glare. What was dark there keeps its detail.
  float glare = dot(c, vec3(.2126, .7152, .0722)) * (1. - shade) * (1. - shade) * 20.;
  return agx(c / sqrt(1. + glare * glare) * uFade);
}
`;

/** With LIVE a surface gives only the light that moves. That is drawn in every frame over a picture that stands still. */
const SHINE = /* glsl */ `
#ifdef LIVE
${PICTURE}
uniform sampler2D uStill; // that picture. Alpha holds the blur, and with it the depth.
uniform float uCoarse;    // how many of its pixels one pixel of the lights covers, across
vec4 shine(vec3 c, float depth) {
  vec2 at = gl_FragCoord.xy * uCoarse;
  if (depth * (1. - texelFetch(uStill, ivec2(at), 0).a / uLens) > uFocus) discard; // something stands in front of it
  return vec4(max(develop(c, at / vec2(textureSize(uStill, 0))), 0.), 1.);
}
#else
vec4 shine(vec3 c, float depth) { return vec4(c, 1.); }
#endif
`;

const PULSE = /* glsl */ `
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

// Packets of light on the lanes of the tunnels: a thin thread in a glow, with a round head. s counts along the lane, x to its side.
vec3 packet(float s, float seed, float x) {
  float gap = 11. + seed * 7., run = uTime * (7.5 + seed * 2.) + seed * 700. - s + .8, id = floor(run / gap), kind = mod(id * 7. + floor(seed * 64. + .5) * 11., 17.);
  if (kind < 4.) return vec3(0.); // the check point has stopped the bad ones
  float k = run - id * gap - .8, b = max(k, 0.), d = x * x + (k - b) * (k - b);
  vec3 hue = kind < 7. ? ICE : vec3(1., .58, .2);
  return (hue + .3) * exp(-d * 400. - b * 2.6) * 8. + hue * (exp(-d * 60.) * 1.6 + exp(-d * 8.) * .9) * exp(-b);
}
`;

/* ------------------------------------------------------------------ parts */

export const partVertex = /* glsl */ `
precision highp float;
attribute float partMat, partAo;
attribute vec4 at;    // x, lift, z, turn
attribute vec2 more;  // scale, seed
varying vec3 vP, vN, vL;
varying vec4 vInfo;   // material, occlusion, seed, depth
#ifdef HALL
uniform float uFlip;
#endif
void main() {
  float c = cos(at.w), s = sin(at.w);
  mat3 turn = mat3(c, 0., -s, 0., 1., 0., s, 0., c);
  vL = position.xyz / 2000.;
  vP = turn * vL * more.x + at.xyz;
  vN = turn * normal.xyz;
  vec3 p = vP;
#ifdef HALL
  if (uFlip > .5) p.y = 2. * (${FLOOR.toFixed(2)}) - p.y;
#endif
  vec4 v = viewMatrix * vec4(p, 1.);
  vInfo = vec4(partMat, partAo, more.y, -v.z);
  gl_Position = projectionMatrix * v;
}
`;

export const partFragment = /* glsl */ `
${COMMON}${PULSE}${SHINE}
varying vec3 vP, vN, vL;
varying vec4 vInfo;

void main() {
  int m = int(vInfo.x + .5);
  vec3 N = normalize(vN);
  float grain = texture2D(uNoise, vL.xz * .9 + vL.y * .37).r - .5;
  Skin s = Skin(vec3(.022), vec3(.04), .5);                                      // epoxy
  vec3 glow = vec3(0.), run = vec3(0.); // light that stays, and light that moves
  if (m == 0) {
    vec3 fine = texture2D(uNoise, vL.xy * 1.9 + vL.z * 2.3).rgb - .5;
    s.rough += grain * .16;
    s.base *= .8 + grain * .8;
    N = normalize(N + fine * .09);
  }
  else if (m == 1) {                                                             // gold
    s = Skin(vec3(0.), GOLD, .26 + grain * .07);
    N = normalize(N + (texture2D(uNoise, vL.xy * .35 + vL.z).rgb - .5) * .016);
#ifdef NAME
    if (abs(vL.z) > .67) {                                                       // circuits are engraved into its front
      vec2 q = vL.xy / .19, id = floor(q) + floor(vP.y - vL.y + .5) * 9., f = fract(q) - .5;
      float h = hash(id), w = fwidth(q.y), d;
      if (h < .36) d = abs(abs(f.x + f.y) - .5) * .7071;
      else if (h < .72) d = abs(abs(f.x - f.y) - .5) * .7071;
      else { if (h < .86) f = f.yx; d = min(abs(f.x), abs(length(vec2(abs(f.y) - .3, f.x)) - .1)); }
      float line = smoothstep(.055 + w, .055 - w, d) * clamp(1.6 - w * 5., 0., 1.);
      float at = fract(dot(q, vec2(.055, .035)) + hash(floor(id / 3.)) * .22 - uTime * .16);
      s.f0 *= 1. - line * .66;
      run = vec3(1., .80, .50) * line * 7. * exp(-(1. - at) * 9.);
    }
#endif
  }
  else if (m == 2) s = Skin(vec3(0.), vec3(.62, .61, .60), .3 + grain * .1);     // steel
  else if (m == 3) s = Skin(vec3(.075, .062, .052), vec3(.045), .55);            // ceramic
  else if (m == 4) s = Skin(vec3(.007), vec3(.045), .2 + grain * .05);           // gloss
  else if (m == 5) s = Skin(vec3(.3, .29, .27), vec3(.03), .7);                  // ink
  else if (m == 8) s = Skin(vec3(0.), vec3(.42, .42, .43), .42 + grain * .1);    // aluminium
  else if (m == 6) {                                                             // light
    s = Skin(vec3(.3), vec3(.04), .3);
#ifdef HALL
    // Every lamp on a server blinks for itself. A request that runs past wakes them all.
    float id = hash(floor(vL.xy * 41.) + vInfo.z * 57.), near = distance(vP, uAsk.xyz);
    float on = step(.35, fract(id * 7.)), blink = (1. - on) * step(.4, fract(uTime * (.4 + 2.6 * id) + id * 9.));
    vec3 hue = mix(vec3(1., .66, .28), id > .86 ? vec3(.5, .75, 1.) : vec3(1., .8, .5), step(.6, id));
    glow = hue * on * (1.2 + 4. * id);
    run = hue * (blink * (2. + 5. * id) + 14. * min(uAsk.w, 1.) * exp(-near * near * .5));
#else
    glow = vec3(1., .62, .26) * 2.;
    run = vec3(1., .62, .26) * (3. + 3. * sin(uTime * (1. + vInfo.z * 3.) + vInfo.z * 40.));
#endif
  } else if (m == 10) {                                                          // strips of light
    s = Skin(vec3(.2), vec3(.04), .3);
#ifdef HALL
    float near = distance(vP, uAsk.xyz);
    glow = vP.y - FLOOR > 5. ? vec3(1., .84, .62) * 7. : vec3(1., .66, .3) * .55;
    run = vP.y - FLOOR > 5. ? vec3(0.) : vec3(1., .66, .3) * 12. * min(uAsk.w, 1.) * exp(-near * near * .16);
#else
    // Those in the arches wake up as the visitor comes near. The letters bring their own strength.
    glow = vec3(1., .68, .32) * (vInfo.z > 1. ? vInfo.z - 1. : .25 + 5. * smoothstep(13., 3., vInfo.w + sin(vInfo.z * 40.)));
#ifndef NAME
    // On the graduation cap light runs from the middle outwards, through the arches it runs along the street.
    float at = vInfo.z > 1. ? fract(uTime * .45 - length(vL.xz) * .9) * 5. : fract((uTime * 11. + vP.z) / 38.) * 16.;
    run = vec3(1., .74, .42) * 4.5 * exp(-at);
#endif
#endif
  }
#ifdef LIVE
  if (run.r < .01) discard;
#ifdef HALL
  if (uFlip > .5) run *= .3;
#endif
  gl_FragColor = shine(run * uOn, vInfo.w - .06);
#else
  s.rough = clamp(s.rough, .08, .9);
  vec3 c = light(s, vP, N, vInfo.y, vec3(1.));
  float w = wave(vP);
  c += (m == 1 ? GOLD * 2.4 : GOLD * .05) * w + (glow + run * (1. - uRest)) * uOn;
  float b = blur(vInfo.w);
#ifdef HALL
  if (uFlip > .5) b = max(b, .1 + (vP.y - FLOOR) * .09); // the floor is not a perfect mirror
#endif
  gl_FragColor = vec4(haze(c, vP), b);
#endif
}
`;

/* ------------------------------------------------------------------ traces */

export const traceVertex = /* glsl */ `
precision highp float;
attribute vec4 a, b, c;
varying vec3 vP, vN;
varying vec4 vRun;    // s, seed, kind, gold
varying vec2 vAcross; // offset from the middle, depth
void main() {
  vec2 p0 = a.xy / 200., p1 = a.zw / 200.;
  p0.y += 72.; p1.y += 72.;
  vec2 d = p1 - p0;
  float len = length(d);
  d /= len;
  vec2 r = vec2(d.y, -d.x);
  float w = b.z / 20000.;
  float k = position.y, o = sign(k) * (abs(k) > 1. ? w + .045 : w);
  float shift = position.x < .5 ? o * b.x / 16000. : -o * b.y / 16000.;
  vec2 p = mix(p0, p1, position.x) + r * o + d * shift;
  vP = vec3(p.x, abs(k) > 1. ? .004 : .03, -p.y);
  vec2 n = abs(k) > 1. ? vec2(sign(k) * .8, .6) : vec2(sign(k) * .22, .97);
  vN = normalize(vec3(r.x * n.x, n.y, -r.y * n.x));
  vRun = vec4(b.w / 100. + position.x * len + shift, c.y / 32767., c.z, c.w);
  vec4 v = viewMatrix * vec4(vP, 1.);
  vAcross = vec2(o, -v.z);
  gl_Position = projectionMatrix * v;
}
`;

export const traceFragment = /* glsl */ `
${COMMON}
varying vec3 vP, vN;
varying vec4 vRun;
varying vec2 vAcross;
void main() {
  vec3 lit = baked(vP);
  float n = texture2D(uNoise, vP.xz * .7).g - .5;
  Skin s = Skin(vec3(.012, .010, .009), vec3(.07, .06, .05), .3);
  if (vRun.w > .5) s = Skin(vec3(.02, .013, .005), GOLD * .92, .3 + n * .12);
  vec3 c = light(s, vP, normalize(vN), .35 + .65 * lit.g, lit);
  c += GOLD * wave(vP) * (vRun.w > .5 ? 2.6 : .5);
  gl_FragColor = vec4(haze(c, vP), blur(vAcross.y));
}
`;

/* ------------------------------------------------------------------ print: names on chips, marks on the board, the coat of a capacitor */

export const printVertex = /* glsl */ `
precision highp float;
attribute vec4 at;   // place, turn
attribute vec4 box;  // width, height, corner in the sheet
attribute vec4 more; // size in the sheet, strength (negative: dark ink), 1 = stands upright and faces the visitor
varying vec3 vP, vN;
varying vec3 vUv;
varying float vDepth;
void main() {
  float c = cos(at.w), s = sin(at.w);
  vec2 q = position.xy * box.xy * .5;
  vP = at.xyz + (more.w > .5 ? vec3(c * q.x, q.y, -s * q.x) : vec3(c * q.x - s * q.y, 0., -s * q.x - c * q.y));
  vN = more.w > .5 ? vec3(s, 0., c) : vec3(0., 1., 0.);
  vUv = vec3(box.zw + uv * more.xy, more.z);
  vec4 v = viewMatrix * vec4(vP, 1.);
  vDepth = -v.z;
  gl_Position = projectionMatrix * v;
}
`;

export const printFragment = /* glsl */ `
${COMMON}
uniform sampler2D uMap;
varying vec3 vP, vN;
varying vec3 vUv;
varying float vDepth;
void main() {
  float ink = texture2D(uMap, vUv.xy).r;
  if (ink < .02) discard;
  vec3 c = light(Skin(vUv.z < 0. ? vec3(.008) : vec3(.62, .60, .56), vec3(.03), .6), vP, vN, 1., mix(vec3(1.), baked(vP), step(vP.y, .1)));
  gl_FragColor = vec4(haze(c + GOLD * wave(vP), vP), ink * abs(vUv.z));
}
`;

export const coatVertex = /* glsl */ `
precision highp float;
attribute vec4 at;
attribute vec2 more;
varying vec3 vP, vN;
varying vec2 vUv;
varying float vDepth;
void main() {
  float a = at.w + (more.y - .5) * 1.5, c = cos(a), s = sin(a);
  mat3 turn = mat3(c, 0., -s, 0., 1., 0., s, 0., c);
  vP = turn * position * more.x + at.xyz;
  vN = turn * normal;
  vUv = uv;
  vec4 v = viewMatrix * vec4(vP, 1.);
  vDepth = -v.z;
  gl_Position = projectionMatrix * v;
}
`;

export const coatFragment = /* glsl */ `
${COMMON}
uniform sampler2D uMap;
varying vec3 vP, vN;
varying vec2 vUv;
varying float vDepth;
void main() {
  float ink = texture2D(uMap, vUv).r, n = texture2D(uNoise, vUv * vec2(9., 5.)).r - .5;
  Skin s = Skin(vec3(.006, .0055, .006), vec3(.05), .2 + n * .05);
  if (ink > .5) s = Skin(vec3(.02, .013, .005), GOLD * .95, .32 + n * .1);
  gl_FragColor = vec4(haze(light(s, vP, normalize(vN), .5 + .5 * smoothstep(0., .25, vUv.y), vec3(1.)), vP), blur(vDepth));
}
`;

/* ------------------------------------------------------------------ packets of light that run along the traces */

export const packetVertex = /* glsl */ `
precision highp float;
attribute vec4 from, to; // the lit piece of a trace: its two ends, and how far behind the head they are
attribute vec4 hue;      // colour, half width
uniform float uLens, uFocus;
uniform vec2 uSize;      // of the picture, in pixels
varying vec4 vAt;        // along the piece, to the side, half width, blur
varying vec4 vRun;       // length of the piece, how far its end is behind the head, 1 = seen from the side and 0 = from its end, depth
varying vec3 vHue;
void main() {
  vec4 a = viewMatrix * vec4(from.xyz, 1.), b = viewMatrix * vec4(to.xyz, 1.);
  float behind = to.w;
  // Never behind the camera.
  if (hue.w == 0. || a.z > -.2 && b.z > -.2) { gl_Position = vec4(2., 2., 2., 1.); return; }
  if (a.z > -.2) a = mix(b, a, (b.z + .2) / (b.z - a.z));
  if (b.z > -.2) { float t = (a.z + .2) / (a.z - b.z); b = mix(a, b, t); behind = mix(from.w, to.w, t); }
  float len = distance(a.xyz, b.xyz), end = position.x * 2. - 1.;
  vec3 d = (b.xyz - a.xyz) / max(len, 1e-3), p = mix(a.xyz, b.xyz, position.x);
  float px = -p.z / (projectionMatrix[1][1] * uSize.y * .5), soft = px * .4;
#ifdef LIVE
  soft += px * uSize.y * .013 * min(uLens * abs(1. + uFocus / p.z), 1.); // the lens has already blurred the picture below
#endif
  float wide = (hue.w + soft) * 7., flat_ = max(length(cross(d, normalize(p))), .15), over = min(wide / flat_, -p.z * .4);
  p += d * over * end;
  vAt = vec4(position.x * len + over * end, position.y * wide, hue.w, soft);
  p += normalize(cross(d, p)) * vAt.y;
  vRun = vec4(len, behind, flat_, -p.z - .25);
  vHue = hue.rgb;
  gl_Position = projectionMatrix * vec4(p, 1.);
  // It lies on the board, and the board must not cut it.
  vec4 near = projectionMatrix * vec4(p.xy, p.z + .25 + wide * .5, 1.);
  gl_Position.z = near.z / near.w * gl_Position.w;
}
`;

export const packetFragment = /* glsl */ `
precision highp float;
uniform float uOn, uLens, uFocus;
varying vec4 vAt, vRun;
varying vec3 vHue;
${SHINE}
void main() {
  float s = clamp(vAt.x, 0., vRun.x), k = vRun.x + vRun.y - s, w = vAt.z * .6 + vAt.w;
#ifdef FLY
  k *= 4. / max(vRun.x, 1.); // a single light: its trail is as long as the piece
#endif
  // Distances as the eye sees them: from the lit piece, and from the head.
  float x = length(vec2((vAt.x - s) * vRun.z, vAt.y)) / w, r = length(vec2((vRun.x + vRun.y - vAt.x) * vRun.z, vAt.y)) / w;
  float edge = max(1. - x * w / (vAt.z + vAt.w) / 7., 0.), end = max(1. - k / 4., 0.), glow = 1. / (1. + x * x * .55);
  // A thin white-hot thread that cools down behind the head, in a glow of its own colour.
  vec3 c = (vHue + .3) * exp(-x * x) * 8. * exp(-k * 2.6) + vHue * (glow * glow * 2.6 * exp(-k * .75) + 1.5 / (1. + r * r * .35));
  c *= edge * end * end * uOn * min(1., 1.4 * vAt.z / w);
#ifdef FLY
  c /= 1. + c; // it is drawn on the finished picture
#endif
  gl_FragColor = shine(c, vRun.w);
}
`;

/* ------------------------------------------------------------------ vias, dots and pads */

export const viaVertex = /* glsl */ `
precision highp float;
attribute vec4 a; // x, n, radius, kind
varying vec3 vP;
varying vec2 vUv;
varying vec3 vInfo; // radius, kind, depth
void main() {
  float r = a.z / 10000.;
  vec2 size = a.w == 2. ? vec2(r, 1.25) : vec2(r * 1.15);
  vUv = position.xy;
  vP = vec3(a.x / 200. + position.x * size.x, .009, -(a.y / 200. + 72.) - position.y * size.y);
  vec4 v = viewMatrix * vec4(vP, 1.);
  vInfo = vec3(r, a.w, -v.z);
  gl_Position = projectionMatrix * v;
}
`;

export const viaFragment = /* glsl */ `
${COMMON}
varying vec3 vP;
varying vec2 vUv;
varying vec3 vInfo;
void main() {
  float d = length(vUv) * 1.15, w = fwidth(d);
  float kind = floor(vInfo.y + .5);
  float a = kind == 2. ? 1. : smoothstep(1. + w, 1. - w, d);
  float hole = kind == 0. ? smoothstep(.46 - w, .46 + w, d) : 1.;
  vec3 lit = baked(vP);
  Skin s = Skin(vec3(.02, .013, .005), GOLD * (kind == 1. ? .35 : .95), .3);
  if (kind == 3.) s = Skin(vec3(.012, .010, .009), vec3(.07, .06, .05), .3);
  vec3 c = light(s, vP, normalize(vec3(vUv.x * .3, 1., -vUv.y * .3)), .4 + .6 * lit.g, lit);
  gl_FragColor = vec4(haze((c + GOLD * wave(vP) * 2.) * hole, vP), a);
}
`;

/* ------------------------------------------------------------------ the bare board */

export const boardVertex = /* glsl */ `
precision highp float;
varying vec3 vP;
varying float vDepth;
void main() {
  vP = position;
  vec4 v = viewMatrix * vec4(position, 1.);
  vDepth = -v.z;
  gl_Position = projectionMatrix * v;
}
`;

export const boardFragment = /* glsl */ `
${COMMON}${PULSE}
varying vec3 vP;
varying float vDepth;
void main() {
  if (min(distance(vP.xz, vec2(0., -63.)), distance(vP.xz, vec2(0., -80.))) < 3.) discard; // the two holes
  vec3 lit = baked(vP);
  vec2 n = texture2D(uNoise, vP.xz * .35).rg + texture2D(uNoise, vP.zx * .083).gb - 1.;
  // Copper lies under the black coat: hairlines that run in one of four directions, field by field.
  vec2 field = vP.xz / 2.9 + n * .02, f = abs(fract(field) - .5);
  float h = hash(floor(field)), turn = floor(h * 4.) * .7854, u = (vP.x * cos(turn) + vP.z * sin(turn)) / .115, w = fwidth(u);
  float side = fract(u) - .5, there = step(.3, fract(h * 17.)) * step(max(f.x, f.y), .465) * clamp(2. - w * 5., 0., 1.);
  float copper = smoothstep(.27 + w, .27 - w, abs(side)) * there, edge = smoothstep(.1 + w, 0., abs(abs(side) - .27)) * there * sign(side);
  vec3 N = normalize(vec3(n.x * .05 + edge * cos(turn) * .35, 1., n.y * .05 + edge * sin(turn) * .35));
  vec3 c = light(Skin(mix(vec3(.004, .0045, .006), vec3(.016, .0115, .007), copper), vec3(.03), .24 + n.x * .08 + copper * .06), vP, N, .3 + .7 * lit.g, lit) * (.2 + .6 * copper);
  gl_FragColor = vec4(haze(c + GOLD * wave(vP) * .03, vP), blur(vDepth));
}
`;

/* ------------------------------------------------------------------ displays */

export const pictureVertex = /* glsl */ `
precision highp float;
varying vec3 vP, vN;
varying vec2 vUv;
varying float vDepth;
void main() {
  vUv = uv;
  vP = (modelMatrix * vec4(position, 1.)).xyz;
  vN = mat3(modelMatrix) * vec3(0., 0., 1.);
  vec4 v = viewMatrix * vec4(vP, 1.);
  vDepth = -v.z;
  gl_Position = projectionMatrix * v;
}
`;

export const pictureFragment = /* glsl */ `
${COMMON}
uniform sampler2D uMap;
uniform float uShow, uGain;
varying vec3 vP, vN;
varying vec2 vUv;
varying float vDepth;
void main() {
  vec3 c = texture2D(uMap, vUv).rgb;
  // Switches on like a real panel: a bright line that opens.
  float open = smoothstep(0., .7, uShow), y = abs(vUv.y - .5) * 2.;
  float on = smoothstep(open + .02, open - .02, y) * smoothstep(0., .25, uShow);
  c = c * c * (uGain < 1. ? vec3(1., .9, .74) : vec3(1.)) * uGain * on + vec3(1., .9, .75) * exp(-abs(y - open) * 40.) * (1. - uShow) * step(.01, uShow) * 2.;
  vec3 V = normalize(cameraPosition - vP);
  c += studio(vP, reflect(-V, vN), .12) * .035 * uOn;
  gl_FragColor = vec4(haze(c, vP), blur(vDepth));
}
`;

/* ------------------------------------------------------------------ names on the skill chips */

export const labelVertex = /* glsl */ `
precision highp float;
attribute vec4 at;   // x, z, row in the atlas, index
varying vec2 vUv;
varying vec3 vP;
varying float vHeat;
uniform float uRows, uShadow, uRest, uHeat[COUNT];
void main() {
  vec2 size = mix(vec2(1.36, .42), vec2(2.5, 1.9), uShadow);
  vUv = uShadow > .5 ? uv : vec2(uv.x, 1. - (at.z + 1. - uv.y) / uRows);
  vHeat = uHeat[int(at.w + .5)];
  vP = vec3(at.x + position.x * size.x, mix(.545 + vHeat * LIFT * (1. - uRest), .012, uShadow), at.y - position.y * size.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}
`;

export const labelFragment = /* glsl */ `
${COMMON}${SHINE}
uniform sampler2D uMap;
uniform float uShadow;
varying vec2 vUv;
varying vec3 vP;
varying float vHeat;
void main() {
  if (uShadow > .5) {
    vec2 d = smoothstep(vec2(1.), vec2(.5), abs(vUv * 2. - 1.));
    gl_FragColor = vec4(vec3(0.), d.x * d.y * .85);
    return;
  }
  float ink = texture2D(uMap, vUv).r;
  float hot = max(vHeat, min(wave(vP), 1.));
#ifdef LIVE
  if (hot * ink < .01) discard;
  gl_FragColor = shine(vec3(3.4, 1.75, .45) * hot * ink, 0.);
#else
  gl_FragColor = vec4(mix(vec3(.62, .60, .56), vec3(3.4, 1.75, .45), hot * (1. - uRest)) * uOn, ink);
#endif
}
`;

/* ------------------------------------------------------------------ floating sparks */

export const sparkVertex = /* glsl */ `
precision highp float;
attribute vec4 seed;
uniform float uTime, uLens, uFocus, uEdge, uBurst, uPanelOn;
uniform vec2 uSize;          // of the picture, in pixels
uniform vec3 uAround, uMove; // the camera and how far it came in this frame
varying vec2 vAt;            // pixels from the middle
varying vec4 vInfo;          // half length of the streak, radius, strength, blur
void main() {
  vec3 p;
  float power;
  if (seed.w < .7) {
    // Dust that drifts around the camera.
    vec3 room = vec3(26., 9., 26.);
    p = seed.xyz * room + vec3(sin(uTime * .11 + seed.x * 40.), uTime * .12, cos(uTime * .09 + seed.y * 40.)) * vec3(1.5, 1., 1.5);
    p = uAround + mod(p - uAround, room) - room * .5;
    power = (.06 + .15 * fract(seed.w * 91.)) * max(1. - uPanelOn * 3., 0.);
    if (uAround.y > -1.) power *= step(.05, p.y);
    else if (uAround.z < -116.) power *= smoothstep(-152., -147., uAround.z);
    // In the tunnels and in the hall it stays between the walls.
    else power *= step(abs(p.x), 2.3) * step(${(FLOOR + 0.1).toFixed(2)}, p.y) * step(p.y, ${(FLOOR + 4.7).toFixed(2)}) * step(p.z, -84.) * step(uAround.z, -76.);
  } else {
    // Signals that leave the board at its edge.
    float t = fract(uTime * (.035 + seed.y * .05) + seed.x);
    p = vec3((floor(seed.z * 44.) - 21.5) * .62, .3, -uEdge);
    p += vec3((seed.x - .5) * 26. * t * t, (3. + seed.y * 12.) * t * t + sin(t * 9. + seed.x * 20.) * .4 * t, -34. * t);
    power = smoothstep(0., .04, t) * (1. - t) * (1.1 + uBurst * 4.) * smoothstep(24., 15., uEdge + uAround.z) * step(-1., uAround.y);
  }
  vec4 v = viewMatrix * vec4(p, 1.), w = viewMatrix * vec4(p + uMove * .7, 1.);
  vec4 a = projectionMatrix * v, b = projectionMatrix * w;
  if (power <= 0. || a.w < .25 || b.w < .25) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec2 from = a.xy / a.w * uSize * .5, way = b.xy / b.w * uSize * .5 - from;
  float len = min(length(way), uSize.y * .3);
  vec2 dir = len > .5 ? normalize(way) : vec2(1., 0.);
  // The same lens as the picture, but every spark draws its own round blur.
  float dot = max(uSize.y * projectionMatrix[1][1] * .25 * (.05 + .05 * seed.y) / a.w, .8);
  float disc = uSize.y * .018 * min(uLens * abs(1. - uFocus / a.w), 1.);
  float r = dot + disc;
  vInfo = vec4(len * .5, r, power * mix(1., dot / r * 1.6, disc / r) * smoothstep(.3, 1.2, a.w) * mix(1., r / (r + len * .5), .6), disc / r);
  vAt = position.xy * vec2(len * .5 + r, r);
  vec2 q = from + dir * (len * .5 + vAt.x) + vec2(-dir.y, dir.x) * vAt.y;
  gl_Position = vec4(q / uSize * 2., 0., 1.);
}
`;

export const sparkFragment = /* glsl */ `
precision highp float;
uniform float uOn, uDim;
varying vec2 vAt;
varying vec4 vInfo;
void main() {
  float d = length(vec2(max(abs(vAt.x) - vInfo.x, 0.), vAt.y)) / vInfo.y;
  float disc = smoothstep(1., .82, d) * (.55 + .45 * d * d), glow = smoothstep(1., .1, d);
  gl_FragColor = vec4(vec3(1., .74, .42) * vInfo.z * uOn * (1. - uDim) * 1.6 * mix(glow, disc, vInfo.w), 1.);
}
`;

/* ------------------------------------------------------------------ the night behind everything */

export const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = transpose(mat3(viewMatrix)) * (inverse(projectionMatrix) * vec4(position.xy, 1., 1.)).xyz;
  gl_Position = vec4(position.xy, 1., 1.);
}
`;

export const skyFragment = /* glsl */ `
${COMMON}
varying vec3 vDir;
void main() { gl_FragColor = vec4(sky(normalize(vDir)) * uOn, clamp(uLens, 0., 1.)); }
`;

/* ------------------------------------------------------------------ the shield: a dome of light */

const DOME = /* glsl */ `
uniform vec3 uDome;     // middle and radius
uniform vec4 uHit[6];   // the simulated attack: place, seconds since the hit
uniform float uGuard;   // 1 while the shield holds against it
uniform vec3 uDead[12]; // bad packets that ended at the foot of the dome: x, z, how far they would have run since. The list ends with a negative one.
varying vec3 vP, vCorner, vCells, vFlash;
varying float vDepth;
`;

export const shieldVertex = /* glsl */ `
${DOME}
attribute vec3 corner, cells, middle; // the same cells and middle in all corners of a triangle
uniform float uTime;
void main() {
  vP = position;
  vCorner = corner;
  vCells = cells;
  // Some of the cells that face the visitor flash now and then.
  vec3 flash = max(5. * sin(uTime * (.6 + cells) + cells * 60.) - 4., 0.) * step(cells, vec3(.6));
  vFlash = flash * flash * step(0., dot(middle - vec3(uDome.x, 0., -uDome.y), cameraPosition - middle));
  bool dark = middle.y < -1.5;
#ifdef LIVE
  // Triangles without light are left out: a processor would spend most of its time on them.
  dark = dark || uGuard <= 0. && vFlash == vec3(0.) && abs(middle.y - mod(uTime * 2.2, 26.)) > 3.;
  for (int i = 0; i < 12; i++) {
    if (uDead[i].z < 0.) break;
    if (distance(middle, vec3(uDead[i].x, .1, uDead[i].y)) < uDead[i].z * .45 + 2.5) dark = false;
  }
  for (int i = 0; i < 6; i++) if (uHit[i].w > 0.) dark = false;
#endif
  if (dark) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec4 v = viewMatrix * vec4(position, 1.);
  vDepth = -v.z;
  gl_Position = projectionMatrix * v;
}
`;

export const shieldFragment = /* glsl */ `
${COMMON}${SHINE}${DOME}
void main() {
  if (vP.y < 0.) discard;
  // The corners of the triangles are the middles of six-sided cells.
  float top = max(vCorner.x, max(vCorner.y, vCorner.z)), low = min(vCorner.x, min(vCorner.y, vCorner.z));
  float d = top * 2. + low - 1., w = fwidth(d);
  float line = smoothstep(.07 + w, .07 - w * .5, d);
  vec3 own = step(vec3(top), vCorner);
  float cell = dot(own, vCells);

  // Light that moves: a ring that climbs, cells that flash, packets that die at the foot of the dome, and the attack.
  float scan = vP.y - mod(uTime * 2.2, 26.);
  vec3 run = GOLD * (line * (abs(scan) < 2. ? 1.2 * exp(-scan * scan * 2.) : 0.) + dot(own, vFlash) * .14);
  for (int i = 0; i < 12; i++) {
    if (uDead[i].z < 0.) break;
    float r = distance(vP, vec3(uDead[i].x, .1, uDead[i].y)), far = r - uDead[i].z * .45;
    if (r < 6.) run += vec3(1., .11, .06) * exp(-uDead[i].z * .4) * (exp(-far * far * 6.) * (.06 + 2.2 * line) + exp(-r * r * 2.) * 1.2);
  }
  for (int i = 0; i < 6; i++) {
    if (uHit[i].w <= 0.) continue;
    float age = uHit[i].w, r = distance(vP, uHit[i].xyz), far = r - age * 5.5;
    run += vec3(1., .12, .06) * ((exp(-far * far * .9) * (.12 + 4. * line + step(.6, cell) * .5) + exp(-r * r * .35) * (.3 + 2.5 * line)) * exp(-age * 1.1) + exp(-r * r * 2.) * 9. * exp(-age * 5.));
  }
  run += GOLD * uGuard * (line * 2.2 + .12 + .3 * step(.7, cell));

  // It lets the visitor through: the cells open around the camera.
  float shell = distance(cameraPosition, vec3(uDome.x, 0., -uDome.y)) - uDome.z;
  float open = smoothstep(8., .8, abs(shell)), ring = distance(vP, cameraPosition) - 3.4 * open - abs(shell) * open - (cell - .5) * .8, there = smoothstep(-.1, .2, ring);
#ifdef LIVE
  run *= there;
  if (run.r < .012) discard;
  gl_FragColor = shine(run * uOn, vDepth);
#else
  vec3 N = normalize(vP - vec3(uDome.x, 0., -uDome.y)), V = normalize(cameraPosition - vP);
  float rim = pow(1. - abs(dot(N, V)), 3.);
  vec3 c = GOLD * (rim * (.22 + 1.1 * line) + line * (.07 + .4 * exp(-vP.y * .4)) + .8 * exp(-vP.y * 5.));
  c = (c + run * (1. - uRest)) * there + GOLD * 2.4 * open * exp(-ring * ring * 14.) * (.25 + line);
  gl_FragColor = vec4(c * uOn, 1.);
#endif
}
`;

/* ------------------------------------------------------------------ the tunnels */

export const tubeVertex = /* glsl */ `
varying vec3 vP, vN;
varying vec2 vUv;
varying float vDepth;
uniform float uLength;
void main() {
  vP = (modelMatrix * vec4(position, 1.)).xyz;
  vN = -normal;
  vUv = vec2(uv.x * uLength, uv.y);
  vec4 v = viewMatrix * vec4(vP, 1.);
  vDepth = -v.z;
  gl_Position = projectionMatrix * v;
}
`;

export const tubeFragment = /* glsl */ `
${COMMON}${PULSE}
varying vec3 vP, vN;
varying vec2 vUv;
varying float vDepth;
const float GAP = 2.4;
// Rings of light around the tunnel; w is the blur of a reflection.
float ring(float s, float w) {
  float d = abs(fract(s / GAP) - .5) * GAP;
  return exp(-d * d / (w * w)) * (.05 / w);
}
void main() {
  float s = vUv.x, d = abs(fract(s / GAP) - .5) * GAP;
  vec3 N = normalize(vN), V = normalize(cameraPosition - vP);
  vec3 px = dFdx(vP), py = dFdy(vP);
  vec2 ux = dFdx(vUv), uy = dFdy(vUv);
  vec3 T = normalize((px * uy.y - py * ux.y) * sign(ux.x * uy.y - uy.x * ux.y));
  float band = smoothstep(.46, .44, d) - smoothstep(.09, .07, d);                // gold on both sides of a lamp
  float groove = smoothstep(.03, .0, abs(d - .46)) + smoothstep(.03, 0., abs(d - 1.0)) * .7;
  float n = texture2D(uNoise, vec2(s * .4, vUv.y * 9.)).r - .5;
  // Twelve lanes run down the wall.
  float q = vUv.y * 12., k = floor(q), x = (fract(q) - .5) * 1.57;
  float lane = smoothstep(.055, .045, abs(x)), seam = smoothstep(.76, .775, abs(x));
  Skin skin = Skin(vec3(.02), vec3(.045), .36 + n * .2);
  if (max(band, lane) > .5) skin = Skin(vec3(0.), GOLD * .95, .26 + n * .16);
  N = normalize(N + T * (smoothstep(.03, 0., abs(d - .44)) * .5 * sign(fract(s / GAP) - .5)));
  vec3 R = reflect(-V, N);
  float along = dot(R, T), t = 6. * max(dot(R, N), .02) / max(1. - along * along, .02);
  float nv = max(dot(N, V), .03);
  vec3 F = skin.f0 + (max(vec3(1. - skin.rough), skin.f0) - skin.f0) * pow(1. - nv, 5.);
  float lamps = ring(s + t * along, .06 + skin.rough * t * .35);
  vec3 c = F * (vec3(1., .72, .40) * (lamps * 22. + .10) + COOL * .05 * max(N.y, 0.));
  c += skin.base * vec3(1., .78, .5) * (2.6 * exp(-d * d * 1.6) + .2);
  c *= 1. - .8 * min(groove + seam * .6, 1.);
  c += vec3(1., .72, .40) * smoothstep(.075, .055, d) * 6.5;
  c += packet(s, (mod(k, 12.) * 5. + 3.) / 64., x);
  c = mix(vec3(1., .62, .30) * .02, c, exp(-vDepth * .028));
  gl_FragColor = vec4(c, blur(vDepth));
}
`;

/* ------------------------------------------------------------------ the server hall: its floor */

export const floorFragment = /* glsl */ `
${COMMON}
varying vec3 vP;
varying float vDepth;
void main() {
  vec3 V = normalize(cameraPosition - vP);
  vec2 g = abs(fract(vP.xz / vec2(1.3, 1.03) + .5) - .5);
  float w = fwidth(vP.z) * 1.2, line = max(smoothstep(.492 - w, .496, g.x), smoothstep(.49 - w, .496, g.y));
  float n = texture2D(uNoise, vP.xz * .11).g + texture2D(uNoise, vP.xz * .9).b - 1.;
  float mirror = (.10 + .72 * pow(1. - V.y, 2.5)) * (1. - line * .7) * (1. + n * .25);
  mirror *= smoothstep(-83.5, -84., vP.z);
  float there = smoothstep(-76.5, -82., vP.z);
  vec3 l = uAsk.xyz - vP;
  vec3 c = vec3(.012, .012, .014) * (1.2 + n * .6) + GOLD * uAsk.w * .05 / (.3 + dot(l, l));
  vec3 R = reflect(-V, vec3(0., 1., 0.));
  c += GOLD * uAsk.w * 2.4 * pow(max(dot(R, normalize(l)), 0.), 260.);
  gl_FragColor = vec4(haze(c, vP), 1.) * (1. - mirror) * there;
}
`;

/* ------------------------------------------------------------------ the neural network */

/** One brightness per input, neuron and digit. */
const ACT = /* glsl */ `
precision highp float;
uniform float uTurn, uRest;
mat3 turned() { float c = cos(uTurn), s = sin(uTurn); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
uniform highp sampler2D uAct;
float act(float i) {
  float v = texelFetch(uAct, ivec2(int(i + .5), 0), 0).r;
#ifndef LIVE
  v *= 1. - uRest;
#endif
  return v;
}
`;

export const tileVertex = /* glsl */ `
${ACT}
attribute vec4 at;   // x, y, z, index
varying vec3 vL, vN, vV;
varying float vAct, vDepth;
void main() {
  vL = position;
  vN = normal;
  vAct = act(at.w);
  // The picture falls apart where the visitor flies through it.
  float close = smoothstep(7., 1.5, cameraPosition.z - at.z);
  vec3 p = turned() * (position * (1. - close * .4) + vec3(0., 0., vAct * .14)) + at.xyz;
  p.xy += normalize(at.xy - cameraPosition.xy + .01) * close * (2.2 + 2. * fract(at.w * .37));
  p.z += close * (fract(at.w * .61) - .5) * 3.;
  vV = (cameraPosition - p) * turned();
  vec4 v = viewMatrix * vec4(p, 1.);
  vDepth = -v.z;
  gl_Position = projectionMatrix * v;
}
`;

export const tileFragment = /* glsl */ `
${COMMON}${SHINE}
varying vec3 vL, vN, vV;
varying float vAct, vDepth;
void main() {
  vec3 V = normalize(vV);
  float edge = max(abs(vL.x), abs(vL.y)) / .2, front = step(.5, vN.z);
  float cut = (abs(vL.x) + abs(vL.y)) / .2;
  if (cut > 1.72) discard;
  float rim = max(smoothstep(.86, .92, edge), smoothstep(1.5, 1.56, cut)) * front;
  vec3 on = mix(vec3(1., .66, .30), vec3(1., .86, .66), vAct) * vAct * vAct * (front > .5 ? 5. : 1.6);
#ifdef LIVE
  if (vAct < .02) discard;
  gl_FragColor = shine(on, vDepth - .3);
#else
  vec3 c = vec3(.004) + GOLD * (.05 + .16 * rim) * (.3 + pow(1. - abs(dot(vN, V)), 3.));
  c += GOLD * rim * .10;
  gl_FragColor = vec4((c + on) * uOn, blur(vDepth));
#endif
}
`;

export const nodeVertex = /* glsl */ `
${ACT}
attribute vec4 at;
varying vec3 vN, vV;
varying float vAct, vDepth;
void main() {
  vAct = act(at.w);
  vN = normal;
  vec3 p = position * (.13 + .10 * vAct) + at.xyz;
  vV = cameraPosition - p;
  vec4 v = viewMatrix * vec4(p, 1.);
  vDepth = -v.z;
  gl_Position = projectionMatrix * v;
}
`;

export const nodeFragment = /* glsl */ `
${COMMON}${SHINE}
varying vec3 vN, vV;
varying float vAct, vDepth;
void main() {
  vec3 N = normalize(vN), V = normalize(vV), R = reflect(-V, N);
  float nv = max(dot(N, V), 0.);
  vec3 on = vec3(1., .80, .52) * vAct * (1. + 5. * nv);
#ifdef LIVE
  if (vAct < .02) discard;
  gl_FragColor = shine(on, vDepth - .3);
#else
  vec3 c = GOLD * (.05 + .8 * smoothstep(.5, .95, R.y) + .35 * smoothstep(.6, 1., R.z) + .25 * pow(1. - nv, 3.));
  gl_FragColor = vec4((c + on) * uOn, blur(vDepth));
#endif
}
`;

const LINE = /* glsl */ `
// A ribbon that faces the camera. Returns the depth at this end.
float line(vec3 from, vec3 to, float width, vec2 corner) {
  vec4 a = viewMatrix * vec4(from, 1.), b = viewMatrix * vec4(to, 1.);
  // Never behind the camera.
  if (a.z > -.1 && b.z > -.1) { gl_Position = vec4(2., 2., 2., 1.); return 1.; }
  if (a.z > -.1) a = mix(b, a, (b.z + .1) / (b.z - a.z));
  if (b.z > -.1) b = mix(a, b, (a.z + .1) / (a.z - b.z));
  vec3 d = b.xyz - a.xyz, p = mix(a.xyz, b.xyz, corner.x);
  vec3 side = cross(d, p);
  p += side / max(length(side), 1e-4) * corner.y * width * (corner.x < .5 ? 1. : 1.);
  gl_Position = projectionMatrix * vec4(p, 1.);
  return -p.z;
}
`;

export const linkVertex = /* glsl */ `
${ACT}${LINE}
attribute vec4 a, b;   // from (index in w), to (weight in w)
uniform float uTime;
varying vec3 vHue;
varying vec2 vAt;
varying float vPower, vShift, vDepth;
void main() {
  float from = act(a.w), power = from * abs(b.w);
  vAt = vec2(position.x * .5 + .5, position.y);
  vShift = fract(a.w * .377 + b.x * 3.1 + b.y * 1.7);
  vHue = b.w > 0. ? vec3(1., .72, .36) : vec3(.38, .55, 1.);
  float depth = line(a.xyz, b.xyz, .006 + .02 * power, vAt);
  vPower = smoothstep(.10, .8, power) * smoothstep(.3, 2.2, depth);
  vDepth = depth;
  if (power < .1) gl_Position = vec4(2., 2., 2., 1.);
}
`;

export const linkFragment = /* glsl */ `
precision highp float;
uniform float uTime, uOn, uLens, uFocus;
varying vec3 vHue;
varying vec2 vAt;
varying float vPower, vShift, vDepth;
${SHINE}
void main() {
  float run = fract(vAt.x * .7 - uTime * .55 + vShift);
  float c = (1. - vAt.y * vAt.y) * vPower * (.35 + 3. * exp(-(1. - run) * 14.));
  gl_FragColor = shine(vHue * c * uOn, vDepth);
}
`;

export const digitVertex = /* glsl */ `
${ACT}
attribute vec4 at;
varying vec2 vUv, vAt;
varying float vAct, vDepth;
void main() {
  vAct = act(at.w);
  vAt = position.xy;
  vUv = vec2((mod(at.w - 112., 10.) + uv.x) / 10., uv.y);
  vec3 p = turned() * position * (.72 + .3 * vAct) + at.xyz;
  vec4 v = viewMatrix * vec4(p, 1.);
  vDepth = -v.z;
  gl_Position = projectionMatrix * v;
  // The neurons in front never cover the answer.
  vec4 near = projectionMatrix * (v + vec4(0., 0., min(11., vDepth * .6), 0.));
  gl_Position.z = near.z / near.w * gl_Position.w;
}
`;

export const digitFragment = /* glsl */ `
precision highp float;
uniform sampler2D uMap;
uniform float uOn, uLens, uFocus;
varying vec2 vUv, vAt;
varying float vAct, vDepth;
${SHINE}
void main() {
  vec2 p = abs(vAt);
  float d = max(max(p.x, p.y), (p.x + p.y) * .76), w = fwidth(d);
  float frame = smoothstep(.9 - w, .9, d) * smoothstep(.96 + w, .96, d);
  float ink = texture2D(uMap, vUv).r;
  vec3 c = mix(vec3(.34, .32, .29), vec3(1., .80, .50) * 5., vAct) * ink;
  c += vec3(1., .70, .32) * frame * (.16 + 4. * vAct);
  gl_FragColor = vec4(shine(c * uOn, vDepth - min(11., vDepth * .6)).rgb, smoothstep(.96 + w, .96, d) * (.35 + .6 * vAct)) * smoothstep(.6, 3., vDepth);
}
`;

/** The wall behind the network, with the mouth of the tunnel: lanes of light run into it from all sides. */
export const mouthFragment = /* glsl */ `
${COMMON}${PULSE}${SHINE}
varying vec3 vP, vN;
varying vec2 vUv;
varying float vDepth;
void main() {
  vec2 p = (vUv - .5) * 60.;
  float r = length(p);
  if (r < 3.) discard;
  float q = atan(p.y, p.x) / 6.28319 * 12. + 12., x = (fract(q) - .5) * .5236 * r;
  vec3 run = r < 3.6 || abs(x) > .8 ? vec3(0.) : packet(22. - r, (mod(floor(q), 12.) * 5. + 3.) / 64., x) * smoothstep(17., 5., r);
#ifdef LIVE
  if (max(run.r, run.b) < .01) discard;
  gl_FragColor = shine(run, vDepth - .3);
#else
  float lane = smoothstep(.06, .05, abs(x)) * step(3.7, r), n = texture2D(uNoise, p * .11).r - .5;
  float step8 = abs(fract(r / 2.2 + .5) - .5) * 2.2, groove = smoothstep(.05, .03, step8) * step(4., r);
  float gold = max(lane, step(r, 3.62));
  vec3 c = mix(vec3(.02) * (1. + n), GOLD * .5, gold) * (1.6 * exp(-(r - 3.) * .55) + .05);
  c = mix(c, vec3(0.), groove * .7) + GOLD * groove * .012;
  c += vec3(1., .72, .40) * smoothstep(.06, .04, abs(r - 3.16)) * 6.;
  gl_FragColor = vec4((c * smoothstep(17., 5., r) + run * (1. - uRest)) * uOn, blur(vDepth));
#endif
}
`;

/* ------------------------------------------------------------------ lens and film */

export const screenVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }
`;

/** Half size, keeps the sharpest blur value. */
export const shrinkFragment = /* glsl */ `
precision highp float;
uniform sampler2D uMap;
uniform vec2 uTexel, uPart;
varying vec2 vUv;
vec4 at(float x, float y) { return texture2D(uMap, (vUv + uTexel * vec2(x, y)) * uPart); }
void main() {
  vec4 a = at(-.25, -.25), b = at(.25, -.25), c = at(-.25, .25), d = at(.25, .25);
  gl_FragColor = vec4(min((a.rgb + b.rgb + c.rgb + d.rgb) * .25, vec3(40.)), (a.a + b.a + c.a + d.a) * .25);
}
`;

/** Bokeh: gather over a disc, each sample counts only if its own blur reaches this pixel. */
export const bokehFragment = /* glsl */ `
precision highp float;
uniform sampler2D uMap;
uniform vec2 uTexel;
uniform float uSize;
varying vec2 vUv;
void main() {
  vec4 mid = texture2D(uMap, vUv);
  vec3 sum = mid.rgb;
  float total = 1., near = 0.;
  float own = abs(mid.a) * uSize;
  for (int i = 1; i < 44; i++) {
    float r = sqrt(float(i) / 43.) * uSize, t = float(i) * 2.399963;
    vec4 s = texture2D(uMap, vUv + vec2(cos(t), sin(t)) * r * uTexel);
    float reach = abs(s.a) * uSize;
    // What lies behind the focus must not spill over what is sharp.
    if (s.a > mid.a) reach = min(reach, own * 1.4);
    float w = smoothstep(r - 1.5, r + .5, reach);
    sum += mix(sum / total, s.rgb, w);
    total += 1.;
    near += s.a < 0. ? w : 0.;
  }
  gl_FragColor = vec4(sum / total, clamp(max(own - .6, near / 43. * uSize * .5), 0., 1.));
}
`;

/** Light that spills over in the lens, gathered from the small copies at a quarter of the size. */
export const bloomFragment = /* glsl */ `
precision highp float;
uniform sampler2D uSoft;
uniform vec2 uTexel;
uniform vec3 uSun; // the light at the end of the street: place in the picture, strength
varying vec2 vUv;
void main() {
  vec3 b = vec3(0.);
  for (int i = 0; i < 6; i++) {
    float t = float(i) * 1.047;
    vec2 o = vec2(cos(t), sin(t)) * uTexel;
    b += textureLod(uSoft, vUv + o * 7., 2.5).rgb * .45 + textureLod(uSoft, vUv + o.yx * 26., 4.5).rgb * .35 + textureLod(uSoft, vUv + o * 70., 6.).rgb * .3;
  }
  b /= 6.;
  if (uSun.z > .01) {
    vec2 to = (uSun.xy - vUv) / 15., q = vUv;
    vec3 rays = vec3(0.); // only of lamps: the gold of the letters stays below the limit
    for (int i = 0; i < 14; i++) {
      q += to;
      vec3 c = textureLod(uSoft, q, 2.5).rgb;
      rays += c * max(1. - 1.7 / max(c.r, 1e-3), 0.) * smoothstep(.22, .1, distance(q, uSun.xy)) * (1. - float(i) / 14.) * step(abs(q.x - .5), .5) * step(abs(q.y - .5), .5);
    }
    b += rays * min(1., 4. / max(rays.r, 1e-3)) * uSun.z * .55;
  }
  gl_FragColor = vec4(b, 1.);
}
`;

export const filmFragment = /* glsl */ `
precision highp float;
uniform sampler2D uMap, uSoft, uBloom;
uniform vec2 uTexel, uPart; // size of one point of the scene, and the part of its texture that it fills
uniform float uTime, uOn, uLens, uFocus, uMoving, uRest;
uniform vec4 uRay;   // from a place in the picture to a direction
uniform mat4 uPast;  // from there to the picture before this one
varying vec2 vUv;

${GRAIN}${PICTURE}
// Squeezed into 0 to 1, so that a lamp does not outweigh the dark beside it.
vec4 scene(vec2 uv) { return textureLod(uMap, clamp(uv, uTexel * .5, 1. - uTexel * .5) * uPart, 0.); }
vec4 look(vec2 uv) { vec4 t = scene(uv); return vec4(t.rgb / (1. + max(t.r, max(t.g, t.b))), t.a); }
float light(vec4 t) { return dot(t.rgb, vec3(.3, .6, .1)); }

// Smooths the stair steps where one thing ends and another begins (after FXAA by Timothy Lottes).
// The blur value runs evenly across a flat surface, so what is written or drawn on one is told apart: that is sharpened instead.
vec3 smoothed(vec2 uv) {
  vec2 px = uTexel;
  vec4 mid = look(uv), A = look(uv - px), B = look(uv + px * vec2(1., -1.)), C = look(uv + px * vec2(-1., 1.)), D = look(uv + px);
  float a = light(A), b = light(B), c = light(C), d = light(D), m = light(mid);
  float low = min(m, min(min(a, b), min(c, d))), high = max(m, max(max(a, b), max(c, d)));
  if (max(abs(A.a + D.a - 2. * mid.a), abs(B.a + C.a - 2. * mid.a)) < .00005 + abs(mid.a) * .002)
    mid.rgb *= clamp(m + (m - (a + b + c + d) * .25) * .5, low, high) / max(m, 1e-3);
  else if (high - low > .04) {
    vec2 way = vec2(c + d - a - b, a + c - b - d);
    way = clamp(way / (min(abs(way.x), abs(way.y)) + max((a + b + c + d) * .03, .008)), -8., 8.) * px;
    mid = (look(uv - way / 6.) + look(uv + way / 6.)) * .5;
    vec4 far = mid * .5 + (look(uv - way * .5) + look(uv + way * .5)) * .25;
    if (light(far) > low && light(far) < high) mid = far;
  }
  return mid.rgb / max(1. - max(mid.r, max(mid.g, mid.b)), .01);
}

// Every read inside a branch names its level (textureLod). Otherwise Windows makes all of them for every pixel.
void main() {
  vec2 p = vUv - .5;
  vec4 sharp = scene(vUv), soft = texture2D(uSoft, vUv);
  if (soft.a > 0.) {
    soft = vec4(0.);
    for (int i = 0; i < 4; i++) soft += textureLod(uSoft, vUv + (vec2(i & 1, i >> 1) - .5) * 1.3 / vec2(textureSize(uSoft, 0)), 0.) * .25;
  }
  vec3 c = sharp.rgb;
  float size = 0.;
  if (uMoving > 0.) {
    // The blur value gives the depth, the depth gives the place in the last picture: smear along the way from there.
    float depth = uFocus / max(1. - sharp.a / uLens, .01);
    vec4 old = uPast * vec4((vUv * 2. - 1. + uRay.zw) * uRay.xy * depth, -depth, 1.);
    vec2 way = (vUv - old.xy / old.w * .5 - .5) * uMoving;
    size = old.w > 0. ? length(way) : 0.;
    if (size > .0012) {
      way *= min(1., .06 / size);
      float jitter = grain(gl_FragCoord.xy + 5.);
      c = mix(c, soft.rgb, soft.a);
      for (int i = 0; i < STEPS; i++) {
        vec2 q = vUv + way * ((float(i) + jitter) / float(STEPS) - .5);
        vec4 a = scene(q), b = textureLod(uSoft, q, 0.);
        c += mix(min(a.rgb, 40.), b.rgb, b.a);
      }
      c /= float(STEPS + 1);
    }
  }
  if (size <= .0012) {
    if (soft.a < 1.) c = smoothed(vUv);
    c = mix(c, soft.rgb, soft.a);
  }
  c += texture2D(uBloom, vUv).rgb * .11;
  c = develop(c, vUv);
  c += (grain(gl_FragCoord.xy + fract(uTime) * 61.) - .5) * mix(.022, .004, uRest);
  gl_FragColor = vec4(c, 1.);
}
`;

/** A picture that stands still. Its grain moves, and the lights, where they have fewer pixels than the picture. */
export const copyFragment = /* glsl */ `
precision highp float;
uniform sampler2D uKept, uLights;
uniform float uTime, uCoarse;
varying vec2 vUv;
${GRAIN}
void main() {
  vec3 c = texelFetch(uKept, ivec2(gl_FragCoord.xy), 0).rgb;
  if (uCoarse > 1.) {
    vec4 l = texture2D(uLights, vUv);
    c *= 1. - l.a;
    c += l.rgb * (1. - c);
  }
  gl_FragColor = vec4(c + (grain(gl_FragCoord.xy + fract(uTime) * 61.) - .5) * .022, 1.);
}
`;

/** The visitor's light, a click and a request, on a picture that stands still: it gets brighter where they are. */
export const touchFragment = /* glsl */ `
${COMMON}
uniform sampler2D uStill, uKept;
uniform vec4 uRay, uGlow; // uGlow: the light of a request
uniform mat4 uCamera;
varying vec2 vUv;
void main() {
  float depth = uFocus / max(1. - texelFetch(uStill, ivec2(gl_FragCoord.xy), 0).a / uLens, .01);
  if (depth > 90.) discard;
  vec3 P = (uCamera * vec4((vUv * 2. - 1. + uRay.zw) * uRay.xy * depth, -depth, 1.)).xyz;
  vec3 l = P - uHand.xyz + vec3(0., 3.4, 0.), k = P - uGlow.xyz;
  vec3 light = vec3(1., .88, .70) * uHand.w * .55 * exp(-dot(l, l) * .05) + GOLD * (wave(P) * 2.6 + uGlow.w * 4. / (1. + dot(k, k) * .8));
  // Doubles what is dark and never burns out what is bright.
  vec3 left = max(1. - texelFetch(uKept, ivec2(gl_FragCoord.xy), 0).rgb, .004);
  gl_FragColor = vec4(left - pow(left, 1. + light), 1.);
}
`;

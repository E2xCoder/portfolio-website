'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MathUtils, RepeatWrapping, TextureLoader, Vector2, Vector3, type Group, type PerspectiveCamera } from 'three';
import { live } from '@/lib/live';
import { loadBoard, type Board } from './board';
import { Chips, City, Hat, Letters, Pictures, Shield } from './City';
import { dim, Film } from './film';
import { burst, move, Sparks, Streaks } from './Lights';
import { FLOOR, route, SHOTS } from './path';
import { ease, now, panels, surface } from './surface';
import { Hall, Mind, Tunnels } from './Under';

function noise() {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 255;
  const t = new DataTexture(data, size, size);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/* ------------------------------------------------------------------ the camera follows the page */

type Stop = { shot: string; from: number; to: number; top: number };

/** Every section with data-shot holds the camera while it fills the screen. `top` is where its text starts. */
function stops(): Stop[] {
  return [...document.querySelectorAll<HTMLElement>('[data-shot]')].map((el) => {
    const from = el.getBoundingClientRect().top + window.scrollY;
    const scene = el.querySelector<HTMLElement>('.scene');
    const text = scene?.querySelector<HTMLElement>(':scope > div');
    return { shot: el.dataset.shot!, from, to: Math.max(from, from + el.offsetHeight - (scene?.offsetHeight ?? window.innerHeight)), top: text?.offsetTop ?? 0 };
  });
}

const Y = new Vector3(0, 1, 0);
const side = new Vector3();
const ray = new Vector3();
const last = new Vector3();

function Director({ calm, slow, onStuck }: { calm: boolean; slow: boolean; onStuck: () => void }) {
  const film = useMemo(() => new Film(slow), [slow]);
  const invalidate = useThree((s) => s.invalidate);
  const state = useRef({
    stops: [] as Stop[],
    way: undefined as ReturnType<typeof route> | undefined,
    aspect: 0,
    read: [] as number[],
    y: -1,
    page: 0,
    age: 0,
    mouse: new Vector2(),
    hand: 0,
    fade: 1,
    jump: false,
    cut: true,
    place: 0,
    /** Seconds since something moved, whether the world stands still, and whether that picture has been drawn. */
    still: 0,
    rest: false,
    done: false,
    key: '',
    follows: true,
  }).current;

  useEffect(() => {
    const measure = () => {
      state.stops = stops();
      state.aspect = 0;
      invalidate();
    };
    measure();
    document.fonts.ready.then(measure);
    const watch = new ResizeObserver(measure);
    watch.observe(document.body);

    const move = (e: PointerEvent) => {
      if (film.slow || state.rest) return;
      state.mouse.set((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2);
      if (!state.hand) now.mouse.copy(state.mouse);
      state.hand = 1;
    };
    const click = (e: PointerEvent) => {
      if (film.slow || state.rest) return;
      move(e);
      if (e.pointerType !== 'mouse') now.mouse.copy(state.mouse);
      const { x, z } = surface.uHand.value;
      surface.uWave.value.set(x, z, 0, 1.4);
    };
    const sent = () => {
      burst.value = 1;
      surface.uWave.value.set(0, -SHOTS.contact.at[2], 0, 2.4);
    };
    const wake = () => invalidate();
    if (calm) {
      window.addEventListener('scroll', wake, { passive: true });
      live.wake = () => {
        now.stir = true;
        invalidate();
      };
    } else {
      window.addEventListener('pointermove', move, { passive: true });
      window.addEventListener('pointerdown', click, { passive: true });
      window.addEventListener('message-sent', sent);
    }
    return () => {
      watch.disconnect();
      window.removeEventListener('scroll', wake);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerdown', click);
      window.removeEventListener('message-sent', sent);
    };
  }, [state, film, calm, invalidate]);

  // The camera moves first, then everything that depends on it, then the picture is drawn.
  useFrame(({ camera, size }, dt) => {
    if (!state.stops.length) return;
    const cam = camera as PerspectiveCamera;
    const step = Math.min(dt, 0.05);
    const aspect = size.width / size.height;
    if (state.aspect !== aspect) {
      now.stir = true;
      state.aspect = aspect;
      state.stops = stops();
      state.way = route(state.stops.map((s) => s.shot), aspect, state.stops.map((s) => s.top / size.height));
    }

    const page = window.scrollY;
    const gap = page - state.y;

    // Too slow for sharp moving pictures? Then time stands still as soon as the camera has arrived and nothing else moves.
    if (!calm && (state.age < 4.3 || state.jump || state.fade < 1 || Math.abs(gap) > size.height / 100)) now.stir = true;
    state.still = now.stir ? 0 : state.still + dt;
    state.rest = calm || (film.rests(state.place) && state.still > 0.25);
    if (now.stir || !state.rest) state.done = false;
    now.stir = false;
    if (state.done && !calm) return;
    if (!state.rest) state.age += Math.min(dt, 0.1);
    now.age = state.age;
    now.open = calm ? 1 : 1 - (1 - Math.min(now.age / 3.4, 1)) ** 3;

    // Links jump far. There the picture goes dark, and the camera waits for the page to stand still at the new place.
    state.cut = false;
    if (state.y < 0 || state.rest) state.y = page;
    else if (state.jump || Math.abs(gap) > window.innerHeight * 3) {
      state.jump = true;
      state.fade = Math.max(0, state.fade - step / 0.25);
      state.y += Math.sign(gap) * window.innerHeight * step * 0.8;
      if (!state.fade && page === state.page) {
        state.y = page;
        state.jump = false;
        state.cut = true;
      }
    } else {
      state.y += gap * ease(5, step);
      state.fade = Math.min(1, state.fade + step / 0.6);
    }
    state.page = page;

    // Where are we? A whole number holds a shot, a fraction flies to the next one.
    let k = 0;
    state.stops.forEach(({ shot, from, to }, i) => {
      if (state.y >= from) k = i;
      const read = MathUtils.clamp((state.y - from) / (to - from || 1), 0, 1);
      const rests = (SHOTS[shot].stops ?? 3) - 1;
      state.read[i] = (calm ? (rests > 2 ? Math.round(read * rests) / rests : 0.5) : read) * 2 - 1;
    });
    const { to } = state.stops[k];
    const next = state.stops[k + 1];
    let p = next && state.y > to ? k + (state.y - to) / (next.from - to) : k;
    if (calm) {
      p = Math.round(p);
      const key = [p, ...state.read].join();
      if (key !== state.key) state.done = false;
      state.key = key;
    }

    const view = state.way!(p, state.read);
    if (view.later !== now.later) state.cut = true;
    now.view = view;
    now.later = view.later;
    now.mouse.lerp(state.mouse, ease(3.5, step));
    const { x: mx, y: my } = now.mouse;
    const { inside, flight, eye } = view;
    state.place = flight > 0.1 ? -1 : Math.round(p);
    const d = view.to;

    // The camera turns around its subject: that stays in place, and all that is nearer or further away moves. In flight the visitor looks around.
    now.focus.copy(eye).addScaledVector(d, view.far);
    side.crossVectors(d, Y).normalize();
    d.applyAxisAngle(side, my * (0.035 - 0.02 * flight)).applyAxisAngle(Y, mx * (0.07 - 0.03 * flight));
    eye.copy(now.focus).addScaledVector(d, -view.far);
    eye.y += Math.sin(now.age * 0.8) * 0.025 * inside + (1 - now.open) * 1.6;
    eye.z += (1 - now.open) * 11;

    // Up stays up, also while the camera dives and climbs.
    const steep = Math.abs(d.y);
    cam.up.set(d.x, 0, d.z - 0.15).normalize().multiplyScalar(-d.y * steep ** 3).addScaledVector(Y, 1 - steep);
    cam.position.copy(eye);
    cam.lookAt(ray.copy(eye).add(d));
    cam.rotateZ(view.roll + Math.sin(now.age * 0.37) * 0.006 * inside);
    cam.rotateY(-mx * 0.085 * flight + Math.sin(now.age * 0.21) * 0.008);
    cam.rotateX(my * 0.05 * flight + Math.sin(now.age * 0.16) * 0.004);
    cam.fov = view.open + (1 - now.open) * 10;
    cam.near = 0.2;
    cam.far = 130;
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    cam.projectionMatrix.elements[8] = 1 - view.place[0] * 2;
    cam.projectionMatrix.elements[9] = view.place[1] * 2 - 1;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.updateMatrixWorld();
    now.eye.copy(eye);
    move.value.copy(eye).sub(last);
    if (state.cut || state.rest) move.value.setScalar(0);
    last.copy(eye);

    // The visitor's light hangs above the point under the cursor.
    const ground = eye.y > -1 ? 0 : FLOOR;
    ray.set(mx, my, 0.5).unproject(cam).sub(eye).normalize();
    const reach = Math.min(ray.y < -0.02 ? (ground - eye.y) / ray.y : 60, 60);
    surface.uHand.value.set(eye.x + ray.x * reach, ground + 3.4, eye.z + ray.z * reach, state.hand * 2.4);

    const wave = surface.uWave.value;
    wave.z += step * 26;
    wave.w *= Math.exp(-step * 1.1);
    burst.value *= Math.exp(-step * 0.5);
    if (burst.value > 0.1) now.stir = true;

    surface.uTime.value = calm ? 40 : now.age;
    surface.uOn.value = now.open;
    surface.uFocus.value = view.far * (1 - view.dim / 2);
    surface.uLens.value = view.lens;
    surface.uAir.value.set(...view.air);
    surface.uRig.value.set(now.focus.x + (1 - now.open) * -46 + mx * 5, now.focus.z + view.lamp);
    film.shade.set(...view.shade);
    film.foot.set(...view.foot);
    film.head.set(...view.head);
    film.fade.value = state.fade;
    dim.value = view.dim;
  }, -1);

  useFrame(({ gl, scene, camera }, dt) => {
    if (state.done || !now.view) return;
    const best = panels.reduce((a, b) => (b.on > a.on ? b : a));
    surface.uPanelOn.value = best.on;
    surface.uPanelMap.value = best.map;
    surface.uPanel.value = best.back;
    film.render(gl, scene, camera as PerspectiveCamera, dt, state.cut, state.place, state.rest);
    state.done = state.rest;
    if (film.stuck) onStuck();
    // The hint in the opening promises a light that follows the cursor.
    if (state.follows === film.rests(0)) {
      state.follows = !state.follows;
      document.documentElement.dataset.world = state.follows ? '' : 'still';
    }
  }, 1);
  return null;
}

/** Below the board nothing of it can be seen. */
function Street({ children }: { children: React.ReactNode }) {
  const group = useRef<Group>(null);
  useFrame(() => {
    group.current!.visible = now.later || now.eye.y > -1.2;
  });
  return <group ref={group}>{children}</group>;
}

/* ------------------------------------------------------------------ everything */

type Props = {
  /** The visitor wants no movement: the camera cuts from view to view. */
  calm: boolean;
  /** No graphics chip, the processor draws. */
  slow: boolean;
  onReady: () => void;
  onFail: () => void;
};

export default function World({ slow, onReady, onFail, ...props }: Props) {
  const [board, setBoard] = useState<Board>();
  const [stuck, setStuck] = useState(false);
  const calm = props.calm || stuck;

  useEffect(() => {
    let alive = true;
    surface.uNoise.value ??= noise();
    Promise.all([loadBoard(), new TextureLoader().loadAsync('/board/light.webp')])
      .then(([data, light]) => {
        if (!alive) return;
        light.generateMipmaps = false;
        light.minFilter = LinearFilter;
        surface.uLight.value = light;
        setBoard(data);
        onReady();
      })
      .catch((error) => {
        console.error(error);
        if (alive) onFail();
      });
    return () => {
      alive = false;
    };
  }, [onReady, onFail]);

  const own = board && { board, calm };
  return (
    <Canvas flat linear dpr={1} frameloop={calm ? 'demand' : 'always'} gl={{ antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance' }}>
      <color attach="background" args={['#000']} />
      {own && (
        <>
          <Street>
            <City {...own} />
            <Letters {...own} />
            <Hat {...own} />
            <Pictures {...own} />
            <Shield {...own} />
            <Chips {...own} />
          </Street>
          <Tunnels />
          <Hall {...own} />
          <Mind {...own} />
          <Sparks board={own.board} />
          <Streaks calm={calm} />
          <Director calm={calm} slow={slow} onStuck={() => setStuck(true)} />
        </>
      )}
    </Canvas>
  );
}

import type { Wish } from './projector.worker';
import { CODEC, FLIGHT, HEIGHT, names, WIDTH } from './reel';

/** Shows the film of the flights (see `reel.ts`) over the live picture. A worker plays it, so that the page and the film do not hold each other up. */
export class Projector {
  /** Whether this browser can play the film. Unknown at first. */
  works?: boolean;
  /** Seconds since the wanted picture is missing. */
  late = 0;
  private missing = true;
  private canvas?: HTMLCanvasElement;
  private worker?: Worker;
  private picture = 0;
  /** The last wish, whether the worker is still at the one before, and whether it knows this one. */
  private wish?: Wish;
  private busy = false;
  private told = '';

  constructor() {
    const saves = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saves || !('VideoDecoder' in window) || !('OffscreenCanvas' in window)) this.works = false;
    else VideoDecoder.isConfigSupported(CODEC).then((r) => (this.works = !!r.supported), () => (this.works = false));
  }

  /** The film has the same sections, and enough of its picture fits into the window. */
  fits(sections: string[], aspect: number) {
    return !!this.works && aspect > 1.6 && aspect < 2.7 && sections.join() === names.join();
  }

  open(world: HTMLCanvasElement) {
    if (this.works === false) return;
    this.canvas = Object.assign(document.createElement('canvas'), { className: 'absolute inset-0 size-full' });
    world.after(this.canvas);
    const canvas = this.canvas.transferControlToOffscreen();
    this.worker = new Worker(new URL('./projector.worker.ts', import.meta.url), { type: 'module' });
    this.worker.postMessage({ canvas, url: new URL('/flights/', location.href).href }, [canvas]);
    this.worker.onmessage = ({ data: [picture, drawn] }: MessageEvent<number[]>) => {
      this.busy = false;
      if (Math.abs(picture - this.picture) < FLIGHT) this.missing = Math.abs(picture - drawn) > 24;
      this.send();
    };
    this.worker.onerror = () => (this.missing = true);
  }

  close() {
    this.worker?.terminate();
    this.canvas?.remove();
    this.missing = true;
    this.busy = false;
    this.told = '';
  }

  /** Called in every frame with the picture that the page asks for. `place` = the point that stays where it is when the window cuts something off. */
  seek(picture: number, dt: number, place: [number, number], fade: number, size: { width: number; height: number }) {
    if (Math.abs(picture - this.picture) > FLIGHT) this.missing = true; // a link has jumped there
    this.late = this.missing ? this.late + dt : 0;
    this.picture = picture;
    // Not more pixels than the film has. The browser stretches them faster than the worker could.
    const ratio = Math.min(window.devicePixelRatio, WIDTH / size.width, HEIGHT / size.height);
    this.wish = { picture, place, fade, width: Math.round(size.width * ratio), height: Math.round(size.height * ratio) };
    this.send();
  }

  /** Only the last wish counts. */
  private send() {
    const wish = JSON.stringify(this.wish);
    if (this.busy || !this.wish || wish === this.told) return;
    this.busy = true;
    this.told = wish;
    this.worker?.postMessage(this.wish);
  }

  show(soft: boolean) {
    this.canvas?.setAttribute('style', `opacity: 1; transition: opacity ${soft ? 0.12 : 0}s`);
  }

  /** The live picture behind it is ready. */
  hide(soft: boolean) {
    this.canvas?.setAttribute('style', `opacity: 0; visibility: hidden; transition: ${soft ? 'opacity .3s, visibility 0s .3s' : 'none'}`);
  }
}

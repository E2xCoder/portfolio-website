// Makes the film of the flights in public/flights, see src/components/world/reel.ts.
// Needs Chrome, a graphics chip and an ffmpeg with SVT-AV1. First build and start the page so that it waits for this script (here in Git Bash):
//   NEXT_PUBLIC_RECORD=1 npx next build && npx next start -p 3217
//   node scripts/flights/record.mjs http://localhost:3217 <work folder>
// Afterwards build it again without NEXT_PUBLIC_RECORD. The work folder gets a few gigabytes. As long as it is there, only the compression runs again.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const [, , site, work] = process.argv;
const OUT = 'public/flights';
const [W, H] = [1984, 1002];
const PORT = 9700;
const WORKERS = 3;
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
/** Higher = smaller files, less detail. */
const STRENGTH = process.env.STRENGTH ?? '45';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ended = (child) => new Promise((r, stop) => child.on('close', (code) => (code ? stop(new Error(`${child.spawnfile} ended with ${code}`)) : r())));

/** Opens the page in its own Chrome, films the sections `from` to `to` and hands every picture to ffmpeg. */
async function record(worker, from, to, file) {
  const port = PORT + worker;
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${path.resolve(work, 'chrome-' + worker)}`, '--no-first-run', '--hide-scrollbars', '--force_high_performance_gpu', 'about:blank'], { stdio: 'ignore' });
  process.on('exit', () => chrome.kill());
  const ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', '60', '-i', '-', '-c:v', 'libx264rgb', '-qp', '0', '-preset', 'ultrafast', file + '.part.mkv'], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = ended(ffmpeg);
  const sink = http
    .createServer(async (request, response) => {
      for await (const data of request) if (!ffmpeg.stdin.write(data)) await new Promise((r) => ffmpeg.stdin.once('drain', r));
      response.end();
    })
    .listen(port + 100, '127.0.0.1');
  try {
    let page;
    for (let i = 0; !page && i < 50; i++) {
      await sleep(200);
      page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((all) => all.find((t) => t.type === 'page')).catch(() => {});
    }
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => (socket.onopen = r));
    const waiting = new Map();
    socket.onmessage = ({ data }) => {
      const { id, result, error } = JSON.parse(data);
      waiting.get(id)?.(result ?? error);
    };
    const send = (method, params = {}) => new Promise((r) => socket.send(JSON.stringify({ id: waiting.set(waiting.size + 1, r).size, method, params })));
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: false });
    await send('Page.navigate', { url: site });
    await sleep(4000);
    const { exceptionDetails, result } = await send('Runtime.evaluate', {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const { first } = record, last = first.at(-1), start = first[${from}] ?? 0, end = first[${to}] ?? Math.ceil((last + 1) / 16) * 16;
        const world = document.querySelector('.fixed canvas');
        const ink = new OffscreenCanvas(${W}, ${H}).getContext('2d', { alpha: false, willReadFrequently: false });
        let time = 1;
        const draw = (picture) => { record.picture = Math.max(0, Math.min(picture, last)); record.advance((time += 1 / 60)); };
        // The network reads an example, but only while its section is on screen.
        document.querySelector('[data-shot=ai]').scrollIntoView();
        await wait(2500);
        scrollTo(0, 0);
        // Everything that takes its time gets it before the first picture.
        for (let i = 0; i < 150; i++) { draw(start - 1); if (i % 30 === 0) await wait(300); }
        for (let n = start; n < end; n++) {
          draw(n);
          ink.drawImage(world, 0, 0, ${W}, ${H});
          await fetch('http://127.0.0.1:${port + 100}', { method: 'POST', mode: 'no-cors', body: ink.getImageData(0, 0, ${W}, ${H}).data });
        }
        return end - start;
      })()`,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description);
    console.log(path.basename(file), result.value, 'pictures');
    ffmpeg.stdin.end();
    await done;
    fs.renameSync(file + '.part.mkv', file);
  } finally {
    chrome.kill();
    sink.close();
  }
}

/** What stands in front of each picture of a file because later ones need it. The coder always makes the same pattern. */
const EARLY = { 1: [8, 4, 2], 5: [6], 9: [12, 10], 13: [14] };

/** Cuts the film into files of 16 pictures and lists the parts of each. `projector.worker.ts` reads them. */
function cut(ivf, number) {
  const film = fs.readFileSync(ivf);
  let parts = [];
  let n = 0;
  for (let at = film.readUInt16LE(6); at < film.length; n++) {
    const end = at + 12 + film.readUInt32LE(at);
    const found = [];
    let head = [];
    for (let p = at + 12; p < end; ) {
      const from = p;
      const type = (film[p] >> 3) & 15;
      let size = 0;
      let shift = 0;
      p += 1 + ((film[p] >> 2) & 1);
      do size |= (film[p] & 127) << shift;
      while (((shift += 7), film[p++] & 128));
      p += size;
      if (type === 2) continue; // only marks a new picture
      head.push(film.subarray(from, p));
      if (type !== 6 && type !== 3) continue; // belongs to the picture after it
      found.push(Buffer.concat(head));
      head = [];
    }
    const pictures = [...(EARLY[n % 16] ?? []), n % 16];
    if (found.length !== pictures.length) throw new Error(`${ivf}: picture ${n} has ${found.length} parts instead of ${pictures.length}`);
    found.forEach((data, i) => parts.push({ picture: pictures[i], shows: i === found.length - 1, data }));
    if (n % 16 === 15) {
      const list = Buffer.alloc(4 + parts.length * 4);
      list.writeUInt32LE(parts.length, 0);
      parts.forEach(({ picture, shows, data }, i) => list.writeUInt32LE(data.length * 32 + picture * 2 + Number(shows), 4 + i * 4));
      fs.writeFileSync(`${OUT}/${number++}.bin`, Buffer.concat([list, ...parts.map((p) => p.data)]));
      parts = [];
    }
    at = end;
  }
  if (n % 16) throw new Error(`${ivf}: ${n} pictures do not fill whole files`);
  return number;
}

fs.mkdirSync(work, { recursive: true });
// Each part starts with a section, because some things there take their time.
const sections = [undefined, 3, 7, undefined];
const films = Array.from({ length: WORKERS }, (_, i) => path.resolve(work, `${i}.mkv`));
await Promise.all(films.map((file, i) => fs.existsSync(file) || record(i, sections[i], sections[i + 1], file)));
await Promise.all(
  films.map((file) =>
    ended(
      spawn('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-colorspace', 'bt709', '-c:v', 'libsvtav1', '-preset', '4', '-crf', STRENGTH, '-svtav1-params', 'keyint=16:irefresh-type=2:scd=0:tune=0', file.replace('.mkv', '.ivf')], { stdio: 'ignore' }),
    ),
  ),
);
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const count = films.reduce((number, file) => cut(file.replace('.mkv', '.ivf'), number), 0);
const bytes = fs.readdirSync(OUT).reduce((sum, name) => sum + fs.statSync(`${OUT}/${name}`).size, 0);
console.log(count, 'files,', (bytes / 1e6).toFixed(1), 'MB');

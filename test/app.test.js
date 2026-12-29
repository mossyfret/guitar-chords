import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const chords = JSON.parse(readFileSync(new URL('../data/chords.json', import.meta.url)));
const songs = JSON.parse(readFileSync(new URL('../data/songs.json', import.meta.url)));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };

// Clears every song before this one, so it is open.
const seed = (before) => JSON.stringify({ app: 'guitar-practice', version: 1, songs: {}, scores: Object.fromEntries(
  songs.filter((s) => s.number < before && s.verified !== 'no').flatMap((s) => s.changes)
    .map((p) => [[...p].sort().join('|'), [{ at: '2026-12-01T10:00:00.000Z', rating: 4 }]])) });
const startAt = (p, before) => p.addInitScript((data) => { localStorage['guitar-practice'] ??= data; }, seed(before));

let server, browser, page, base;
const errors = [];

before(async () => {
  server = createServer(async (req, res) => {
    try {
      // Served under a sub-path, as GitHub Pages does.
      const path = new URL(req.url, 'http://x').pathname.replace(/^\/repo\//, '').replace(/^$/, 'index.html');
      const body = await readFile(new URL(`../${path}`, import.meta.url));
      res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'text/plain' }).end(body);
    } catch { res.writeHead(404).end(); }
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/repo/`;
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  // Headless Chromium can't dim a screen, so count the locks instead.
  await page.addInitScript(() => {
    globalThis.held = 0;
    const request = async () => {
      const lock = new EventTarget();
      globalThis.held++;
      lock.release = async () => { globalThis.held--; lock.dispatchEvent(new Event('release')); };
      globalThis.lastLock = lock;
      return lock;
    };
    Object.defineProperty(navigator, 'wakeLock', { value: { request } });
  });
  page.setDefaultTimeout(4000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  await page.goto(base);
  await page.evaluate((data) => { localStorage['guitar-practice'] = data; }, seed(songs.length + 1));
  await page.reload();
  await page.waitForSelector('.path');
});
after(async () => { await browser?.close(); server?.close(); });

// Reads frets and fingers off the picture by position only: low E is the leftmost string.
function readPicture(svg) {
  const n = (el, a) => Number(el.getAttribute(a));
  const xs = [...svg.querySelectorAll('line.string')].map((l) => n(l, 'x1')).sort((a, b) => a - b);
  const top = n(svg.querySelector('.top-fret'), 'y1');
  const rows = [top, ...[...svg.querySelectorAll('line.fret')].map((l) => n(l, 'y1')).sort((a, b) => a - b)];
  const near = (x) => xs.reduce((best, v, i) => (Math.abs(v - x) < Math.abs(xs[best] - x) ? i : best), 0);
  const fretAt = (y) => rows.findIndex((r) => r > y);
  const frets = xs.map(() => null);
  const fingers = xs.map(() => 0);
  svg.querySelectorAll('circle.open-string').forEach((c) => { frets[near(n(c, 'cx'))] = 0; });
  svg.querySelectorAll('line.silent-string').forEach((l) => { frets[near((n(l, 'x1') + n(l, 'x2')) / 2)] = -1; });
  svg.querySelectorAll('rect.barre').forEach((r) => {
    const x = n(r, 'x'), w = n(r, 'width'), y = n(r, 'y') + n(r, 'height') / 2;
    const label = [...svg.querySelectorAll('text.barre-text')].find((t) => Math.abs(n(t, 'y') - y) < 5);
    xs.forEach((sx, i) => {
      if (sx >= x && sx <= x + w) { frets[i] = fretAt(y); fingers[i] = Number(label.textContent); }
    });
  });
  svg.querySelectorAll('circle.finger').forEach((c) => {
    const i = near(n(c, 'cx'));
    frets[i] = fretAt(n(c, 'cy'));
    const label = [...svg.querySelectorAll('text.finger')]
      .find((t) => Math.abs(n(t, 'x') - n(c, 'cx')) < 2 && Math.abs(n(t, 'y') - n(c, 'cy')) < 2);
    fingers[i] = Number(label.textContent);
  });
  return { frets, fingers, baseFret: parseInt(svg.querySelector('.fret-position')?.textContent ?? '1', 10) };
}

test('every drawn chord box matches chords.json', async () => {
  const highShape = { frets: [1, 3, 3, 1, 1, 1], fingers: [1, 3, 4, 1, 1, 1], barres: [1], baseFret: 7 };
  for (const [name, shape] of Object.entries({ ...chords, 'Bm at fret 7': highShape })) {
    const seen = await page.evaluate(async ([s, fn]) => {
      const { drawChord } = await import('./js/chords.js');
      const el = document.createElement('div');
      document.body.append(el);
      drawChord(el, s);
      const out = new Function(`return (${fn})`)()(el.querySelector('svg'));
      el.remove();
      return out;
    }, [shape, readPicture.toString()]);
    // A barre covers strings fretted higher by other fingers; those dots are read last and win.
    assert.deepEqual(seen, { frets: shape.frets, fingers: shape.fingers, baseFret: shape.baseFret }, name);
  }
});

// Bonus songs have no place number.
const heading = (song) => (song.bonus ? song.title : `${song.number}. ${song.title}`);

test('every song screen shows the right boxes, without sideways scrolling', async () => {
  for (const width of [390, 320, 844]) {
    await page.setViewportSize({ width, height: width === 844 ? 390 : 844 });
    for (const song of [null, ...songs.filter((s) => s.verified !== 'no')]) {
      await page.goto(base + (song ? `#/song/${song.number}` : '#/'));
      await page.waitForSelector(song ? `h1:text-is(${JSON.stringify(heading(song))})` : '.path');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 0, `${song?.title ?? 'Path'} at ${width}: ${overflow}px`);
      if (!song) continue;
      const shown = await page.$$eval('.card', (els) => els.map((e) => e.dataset.chord));
      assert.deepEqual(shown, song.chords.flatMap((c) => (c === 'F' ? ['F', 'Fmaj7'] : [c])), song.title);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
});

test('locked songs stay shut until the one before is cleared', async () => {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(4000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.install();
  await p.addInitScript(() => { delete globalThis.AudioContext; });
  await p.goto(`${base}#/song/2`);
  await p.waitForSelector('.path'); // a locked song's address leads back to the path
  assert.match(await p.textContent('.row.next'), /Chasing Cars/);
  assert.match(await p.textContent('.path li:nth-child(2)'), /Locked/);
  for (const [a, b] of songs[0].changes) {
    await p.goto(`${base}#/song/1/drill/${a}/${b}`);
    await p.waitForSelector(`h1:text-is("${a} ↔ ${b}")`);
    assert.equal(await p.isVisible('.unlocked'), false);
    await p.click('.start');
    await p.clock.fastForward(66000);
    await p.click('.rating button:has-text("Cool")');
  }
  assert.match(await p.textContent('.unlocked'), /Unlocked: Songbird/);
  await p.click('.unlocked');
  await p.waitForSelector('h1:has-text("Songbird")');
  assert.match(await p.textContent('.goal'), /0 of 1 changes at 😎 or better. Get them all to unlock A Bar Song/);
  await p.click('.primary');
  for (const [i, text] of [/1 in a row. 2 more/, /2 in a row. 1 more/, /Songbird is complete!/].entries()) {
    await p.click(i ? 'button:text-is("Go again")' : '.start');
    await p.clock.fastForward(66000);
    await p.click('.rating button:has-text("Legend")');
    assert.match(await p.textContent('.news'), text);
  }
  await p.goto(`${base}#/`);
  await p.reload();
  // Song 3 shares Em ↔ G with Songbird, so it has already started.
  assert.deepEqual(await p.$$eval('.path .status', (els) => els.slice(0, 4).map((e) => e.textContent)),
    ['😎 Cleared', '🤩 Complete', 'Learning', '🔒 Locked']);
  await p.close();
});

test('bonus songs open early, from the drill, the path and the song', async () => {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  p.setDefaultTimeout(4000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.install();
  await p.addInitScript(() => { delete globalThis.AudioContext; });
  await startAt(p, 12);
  await p.goto(`${base}#/song/42`);
  await p.waitForSelector('.path'); // still locked before song 12 is cleared
  const twelve = songs[11];
  for (const [a, b] of twelve.changes) {
    await p.goto(`${base}#/song/12/drill/${a}/${b}`);
    await p.waitForSelector(`h1:text-is("${a} ↔ ${b}")`);
    await p.click('.start');
    await p.clock.fastForward(66000);
    await p.click('.rating button:has-text("Cool")');
  }
  assert.match(await p.textContent('.unlocked'), /Have You Ever Seen The Rain/);
  assert.deepEqual(await p.$$eval('.bonus-open', (els) => els.map((e) => e.textContent)), ['🎁 Bonus: Superlove', '🎁 Bonus: What You Do to Me', '🎁 Bonus: Back to Black', 'And 2 more on the path']);
  await p.click('.bonus-open:has-text("What You Do to Me")');
  await p.waitForSelector('h1:text-is("What You Do to Me")');
  assert.equal(await p.textContent('.bonus-tag'), '🎁 Bonus: you know these chords');
  assert.doesNotMatch(await p.textContent('.goal'), /unlock/);
  await p.goto(`${base}#/`);
  assert.match(await p.textContent('.row.next'), /Have You Ever Seen The Rain/);
  const rows = await p.$$eval('.path li', (els) => els.map((e) => [e.querySelector('strong').textContent, e.querySelector('.status').textContent]));
  const at = rows.findIndex(([title]) => title === songs[11].title);
  assert.deepEqual(rows.slice(at + 1, at + 7).map(([title]) => title),
    ['Superlove', 'What You Do to Me', 'Back to Black', 'Pink Pony Club', 'Further', 'Have You Ever Seen The Rain']);
  assert.equal(rows.find(([title]) => title === 'Superlove')[1], 'Open');
  assert.equal(rows.find(([title]) => title === 'House of the Rising Sun')[1], 'Open early');
  assert.match(rows.find(([title]) => title === 'Iris')[1], /Locked/);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.click('.path a:has-text("Superlove")');
  await p.waitForSelector('h1:text-is("Superlove")');
  await p.close();
});

test('put it together: opens when cleared, follows the order and goes up in steps', async () => {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  p.setDefaultTimeout(4000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.install();
  await p.addInitScript(() => { delete globalThis.AudioContext; });
  await p.goto(`${base}#/song/1/together`);
  await p.waitForSelector('h1:text-is("1. Chasing Cars")'); // not cleared yet, so the song opens instead
  assert.deepEqual(await p.$$eval('.order li', (els) => els.map((e) => e.textContent)), ['A2 bars', 'E2 bars', 'D2 bars', 'A2 bars']);
  assert.equal(await p.isVisible('.together-link'), false);
  await p.evaluate((data) => { localStorage['guitar-practice'] = data; }, seed(9));
  await p.goto(`${base}#/song/1`);
  await p.reload();
  await p.click('.together-link');
  await p.waitForSelector('h1:text-is("Put it together")');
  assert.equal(await p.textContent('.tempo output'), '60 bpm');
  await p.click('.start');
  const now = () => p.$$eval('.slot figure', (els) => els.map((e) => e.dataset.chord));
  const cue = () => p.textContent('.cue');
  assert.equal(await cue(), 'Get ready on A');
  await p.clock.runFor(5500); // 3 seconds to settle, then a bar counted in
  assert.equal(await cue(), 'A in 2');
  await p.clock.runFor(2000);
  assert.deepEqual([await now(), await cue()], [['A', 'E'], 'Play A']);
  await p.clock.runFor(6000);
  assert.deepEqual([await now(), await cue()], [['A', 'E'], 'E in 2']);
  await p.clock.runFor(2000);
  assert.deepEqual([await now(), await cue()], [['E', 'D'], 'Play E']);
  assert.equal(await p.textContent('.order .now'), 'E2 bars');
  await p.clock.fastForward(100000);
  await p.click('.primary:text-is("Next: Full pattern")');
  await p.click('.tempo button:text-is("Faster")');
  assert.equal(await p.textContent('.tempo output'), '65 bpm');
  await p.click('input[value="2"] + span');
  assert.match(await p.textContent('.drill-panel'), /104 bpm/);
  // Several parts, with the easier F until the real one is cleared.
  await p.evaluate(() => { const d = JSON.parse(localStorage['guitar-practice']); d.scores['Em|Fmaj7'] = d.scores['Em|F']; delete d.scores['Em|F']; localStorage['guitar-practice'] = JSON.stringify(d); });
  await p.reload();
  for (const [width, height] of [[390, 844], [844, 390], [360, 640], [820, 1180]]) {
    await p.setViewportSize({ width, height });
    await p.goto(`${base}#/`);
    await p.goto(`${base}#/song/8/together`);
    await p.click('.picker span:text-is("Chorus")');
    await p.click('input[name=step][value="1"] + span');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.click('.start');
    await p.clock.runFor(9000);
    await p.evaluate(() => scrollTo(0, 0));
    const [w, bottom] = await p.evaluate(() => [document.documentElement.scrollWidth, document.querySelector('.drill-panel .order').getBoundingClientRect().bottom]);
    assert.ok(w <= width && bottom <= height, `${width}x${height}: width ${w}, order ends ${bottom}`);
    await p.click('text=Stop');
  }
  await p.click('.picker span:text-is("Bridge")');
  assert.ok((await p.$$eval('.order strong', (els) => els.map((e) => e.textContent))).includes('Fmaj7'));
  await p.close();
});

test('export then import restores progress, and a bad file changes nothing', async () => {
  await page.goto(`${base}#/`);
  await page.waitForSelector('.path');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('button:text-is("Export")')]);
  const file = await download.path();
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('.path');
  assert.match(await page.textContent('.row.next'), /Chasing Cars/);
  await page.setInputFiles('input[type=file]', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await page.waitForSelector('text=Import failed');
  page.once('dialog', (d) => d.accept());
  await page.setInputFiles('input[type=file]', file);
  await page.waitForSelector('.path li:has(strong:text-is("No Woman No Cry")) .cleared');
});

test('the screen stays awake on a song, and only there', async () => {
  const held = (n) => page.waitForFunction((want) => globalThis.held === want, n, { timeout: 3000 });
  await page.goto(`${base}#/song/2`);
  await held(1);
  await page.goto(`${base}#/song/3`);
  await page.waitForSelector('h1:has-text("Tipsy")');
  await held(1);
  // The browser drops the lock when you switch apps. It must come back when you return.
  await page.evaluate(() => globalThis.lastLock.release());
  await held(0);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await held(1);
  await page.goto(`${base}#/`);
  await held(0);
});

test('today: drills lead one to the next, then the song', async () => {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  p.setDefaultTimeout(4000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.install({ time: new Date(2026, 11, 1, 12) });
  await p.addInitScript(() => { delete globalThis.AudioContext; });
  await startAt(p, 16);
  await p.goto(`${base}#/today`);
  assert.equal(await p.$$eval('.steps li', (els) => els.length), 9);
  assert.match(await p.textContent('header'), /0 of 9 done/);
  await p.click('.primary');
  for (let i = 0; i < 8; i++) {
    await p.click('.start');
    await p.clock.fastForward(66000);
    await p.click('.rating button:has-text("Cool")');
    if (i < 7) await p.click('.primary:has-text("Next:")');
  }
  await p.click('.primary:has-text("play the song")');
  await p.waitForSelector('h1:text-is("Wonderwall")');
  assert.equal(await p.$$eval('.card', (els) => els.length), 5);
  await p.click('.start');
  assert.equal(await p.textContent('.clock'), '5:00');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.clock.fastForward(301000);
  await p.click('.primary:text-is("Done")');
  await p.waitForSelector('text=Session done');
  await p.close();
});

test('the app works offline once visited', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await context.newPage();
  p.setDefaultTimeout(4000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(base);
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  await p.reload();
  await p.waitForSelector('.path');
  await p.goto(`${base}#/song/1`);
  await p.waitForSelector('.card svg');
  assert.equal(await p.isVisible('.update'), false);
  const manifest = await p.evaluate(async () => (await fetch('manifest.webmanifest')).json());
  assert.equal(manifest.display, 'standalone');
  await context.close();
});

test('new shapes are pointed out', async () => {
  await page.goto(`${base}#/song/16`);
  await page.waitForSelector('.flag:text-is("New shape")');
  assert.doesNotMatch(await page.textContent('#app'), /planted\)/);
});

test('capo shows only when needed, and changes sit above the boxes', async () => {
  await page.goto(`${base}#/song/1`);
  await page.waitForSelector('h1:has-text("Chasing Cars")');
  assert.doesNotMatch(await page.textContent('#app'), /capo \d|no capo/i);
  await page.goto(`${base}#/song/8`);
  await page.waitForSelector('.capo:text-is("Capo 2")');
  const [changes, grid] = await page.$$eval('.changes, .grid', (els) => els.map((e) => e.getBoundingClientRect().top));
  assert.ok(changes < grid);
  assert.equal(await page.$$eval('.stroke', (els) => els.map((e) => e.textContent || '-').join('')), '↓-↓--↑↓↑');
});

test('a chord box opens large and closes', async () => {
  await page.goto(`${base}#/song/8`);
  await page.click('.card[data-chord=F]');
  assert.ok(await page.isVisible('dialog svg'));
  await page.click('dialog button');
  await page.waitForSelector('dialog', { state: 'detached' });
});

test('a full drill: lead-in, 60 seconds, rating, best, change it', async () => {
  // Own page with a fake clock, so a minute takes no time.
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(4000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.install();
  await p.addInitScript(() => { delete globalThis.AudioContext; }); // sound runs on real time
  const drill = async (label) => {
    await p.clock.runFor(5050);
    assert.equal(await p.textContent('.cue'), 'Play Em');
    assert.equal(await p.getAttribute('.pair .now', 'data-chord'), 'Em');
    await p.clock.runFor(1000);
    assert.equal(await p.getAttribute('.pair .now', 'data-chord'), 'F');
    await p.clock.fastForward(58000);
    assert.equal(await p.textContent('.clock'), '1');
    await p.clock.runFor(1100);
    await p.click(`.rating button:has-text("${label}")`);
  };
  await startAt(p, 8);
  await p.goto(`${base}#/song/8/drill/Em/F`);
  assert.deepEqual(await p.$$eval('.pair figure', (els) => els.map((e) => e.dataset.chord)), ['Em', 'F']);
  assert.equal(await p.getAttribute('text=Drill it with Fmaj7', 'href'), '#/song/8/drill/Em/Fmaj7');
  await p.click('.modes span:text-is("Quick switches")');
  await p.check('.switch input');
  await p.click('.start');
  assert.equal(await p.textContent('.clock'), '5');
  await drill('Argh');
  assert.match(await p.textContent('.big-face'), /Argh/);
  await p.click('text=Go again');
  await drill('Legend');
  assert.match(await p.textContent('.news'), /1 in a row. 2 more/);
  assert.match(await p.textContent('.best'), /Legend/);
  assert.equal(await p.getAttribute('.faces', 'aria-label'), 'Argh, Legend');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.click('text=Tapped the wrong face');
  await p.setViewportSize({ width: 320, height: 640 });
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.click('.rating button:has-text("Cool")');
  assert.equal(await p.getAttribute('.faces', 'aria-label'), 'Argh, Cool');

  // Saved, and shown against the change on the song screen.
  await p.goto(`${base}#/song/8`);
  await p.reload();
  assert.equal(await p.getAttribute('.changes a:has-text("Em ↔ F") span', 'aria-label'), 'best: Cool');

  // Stopping, or leaving mid-drill, saves nothing.
  await p.goto(`${base}#/song/8/drill/F/C`);
  await p.click('.start');
  await p.clock.runFor(20000);
  await p.click('button:text-is("Stop")');
  assert.ok(await p.isVisible('.start'));
  await p.click('.start');
  await p.goto(`${base}#/song/8`);
  await p.clock.fastForward(70000);
  assert.equal(await p.isVisible('.rating'), false);
  const saved = await p.evaluate(() => JSON.parse(localStorage['guitar-practice']).scores);
  assert.deepEqual([saved['Em|F'].length, saved['C|F']], [2, undefined]);
  await p.close();
});

test('strum along lights the chord and stroke in time, then asks for a rating', async () => {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(4000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.install();
  await p.addInitScript(() => { delete globalThis.AudioContext; });
  await startAt(p, 6);
  await p.goto(`${base}#/song/6/drill/G/D`);
  assert.equal(await p.textContent('.strum-words'), 'Down, down, up, up, down, up');
  assert.match(await p.textContent('.strum-value'), /Time signature: 4\/4.*eighth notes/);
  await p.click('text=Slower');
  await p.click('text=Faster');
  assert.equal(await p.textContent('.tempo output'), '60 bpm');
  await p.click('.song-speed');
  assert.equal(await p.textContent('.tempo output'), '76 bpm');
  for (let i = 0; i < 9; i++) await p.click('text=Slower');
  assert.equal(await p.textContent('.tempo output'), '40 bpm');
  for (let i = 0; i < 4; i++) await p.click('text=Faster');
  await p.click('.start');
  assert.equal(await p.textContent('.cue'), 'Start on G');
  const state = () => p.evaluate(() => [document.querySelector('.pair .now').dataset.chord,
    [...document.querySelectorAll('.strum > div')].findIndex((e) => e.classList.contains('now')),
    document.querySelector('.cue').textContent]);
  await p.clock.runFor(5100);
  assert.deepEqual(await state(), ['G', 0, 'Play G']);
  await p.clock.runFor(3000);
  assert.deepEqual(await state(), ['G', 6, 'D next']);
  await p.clock.runFor(1000);
  assert.deepEqual(await state(), ['D', 0, 'Play D']);
  await p.clock.fastForward(56000);
  assert.equal(await p.$$eval('.rating button', (els) => els.length), 5);
  await p.click('text=Skip');
  assert.equal(await p.evaluate(() => JSON.parse(localStorage['guitar-practice']).scores['D|G'].length), 1);
  await p.close();
});

test('the sound clock keeps real time', async () => {
  const [before, later] = await page.evaluate(async () => {
    const { playDrill } = await import('./js/sound.js');
    const sound = playDrill({ leadIn: 0.2, seconds: 1, bpm: 120, beatsPerChord: 4 });
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    await wait(200);
    const first = sound.elapsed();
    await wait(500);
    const second = sound.elapsed();
    sound.stop();
    return [first, second];
  });
  assert.ok(Math.abs(later - before - 0.5) < 0.15, `${before} to ${later}`);
});

test('every change link opens a drill that fits the screen while running', async () => {
  const links = new Set();
  for (const song of songs) {
    await page.goto(`${base}#/song/${song.number}`);
    await page.waitForSelector(`h1:text-is(${JSON.stringify(heading(song))})`);
    (await page.$$eval('.changes a', (els) => els.map((e) => e.getAttribute('href')))).forEach((l) => links.add(l));
  }
  assert.ok(links.size > 150);
  for (const link of links) {
    await page.goto(base + link);
    await page.waitForSelector(`.back[href="${link.split('/drill')[0]}"]`);
    assert.equal(await page.$$eval('.pair svg', (els) => els.length), 2, link);
  }
  for (const [width, height, mode] of [[390, 844], [844, 390], [360, 640]].flatMap((s) => [[...s, 'strum'], [...s, 'speed']])) {
    await page.setViewportSize({ width, height });
    await page.goto(`${base}#/`);
    await page.goto(`${base}#/song/8/drill/F/C`);
    await page.click(`.modes input[value=${mode}] + span`);
    await page.click('.start');
    await page.waitForSelector('.clock');
    await page.evaluate(() => scrollTo(0, 0));
    const [w, clock] = await page.evaluate(() => [document.documentElement.scrollWidth, document.querySelector('.clock').getBoundingClientRect().bottom]);
    assert.ok(w <= width && clock <= height, `${mode} ${width}x${height}: width ${w}, clock ends ${clock}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => globalThis.held === 1);
});

test('nothing failed to load and nothing threw', () => assert.deepEqual(errors, []));

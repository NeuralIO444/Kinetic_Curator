// pageDeadline.selfcheck.mjs — #2911: the shared browser-suite bounds, on fake pages (no browser needed).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  within,
  guardPage,
  boundedClose,
  suiteWatchdog,
  READ_DEADLINE_MS,
  CLOSE_DEADLINE_MS,
} from './pageDeadline.mjs';

let n = 0;
const ok = async (name, fn) => {
  await fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const never = () => new Promise(() => {});

await ok('the bounds: 120 s a read, 30 s a close', () => {
  assert.equal(READ_DEADLINE_MS, 120000);
  assert.equal(CLOSE_DEADLINE_MS, 30000);
});
await ok('within: a settled promise passes through; a pending one rejects by name at the deadline', async () => {
  assert.equal(await within(Promise.resolve(7), 50, 'x'), 7);
  await assert.rejects(within(never(), 30, 'the thing'), /the thing did not finish within 0\.03 s \(hang\)/);
});
await ok('guardPage: evaluate is bounded and named; every other member is the page itself', async () => {
  const fake = {
    url: 'u',
    evaluate: (fn, arg) => (arg === 'hang' ? never() : Promise.resolve(fn(arg))),
    on(ev) {
      return `on ${ev} ${this.url}`;
    },
  };
  const progress = {};
  const page = guardPage(fake, { readMs: 30, progress });
  assert.equal(await page.evaluate((a) => a * 2, 21), 42);
  await assert.rejects(
    page.evaluate(() => 0, 'hang'),
    /renderer unresponsive: page\.evaluate #2 did not finish/,
  );
  assert.equal(progress.lastRead, 'page.evaluate #2');
  assert.equal(page.on('console'), 'on console u', 'methods keep their page');
  assert.equal(page.url, 'u');
});
await ok('boundedClose: closes in order; a hung close resolves false and is logged, never pending', async () => {
  const order = [];
  assert.equal(await boundedClose([async () => order.push(1), async () => order.push(2)], { ms: 50 }), true);
  assert.deepEqual(order, [1, 2]);
  const logs = [];
  assert.equal(await boundedClose([never], { ms: 30, name: 'S', log: (l) => logs.push(l) }), false);
  assert.match(logs[0], /S: browser close did not finish within 0\.03 s \(hang\) — the renderer is wedged/);
});
await ok('suiteWatchdog: past its deadline it prints the wait and the last read, then exits 1', async () => {
  const logs = [];
  let code = null;
  const p = suiteWatchdog('S', 40, { exit: (c) => (code = c), log: (l) => logs.push(l) });
  p.at('the recall');
  p.lastRead = 'page.evaluate #9';
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(code, 1);
  assert.match(logs[0], /S: hang — the suite ran past its/);
  assert.match(logs[1], /in "the recall" for \d+ s; last read page\.evaluate #9/);
  const q = suiteWatchdog('T', 40, { exit: () => assert.fail('stopped'), log: () => {} });
  q.stop();
  await new Promise((r) => setTimeout(r, 60));
});
await ok(
  'pausedRecallPresent reads through the guard: no bare evaluate on the raw page, a watchdog, a bounded close',
  () => {
    const src = readFileSync(new URL('../src/gl/pausedRecallPresent.selfcheck.mjs', import.meta.url), 'utf8');
    assert.match(src, /const page = guardPage\(rawPage/);
    assert.ok(!/rawPage\.evaluate\(/.test(src), 'no unguarded read');
    assert.match(src, /suiteWatchdog\('pausedRecallPresent'/);
    assert.match(src, /await boundedClose\(/);
  },
);
console.log(`pageDeadline.selfcheck: ok (${n} checks)`);

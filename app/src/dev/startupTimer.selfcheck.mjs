// startupTimer.selfcheck.mjs — #2941: the launch timer adds up, counts one launch, and is wired where it says.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createStartupTimer, scriptsArrived, STOP_LOOKING_MS, watchFirstPicture } from './startupTimer.mjs';
import { createDiagnosticsLog } from '../gl/debug/diagnostics.mjs';

const ok = (m) => console.log(`  ok ${m}`);

{
  let t = 0;
  const timer = createStartupTimer({
    clock: () => t,
    shaderTotals: () => ({ ms: 41.6, count: 12 }),
    arrived: () => 300,
  });
  for (const [name, at] of Object.entries({ app: 900, stage: 1000, stageReady: 2500 })) {
    t = at;
    timer.mark(name);
    assert.equal(timer.report(), null, 'no report before the first picture');
  }
  t = 2600;
  timer.mark('picture');
  t = 9000;
  timer.mark('stage'); // the canvas panel mounts again
  const r = timer.report();
  assert.equal(r.total, 2600);
  assert.equal(
    r.rows.reduce((s, row) => s + row.ms, 0),
    r.total,
    'the parts add up to the whole',
  );
  assert.deepEqual(r.shaders, { ms: 42, count: 12 });
  assert.equal(r.rows[0].ms, 300);
  const files = [
    ['a/index-1.js', 280],
    ['a/chapters-2.js?v=1', 300],
    ['a/style.css', 900],
    ['a/data.json', 950],
  ];
  assert.equal(scriptsArrived(files.map(([name, responseEnd]) => ({ name, responseEnd }))), 300, 'only scripts count');
  assert.equal(scriptsArrived([]), 0, 'a browser that does not say');
  ok('the parts add up, and a later mount does not count as a launch');
}

{
  const queue = [];
  const marked = [];
  let nodes = 0;
  watchFirstPicture(
    () => nodes,
    { mark: (n) => marked.push(n) },
    (f) => queue.push(f),
    () => {},
  );
  queue.shift()();
  assert.deepEqual(marked, []);
  nodes = 40;
  queue.shift()();
  assert.deepEqual(marked, [], 'the frame that holds the marks has not been shown yet');
  queue.shift()();
  assert.deepEqual(marked, ['picture']);
  assert.equal(queue.length, 0, 'it stops looking');

  let ms = 0;
  watchFirstPicture(
    () => 0,
    { mark: (n) => marked.push(n) },
    (f) => queue.push(f),
    () => {},
    () => ms,
  );
  queue.shift()();
  assert.equal(queue.length, 1);
  ms = STOP_LOOKING_MS;
  queue.shift()();
  assert.equal(queue.length, 0, 'a stage left empty is not watched for ever');
  ok('the first picture is the frame after the stage first holds marks');
}

{
  const log = createDiagnosticsLog(2);
  for (const kind of ['compile', 'compile', 'link']) log.record({ kind, ms: 5 });
  log.record({ kind: 'template-audit', ok: false });
  log.clear();
  assert.deepEqual(log.totals(), { ms: 15, count: 1 }, 'the total outlives the short event list');
  ok('shader time is summed over every compile and link; a link is one program');
}

{
  const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.match(src('../main.jsx'), /mark\('app'\)/);
  assert.match(src('../panels/CanvasPanel.jsx'), /mark\('stage'\)[\s\S]*createLiveLoop\([\s\S]*mark\('stageReady'\)/);
  assert.match(src('../panels/GovernorXrayPanel.jsx'), /startupTimer\.report\(\)/);
  ok('main, the canvas and X-RAY are wired');
}
console.log('startupTimer.selfcheck: 4 checks passed');

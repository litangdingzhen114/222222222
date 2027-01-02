import assert from 'node:assert/strict';
import test from 'node:test';
import { getCloudInitialState } from '../src/server/cloud-engine.ts';
import { hydrateCloudJobs } from '../src/client/store/cloudHydration.ts';
import type { ArtworkState, Job } from '../src/shared/types.ts';
import { previousProof } from '../src/shared/revision.ts';
import {
  blockers,
  bucket,
  changedPixels,
  changesSinceRun,
  coreBox,
  lastReview,
  preferred,
  readSelection,
  ready,
  relatedIds,
  relations,
  reviewText,
} from '../src/client/components/production/production.ts';

const art: ArtworkState = {
  custom: false,
  title: '鹤',
  filename: 'he.jpg',
  previewUrl: '/art',
  updatedAt: '2026-12-01',
};
function task(id: number, fields: Partial<Job> = {}): Job {
  return {
    id,
    title: String(id),
    kind: 0,
    lane: 3,
    status: 'awaiting_review',
    room: 0,
    size: 50,
    duration: 15,
    frameStyle: 'walnut',
    preset: 'studio',
    callout: '',
    note: '',
    progress: 100,
    runCount: 1,
    dependsOn: [],
    artifact: {
      type: 'image',
      url: `/artifacts/${id}.png`,
      filename: id + '.png',
      width: 1000,
      height: 1000,
    },
    coreRoi: { left: 200, top: 100, width: 600, height: 600 },
    qa: {
      passed: true,
      psnr: 40,
      fidelityScore: 99,
      meanAbsError: 0.5,
      colorShift: 0,
      dimensions: '1000×1000',
      summary: '',
      checkedAt: '2026-12-10',
    },
    ...fields,
  };
}
const parent = task(1, { lane: 4, status: 'approved' });
const room = task(2, { kind: 1, dependsOn: [1] });
const film = task(3, { kind: 3, dependsOn: [1, 2] });
const todo = task(4, { lane: 0, artifact: null, status: 'idle', qa: null, dependsOn: [3] });
const tasks = [parent, room, film, todo];

test('desk opens a live job, then a QA concern, then a reviewable file', () => {
  const rendering = task(5, { lane: 1, status: 'running' });
  const check = task(6, { qa: { ...parent.qa!, passed: false } });
  assert.equal(preferred([...tasks, check, rendering]), rendering);
  assert.equal(preferred([...tasks, check]), check);
  assert.equal(preferred(tasks), room);
  assert.equal(bucket(rendering), '执行中');
  assert.equal(bucket(todo), '待制作');
  assert.equal(bucket(task(7, { lane: 0, status: 'queued' })), '执行中');
});

test('preflight waits for all inputs, skips terminal errors and never queues twice', () => {
  assert.ok(ready(tasks, todo));
  for (const status of ['failed', 'cancelled', 'error', 'queued']) {
    assert.equal(ready(tasks, { ...todo, status }), false);
  }
  assert.equal(ready(tasks, { ...todo, queued: true }), false);
  const rework = task(2, { ...room, lane: 0, status: 'rework' });
  const jobs = [parent, rework, film, todo];
  assert.ok(ready(jobs, rework));
  assert.deepEqual(blockers(jobs, film), [2]);
  assert.deepEqual(changesSinceRun(jobs, film, art), ['#2 未就绪']);
  assert.deepEqual([...relations(jobs, parent).impacted], [2, 3, 4]);
});

test('parallel windows prefer direct dependencies and sanitize deep links', () => {
  assert.deepEqual(relatedIds(tasks, room), [2, 1, 3]);
  assert.deepEqual(relatedIds(tasks, todo), [4, 3]);
  assert.deepEqual(relatedIds([room, task(8, { kind: 1 }), task(9)], room), [2, 8, 9]);
  assert.deepEqual(readSelection([...tasks, task(5)], '?job=2&peers=sham,1,999,1,2,3,4,5'), {
    id: 2,
    panes: [2, 1, 3, 4],
  });
  assert.deepEqual(readSelection(tasks, '?job=87'), { id: 2, panes: [] });
});

test('core alignment rejects video, macro crops, missing and invalid coordinates and changed originals', () => {
  assert.deepEqual(coreBox(room, art), { x: 0.2, y: 0.1, w: 0.6, h: 0.6 });
  assert.equal(coreBox(film, art), null);
  assert.equal(coreBox({ ...parent, preset: 'macro' }, art), null);
  assert.equal(coreBox({ ...room, coreRoi: null }, art), null);
  assert.equal(coreBox({ ...room, coreRoi: { ...room.coreRoi!, left: 410 } }, art), null);
  const replaced = { ...art, updatedAt: '2026-12-12' };
  assert.equal(coreBox(room, replaced), null);
  assert.deepEqual(changesSinceRun(tasks, room, replaced), ['原作已更换']);
  const rerun = { ...room, qa: { ...room.qa!, checkedAt: '2026-12-11' } };
  assert.deepEqual(changesSinceRun([parent, rerun, film], film, art), ['#2 已重新生成']);
});

test('rework marks round-trip in notes and stay bounded when typed manually', () => {
  const msg = reviewText('  画框左下角  ', { x: 0.233, y: 0.65 });
  assert.deepEqual(lastReview('说明\n[审核意见] 早期意见\n[审核意见] ' + msg), {
    message: '画框左下角',
    pin: { x: 0.23, y: 0.65 },
  });
  assert.deepEqual(lastReview('[审核意见] [位置 130%,1%] 检查'), { message: '[位置 130%,1%] 检查' });
  assert.equal(lastReview('说明'), null);
});

test('only retain a compatible full-size predecessor and count decoded pixels, not channels', () => {
  const a = room.artifact!;
  assert.deepEqual(previousProof(room, { ...a, url: 'new' }), { url: a.url, runCount: 1 });
  assert.equal(previousProof(room, { ...a, height: 123 }), null);
  assert.equal(previousProof(room, { ...a, type: 'video' }), null);
  assert.equal(
    previousProof({ ...room, artifact: { ...a, url: '/assets/samples/sample-1002.jpg' } }, a),
    null,
  );
  const before = new Uint8ClampedArray([0, 1, 2, 255, 0, 1, 2, 255]);
  const after = new Uint8ClampedArray([4, 6, 8, 255, 0, 1, 2, 255]);
  assert.equal(changedPixels(before, before), 0);
  assert.equal(changedPixels(before, after), 1);
  after[7] = 0;
  assert.equal(changedPixels(before, after), 2);
  assert.throws(() => changedPixels(before, after.slice(1)));
});

test('cloud initial state includes verified sample coreRoi and invalidates alignment when artwork is replaced', () => {
  const state = getCloudInitialState();
  for (const id of [1001, 1002, 1003]) {
    const job = state.jobs.find((j) => j.id === id)!;
    assert.ok(coreBox(job, state.artwork), `cloud sample #${id} should support core alignment`);
  }
  const job1002 = state.jobs.find((j) => j.id === 1002)!;
  const newerArt: ArtworkState = {
    ...state.artwork,
    custom: true,
    updatedAt: new Date(Date.parse(state.artwork.updatedAt) + 60_000).toISOString(),
  };
  assert.equal(coreBox(job1002, newerArt), null);
  assert.deepEqual(changesSinceRun(state.jobs, job1002, newerArt), ['原作已更换']);
});

test('hydrateCloudJobs backfills missing sample coreRoi from remote defaults while keeping custom artwork invalidation', () => {
  const remote = getCloudInitialState();
  const legacyCached = remote.jobs.map((j) => ({
    ...j,
    coreRoi: undefined,
    qa: j.qa ? { ...j.qa, checkedAt: undefined } : j.qa,
    lastRun: j.lastRun ? { ...j.lastRun, finishedAt: undefined } : j.lastRun,
  }));

  const hydratedDefault = hydrateCloudJobs(legacyCached, remote.jobs, remote.artwork);
  for (const id of [1001, 1002, 1003]) {
    const job = hydratedDefault.find((j) => j.id === id)!;
    assert.ok(coreBox(job, remote.artwork), `hydrated legacy sample #${id} should support core alignment`);
  }

  const customArt: ArtworkState = {
    ...remote.artwork,
    custom: true,
    updatedAt: new Date(Date.parse(remote.artwork.updatedAt) + 60_000).toISOString(),
  };
  const hydratedCustom = hydrateCloudJobs(legacyCached, remote.jobs, customArt);
  const sample1002 = hydratedCustom.find((j) => j.id === 1002)!;
  assert.equal(coreBox(sample1002, customArt), null);
  assert.deepEqual(changesSinceRun(hydratedCustom, sample1002, customArt), ['原作已更换']);
});

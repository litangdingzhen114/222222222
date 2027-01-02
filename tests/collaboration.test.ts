import assert from 'node:assert/strict';
import test from 'node:test';
import {
  changes, demoDesk, duration, editors, jobLabel, liveDesk, REVIEW, script, thumbnail,
} from '../src/client/components/crew/collaboration.ts';
import { handoffNote, HOLD, liveCamera, nodeJobs, panBounds, RECENT, sampleCamera } from '../src/client/components/crew/direction.ts';
import { createDefaultState } from '../src/server/orchestrator.ts';
import type { Job } from '../src/shared/types.ts';

const job = (patch: Partial<Job> = {}): Job => ({ ...createDefaultState().jobs[0], ...patch });
const artifact = { type: 'image', url: '/example.jpg', filename: 'example.jpg' } as const;

test('separate jobs can cross multiple lanes without fake initial handoffs or duplicate signal events', () => {
  const base = job();
  const run = job({ lane: 1, status: 'running', progress: 22 });
  const verify = job({ lane: 2, status: 'verifying', artifact });
  const review = job({ lane: 3, status: 'awaiting_review', artifact });
  const accept = job({ lane: 4, status: 'approved', artifact });
  assert.deepEqual(changes([base], [{ ...base }], 0), []);
  assert.deepEqual(changes([run], [{ ...run, progress: 70 }], 1), []);
  assert.deepEqual(changes([run], [{ ...run, nodeLabel: 'ImageScale' }], 2), []);
  const steps = [base, run, verify, review, accept];
  const log = steps.slice(1).flatMap((state, i) => changes([steps[i]], [state], 10));
  assert.deepEqual(log.map(e => [e.from, e.to]), [[0,1], [1,5], [5,REVIEW], [REVIEW,6]]);
  assert.ok(log.every(e => e.jobId === base.id));
  assert.equal(log[1].media, artifact.url);
  const rework = job({ status: 'rework' });
  const [back] = changes([review], [rework], 100);
  assert.deepEqual([back.from, back.to], [REVIEW,1]);
  assert.equal(changes([run], [job({ status: 'failed', error: 'offline' })], 120)[0].text, 'offline');
});

test('live dependency updates follow the DAG rule that awaiting_review already unblocks the next desk', () => {
  const upstream = job({ lane: 3, status: 'awaiting_review', artifact });
  const downstream = job({ id: 2000, kind: 3, dependsOn: [upstream.id], blockedBy: [upstream.id] });
  assert.ok(jobLabel(downstream).includes('#1001'));
  const unblocked = { ...downstream, blockedBy: [] };
  const running = { ...unblocked, lane: 1 as const, status: 'running' };
  assert.equal(changes([downstream], [unblocked], 1)[0].to, 4);
  const events = changes([upstream, unblocked], [upstream, running], 2);
  assert.deepEqual(events.map(e => [e.from,e.to]), [[0,4], [1,4]]);
  assert.match(events[1].text, /待审核/);
  assert.equal(events[1].media, artifact.url);
  assert.equal(liveDesk(4, [unblocked, running], '/art').busy, true);
  assert.equal(thumbnail(job({ artifact: { ...artifact, type: 'video', posterUrl: '/poster.jpg' } })), '/poster.jpg');
  assert.equal(thumbnail(job({ artifact: { ...artifact, type: 'video' } })), undefined);
});

test('the isolated sample has four simultaneous desks, feedback, resubmission and a review before handoff', () => {
  assert.ok(script.every((e, i) => !e.jobId && e.at < duration && (!i || e.at > script[i-1].at)));
  assert.ok(editors.every(id => demoDesk(id, 5600).busy));
  assert.ok(!demoDesk(3, 14500).busy);
  assert.ok(demoDesk(3, 18500).busy);
  assert.ok(script.some(e => e.from === 5 && e.to === 3));
  assert.equal(script.filter(e => e.to === REVIEW).length, 4);
  assert.deepEqual(script.filter(e => e.to === 6).map(e => e.from), [REVIEW]);
  assert.ok(editors.every(id => demoDesk(id, duration - 1).progress === 100));
});

test('sample follow holds each shot and covers the parallel desks, review and delivery', () => {
  let lastCut = 0;
  const shots = [sampleCamera(0)];
  for (let t = 0; t < duration; t += 50) {
    const next = sampleCamera(t);
    if (next === shots.at(-1)) continue;
    assert.ok(t - lastCut >= HOLD);
    lastCut = t;
    shots.push(next);
  }
  assert.ok(duration - lastCut >= HOLD);
  assert.deepEqual(shots, [null,1,2,4,5,3,4,null,6]);
  assert.equal(handoffNote(script.find(e => e.from === 2 && e.to === 4)!, true), '接入远景');
});

test('live follow prioritizes fresh handoffs, stays with work in progress and releases idle desks', () => {
  const active = job({ lane: 1, status: 'running' });
  const handoff = { at: 80, from: 1, to: 2, text: '' };
  const review = { ...handoff, from: 5, to: REVIEW };
  assert.equal(liveCamera([active], [handoff], 100), 2);
  assert.equal(liveCamera([active], [handoff], 80 + RECENT), 1);
  assert.equal(liveCamera([], [handoff], 80 + RECENT), null);
  assert.equal(liveCamera([], [handoff], 79), null);
  assert.equal(liveCamera([], [review], 81), 5);
  assert.equal(liveCamera([active], [review], 81), 1);
  assert.equal(liveCamera([job({ lane: 2 })], [], 100), 5);
  assert.equal(liveCamera([job()], [], 100), null);
});

test('expanded desks keep different tasks apart and only deliver approved items', () => {
  const square = job({ kind: 0, lane: 2 });
  const scene = job({ id: 1020, kind: 1, lane: 3 });
  const approved = job({ id: 1021, kind: 1, lane: 4 });
  const jobs = [square, scene, approved];
  assert.deepEqual(nodeJobs(2, jobs), [scene, approved]);
  assert.deepEqual(nodeJobs(5, jobs), [square]);
  assert.deepEqual(nodeJobs(6, jobs), [approved]);
});

test('panning stops at the edge of zoomed art, recentering any axis that fits', () => {
  assert.deepEqual(panBounds(999,-999,2,300,400,480,400), { x: 60, y: -200 });
  assert.deepEqual(panBounds(-100,120,2,180,400,480,400), { x: 0, y: 120 });
  assert.deepEqual(panBounds(-100,120,1,180,400,480,400), { x: 0, y: 0 });
});

test('a late dispatch response cannot undo newer SSE state or create a second handoff', async t => {
  const { useStudioStore: store } = await import('../src/client/store/useStudioStore.ts');
  const saved = store.getState();
  t.after(() => store.setState(saved, true));
  const pending = job();
  const running = { ...pending, lane: 1 as const, status: 'running', progress: 45 };
  const announced: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    store.setState({ jobs: [running] });
    return Response.json(url.endsWith('run-queue')
      ? { state: { autoSchedule: true, jobs: [pending] }, started: [pending.id] }
      : { job: { ...pending, status: 'queued' } });
  });
  for (const queue of [true, false]) {
    store.setState({ mode: 'local', jobs: [pending], showToast: () => {} });
    const unsubscribe = store.subscribe((next, prev) => {
      for (const e of changes(prev.jobs, next.jobs, 0)) announced.push(e.text);
    });
    if (queue) await store.getState().runPendingQueue();
    else await store.getState().runJob(pending.id);
    unsubscribe();
    assert.equal(store.getState().jobs[0].progress, 45);
    assert.equal(announced.length, 1);
    assert.match(announced.pop()!, /开始制作/);
  }
});

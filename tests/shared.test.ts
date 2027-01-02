import assert from 'node:assert/strict';
import test from 'node:test';
import { computeDepStatus, computeTopologicalDepths, wouldCreateCycle } from '../src/shared/dag.ts';
import { createJobSchema, updateJobSchema } from '../src/shared/schemas.ts';

test('DAG cycle detection rejects self-loops and indirect cycles while allowing diamonds', () => {
  const jobs = [
    { id: 1001, dependsOn: [] },
    { id: 1002, dependsOn: [1001] },
    { id: 1004, dependsOn: [1001, 1002] },
  ];
  assert.equal(wouldCreateCycle(jobs, 1001, [1001]), true);
  assert.equal(wouldCreateCycle(jobs, 1001, [1004]), true);
  assert.equal(wouldCreateCycle(jobs, 1002, [1004]), true);
  assert.equal(wouldCreateCycle(jobs, 1004, [1001, 1002]), false);
  const depths = computeTopologicalDepths(jobs);
  assert.equal(depths.get(1001), 0);
  assert.equal(depths.get(1002), 1);
  assert.equal(depths.get(1004), 2);
});

test('Zod schemas validate multi-dependency arrays and reject invalid job fields', () => {
  const ok = createJobSchema.safeParse({ title: '新分镜', kind: 3, dependsOn: [1001, 1002], duration: 20 });
  assert.equal(ok.success, true);
  if (ok.success) {
    assert.deepEqual(ok.data.dependsOn, [1001, 1002]);
  }
  assert.equal(createJobSchema.safeParse({ title: '   ', kind: 0 }).success, false);
  assert.equal(updateJobSchema.safeParse({ size: 999 }).success, false);
});

test('computeDepStatus reports blockedBy only for dependencies below lane 3', () => {
  const jobs = [
    { id: 1001, title: '主图', lane: 4, dependsOn: [] },
    { id: 1002, title: '场景', lane: 0, dependsOn: [1001] },
    { id: 1004, title: '视频', lane: 0, dependsOn: [1001, 1002] },
  ];
  const { blockedBy } = computeDepStatus(jobs, 1004);
  assert.deepEqual(blockedBy, [1002]);
});

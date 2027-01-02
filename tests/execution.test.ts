import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultState } from '../src/server/orchestrator.ts';
import { fetchLocalJobWorkflow } from '../src/client/api/client.ts';
import { demoDesk, editors } from '../src/client/components/crew/collaboration.ts';
import { chooseRow, liveRows, materialLinks, operators, pinnedJobs, sampleOperators, sampleRows } from '../src/client/components/crew/execution.ts';
import type { Job } from '../src/shared/types.ts';

const defaults = createDefaultState().jobs[0];
function job(id:number, kind:Job['kind'], lane:Job['lane'], dependsOn:number[] = []): Job {
  return { ...defaults, id, kind, lane, dependsOn, blockedBy:undefined, status: ['idle','running','verifying','awaiting_review','approved'][lane] };
}

test('inspector distinguishes blocked inputs, satisfied work awaiting approval and same-desk dependencies', () => {
  const rows = liveRows([job(1,0,0), job(2,0,3), job(3,2,0,[1,2]), job(4,2,0,[2]), job(5,2,0,[4])]);
  assert.deepEqual(rows[2].blocked,[1]);
  assert.equal(rows[2].state,'attention');
  assert.equal(rows[3].issue,undefined);
  assert.deepEqual(rows[4].blocked,[4]);
  assert.deepEqual(materialLinks(rows,0),[{source:1,target:3,state:'blocked',count:3}]);
  assert.deepEqual(materialLinks(rows,0,4),[{source:1,target:3,state:'ready',count:1}]);
  assert.equal(chooseRow(rows,3,1)?.id,1);
  assert.equal(chooseRow([],null),undefined);
});

test('dependency inspection pins the blocking asset, the selected job and its downstream desk', () => {
  const rows = liveRows([job(1,0,3), job(2,0,0), job(3,2,0,[1,2]), job(4,3,0,[3]), job(5,2,0,[3])]);
  assert.deepEqual([...pinnedJobs(rows,3,true).values()].map(j=>j.id),[3,2,4]);
  assert.deepEqual([...pinnedJobs(rows,3,false).values()].map(j=>j.id),[3]);
  assert.equal(pinnedJobs(rows,undefined,true).size,0);
});

test('live selection follows work, while manual tasks and problems stay inspectable', () => {
  const rows = liveRows([{...job(1,1,0), status:'failed', error:'offline'}, job(2,2,1), job(3,3,2), job(4,4,4)]);
  assert.equal(chooseRow(rows,null)?.id,2);
  assert.equal(chooseRow(rows,5)?.id,3);
  assert.equal(chooseRow(rows,6)?.id,4);
  assert.equal(chooseRow(rows,2,1)?.issue,'offline');
  assert.equal(rows[3].progress,100);
});

test('sample handoffs and operators are independent of the real queue and local engine', () => {
  const rows = sampleRows(editors.map(id => demoDesk(id,5600)));
  assert.ok(rows.every(row => row.state === 'active' && !row.job && !row.blocked.length));
  assert.deepEqual(materialLinks(rows,5600).map(l=>l.state),['ready','pending','pending']);
  assert.deepEqual(materialLinks(rows,11000,4).map(l=>l.source),[3,2]);
  assert.ok(sampleOperators[4].some(op => op.inputs.length === 3));
  assert.ok(sampleOperators[1].every(op => op.durationMs == null));
});

test('operator connections come from graph inputs, never from adjacent trace timestamps', () => {
  const trace = [
    {nodeId:'1',classType:'LoadImage',label:'输入',durationMs:0,cached:true},
    {nodeId:'ffmpeg',classType:'FFmpeg',label:'编码',durationMs:1500},
  ];
  const list = operators({trace, graph:{
    '1':{class_type:'LoadImage',inputs:{}},
    '2':{class_type:'ImageScale',inputs:{image:['1',0],width:1024}},
  }});
  assert.deepEqual(list.map(n=>n.inputs),[[],['1'],[]]);
  assert.equal(list[0].cached,true);
  assert.equal(list[2].classType,'FFmpeg');
  assert.equal(operators({trace}).length,2);
});

test('legacy workflow detail keeps the graph count independent of additional encoding steps', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    id:1004, title:'分镜', lastRun:{graph:{1:{class_type:'SaveImage',inputs:{}}},trace:[{nodeId:'1'},{nodeId:'ffmpeg'}]},
  }));
  assert.equal((await fetchLocalJobWorkflow(1004)).lastRun?.nodeCount,1);
});

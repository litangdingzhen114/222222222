import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {callSyntax, describeOp, finish, loop, svgFile} from '../src/client/components/crew/atelier/score.ts';
import {artPathCount, channels, operations, pathCount} from '../src/client/components/crew/atelier/crane.ts';
import {sample, initial} from '../src/client/components/crew/atelier/scene.ts';

test('parallel drawing schedules contain independent construction, sketch, observe-and-correct and final paths',()=>{
  assert.equal(channels.length,7);
  for (const list of channels) {
    for (const role of ['guide','draft','check','art'])assert.ok(list.some(op=>op.role===role), `missing role ${role}`);
    for(const [i,op] of list.entries()){
      assert.ok(op.at>=0 && op.at<op.until && op.until<=finish, `${op.title} timing`);
      assert.ok(i===0 || list[i-1].until<=op.at, `${op.title} overlaps ${list[i-1]?.title}`);
      assert.equal(operations[op.index],op);
      assert.ok(op.marks.every(m=>m.d.startsWith('M')&&!/NaN|undefined|Infinity/.test(m.d)));
    }
  }
  assert.ok(loop>finish);
  assert.ok(artPathCount>2000 && pathCount>artPathCount);
});

test('operation log and centered CAD timeline track the active step, layer pin and call syntax',()=>{
  let previous=0;
  for(let t=0;t<=loop;t+=.125){
    const state=sample(t,initial);
    assert.ok(state.count>=previous);
    previous=state.count;
    assert.equal(state.count,operations.filter(o=>o.at<=t).reduce((n,o)=>n+o.marks.length,0));
    assert.ok(state.timeline.includes(state.active));
    const pinned=sample(t,{...initial,pin:2});
    assert.equal(pinned.focus,2);
    assert.ok(pinned.history.every(o=>o.agent===2 && o.at<=t));
    assert.ok(pinned.timeline.every(o=>o.agent===2));
  }
  // Verify Observe & Correct phase is active around t = 10s
  const checkState=sample(10.0,initial);
  assert.equal(checkState.phase,2);
  assert.equal(checkState.active.role,'check');
  assert.match(callSyntax(checkState.active,[300,200]),/^verify\(/);
  assert.ok(describeOp(checkState.active).includes('观察修正'));

  const end=sample(finish,initial);
  assert.equal(end.count,pathCount);
  assert.equal(end.progress,100);
  assert.deepEqual(end.completed,channels.map(c=>c.length));
});

test('standalone SVG renders without raster references, guides, checks or hidden objects',async()=>{
  const svg=svgFile(operations);
  assert.doesNotMatch(svg,/<image|data:image|foreignObject|<script|href=/);
  const all=new Set(Array.from(svg.matchAll(/data-id="(\d+)"/g),m=>Number(m[1])));
  const cut=svgFile(operations,[1,3]);
  for(const o of operations){
    assert.equal(all.has(o.index),o.role==='art');
    assert.equal(cut.includes('data-id="'+o.index+'"'),o.role==='art'&&![1,3].includes(o.agent));
  }
  const render=(xml:string)=>sharp(Buffer.from(xml)).resize(250).png().toBuffer();
  assert.notDeepEqual(await render(svg),await render(cut));
});

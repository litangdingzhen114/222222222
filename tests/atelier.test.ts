import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {revisedShape, describeOp, finish, loop, svgFile} from '../src/client/components/crew/atelier/score.ts';
import {artPathCount, bend, channels, outlineOf, operations, pathCount} from '../src/client/components/crew/atelier/crane.ts';
import {sample, initial, idOf, signature} from '../src/client/components/crew/atelier/scene.ts';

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

test('revisions reshape existing objects without adding marks to the drawing',()=>{
  const edits=operations.filter(o=>o.edit);
  assert.equal(edits.length,7);
  for(const op of edits){
    assert.deepEqual(op.marks,[]);
    const edit=op.edit!;
    assert.equal(edit.target.role,'art');
    assert.equal(edit.target.agent,op.agent);
    assert.ok(edit.target.until<op.at);
    assert.equal(idOf(op),idOf(edit.target));
    const before=revisedShape(op,0);
    const mid=revisedShape(op,(op.at+op.until)/2);
    const after=revisedShape(op,finish);
    assert.deepEqual(before.p,edit.from);
    assert.deepEqual(after.p,edit.to);
    assert.notEqual(before.d,mid.d);
    assert.notEqual(mid.d,after.d);
    assert.notEqual(before.d,after.d);
    assert.equal(after.d,edit.target.marks[0].d);
    assert.equal(edit.reshape(edit.to),after.d);
    assert.equal(signature(edit.target,0),before.d);
    assert.equal(signature(edit.target,finish),after.d);
    assert.ok(describeOp(op).includes('→'));
    assert.equal(sample(finish,{...initial,inspect:op.index}).active,op);
  }
});

test('only started marks and past operations are counted, including when pinned',()=>{
  let previous=0;
  for(let t=0;t<=loop;t+=.05){
    const state=sample(t,initial);
    assert.ok(state.count>=previous);
    previous=state.count;
    assert.ok(state.count<=operations.filter(o=>o.at<=t).reduce((n,o)=>n+o.marks.length,0));
    assert.ok(state.history.every(o=>o.at<=t));
    const pinned=sample(t,{...initial,pin:2});
    assert.equal(pinned.focus,2);
    assert.ok(pinned.history.every(o=>o.agent===2 && o.at<=t));
  }
  const checkState=sample(10,initial);
  assert.equal(checkState.phase,3);
  assert.equal(checkState.active.role,'check');
  assert.ok(checkState.parallel>=3);
  assert.equal(sample(0,initial).count,0);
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
  const moved=svgFile(operations,[],{2:[12.5,-35]});
  const shifted=Array.from(moved.matchAll(/transform="translate\(12.5 -35\)"><g data-id="(\d+)"/g),m=>Number(m[1]));
  assert.deepEqual(shifted.sort((a,b)=>a-b),channels[2].filter(o=>o.role==='art').map(o=>o.index));
  assert.notDeepEqual(await render(svg),await render(moved));
  assert.notDeepEqual(await render(svg),await render(cut));
});

test('dragging a feather control reflows its later fibers, preserves other strokes and survives export',()=>{
  const forms=operations.filter(o=>o.handles);
  const fibers=operations.filter(o=>outlineOf(o)!==o);
  assert.equal(fibers.length,forms.length);
  assert.ok(forms.length>100);
  for(const hatch of fibers){
    const form=outlineOf(hatch);
    const changed=bend(form,{},3,[340.5,112]);
    assert.deepEqual(changed[form.index]?.handles?.[3],[340.5,112]);
    assert.equal(Object.keys(changed).length,2);
    for(const step of [form,hatch]){
      const paths=changed[step.index]!.paths;
      assert.equal(paths.length,step.marks.length);
      paths.forEach((d,j)=>{
        assert.notEqual(d,step.marks[j].d);
        assert.match(d,/340\.5 112/);
      });
    }
    const restored=bend(form,changed,3,form.handles![3]);
    for(const step of [form,hatch])assert.deepEqual(restored[step.index]!.paths,step.marks.map(m=>m.d));
  }
  const example=forms[0];
  const xml=svgFile(operations);
  const changes=bend(example,{},1,[14,190]);
  const other=bend(forms[1],changes,2,[294,191]);
  assert.equal(changes[example.index],other[example.index]);
  const output=svgFile(operations,[],{[example.agent]:[5,4]},other);
  for(const item of Object.values(other))for(const path of item!.paths)assert.ok(output.includes(path));
  assert.equal(svgFile(operations),xml);
});

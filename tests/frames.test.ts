import assert from 'node:assert/strict';
import test from 'node:test';
import { amend, frames, layout, readEdits, type Box, type Edit } from '../src/client/components/crew/frames.ts';

function checkCanvas(boxes: Box[]) {
  assert.equal(boxes.length, 9);
  boxes.forEach(([x,y,w,h], i) => {
    assert.ok(w > 0 && h > 0);
    assert.ok(x - w/2 >= 0 && x + w/2 <= 100 && y - h/2 >= 0 && y + h/2 <= 100);
    boxes.slice(0,i).forEach(([u,v,a,b], j) => {
      const dx = Math.abs(x-u) - (w+a)/2;
      const dy = Math.abs(y-v) - (h+b)/2;
      assert.ok(dx >= 1.99 || dy >= 1.99, `frames ${i} and ${j} need clearance`);
    });
  });
}

test('corner and side drags resize the target while keeping every agent in the canvas', () => {
  for (const [width,height] of [[290,425],[364,638],[669,467],[729,590],[730,440],[948,650],[1304,768],[2000,1200]]) {
    const size = {width, height};
    const initial = layout(size);
    checkCanvas(initial);
    for (const id of frames) {
      const full = layout(size, [{ id, w: 100, h: 100 }]);
      assert.ok(full[id][2] > initial[id][2] && full[id][3] > initial[id][3]);
      checkCanvas(full);
      checkCanvas(layout(size,[{id, w: 1, h: 1, north: true, west: true}]));
    }
    let edits: Edit[] = [];
    for (let i = 0; i < 128; i++) {
      const id = frames[(i * 5) % frames.length];
      const value = (i * 13) % 100 + 1;
      edits = amend(edits, i % 3 === 0 ? {id, w: value, west: i % 4 === 0} :
        i % 3 === 1 ? {id, h: value, north: i % 4 === 1} : { id, w: value, h: 101-value });
      checkCanvas(layout(size, edits));
      assert.ok(edits.length <= 2 * frames.length);
    }
  }
});

test('edge drags keep the opposite edge anchored while there is room', () => {
  const size = {width:1240, height:820};
  const [x,y,w,h] = layout(size)[2];
  for (const reverse of [true,false]) {
    const [cx,cy,cw,ch] = layout(size,[{id:2, w:w+4, h:h+4, west:reverse, north:reverse}])[2];
    assert.deepEqual([cw,ch],[w+4,h+4]);
    assert.deepEqual([cx,cy],reverse ? [x-2,y-2] : [x+2,y+2]);
  }
});

test('horizontal adjustments and persistence respect earlier vertical edits', () => {
  const size = { width: 670, height: 467 };
  const edits = [{id:1,w:60,h:47}, {id:4,w:65,h:42,north:true,west:true}];
  const before = layout(size, edits);
  const next = amend(edits,{id:1,w:52});
  const after = layout(size, readEdits(JSON.stringify(next)));
  assert.equal(after[1][2],52);
  before.forEach((b,i) => assert.deepEqual([b[1], b[3]],[after[i][1], after[i][3]]));
  for (const bad of ['invalid', '[null]', '[{"id":7,"w":85}]','[{"id":1,"w":-10}]','[{"id":5,"h":"100"}]']) {
    assert.deepEqual(readEdits(bad),[]);
  }
});

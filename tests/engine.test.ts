import assert from 'node:assert/strict';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ensureSourceAssets, saveCustomArtwork, verifyArtworkFidelity } from '../src/server/assets.ts';
import { renderJobInCloud } from '../src/server/cloud-engine.ts';
import { buildZipBuffer } from '../src/server/zip.ts';

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'straw-engine-test-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('ensureSourceAssets slices 4 PNGs, fidelity self-check is 100%, and corrupt artwork upload is rejected', async () => {
  await withTempDir(async (dir) => {
    const sources = await ensureSourceAssets(dir);
    for (const p of [sources.defaultPaintingPath, ...sources.roomPaths]) {
      const info = await stat(p);
      assert.ok(info.size > 5000);
    }
    const qa = await verifyArtworkFidelity({
      originalPath: sources.defaultPaintingPath,
      renderedPath: sources.defaultPaintingPath,
      roi: null,
    });
    assert.equal(qa.passed, true);
    assert.equal(qa.fidelityScore, 100);

    await assert.rejects(
      () => saveCustomArtwork(Buffer.from('not-an-image-bytes'), 'bad.png', dir),
      /有效图片|unsupported/i,
    );
  });
});

test('buildZipBuffer produces valid UTF-8 PKZIP archive for Chinese filenames', () => {
  const buf = buildZipBuffer([
    { name: '1001_方形商品主图.jpg', data: Buffer.from('fake-jpeg-bytes') },
    { name: 'manifest.json', data: JSON.stringify({ ok: true }) },
  ]);
  assert.equal(buf.readUInt32LE(0), 0x04034b50);
  assert.equal(buf.readUInt16LE(6), 0x0800);
  assert.ok(buf.includes(Buffer.from('1001_方形商品主图.jpg', 'utf8')));
});

test('renderJobInCloud executes all 5 workflows with fidelity >= 94 and structured graph/trace', async () => {
  await withTempDir(async (dir) => {
    const jobs = [
      { id: 2001, title: '主图测试', kind: 0 as const, preset: 'studio' as const, frameStyle: 'gold' as const },
      { id: 2002, title: '书房场景', kind: 1 as const, room: 1 as const, size: 48, frameStyle: 'gold' as const },
      { id: 2003, title: '详情页测试', kind: 2 as const, callout: '金羽织光', note: '非遗麦秆画纹理清晰' },
      { id: 2004, title: '玄关视频分镜', kind: 3 as const, room: 0 as const, duration: 20, frameStyle: 'walnut' as const },
      { id: 2005, title: '画芯质检', kind: 4 as const },
    ];

    let refUrl: string | null = null;
    let refRoi = null;
    for (const job of jobs) {
      const res = await renderJobInCloud({
        job,
        artworkTitle: '鹤舞朝阳',
        referenceDataUrl: job.kind === 4 ? refUrl : null,
        referenceCoreRoi: job.kind === 4 ? refRoi : null,
        referenceTitle: '#2002 书房场景',
        dataDir: dir,
      });
      assert.ok(res.artifact.url.startsWith('data:image/'));
      assert.ok(res.qa.fidelityScore >= 94, `kind ${job.kind} fidelity=${res.qa.fidelityScore}`);
      assert.ok(res.lastRun.trace.length >= 3);
      assert.ok(res.lastRun.graph && Object.keys(res.lastRun.graph).length >= 4);
      if (job.kind === 1) {
        refUrl = res.artifact.url;
        refRoi = res.coreRoi;
      }
      if (job.kind === 3) {
        assert.equal(res.artifact.type, 'storyboard');
        assert.equal(res.artifact.shots?.length, 3);
      }
    }
  });
});

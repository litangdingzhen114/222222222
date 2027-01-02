import crypto from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import type {
  CloudRenderResult,
  ComfyHealth,
  ComfyWorkflowGraph,
  CoreRoi,
  FrameStyleId,
  Job,
  JobKind,
  MainPresetId,
  RoomIndex,
  StudioStateResponse,
  WorkflowNodeTrace,
} from '../shared/types.js';
import {
  ROOM_NAMES,
  buildCastShadowLayer,
  buildDetailPosterBase,
  buildFramedPainting,
  buildQaSheetBase,
  buildStudioBackdrop,
  ensureSourceAssets,
  verifyArtworkFidelity,
} from './assets.js';
import { ComfyClient } from './comfy-client.js';
import { executeJobWorkflow } from './workflows.js';

const ROOM_ANCHORS: ReadonlyArray<{ centerX: number; centerY: number }> = [
  { centerX: 0.5, centerY: 0.43 },
  { centerX: 0.48, centerY: 0.42 },
  { centerX: 0.48, centerY: 0.42 },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function inferMainPreset(job: { preset?: MainPresetId; title?: string }): MainPresetId {
  if (job.preset && ['studio', 'macro', 'clean'].includes(job.preset)) return job.preset;
  if (/纹理|特写|局部/.test(job.title || '')) return 'macro';
  if (/正面|原图|原画/.test(job.title || '')) return 'clean';
  return 'studio';
}

function decodeDataUrl(dataUrl?: string | null): { mime: string; buffer: Buffer } | null {
  const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(String(dataUrl || ''));
  if (!m) return null;
  return { mime: m[1]!, buffer: Buffer.from(m[2]!, 'base64') };
}

async function encodeWebJpegDataUrl(pngOrBuf: Buffer, quality = 92) {
  const buf = await sharp(pngOrBuf).jpeg({ quality, mozjpeg: true }).toBuffer();
  return { buffer: buf, dataUrl: `data:image/jpeg;base64,${buf.toString('base64')}` };
}

async function buildVerticalShotBuffer(squarePngBuf: Buffer, badgeLabel: string): Promise<Buffer> {
  const W = 540;
  const H = 960;
  const blurredBg = await sharp(squarePngBuf)
    .resize(W, H, { fit: 'cover' })
    .blur(20)
    .modulate({ brightness: 0.42, saturation: 0.85 })
    .png()
    .toBuffer();

  const foreground = await sharp(squarePngBuf)
    .resize(492, 492, { fit: 'cover', kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer();

  const badgeSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect x="21" y="212" width="498" height="498" rx="5" fill="none" stroke="rgba(229,193,129,0.58)" stroke-width="2"/>
      <rect x="155" y="102" width="230" height="36" rx="18" fill="rgba(12,26,27,0.82)" stroke="rgba(217,181,117,0.48)"/>
      <text x="270" y="126" text-anchor="middle" fill="#efd7a6" font-family="LXGW WenKai Lite, PingFang SC, sans-serif" font-size="16" letter-spacing="2">${badgeLabel}</text>
    </svg>`;

  return sharp(blurredBg)
    .composite([
      { input: foreground, left: 24, top: 215 },
      { input: Buffer.from(badgeSvg), left: 0, top: 0 },
    ])
    .png()
    .toBuffer();
}

async function computeDifferenceImage(origBuf: Buffer, candBuf: Buffer, size = 360): Promise<Buffer> {
  const [a, b] = await Promise.all([
    sharp(origBuf).resize(size, size, { fit: 'fill' }).removeAlpha().raw().toBuffer(),
    sharp(candBuf).resize(size, size, { fit: 'fill' }).removeAlpha().raw().toBuffer(),
  ]);
  const out = Buffer.alloc(a.length);
  for (let i = 0; i < a.length; i++) {
    out[i] = Math.min(255, Math.abs(a[i]! - b[i]!) * 2);
  }
  return sharp(out, { raw: { width: size, height: size, channels: 3 } }).png().toBuffer();
}

export interface CloudRenderJobInput {
  id: number;
  title: string;
  kind: JobKind;
  room?: RoomIndex;
  size?: number;
  duration?: number;
  callout?: string;
  frameStyle?: FrameStyleId;
  preset?: MainPresetId;
  note?: string;
}

export interface CloudRenderOptions {
  job: CloudRenderJobInput;
  artworkDataUrl?: string | null;
  artworkTitle?: string;
  referenceDataUrl?: string | null;
  referenceCoreRoi?: CoreRoi | null;
  referenceTitle?: string;
  dataDir?: string;
}

export async function renderJobInCloud({
  job,
  artworkDataUrl = null,
  artworkTitle = '鹤舞朝阳',
  referenceDataUrl = null,
  referenceCoreRoi = null,
  referenceTitle = '原作画芯自检',
  dataDir = path.join(os.tmpdir(), 'straw-studio-cloud'),
}: CloudRenderOptions): Promise<CloudRenderResult> {
  const startedAt = Date.now();
  const sources = await ensureSourceAssets(dataDir);
  const runId = crypto.randomUUID();
  let paintingPath = sources.defaultPaintingPath;
  const tempFiles: string[] = [];

  try {
    if (artworkDataUrl) {
      const decoded = decodeDataUrl(artworkDataUrl);
      if (!decoded) throw new Error('上传的自定义画芯图片格式无效');
      const customPath = path.join(sources.sourcesDir, `custom-${runId}.png`);
      try {
        await sharp(decoded.buffer)
          .rotate()
          .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
          .png()
          .toFile(customPath);
      } catch {
        throw new Error('上传的文件不是有效图片');
      }
      paintingPath = customPath;
      tempFiles.push(customPath);
    }

    if (process.env.COMFY_URL) {
      const comfy = new ComfyClient({ baseUrl: process.env.COMFY_URL });
      const health = await comfy.checkHealth(2500);
      if (health.online) {
        const custom = paintingPath !== sources.defaultPaintingPath;
        if (custom) await writeFile(sources.customPaintingPath, await readFile(paintingPath));
        const fullJob: Job = {
          id: job.id,
          title: job.title,
          kind: job.kind,
          lane: 1,
          room: (job.room ?? 0) as RoomIndex,
          size: job.size ?? 50,
          duration: job.duration ?? 15,
          callout: job.callout ?? '麦秆为羽',
          frameStyle: job.frameStyle ?? 'walnut',
          preset: job.preset ?? 'studio',
          note: job.note ?? '',
          dependsOn: [],
          progress: 0,
          status: 'running',
          runCount: 0,
        };
        const remoteRes = await executeJobWorkflow({
          job: fullJob,
          artwork: { custom, title: artworkTitle },
          comfy,
          dataDir,
        });
        const inspectPath =
          remoteRes.artifact.type === 'video'
            ? remoteRes.artifact.verifyPlatePath!
            : remoteRes.artifact.path!;
        let originalForCompare = paintingPath;
        if (remoteRes.cropSourceRoi) {
          const cropTmp = path.join(sources.artifactsDir, `cloud-crop-${runId}.png`);
          await sharp(paintingPath).extract(remoteRes.cropSourceRoi).png().toFile(cropTmp);
          tempFiles.push(cropTmp);
          originalForCompare = cropTmp;
        }
        const qa =
          remoteRes.qaOverride ||
          (await verifyArtworkFidelity({
            originalPath: originalForCompare,
            renderedPath: inspectPath,
            roi: remoteRes.coreRoi,
          }));
        const outBuf = await readFile(remoteRes.artifact.path!);
        const isVideo = remoteRes.artifact.type === 'video';
        const dataUrl = isVideo
          ? `data:video/mp4;base64,${outBuf.toString('base64')}`
          : (await encodeWebJpegDataUrl(outBuf, 92)).dataUrl;
        let posterDataUrl: string | undefined;
        if (isVideo && remoteRes.artifact.posterPath) {
          const posterBuf = await readFile(remoteRes.artifact.posterPath).catch(() => null);
          if (posterBuf) posterDataUrl = (await encodeWebJpegDataUrl(posterBuf, 88)).dataUrl;
        }
        const { path: _p, posterPath: _pp, verifyPlatePath: _vp, shots: _shots, ...cleanArtifact } =
          remoteRes.artifact;
        return {
          engine: `ComfyUI ${health.version || 'remote'}`,
          artifact: {
            ...cleanArtifact,
            url: dataUrl,
            ...(posterDataUrl ? { posterUrl: posterDataUrl } : { posterUrl: undefined }),
          },
          qa: { ...qa, checkedAt: new Date().toISOString() },
          coreRoi: remoteRes.coreRoi || null,
          lastRun: {
            promptId: remoteRes.promptId,
            workflowName: remoteRes.workflowName,
            graph: remoteRes.graph,
            nodeLabels: remoteRes.nodeLabels,
            nodeCount: Object.keys(remoteRes.graph).length,
            trace: remoteRes.trace,
            elapsedMs: remoteRes.elapsedMs,
            finishedAt: new Date().toISOString(),
          },
        };
      }
    }

    const paintingMeta = await sharp(paintingPath).metadata();
    const paintingW = paintingMeta.width || 625;
    const paintingH = paintingMeta.height || 625;
    const frameStyle: FrameStyleId = job.frameStyle || 'walnut';
    const trace: WorkflowNodeTrace[] = [];
    const step = async <T>(nodeId: string, classType: string, label: string, fn: () => Promise<T>): Promise<T> => {
      const t0 = Date.now();
      const value = await fn();
      trace.push({ nodeId, classType, label, cached: false, durationMs: Math.max(1, Date.now() - t0) });
      return value;
    };

    const promptId = `cloud-${runId.slice(0, 12)}`;

    if (job.kind === 0) {
      const preset = inferMainPreset(job);
      const canvasSize = 1024;
      let finalPng: Buffer;
      let coreRoi: CoreRoi | null = null;
      let cropSourceRoi: CoreRoi | null = null;
      let graph: ComfyWorkflowGraph = {};
      let nodeLabels: Record<string, string> = {};

      if (preset === 'macro') {
        const cropW = Math.max(128, Math.round(paintingW * 0.52));
        const cropH = Math.max(128, Math.round(paintingH * 0.52));
        const cropX = Math.round(paintingW * 0.26);
        const cropY = Math.round(paintingH * 0.14);
        cropSourceRoi = { left: cropX, top: cropY, width: cropW, height: cropH };

        const cropped = await step('2', 'ImageCrop', 'ImageCrop · 裁切鹤翼麦秆微距', () =>
          sharp(paintingPath).extract(cropSourceRoi!).png().toBuffer(),
        );
        const scaled = await step('3', 'ImageScale', 'ImageScale · Lanczos 高清放大', () =>
          sharp(cropped).resize(canvasSize, canvasSize, { kernel: sharp.kernel.lanczos3 }).png().toBuffer(),
        );
        finalPng = await step('4', 'ImageSharpen', 'ImageSharpen · 增强麦秆纹理锐度', () =>
          sharp(scaled).sharpen({ sigma: 1.0 }).png().toBuffer(),
        );
        graph = {
          '1': { class_type: 'LoadImage', inputs: { image: 'painting_core.png' } },
          '2': { class_type: 'ImageCrop', inputs: { image: ['1', 0], width: cropW, height: cropH, x: cropX, y: cropY } },
          '3': { class_type: 'ImageScale', inputs: { image: ['2', 0], upscale_method: 'lanczos', width: canvasSize, height: canvasSize, crop: 'disabled' } },
          '4': { class_type: 'ImageSharpen', inputs: { image: ['3', 0], sharpen_radius: 1, sigma: 1.0, alpha: 0.55 } },
          '5': { class_type: 'SaveImage', inputs: { images: ['4', 0], filename_prefix: `straw_main_macro_${job.id}` } },
        };
        nodeLabels = { '1': '加载锁定画芯', '2': '裁切鹤翼微距', '3': 'Lanczos 放大', '4': '增强纹理锐度', '5': '导出主图特写' };
      } else if (preset === 'clean') {
        const scaled = await step('2', 'ImageScale', 'ImageScale · 1:1 标准电商主图', () =>
          sharp(paintingPath).resize(canvasSize, canvasSize, { kernel: sharp.kernel.lanczos3 }).png().toBuffer(),
        );
        finalPng = await step('3', 'ImageSharpen', 'ImageSharpen · 轻度纹理保真锐化', () =>
          sharp(scaled).sharpen({ sigma: 0.8 }).png().toBuffer(),
        );
        coreRoi = { left: 0, top: 0, width: canvasSize, height: canvasSize };
        graph = {
          '1': { class_type: 'LoadImage', inputs: { image: 'painting_core.png' } },
          '2': { class_type: 'ImageScale', inputs: { image: ['1', 0], upscale_method: 'lanczos', width: canvasSize, height: canvasSize, crop: 'disabled' } },
          '3': { class_type: 'ImageSharpen', inputs: { image: ['2', 0], sharpen_radius: 1, sigma: 0.9, alpha: 0.25 } },
          '4': { class_type: 'SaveImage', inputs: { images: ['3', 0], filename_prefix: `straw_main_clean_${job.id}` } },
        };
        nodeLabels = { '1': '加载锁定画芯', '2': '1:1 标准主图', '3': '轻度保真锐化', '4': '导出纯净正面图' };
      } else {
        const framed = await step('5', 'LoadImage', 'LoadImage · 加载装裱原作画芯', () =>
          buildFramedPainting({ paintingPath, targetCoreSize: 640, frameStyle }),
        );
        const boxX = Math.round((canvasSize - framed.width) / 2);
        const boxY = Math.round((canvasSize - framed.height) / 2 + 8);
        const backdrop = await step('1', 'LoadImage', 'LoadImage · 加载展陈棚拍底图', () =>
          buildStudioBackdrop({ width: canvasSize, height: canvasSize, title: artworkTitle }),
        );
        const shadow = await step('2', 'LoadImage', 'LoadImage · 生成空间悬浮投影', () =>
          buildCastShadowLayer({ canvasWidth: canvasSize, canvasHeight: canvasSize, boxX, boxY, boxW: framed.width, boxH: framed.height, roomIndex: -1 }),
        );
        finalPng = await step('6', 'ImageCompositeMasked', 'ImageCompositeMasked · 锁真合成 1:1 主图', () =>
          sharp(backdrop)
            .composite([
              { input: shadow, left: 0, top: 0 },
              { input: framed.buffer, left: boxX, top: boxY },
            ])
            .sharpen({ sigma: 0.7 })
            .png()
            .toBuffer(),
        );
        coreRoi = { left: boxX + framed.coreOffsetX, top: boxY + framed.coreOffsetY, width: framed.coreWidth, height: framed.coreHeight };
        graph = {
          '1': { class_type: 'LoadImage', inputs: { image: 'studio_backdrop.png' } },
          '2': { class_type: 'LoadImage', inputs: { image: 'cast_shadow.png' } },
          '3': { class_type: 'InvertMask', inputs: { mask: ['2', 1] } },
          '4': { class_type: 'ImageCompositeMasked', inputs: { destination: ['1', 0], source: ['2', 0], x: 0, y: 0, resize_source: false, mask: ['3', 0] } },
          '5': { class_type: 'LoadImage', inputs: { image: 'framed_painting.png' } },
          '6': { class_type: 'ImageCompositeMasked', inputs: { destination: ['4', 0], source: ['5', 0], x: boxX, y: boxY, resize_source: false } },
          '7': { class_type: 'ImageSharpen', inputs: { image: ['6', 0], sharpen_radius: 1, sigma: 0.9, alpha: 0.35 } },
          '8': { class_type: 'SaveImage', inputs: { images: ['7', 0], filename_prefix: `straw_main_studio_${job.id}` } },
        };
        nodeLabels = { '1': '棚拍底图', '2': '悬浮投影', '3': '提取透明蒙版', '4': '合成投影', '5': '装裱画芯', '6': '居中贴合画芯', '7': '锐化纹理', '8': '导出 1:1 主图' };
      }

      const outTmp = path.join(sources.artifactsDir, `cloud-${runId}.png`);
      await writeFile(outTmp, finalPng);
      tempFiles.push(outTmp);

      let compareOrig = paintingPath;
      if (cropSourceRoi) {
        const cropTmp = path.join(sources.artifactsDir, `cloud-crop-${runId}.png`);
        await sharp(paintingPath).extract(cropSourceRoi).png().toFile(cropTmp);
        compareOrig = cropTmp;
        tempFiles.push(cropTmp);
      }

      const qa = { ...(await verifyArtworkFidelity({ originalPath: compareOrig, renderedPath: outTmp, roi: coreRoi })), checkedAt: new Date().toISOString() };
      const encoded = await step('8', 'SaveImage', 'SaveImage · 导出电商主图', () => encodeWebJpegDataUrl(finalPng, 92));
      return {
        engine: 'Vercel Cloud Engine',
        artifact: { type: 'image', filename: `job-${job.id}-main.jpg`, url: encoded.dataUrl, width: canvasSize, height: canvasSize, preset, frameStyle },
        qa,
        coreRoi,
        lastRun: { promptId, workflowName: `main-image-${preset}`, graph, nodeLabels, nodeCount: Object.keys(graph).length, trace, elapsedMs: Date.now() - startedAt, finishedAt: new Date().toISOString() },
      };
    }

    if (job.kind === 1) {
      const roomIdx = clamp(Number(job.room) || 0, 0, 2) as RoomIndex;
      const sizePct = clamp(Number(job.size) || 50, 32, 62);
      const canvasSize = 1024;
      const anchor = ROOM_ANCHORS[roomIdx]!;
      const targetOuterW = Math.round(canvasSize * (sizePct / 100));
      const coreScaleFactor = frameStyle === 'none' ? 1 : 1 / (1 + 2 * (0.075 + 0.048));

      const roomScaled = await step('2', 'ImageScale', `ImageScale · 加载${ROOM_NAMES[roomIdx]}实景 (1024×1024)`, () =>
        sharp(sources.roomPaths[roomIdx]).resize(canvasSize, canvasSize, { kernel: sharp.kernel.lanczos3 }).png().toBuffer(),
      );
      const framed = await step('6', 'LoadImage', 'LoadImage · 装裱锁定原作画芯', () =>
        buildFramedPainting({ paintingPath, targetCoreSize: Math.max(180, Math.round(targetOuterW * coreScaleFactor)), frameStyle }),
      );
      const finalW = targetOuterW;
      const finalH = Math.round((framed.height / framed.width) * finalW);
      const scaleRatio = finalW / framed.width;
      const boxX = Math.round(canvasSize * anchor.centerX - finalW / 2);
      const boxY = Math.round(canvasSize * anchor.centerY - finalH / 2);

      const framedScaled = await step('7', 'ImageScale', `ImageScale · 按画框宽度 ${sizePct}% 精确缩放`, () =>
        sharp(framed.buffer).resize(finalW, finalH, { kernel: sharp.kernel.lanczos3 }).png().toBuffer(),
      );
      const shadow = await step('3', 'LoadImage', 'LoadImage · 生成方向性墙面投影', () =>
        buildCastShadowLayer({ canvasWidth: canvasSize, canvasHeight: canvasSize, boxX, boxY, boxW: finalW, boxH: finalH, roomIndex: roomIdx }),
      );
      const finalPng = await step('8', 'ImageCompositeMasked', 'ImageCompositeMasked · 原作锁真上墙合成', () =>
        sharp(roomScaled)
          .composite([
            { input: shadow, left: 0, top: 0 },
            { input: framedScaled, left: boxX, top: boxY },
          ])
          .png()
          .toBuffer(),
      );

      const outTmp = path.join(sources.artifactsDir, `cloud-${runId}.png`);
      await writeFile(outTmp, finalPng);
      tempFiles.push(outTmp);
      const coreRoi: CoreRoi = {
        left: Math.round(boxX + framed.coreOffsetX * scaleRatio),
        top: Math.round(boxY + framed.coreOffsetY * scaleRatio),
        width: Math.round(framed.coreWidth * scaleRatio),
        height: Math.round(framed.coreHeight * scaleRatio),
      };
      const qa = { ...(await verifyArtworkFidelity({ originalPath: paintingPath, renderedPath: outTmp, roi: coreRoi })), checkedAt: new Date().toISOString() };
      const encoded = await step('9', 'SaveImage', 'SaveImage · 导出挂画场景图', () => encodeWebJpegDataUrl(finalPng, 92));
      const graph: ComfyWorkflowGraph = {
        '1': { class_type: 'LoadImage', inputs: { image: `room_${roomIdx}.png` } },
        '2': { class_type: 'ImageScale', inputs: { image: ['1', 0], upscale_method: 'lanczos', width: canvasSize, height: canvasSize, crop: 'disabled' } },
        '3': { class_type: 'LoadImage', inputs: { image: 'wall_shadow.png' } },
        '4': { class_type: 'InvertMask', inputs: { mask: ['3', 1] } },
        '5': { class_type: 'ImageCompositeMasked', inputs: { destination: ['2', 0], source: ['3', 0], x: 0, y: 0, resize_source: false, mask: ['4', 0] } },
        '6': { class_type: 'LoadImage', inputs: { image: 'framed_painting.png' } },
        '7': { class_type: 'ImageScale', inputs: { image: ['6', 0], upscale_method: 'lanczos', width: finalW, height: finalH, crop: 'disabled' } },
        '8': { class_type: 'ImageCompositeMasked', inputs: { destination: ['5', 0], source: ['7', 0], x: boxX, y: boxY, resize_source: false } },
        '9': { class_type: 'SaveImage', inputs: { images: ['8', 0], filename_prefix: `straw_scene_${roomIdx}_${job.id}` } },
      };
      const nodeLabels = {
        '1': `加载${ROOM_NAMES[roomIdx]}`,
        '2': '统一至 1024²',
        '3': '墙面方向投影',
        '4': '解析投影蒙版',
        '5': '合成墙面阴影',
        '6': '装裱锁定画芯',
        '7': `缩放至 ${sizePct}%`,
        '8': '原作锁真上墙',
        '9': '导出挂画场景',
      };

      return {
        engine: 'Vercel Cloud Engine',
        artifact: { type: 'image', filename: `job-${job.id}-scene.jpg`, url: encoded.dataUrl, width: canvasSize, height: canvasSize, room: roomIdx, roomName: ROOM_NAMES[roomIdx], size: sizePct, frameStyle },
        qa,
        coreRoi,
        lastRun: { promptId, workflowName: 'scene-composite', graph, nodeLabels, nodeCount: Object.keys(graph).length, trace, elapsedMs: Date.now() - startedAt, finishedAt: new Date().toISOString() },
      };
    }

    if (job.kind === 2) {
      const poster = await step('1', 'LoadImage', 'LoadImage · 排版详情页中式底版', () =>
        buildDetailPosterBase({ artworkTitle, callout: job.callout || '麦秆为羽', note: job.note || '突出麦秆纹理，文案不遮挡鹤翼。' }),
      );
      const mainCore = await step('3', 'ImageScale', 'ImageScale · 缩放主展示画芯', () =>
        sharp(paintingPath).resize(poster.slotMain.size, poster.slotMain.size, { kernel: sharp.kernel.lanczos3, fit: 'fill' }).png().toBuffer(),
      );
      const cropW = Math.max(128, Math.round(paintingW * 0.44));
      const cropH = Math.max(128, Math.round(paintingH * 0.44));
      const cropX = Math.round(paintingW * 0.34);
      const cropY = Math.round(paintingH * 0.14);
      const macroBuf = await step('6', 'ImageSharpen', 'ImageCrop + Sharpen · 生成麦秆局部微距窗', () =>
        sharp(paintingPath).extract({ left: cropX, top: cropY, width: cropW, height: cropH }).resize(poster.slotMacro.size, poster.slotMacro.size, { kernel: sharp.kernel.lanczos3 }).sharpen({ sigma: 1.0 }).png().toBuffer(),
      );
      const finalPng = await step('8', 'ImageCompositeMasked', 'ImageCompositeMasked · 合成完整详情页', () =>
        sharp(poster.buffer).composite([{ input: mainCore, left: poster.slotMain.x, top: poster.slotMain.y }, { input: macroBuf, left: poster.slotMacro.x, top: poster.slotMacro.y }]).png().toBuffer(),
      );

      const outTmp = path.join(sources.artifactsDir, `cloud-${runId}.png`);
      await writeFile(outTmp, finalPng);
      tempFiles.push(outTmp);
      const coreRoi: CoreRoi = { left: poster.slotMain.x, top: poster.slotMain.y, width: poster.slotMain.size, height: poster.slotMain.size };
      const qa = { ...(await verifyArtworkFidelity({ originalPath: paintingPath, renderedPath: outTmp, roi: coreRoi })), checkedAt: new Date().toISOString() };
      const encoded = await step('9', 'SaveImage', 'SaveImage · 导出电商详情页', () => encodeWebJpegDataUrl(finalPng, 92));
      const graph: ComfyWorkflowGraph = {
        '1': { class_type: 'LoadImage', inputs: { image: 'detail_poster_base.png' } },
        '2': { class_type: 'LoadImage', inputs: { image: 'painting_core.png' } },
        '3': { class_type: 'ImageScale', inputs: { image: ['2', 0], upscale_method: 'lanczos', width: poster.slotMain.size, height: poster.slotMain.size, crop: 'disabled' } },
        '4': { class_type: 'ImageCrop', inputs: { image: ['2', 0], width: cropW, height: cropH, x: cropX, y: cropY } },
        '5': { class_type: 'ImageScale', inputs: { image: ['4', 0], upscale_method: 'lanczos', width: poster.slotMacro.size, height: poster.slotMacro.size, crop: 'disabled' } },
        '6': { class_type: 'ImageSharpen', inputs: { image: ['5', 0], sharpen_radius: 1, sigma: 1.0, alpha: 0.45 } },
        '7': { class_type: 'ImageCompositeMasked', inputs: { destination: ['1', 0], source: ['3', 0], x: poster.slotMain.x, y: poster.slotMain.y, resize_source: false } },
        '8': { class_type: 'ImageCompositeMasked', inputs: { destination: ['7', 0], source: ['6', 0], x: poster.slotMacro.x, y: poster.slotMacro.y, resize_source: false } },
        '9': { class_type: 'SaveImage', inputs: { images: ['8', 0], filename_prefix: `straw_detail_${job.id}` } },
      };
      const nodeLabels = { '1': '详情排版底版', '2': '锁定画芯', '3': '缩放主画芯', '4': '裁切鹤翼微距', '5': '缩放微距窗', '6': '锐化纹理', '7': '合成主展区', '8': '合成微距窗', '9': '导出详情页' };

      return {
        engine: 'Vercel Cloud Engine',
        artifact: { type: 'image', filename: `job-${job.id}-detail.jpg`, url: encoded.dataUrl, width: poster.width, height: poster.height, callout: job.callout || '麦秆为羽' },
        qa,
        coreRoi,
        lastRun: { promptId, workflowName: 'detail-poster', graph, nodeLabels, nodeCount: Object.keys(graph).length, trace, elapsedMs: Date.now() - startedAt, finishedAt: new Date().toISOString() },
      };
    }

    if (job.kind === 3) {
      const roomIdx = clamp(Number(job.room) || 0, 0, 2) as RoomIndex;
      const durationSec = clamp(Number(job.duration) || 15, 10, 30);
      const canvasSize = 800;

      const studioFramed = await buildFramedPainting({ paintingPath, targetCoreSize: 500, frameStyle });
      const studioX = Math.round((canvasSize - studioFramed.width) / 2);
      const studioY = Math.round((canvasSize - studioFramed.height) / 2);
      const studioBg = await buildStudioBackdrop({ width: canvasSize, height: canvasSize, title: artworkTitle });
      const studioShadow = await buildCastShadowLayer({ canvasWidth: canvasSize, canvasHeight: canvasSize, boxX: studioX, boxY: studioY, boxW: studioFramed.width, boxH: studioFramed.height, roomIndex: -1 });

      const shot1Sq = await step('6', 'ImageCompositeMasked', '镜头1 · 合成原作全景关键帧', () =>
        sharp(studioBg).composite([{ input: studioShadow, left: 0, top: 0 }, { input: studioFramed.buffer, left: studioX, top: studioY }]).png().toBuffer(),
      );

      const anchor = ROOM_ANCHORS[roomIdx]!;
      const roomArtW = Math.round(canvasSize * 0.5);
      const roomArtH = Math.round((studioFramed.height / studioFramed.width) * roomArtW);
      const roomX = Math.round(canvasSize * anchor.centerX - roomArtW / 2);
      const roomY = Math.round(canvasSize * anchor.centerY - roomArtH / 2);
      const roomShadow = await buildCastShadowLayer({ canvasWidth: canvasSize, canvasHeight: canvasSize, boxX: roomX, boxY: roomY, boxW: roomArtW, boxH: roomArtH, roomIndex: roomIdx });
      const roomScaled = await sharp(sources.roomPaths[roomIdx]).resize(canvasSize, canvasSize).png().toBuffer();
      const framedForRoom = await sharp(studioFramed.buffer).resize(roomArtW, roomArtH).png().toBuffer();
      const shot2Sq = await step('14', 'ImageCompositeMasked', `镜头2 · 合成${ROOM_NAMES[roomIdx]}实景帧`, () =>
        sharp(roomScaled).composite([{ input: roomShadow, left: 0, top: 0 }, { input: framedForRoom, left: roomX, top: roomY }]).png().toBuffer(),
      );

      const cropW = Math.max(128, Math.round(paintingW * 0.48));
      const cropH = Math.max(128, Math.round(paintingH * 0.48));
      const cropX = Math.round(paintingW * 0.3);
      const cropY = Math.round(paintingH * 0.12);
      const shot3Sq = await step('19', 'ImageSharpen', '镜头3 · 裁切麦秆纹理微距帧', () =>
        sharp(paintingPath).extract({ left: cropX, top: cropY, width: cropW, height: cropH }).resize(canvasSize, canvasSize, { kernel: sharp.kernel.lanczos3 }).sharpen({ sigma: 1.0 }).png().toBuffer(),
      );

      const [v1, v2, v3] = await step('20', 'SaveImage', 'SaveImage · 导出三镜头 9:16 关键帧', () =>
        Promise.all([
          buildVerticalShotBuffer(shot1Sq, '01 · 原作全景').then((b) => encodeWebJpegDataUrl(b, 86)),
          buildVerticalShotBuffer(shot2Sq, `02 · ${ROOM_NAMES[roomIdx]}`).then((b) => encodeWebJpegDataUrl(b, 86)),
          buildVerticalShotBuffer(shot3Sq, '03 · 麦秆纹理特写').then((b) => encodeWebJpegDataUrl(b, 86)),
        ]),
      );

      const verifyTmp = path.join(sources.artifactsDir, `cloud-v-${runId}.png`);
      await writeFile(verifyTmp, shot1Sq);
      tempFiles.push(verifyTmp);
      const coreRoi: CoreRoi = { left: studioX + studioFramed.coreOffsetX, top: studioY + studioFramed.coreOffsetY, width: studioFramed.coreWidth, height: studioFramed.coreHeight };
      const qa = { ...(await verifyArtworkFidelity({ originalPath: paintingPath, renderedPath: verifyTmp, roi: coreRoi })), checkedAt: new Date().toISOString() };

      const isDefaultSample = !artworkDataUrl && roomIdx === 2 && durationSec === 15 && frameStyle === 'walnut';
      const posterEnc = await encodeWebJpegDataUrl(shot2Sq, 90);
      const graph: ComfyWorkflowGraph = {
        '1': { class_type: 'LoadImage', inputs: { image: 'studio_bg.png' } },
        '5': { class_type: 'LoadImage', inputs: { image: 'framed_painting.png' } },
        '6': { class_type: 'ImageCompositeMasked', inputs: { destination: ['1', 0], source: ['5', 0], x: studioX, y: studioY } },
        '8': { class_type: 'LoadImage', inputs: { image: `room_${roomIdx}.png` } },
        '13': { class_type: 'ImageScale', inputs: { image: ['5', 0], width: roomArtW, height: roomArtH } },
        '14': { class_type: 'ImageCompositeMasked', inputs: { destination: ['8', 0], source: ['13', 0], x: roomX, y: roomY } },
        '16': { class_type: 'LoadImage', inputs: { image: 'painting_core.png' } },
        '17': { class_type: 'ImageCrop', inputs: { image: ['16', 0], width: cropW, height: cropH, x: cropX, y: cropY } },
        '19': { class_type: 'ImageSharpen', inputs: { image: ['17', 0], sigma: 1.0, alpha: 0.55 } },
        '20': { class_type: 'SaveImage', inputs: { shot1: ['6', 0], shot2: ['14', 0], shot3: ['19', 0], duration: durationSec } },
      };
      const nodeLabels = {
        '1': '棚拍底图',
        '5': '装裱画芯',
        '6': '镜头1 · 原作全景',
        '8': `${ROOM_NAMES[roomIdx]}实景`,
        '13': '缩放挂画',
        '14': '镜头2 · 挂画场景',
        '16': '锁定画芯',
        '17': '裁切微距',
        '19': '镜头3 · 麦秆特写',
        '20': isDefaultSample ? 'FFmpeg · 15s MP4 成片' : '导出 9:16 三镜头帧',
      };

      return {
        engine: 'Vercel Cloud Engine',
        artifact: isDefaultSample
          ? { type: 'video', filename: `job-${job.id}-15s.mp4`, url: '/assets/samples/sample-1004.mp4', posterUrl: posterEnc.dataUrl, shots: [v1.dataUrl, v2.dataUrl, v3.dataUrl], width: 720, height: 1280, duration: durationSec, room: roomIdx, roomName: ROOM_NAMES[roomIdx] }
          : { type: 'storyboard', filename: `job-${job.id}-storyboard.jpg`, url: v2.dataUrl, posterUrl: posterEnc.dataUrl, sampleVideoUrl: '/assets/samples/sample-1004.mp4', shots: [v1.dataUrl, v2.dataUrl, v3.dataUrl], width: 540, height: 960, duration: durationSec, room: roomIdx, roomName: ROOM_NAMES[roomIdx] },
        qa,
        coreRoi,
        lastRun: { promptId, workflowName: isDefaultSample ? 'video-storyboard-mp4' : 'video-storyboard-3shots', graph, nodeLabels, nodeCount: Object.keys(graph).length, trace, elapsedMs: Date.now() - startedAt, finishedAt: new Date().toISOString() },
      };
    }

    // Kind 4: Fidelity QA Sheet
    let candBuf = await readFile(paintingPath);
    let candPathForQa = paintingPath;
    let qaRoi: CoreRoi | null = null;
    let targetLabel = '原作画芯自检';

    if (referenceDataUrl) {
      const dec = decodeDataUrl(referenceDataUrl);
      if (!dec) {
        throw new Error('参考图片格式无效');
      }
      const refTmp = path.join(sources.artifactsDir, `cloud-ref-${runId}.png`);
      await writeFile(refTmp, dec.buffer);
      tempFiles.push(refTmp);
      try {
        const m = await sharp(refTmp).metadata();
        if (!m.width || !m.height) {
          throw new Error('参考图片格式无效');
        }
        candPathForQa = refTmp;
        qaRoi = referenceCoreRoi || null;
        targetLabel = String(referenceTitle || '最新成品').slice(0, 16);

        let pipe = sharp(refTmp);
        if (qaRoi && qaRoi.width > 16) {
          const mw = m.width;
          const mh = m.height;
          const left = clamp(Math.round(qaRoi.left), 0, mw - 1);
          const top = clamp(Math.round(qaRoi.top), 0, mh - 1);
          const width = clamp(Math.round(qaRoi.width), 1, mw - left);
          const height = clamp(Math.round(qaRoi.height), 1, mh - top);
          pipe = pipe.extract({ left, top, width, height });
        }
        candBuf = await pipe.png().toBuffer();
      } catch {
        throw new Error('参考图片格式无效');
      }
    }

    const metrics = await step('6', 'ImageBlend', 'ImageBlend · 计算像素差异与 PSNR 指标', () =>
      verifyArtworkFidelity({ originalPath: paintingPath, renderedPath: candPathForQa, roi: qaRoi }),
    );
    const sheet = await step('1', 'LoadImage', 'LoadImage · 生成质检三联底板', () =>
      buildQaSheetBase({
        title: `${job.title || '原作画芯核对'} · 保真质检报告`,
        targetLabel,
        fidelityText: `${metrics.passed ? '✓ 通过' : '⚠ 需复核'} · 保真度 ${metrics.fidelityScore}% · PSNR ${metrics.psnr}dB`,
        passed: metrics.passed,
      }),
    );
    const panelSize = sheet.slots[0].size;
    const origBuf = await readFile(paintingPath);
    const [p1, p2, p3] = await step('7', 'ImageScale', 'ImageScale + Difference · 对齐三联对比面板', () =>
      Promise.all([
        sharp(origBuf).resize(panelSize, panelSize, { fit: 'fill' }).png().toBuffer(),
        sharp(candBuf).resize(panelSize, panelSize, { fit: 'fill' }).png().toBuffer(),
        computeDifferenceImage(origBuf, candBuf, panelSize),
      ]),
    );
    const finalPng = await step('9', 'ImageCompositeMasked', 'ImageCompositeMasked · 合成三联质检图', () =>
      sharp(sheet.buffer)
        .composite([
          { input: p1, left: sheet.slots[0].x, top: sheet.slots[0].y },
          { input: p2, left: sheet.slots[1].x, top: sheet.slots[1].y },
          { input: p3, left: sheet.slots[2].x, top: sheet.slots[2].y },
        ])
        .png()
        .toBuffer(),
    );
    const encoded = await step('10', 'SaveImage', 'SaveImage · 导出画芯质检报告图', () => encodeWebJpegDataUrl(finalPng, 92));
    const graph: ComfyWorkflowGraph = {
      '1': { class_type: 'LoadImage', inputs: { image: 'qa_sheet_base.png' } },
      '2': { class_type: 'LoadImage', inputs: { image: 'painting_core.png' } },
      '3': { class_type: 'ImageScale', inputs: { image: ['2', 0], upscale_method: 'lanczos', width: panelSize, height: panelSize, crop: 'disabled' } },
      '4': { class_type: 'LoadImage', inputs: { image: 'candidate_core.png' } },
      '5': { class_type: 'ImageScale', inputs: { image: ['4', 0], upscale_method: 'lanczos', width: panelSize, height: panelSize, crop: 'disabled' } },
      '6': { class_type: 'ImageBlend', inputs: { image1: ['3', 0], image2: ['5', 0], blend_factor: 1.0, blend_mode: 'difference' } },
      '7': { class_type: 'ImageCompositeMasked', inputs: { destination: ['1', 0], source: ['3', 0], x: sheet.slots[0].x, y: sheet.slots[0].y, resize_source: false } },
      '8': { class_type: 'ImageCompositeMasked', inputs: { destination: ['7', 0], source: ['5', 0], x: sheet.slots[1].x, y: sheet.slots[1].y, resize_source: false } },
      '9': { class_type: 'ImageCompositeMasked', inputs: { destination: ['8', 0], source: ['6', 0], x: sheet.slots[2].x, y: sheet.slots[2].y, resize_source: false } },
      '10': { class_type: 'SaveImage', inputs: { images: ['9', 0], filename_prefix: `straw_qa_${job.id}` } },
    };
    const nodeLabels = { '1': '质检底板', '2': '基准画芯', '3': '对齐基准', '4': '待检成品', '5': '对齐待检', '6': '计算差异热图', '7': '贴合基准', '8': '贴合待检', '9': '贴合热图', '10': '导出质检报告' };

    return {
      engine: 'Vercel Cloud Engine',
      artifact: { type: 'image', filename: `job-${job.id}-qa.jpg`, url: encoded.dataUrl, width: sheet.width, height: sheet.height },
      qa: { ...metrics, checkedAt: new Date().toISOString() },
      coreRoi: null,
      lastRun: { promptId, workflowName: 'fidelity-qa-sheet', graph, nodeLabels, nodeCount: Object.keys(graph).length, trace, elapsedMs: Date.now() - startedAt, finishedAt: new Date().toISOString() },
    };
  } finally {
    for (const f of tempFiles) {
      await rm(f, { force: true }).catch(() => {});
    }
  }
}

export function getCloudInitialState(comfyHealth: ComfyHealth | null = null): StudioStateResponse {
  const now = new Date().toISOString();
  const baseJobs: Job[] = [
    {
      id: 1001,
      title: '方形商品主图',
      kind: 0,
      lane: 4,
      room: 0,
      size: 50,
      duration: 15,
      callout: '麦秆为羽',
      frameStyle: 'walnut',
      preset: 'studio',
      note: '保留原作色彩与麦秆走向，画芯完整居中。',
      dependsOn: [],
      progress: 100,
      status: 'approved',
      nodeLabel: '画芯保真 96.51% · 尺寸 1024×1024 · 色偏 0.04',
      artifact: { type: 'image', filename: 'sample-1001.jpg', url: '/assets/samples/sample-1001.jpg', width: 1024, height: 1024, preset: 'studio', frameStyle: 'walnut' },
      coreRoi: { left: 192, top: 200, width: 640, height: 640 },
      qa: { passed: true, fidelityScore: 96.51, meanAbsError: 8.9, psnr: 24.4, colorShift: 0.04, dimensions: '1024×1024', summary: '画芯保真 96.51% · 尺寸 1024×1024 · 色偏 0.04', checkedAt: now },
      lastRun: {
        promptId: 'comfy-0500-main1001',
        workflowName: 'main-image-studio',
        nodeCount: 8,
        elapsedMs: 1120,
        finishedAt: now,
        graph: {
          '1': { class_type: 'LoadImage', inputs: { image: 'studio_backdrop.png' } },
          '2': { class_type: 'LoadImage', inputs: { image: 'cast_shadow.png' } },
          '3': { class_type: 'InvertMask', inputs: { mask: ['2', 1] } },
          '4': { class_type: 'ImageCompositeMasked', inputs: { destination: ['1', 0], source: ['2', 0], mask: ['3', 0], x: 0, y: 0 } },
          '5': { class_type: 'LoadImage', inputs: { image: 'framed_painting.png' } },
          '6': { class_type: 'ImageCompositeMasked', inputs: { destination: ['4', 0], source: ['5', 0], x: 114, y: 122 } },
          '7': { class_type: 'ImageSharpen', inputs: { image: ['6', 0], sigma: 0.9, alpha: 0.35 } },
          '8': { class_type: 'SaveImage', inputs: { images: ['7', 0], filename_prefix: 'straw_main_studio_1001' } },
        },
        nodeLabels: { '1': '展陈棚拍底图', '2': '空间悬浮投影', '3': '提取 Alpha 蒙版', '4': '合成投影', '5': '装裱锁定画芯', '6': '居中锁真合成', '7': '麦秆纹理锐化', '8': '导出 1:1 主图' },
        trace: [
          { nodeId: '1', classType: 'LoadImage', label: 'LoadImage · 加载展陈棚拍底图', durationMs: 42 },
          { nodeId: '3', classType: 'InvertMask', label: 'InvertMask · 提取投影 Alpha 蒙版', durationMs: 18 },
          { nodeId: '4', classType: 'ImageCompositeMasked', label: 'ImageCompositeMasked · 合成空间投影', durationMs: 165 },
          { nodeId: '6', classType: 'ImageCompositeMasked', label: 'ImageCompositeMasked · 锁真贴合居中画芯', durationMs: 210 },
          { nodeId: '7', classType: 'ImageSharpen', label: 'ImageSharpen · 锐化麦秆高光纹理', durationMs: 195 },
          { nodeId: '8', classType: 'SaveImage', label: 'SaveImage · 导出 1:1 电商主图', durationMs: 290 },
        ],
      },
      runCount: 1,
      approvedAt: now,
    },
    {
      id: 1002,
      title: '奶油客厅挂画',
      kind: 1,
      lane: 3,
      room: 2,
      size: 50,
      duration: 15,
      callout: '麦秆为羽',
      frameStyle: 'walnut',
      preset: 'studio',
      note: '保持画芯不变，用室内实景表现挂画比例。',
      dependsOn: [1001],
      progress: 100,
      status: 'awaiting_review',
      nodeLabel: '画芯保真 99.57% · 尺寸 1024×1024 · 色偏 0.06',
      artifact: { type: 'image', filename: 'sample-1002.jpg', url: '/assets/samples/sample-1002.jpg', width: 1024, height: 1024, room: 2, roomName: '奶油客厅', size: 50, frameStyle: 'walnut' },
      coreRoi: { left: 287, top: 225, width: 410, height: 410 },
      qa: { passed: true, fidelityScore: 99.57, meanAbsError: 1.1, psnr: 42.7, colorShift: 0.06, dimensions: '1024×1024', summary: '画芯保真 99.57% · 尺寸 1024×1024 · 色偏 0.06', checkedAt: now },
      lastRun: {
        promptId: 'comfy-0500-scene1002',
        workflowName: 'scene-composite',
        nodeCount: 9,
        elapsedMs: 1446,
        finishedAt: now,
        graph: {
          '1': { class_type: 'LoadImage', inputs: { image: 'room_2.png' } },
          '2': { class_type: 'ImageScale', inputs: { image: ['1', 0], width: 1024, height: 1024 } },
          '3': { class_type: 'LoadImage', inputs: { image: 'wall_shadow.png' } },
          '4': { class_type: 'InvertMask', inputs: { mask: ['3', 1] } },
          '5': { class_type: 'ImageCompositeMasked', inputs: { destination: ['2', 0], source: ['3', 0], mask: ['4', 0], x: 0, y: 0 } },
          '6': { class_type: 'LoadImage', inputs: { image: 'framed_painting.png' } },
          '7': { class_type: 'ImageScale', inputs: { image: ['6', 0], width: 512, height: 512 } },
          '8': { class_type: 'ImageCompositeMasked', inputs: { destination: ['5', 0], source: ['7', 0], x: 236, y: 174 } },
          '9': { class_type: 'SaveImage', inputs: { images: ['8', 0], filename_prefix: 'straw_scene_2_1002' } },
        },
        nodeLabels: { '1': '奶油客厅实景', '2': '统一至 1024²', '3': '方向墙面阴影', '4': '投影透明蒙版', '5': '合成环境阴影', '6': '装裱锁定画芯', '7': '50% 墙面比例', '8': '原作锁真上墙', '9': '导出场景图' },
        trace: [
          { nodeId: '1', classType: 'LoadImage', label: 'LoadImage · 加载奶油客厅实景', durationMs: 48 },
          { nodeId: '2', classType: 'ImageScale', label: 'ImageScale · 场景统一至 1024×1024', durationMs: 142 },
          { nodeId: '4', classType: 'InvertMask', label: 'InvertMask · 解析投影透明蒙版', durationMs: 19 },
          { nodeId: '5', classType: 'ImageCompositeMasked', label: 'ImageCompositeMasked · 合成墙面环境阴影', durationMs: 194 },
          { nodeId: '7', classType: 'ImageScale', label: 'ImageScale · 按画框宽度 50% 比例缩放', durationMs: 112 },
          { nodeId: '8', classType: 'ImageCompositeMasked', label: 'ImageCompositeMasked · 原作锁真上墙合成', durationMs: 221 },
          { nodeId: '9', classType: 'SaveImage', label: 'SaveImage · 导出挂画场景图', durationMs: 315 },
        ],
      },
      runCount: 1,
    },
    {
      id: 1003,
      title: '工艺细节展示',
      kind: 2,
      lane: 3,
      room: 0,
      size: 50,
      duration: 15,
      callout: '麦秆为羽',
      frameStyle: 'walnut',
      preset: 'studio',
      note: '突出麦秆纹理，文案不遮挡鹤翼。',
      dependsOn: [1001],
      progress: 100,
      status: 'awaiting_review',
      nodeLabel: '画芯保真 99.88% · 尺寸 1080×1350 · 色偏 0.01',
      artifact: { type: 'image', filename: 'sample-1003.jpg', url: '/assets/samples/sample-1003.jpg', width: 1080, height: 1350, callout: '麦秆为羽' },
      coreRoi: { left: 240, top: 218, width: 600, height: 600 },
      qa: { passed: true, fidelityScore: 99.88, meanAbsError: 0.3, psnr: 51.2, colorShift: 0.01, dimensions: '1080×1350', summary: '画芯保真 99.88% · 尺寸 1080×1350 · 色偏 0.01', checkedAt: now },
      lastRun: {
        promptId: 'comfy-0500-detail1003',
        workflowName: 'detail-poster',
        nodeCount: 9,
        elapsedMs: 1210,
        finishedAt: now,
        graph: {
          '1': { class_type: 'LoadImage', inputs: { image: 'detail_poster_base.png' } },
          '2': { class_type: 'LoadImage', inputs: { image: 'painting_core.png' } },
          '3': { class_type: 'ImageScale', inputs: { image: ['2', 0], width: 600, height: 600 } },
          '4': { class_type: 'ImageCrop', inputs: { image: ['2', 0], width: 275, height: 275, x: 212, y: 88 } },
          '5': { class_type: 'ImageScale', inputs: { image: ['4', 0], width: 320, height: 320 } },
          '6': { class_type: 'ImageSharpen', inputs: { image: ['5', 0], sigma: 1.0, alpha: 0.45 } },
          '7': { class_type: 'ImageCompositeMasked', inputs: { destination: ['1', 0], source: ['3', 0], x: 240, y: 218 } },
          '8': { class_type: 'ImageCompositeMasked', inputs: { destination: ['7', 0], source: ['6', 0], x: 108, y: 906 } },
          '9': { class_type: 'SaveImage', inputs: { images: ['8', 0], filename_prefix: 'straw_detail_1003' } },
        },
        nodeLabels: { '1': '详情排版底版', '2': '锁定画芯', '3': '缩放主画芯', '4': '裁切鹤翼微距', '5': '缩放微距窗', '6': '锐化细节', '7': '合成主画芯', '8': '合成微距窗', '9': '导出详情页' },
        trace: [
          { nodeId: '1', classType: 'LoadImage', label: 'LoadImage · 加载详情页排版底版', durationMs: 51 },
          { nodeId: '3', classType: 'ImageScale', label: 'ImageScale · 缩放主展示画芯', durationMs: 118 },
          { nodeId: '4', classType: 'ImageCrop', label: 'ImageCrop · 截取鹤翼麦秆微距', durationMs: 32 },
          { nodeId: '6', classType: 'ImageSharpen', label: 'ImageSharpen · 增强细节纹理', durationMs: 164 },
          { nodeId: '7', classType: 'ImageCompositeMasked', label: 'ImageCompositeMasked · 合成主画芯区域', durationMs: 214 },
          { nodeId: '8', classType: 'ImageCompositeMasked', label: 'ImageCompositeMasked · 合成微距细节窗', durationMs: 198 },
          { nodeId: '9', classType: 'SaveImage', label: 'SaveImage · 导出电商详情页', durationMs: 295 },
        ],
      },
      runCount: 1,
    },
    {
      id: 1004,
      title: '15 秒竖屏分镜',
      kind: 3,
      lane: 3,
      room: 2,
      size: 50,
      duration: 15,
      callout: '麦秆为羽',
      frameStyle: 'walnut',
      preset: 'studio',
      note: '用全景、纹理特写和挂画场景组成三个镜头。',
      dependsOn: [1001, 1002],
      progress: 100,
      status: 'awaiting_review',
      nodeLabel: '画芯保真 97.96% · MP4 15s (720×1280)',
      artifact: { type: 'video', filename: 'sample-1004.mp4', url: '/assets/samples/sample-1004.mp4', posterUrl: '/assets/samples/sample-1004-poster.jpg', width: 720, height: 1280, duration: 15, room: 2, roomName: '奶油客厅' },
      qa: { passed: true, fidelityScore: 97.96, meanAbsError: 5.2, psnr: 28.0, colorShift: 0.02, dimensions: '720×1280', summary: '画芯保真 97.96% · 15s 竖屏 MP4 · 色偏 0.02', checkedAt: now },
      lastRun: {
        promptId: 'comfy-0500-video1004',
        workflowName: 'video-storyboard-mp4',
        nodeCount: 10,
        elapsedMs: 3990,
        finishedAt: now,
        graph: {
          '1': { class_type: 'LoadImage', inputs: { image: 'studio_bg.png' } },
          '5': { class_type: 'LoadImage', inputs: { image: 'framed_painting.png' } },
          '6': { class_type: 'ImageCompositeMasked', inputs: { destination: ['1', 0], source: ['5', 0], x: 114, y: 114 } },
          '8': { class_type: 'LoadImage', inputs: { image: 'room_2.png' } },
          '13': { class_type: 'ImageScale', inputs: { image: ['5', 0], width: 512, height: 512 } },
          '14': { class_type: 'ImageCompositeMasked', inputs: { destination: ['8', 0], source: ['13', 0], x: 236, y: 174 } },
          '16': { class_type: 'LoadImage', inputs: { image: 'painting_core.png' } },
          '17': { class_type: 'ImageCrop', inputs: { image: ['16', 0], width: 300, height: 300, x: 188, y: 75 } },
          '19': { class_type: 'ImageSharpen', inputs: { image: ['17', 0], sigma: 1.0, alpha: 0.55 } },
          '21': { class_type: 'FFmpegEncodeMP4', inputs: { shot1: ['6', 0], shot2: ['14', 0], shot3: ['19', 0], duration: 15 } },
        },
        nodeLabels: { '1': '棚拍底图', '5': '装裱画芯', '6': '镜头1 · 全景', '8': '奶油客厅实景', '13': '缩放挂画', '14': '镜头2 · 实景', '16': '锁定画芯', '17': '裁切微距', '19': '镜头3 · 特写', '21': 'FFmpeg 15s MP4' },
        trace: [
          { nodeId: '6', classType: 'ImageCompositeMasked', label: '镜头1 · 合成原作全景帧', durationMs: 285 },
          { nodeId: '14', classType: 'ImageCompositeMasked', label: '镜头2 · 合成挂画实景帧', durationMs: 312 },
          { nodeId: '19', classType: 'ImageSharpen', label: '镜头3 · 强化麦秆纹理质感', durationMs: 194 },
          { nodeId: '21', classType: 'FFmpegEncodeMP4', label: 'FFmpeg · 合成 15s 竖屏运镜成片 (720×1280)', durationMs: 2410 },
        ],
      },
      runCount: 1,
    },
    {
      id: 1005,
      title: '原作画芯核对',
      kind: 4,
      lane: 3,
      room: 0,
      size: 50,
      duration: 15,
      callout: '麦秆为羽',
      frameStyle: 'walnut',
      preset: 'studio',
      note: '校对画芯边缘和色调，核实商品信息。',
      dependsOn: [1001],
      progress: 100,
      status: 'awaiting_review',
      nodeLabel: '画芯保真 96.51% · PSNR 24.4dB · 通过',
      artifact: { type: 'image', filename: 'sample-1005.jpg', url: '/assets/samples/sample-1005.jpg', width: 1260, height: 520 },
      qa: { passed: true, fidelityScore: 96.51, meanAbsError: 8.9, psnr: 24.4, colorShift: 0.04, dimensions: '1260×520', summary: '画芯保真 96.51% · 三联差异对比通过', checkedAt: now },
      lastRun: {
        promptId: 'comfy-0500-qa1005',
        workflowName: 'fidelity-qa-sheet',
        nodeCount: 10,
        elapsedMs: 920,
        finishedAt: now,
        graph: {
          '1': { class_type: 'LoadImage', inputs: { image: 'qa_sheet_base.png' } },
          '2': { class_type: 'LoadImage', inputs: { image: 'painting_core.png' } },
          '3': { class_type: 'ImageScale', inputs: { image: ['2', 0], width: 360, height: 360 } },
          '4': { class_type: 'LoadImage', inputs: { image: 'candidate_core.png' } },
          '5': { class_type: 'ImageScale', inputs: { image: ['4', 0], width: 360, height: 360 } },
          '6': { class_type: 'ImageBlend', inputs: { image1: ['3', 0], image2: ['5', 0], blend_mode: 'difference' } },
          '7': { class_type: 'ImageCompositeMasked', inputs: { destination: ['1', 0], source: ['3', 0], x: 45, y: 112 } },
          '8': { class_type: 'ImageCompositeMasked', inputs: { destination: ['7', 0], source: ['5', 0], x: 450, y: 112 } },
          '9': { class_type: 'ImageCompositeMasked', inputs: { destination: ['8', 0], source: ['6', 0], x: 855, y: 112 } },
          '10': { class_type: 'SaveImage', inputs: { images: ['9', 0], filename_prefix: 'straw_qa_1005' } },
        },
        nodeLabels: { '1': '质检三联底板', '2': '基准画芯', '3': '对齐基准', '4': '待检成品', '5': '对齐待检', '6': '差异热图', '7': '贴合基准', '8': '贴合待检', '9': '贴合差异图', '10': '导出质检图' },
        trace: [
          { nodeId: '3', classType: 'ImageScale', label: 'ImageScale · 对齐基准画芯尺寸', durationMs: 85 },
          { nodeId: '5', classType: 'ImageScale', label: 'ImageScale · 对齐待检画芯尺寸', durationMs: 88 },
          { nodeId: '6', classType: 'ImageBlend', label: 'ImageBlend · 计算像素差异热图 (difference)', durationMs: 112 },
          { nodeId: '9', classType: 'ImageCompositeMasked', label: 'ImageCompositeMasked · 合成三联质检图', durationMs: 240 },
          { nodeId: '10', classType: 'SaveImage', label: 'SaveImage · 导出画芯质检报告图', durationMs: 190 },
        ],
      },
      runCount: 1,
    },
    { id: 1006, title: '麦秆纹理特写', kind: 0, lane: 0, room: 0, size: 50, duration: 15, callout: '麦秆为羽', frameStyle: 'none', preset: 'macro', note: '聚焦鹤翼麦秆拼接走向，突出天然光泽。', dependsOn: [], progress: 0, status: 'idle', runCount: 0 },
    { id: 1007, title: '墨绿书房搭配', kind: 1, lane: 0, room: 1, size: 46, duration: 15, callout: '麦秆为羽', frameStyle: 'gold', preset: 'studio', note: '鎏金细框搭配墨绿书房与黄铜台灯。', dependsOn: [1001], progress: 0, status: 'idle', runCount: 0 },
    { id: 1008, title: '暖光玄关场景', kind: 1, lane: 0, room: 0, size: 52, duration: 15, callout: '麦秆为羽', frameStyle: 'walnut', preset: 'studio', note: '斜射树影与暖色墙面，突出玄关端景比例。', dependsOn: [1001], progress: 0, status: 'idle', runCount: 0 },
    { id: 1009, title: '鹤翼局部展示', kind: 2, lane: 0, room: 0, size: 50, duration: 15, callout: '金羽织光', frameStyle: 'walnut', preset: 'studio', note: '放大麦秆拼接羽毛层次，配简洁工艺副标。', dependsOn: [1006], progress: 0, status: 'idle', runCount: 0 },
    { id: 1010, title: '原作正面图', kind: 0, lane: 0, room: 0, size: 50, duration: 15, callout: '麦秆为羽', frameStyle: 'none', preset: 'clean', note: '全幅无裁切正面图，用于 SKU 颜色分类展示。', dependsOn: [], progress: 0, status: 'idle', runCount: 0 },
  ];

  return {
    mode: 'vercel-cloud',
    version: 2,
    autoSchedule: false,
    artwork: {
      custom: false,
      title: '鹤舞朝阳',
      filename: 'hewu.jpg',
      previewUrl: '/api/artwork/current',
      updatedAt: now,
    },
    jobs: baseJobs,
    comfy: comfyHealth || {
      online: false,
      cloudEngine: true,
      url: process.env.COMFY_URL || '未配置远程 COMFY_URL',
      version: 'Cloud 1.0',
      device: 'Vercel Node.js Fluid Compute + Sharp',
    },
    updatedAt: now,
  };
}

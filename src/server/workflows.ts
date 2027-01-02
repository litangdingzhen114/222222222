import { execFile } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import type {
  ArtworkState,
  ComfyWorkflowGraph,
  CoreRoi,
  FrameStyleId,
  Job,
  JobArtifact,
  MainPresetId,
  QaReport,
  RoomIndex,
  WorkflowNodeTrace,
} from '../shared/types.js';
import {
  ROOM_NAMES,
  type SourceAssets,
  buildCastShadowLayer,
  buildDetailPosterBase,
  buildFramedPainting,
  buildQaSheetBase,
  buildStudioBackdrop,
  buildVideoOverlayPng,
  ensureSourceAssets,
  fileExists,
  getActivePaintingPath,
  verifyArtworkFidelity,
} from './assets.js';
import type { ComfyClient, ComfyExecuteProgress } from './comfy-client.js';

const execFileAsync = promisify(execFile);

const ROOM_ANCHORS: ReadonlyArray<{ centerX: number; centerY: number }> = [
  { centerX: 0.5, centerY: 0.43 },
  { centerX: 0.48, centerY: 0.42 },
  { centerX: 0.48, centerY: 0.42 },
];

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function inferMainPreset(job: Pick<Job, 'preset' | 'title'>): MainPresetId {
  if (job.preset && ['studio', 'macro', 'clean'].includes(job.preset)) return job.preset;
  if (/纹理|特写|局部/.test(job.title || '')) return 'macro';
  if (/正面|原图|原画/.test(job.title || '')) return 'clean';
  return 'studio';
}

function makeAssetKey(job: Pick<Job, 'id'>, suffix: string): string {
  return `straw_${job.id}_${Date.now()}_${suffix}.png`;
}

export interface WorkflowExecutionResult {
  workflowName: string;
  promptId: string;
  graph: ComfyWorkflowGraph;
  nodeLabels: Record<string, string>;
  trace: WorkflowNodeTrace[];
  elapsedMs: number;
  artifact: JobArtifact;
  coreRoi: CoreRoi | null;
  cropSourceRoi?: CoreRoi;
  qaOverride?: QaReport;
}

export interface ExecuteWorkflowOptions {
  job: Job;
  artwork: Pick<ArtworkState, 'custom' | 'title'>;
  comfy: ComfyClient;
  dataDir?: string;
  referenceJob?: Job | null;
  onProgress?: (patch: ComfyExecuteProgress) => void;
  signal?: AbortSignal;
}

export async function executeJobWorkflow({
  job,
  artwork,
  comfy,
  dataDir,
  referenceJob = null,
  onProgress,
  signal,
}: ExecuteWorkflowOptions): Promise<WorkflowExecutionResult> {
  const sources = await ensureSourceAssets(dataDir);
  const paintingPath = await getActivePaintingPath(artwork, dataDir);
  const paintingMeta = await sharp(paintingPath).metadata();
  const artworkTitle = artwork?.title || '鹤舞朝阳';
  const frameStyle: FrameStyleId = job.frameStyle || 'walnut';

  onProgress?.({ progress: 5, nodeLabel: '准备画芯与场景素材' });

  if (job.kind === 0) {
    return runMainImageWorkflow({
      job,
      artworkTitle,
      frameStyle,
      paintingPath,
      paintingW: paintingMeta.width || 625,
      paintingH: paintingMeta.height || 625,
      sources,
      comfy,
      onProgress,
      signal,
    });
  }
  if (job.kind === 1) {
    return runSceneCompositeWorkflow({ job, frameStyle, paintingPath, sources, comfy, onProgress, signal });
  }
  if (job.kind === 2) {
    return runDetailPosterWorkflow({
      job,
      artworkTitle,
      paintingPath,
      paintingW: paintingMeta.width || 625,
      paintingH: paintingMeta.height || 625,
      sources,
      comfy,
      onProgress,
      signal,
    });
  }
  if (job.kind === 3) {
    return runVideoStoryboardWorkflow({
      job,
      artworkTitle,
      frameStyle,
      paintingPath,
      paintingW: paintingMeta.width || 625,
      paintingH: paintingMeta.height || 625,
      sources,
      comfy,
      onProgress,
      signal,
    });
  }
  return runFidelityQaWorkflow({ job, paintingPath, referenceJob, sources, comfy, onProgress, signal });
}

async function runMainImageWorkflow({
  job,
  artworkTitle,
  frameStyle,
  paintingPath,
  paintingW,
  paintingH,
  sources,
  comfy,
  onProgress,
  signal,
}: {
  job: Job;
  artworkTitle: string;
  frameStyle: FrameStyleId;
  paintingPath: string;
  paintingW: number;
  paintingH: number;
  sources: SourceAssets;
  comfy: ComfyClient;
  onProgress?: (patch: ComfyExecuteProgress) => void;
  signal?: AbortSignal;
}): Promise<WorkflowExecutionResult> {
  const preset = inferMainPreset(job);
  const canvasSize = 1024;
  const sharpenAlpha = preset === 'macro' ? 0.55 : preset === 'clean' ? 0.25 : 0.35;

  if (preset === 'macro') {
    const paintingBuf = await readFile(paintingPath);
    const upPainting = await comfy.uploadImage(makeAssetKey(job, 'core'), paintingBuf);
    const cropW = Math.max(128, Math.round(paintingW * 0.52));
    const cropH = Math.max(128, Math.round(paintingH * 0.52));
    const cropX = Math.round(paintingW * 0.26);
    const cropY = Math.round(paintingH * 0.14);

    const graph: ComfyWorkflowGraph = {
      '1': { class_type: 'LoadImage', inputs: { image: upPainting.name } },
      '2': { class_type: 'ImageCrop', inputs: { image: ['1', 0], width: cropW, height: cropH, x: cropX, y: cropY } },
      '3': { class_type: 'ImageScale', inputs: { image: ['2', 0], upscale_method: 'lanczos', width: canvasSize, height: canvasSize, crop: 'disabled' } },
      '4': { class_type: 'ImageSharpen', inputs: { image: ['3', 0], sharpen_radius: 1, sigma: 1.0, alpha: sharpenAlpha } },
      '5': { class_type: 'SaveImage', inputs: { images: ['4', 0], filename_prefix: `straw_main_macro_${job.id}` } },
    };
    const nodeLabels = {
      '1': 'LoadImage · 加载锁定画芯',
      '2': 'ImageCrop · 裁切鹤翼麦秆微距',
      '3': 'ImageScale · Lanczos 高清放大',
      '4': 'ImageSharpen · 增强麦秆纹理锐度',
      '5': 'SaveImage · 导出主图特写',
    };

    const res = await comfy.executeGraph(graph, { nodeLabels, onProgress, signal });
    const outImg = res.outputs['5']?.[0];
    if (!outImg) throw new Error('主图特写未产出文件');
    const artifactName = `job-${job.id}-run-${Date.now()}.png`;
    const artifactPath = path.join(sources.artifactsDir, artifactName);
    await writeFile(artifactPath, outImg.buffer);

    return {
      workflowName: 'main-image-macro',
      promptId: res.promptId,
      graph,
      nodeLabels,
      trace: res.trace,
      elapsedMs: res.elapsedMs,
      artifact: { type: 'image', filename: artifactName, path: artifactPath, url: `/artifacts/${artifactName}`, width: canvasSize, height: canvasSize, preset },
      coreRoi: null,
      cropSourceRoi: { left: cropX, top: cropY, width: cropW, height: cropH },
    };
  }

  if (preset === 'clean') {
    const paintingBuf = await readFile(paintingPath);
    const upPainting = await comfy.uploadImage(makeAssetKey(job, 'core'), paintingBuf);
    const graph: ComfyWorkflowGraph = {
      '1': { class_type: 'LoadImage', inputs: { image: upPainting.name } },
      '2': { class_type: 'ImageScale', inputs: { image: ['1', 0], upscale_method: 'lanczos', width: canvasSize, height: canvasSize, crop: 'disabled' } },
      '3': { class_type: 'ImageSharpen', inputs: { image: ['2', 0], sharpen_radius: 1, sigma: 0.9, alpha: sharpenAlpha } },
      '4': { class_type: 'SaveImage', inputs: { images: ['3', 0], filename_prefix: `straw_main_clean_${job.id}` } },
    };
    const nodeLabels = {
      '1': 'LoadImage · 加载锁定画芯',
      '2': 'ImageScale · 1:1 标准电商主图',
      '3': 'ImageSharpen · 轻度纹理保真锐化',
      '4': 'SaveImage · 导出纯净正面图',
    };

    const res = await comfy.executeGraph(graph, { nodeLabels, onProgress, signal });
    const outImg = res.outputs['4']?.[0];
    if (!outImg) throw new Error('纯净正面图未产出文件');
    const artifactName = `job-${job.id}-run-${Date.now()}.png`;
    const artifactPath = path.join(sources.artifactsDir, artifactName);
    await writeFile(artifactPath, outImg.buffer);

    return {
      workflowName: 'main-image-clean',
      promptId: res.promptId,
      graph,
      nodeLabels,
      trace: res.trace,
      elapsedMs: res.elapsedMs,
      artifact: { type: 'image', filename: artifactName, path: artifactPath, url: `/artifacts/${artifactName}`, width: canvasSize, height: canvasSize, preset },
      coreRoi: { left: 0, top: 0, width: canvasSize, height: canvasSize },
    };
  }

  const framed = await buildFramedPainting({ paintingPath, targetCoreSize: 640, frameStyle });
  const boxX = Math.round((canvasSize - framed.width) / 2);
  const boxY = Math.round((canvasSize - framed.height) / 2 + 8);
  const backdropBuf = await buildStudioBackdrop({ width: canvasSize, height: canvasSize, title: artworkTitle });
  const shadowBuf = await buildCastShadowLayer({
    canvasWidth: canvasSize,
    canvasHeight: canvasSize,
    boxX,
    boxY,
    boxW: framed.width,
    boxH: framed.height,
    roomIndex: -1,
  });

  const [upBg, upShadow, upFramed] = await Promise.all([
    comfy.uploadImage(makeAssetKey(job, 'backdrop'), backdropBuf),
    comfy.uploadImage(makeAssetKey(job, 'shadow'), shadowBuf),
    comfy.uploadImage(makeAssetKey(job, 'framed'), framed.buffer),
  ]);

  const graph: ComfyWorkflowGraph = {
    '1': { class_type: 'LoadImage', inputs: { image: upBg.name } },
    '2': { class_type: 'LoadImage', inputs: { image: upShadow.name } },
    '3': { class_type: 'InvertMask', inputs: { mask: ['2', 1] } },
    '4': { class_type: 'ImageCompositeMasked', inputs: { destination: ['1', 0], source: ['2', 0], x: 0, y: 0, resize_source: false, mask: ['3', 0] } },
    '5': { class_type: 'LoadImage', inputs: { image: upFramed.name } },
    '6': { class_type: 'ImageCompositeMasked', inputs: { destination: ['4', 0], source: ['5', 0], x: boxX, y: boxY, resize_source: false } },
    '7': { class_type: 'ImageSharpen', inputs: { image: ['6', 0], sharpen_radius: 1, sigma: 0.9, alpha: sharpenAlpha } },
    '8': { class_type: 'SaveImage', inputs: { images: ['7', 0], filename_prefix: `straw_main_studio_${job.id}` } },
  };
  const nodeLabels = {
    '1': 'LoadImage · 加载展陈棚拍底图',
    '2': 'LoadImage · 加载悬浮投影层',
    '3': 'InvertMask · 提取投影 Alpha 蒙版',
    '4': 'ImageCompositeMasked · 合成空间投影',
    '5': 'LoadImage · 加载装裱原作画芯',
    '6': 'ImageCompositeMasked · 锁真贴合居中画芯',
    '7': 'ImageSharpen · 锐化麦秆高光纹理',
    '8': 'SaveImage · 导出 1:1 电商主图',
  };

  const res = await comfy.executeGraph(graph, { nodeLabels, onProgress, signal });
  const outImg = res.outputs['8']?.[0];
  if (!outImg) throw new Error('商品主图未产出文件');
  const artifactName = `job-${job.id}-run-${Date.now()}.png`;
  const artifactPath = path.join(sources.artifactsDir, artifactName);
  await writeFile(artifactPath, outImg.buffer);

  return {
    workflowName: 'main-image-studio',
    promptId: res.promptId,
    graph,
    nodeLabels,
    trace: res.trace,
    elapsedMs: res.elapsedMs,
    artifact: { type: 'image', filename: artifactName, path: artifactPath, url: `/artifacts/${artifactName}`, width: canvasSize, height: canvasSize, preset, frameStyle },
    coreRoi: { left: boxX + framed.coreOffsetX, top: boxY + framed.coreOffsetY, width: framed.coreWidth, height: framed.coreHeight },
  };
}

async function runSceneCompositeWorkflow({
  job,
  frameStyle,
  paintingPath,
  sources,
  comfy,
  onProgress,
  signal,
}: {
  job: Job;
  frameStyle: FrameStyleId;
  paintingPath: string;
  sources: SourceAssets;
  comfy: ComfyClient;
  onProgress?: (patch: ComfyExecuteProgress) => void;
  signal?: AbortSignal;
}): Promise<WorkflowExecutionResult> {
  const roomIdx = clamp(Number(job.room) || 0, 0, 2) as RoomIndex;
  const sizePct = clamp(Number(job.size) || 50, 32, 62);
  const canvasSize = 1024;
  const anchor = ROOM_ANCHORS[roomIdx]!;
  const targetOuterW = Math.round(canvasSize * (sizePct / 100));

  const coreScaleFactor = frameStyle === 'none' ? 1 : 1 / (1 + 2 * (0.075 + 0.048));
  const framed = await buildFramedPainting({
    paintingPath,
    targetCoreSize: Math.max(180, Math.round(targetOuterW * coreScaleFactor)),
    frameStyle,
  });

  const finalW = targetOuterW;
  const finalH = Math.round((framed.height / framed.width) * finalW);
  const scaleRatio = finalW / framed.width;
  const boxX = Math.round(canvasSize * anchor.centerX - finalW / 2);
  const boxY = Math.round(canvasSize * anchor.centerY - finalH / 2);

  const roomBuf = await readFile(sources.roomPaths[roomIdx]);
  const shadowBuf = await buildCastShadowLayer({
    canvasWidth: canvasSize,
    canvasHeight: canvasSize,
    boxX,
    boxY,
    boxW: finalW,
    boxH: finalH,
    roomIndex: roomIdx,
  });

  const [upRoom, upShadow, upFramed] = await Promise.all([
    comfy.uploadImage(makeAssetKey(job, `room_${roomIdx}`), roomBuf),
    comfy.uploadImage(makeAssetKey(job, 'shadow'), shadowBuf),
    comfy.uploadImage(makeAssetKey(job, 'framed'), framed.buffer),
  ]);

  const graph: ComfyWorkflowGraph = {
    '1': { class_type: 'LoadImage', inputs: { image: upRoom.name } },
    '2': { class_type: 'ImageScale', inputs: { image: ['1', 0], upscale_method: 'lanczos', width: canvasSize, height: canvasSize, crop: 'disabled' } },
    '3': { class_type: 'LoadImage', inputs: { image: upShadow.name } },
    '4': { class_type: 'InvertMask', inputs: { mask: ['3', 1] } },
    '5': { class_type: 'ImageCompositeMasked', inputs: { destination: ['2', 0], source: ['3', 0], x: 0, y: 0, resize_source: false, mask: ['4', 0] } },
    '6': { class_type: 'LoadImage', inputs: { image: upFramed.name } },
    '7': { class_type: 'ImageScale', inputs: { image: ['6', 0], upscale_method: 'lanczos', width: finalW, height: finalH, crop: 'disabled' } },
    '8': { class_type: 'ImageCompositeMasked', inputs: { destination: ['5', 0], source: ['7', 0], x: boxX, y: boxY, resize_source: false } },
    '9': { class_type: 'SaveImage', inputs: { images: ['8', 0], filename_prefix: `straw_scene_${roomIdx}_${job.id}` } },
  };
  const nodeLabels = {
    '1': `LoadImage · 加载${ROOM_NAMES[roomIdx]}实景`,
    '2': 'ImageScale · 场景统一至 1024×1024',
    '3': 'LoadImage · 加载方向性墙面投影',
    '4': 'InvertMask · 解析投影透明蒙版',
    '5': 'ImageCompositeMasked · 合成墙面环境阴影',
    '6': 'LoadImage · 加载装裱原作画芯',
    '7': `ImageScale · 按画框宽度 ${sizePct}% 比例缩放`,
    '8': 'ImageCompositeMasked · 原作锁真上墙合成',
    '9': 'SaveImage · 导出挂画场景图',
  };

  const res = await comfy.executeGraph(graph, { nodeLabels, onProgress, signal });
  const outImg = res.outputs['9']?.[0];
  if (!outImg) throw new Error('场景合成未产出文件');
  const artifactName = `job-${job.id}-run-${Date.now()}.png`;
  const artifactPath = path.join(sources.artifactsDir, artifactName);
  await writeFile(artifactPath, outImg.buffer);

  return {
    workflowName: 'scene-composite',
    promptId: res.promptId,
    graph,
    nodeLabels,
    trace: res.trace,
    elapsedMs: res.elapsedMs,
    artifact: {
      type: 'image',
      filename: artifactName,
      path: artifactPath,
      url: `/artifacts/${artifactName}`,
      width: canvasSize,
      height: canvasSize,
      room: roomIdx,
      roomName: ROOM_NAMES[roomIdx],
      size: sizePct,
      frameStyle,
    },
    coreRoi: {
      left: Math.round(boxX + framed.coreOffsetX * scaleRatio),
      top: Math.round(boxY + framed.coreOffsetY * scaleRatio),
      width: Math.round(framed.coreWidth * scaleRatio),
      height: Math.round(framed.coreHeight * scaleRatio),
    },
  };
}

async function runDetailPosterWorkflow({
  job,
  artworkTitle,
  paintingPath,
  paintingW,
  paintingH,
  sources,
  comfy,
  onProgress,
  signal,
}: {
  job: Job;
  artworkTitle: string;
  paintingPath: string;
  paintingW: number;
  paintingH: number;
  sources: SourceAssets;
  comfy: ComfyClient;
  onProgress?: (patch: ComfyExecuteProgress) => void;
  signal?: AbortSignal;
}): Promise<WorkflowExecutionResult> {
  const poster = await buildDetailPosterBase({
    artworkTitle,
    callout: job.callout || '麦秆为羽',
    note: job.note || '突出麦秆纹理，文案不遮挡鹤翼。',
  });
  const paintingBuf = await readFile(paintingPath);
  const [upBase, upPainting] = await Promise.all([
    comfy.uploadImage(makeAssetKey(job, 'poster_base'), poster.buffer),
    comfy.uploadImage(makeAssetKey(job, 'core'), paintingBuf),
  ]);

  const cropW = Math.max(128, Math.round(paintingW * 0.44));
  const cropH = Math.max(128, Math.round(paintingH * 0.44));
  const cropX = Math.round(paintingW * 0.34);
  const cropY = Math.round(paintingH * 0.14);

  const graph: ComfyWorkflowGraph = {
    '1': { class_type: 'LoadImage', inputs: { image: upBase.name } },
    '2': { class_type: 'LoadImage', inputs: { image: upPainting.name } },
    '3': { class_type: 'ImageScale', inputs: { image: ['2', 0], upscale_method: 'lanczos', width: poster.slotMain.size, height: poster.slotMain.size, crop: 'disabled' } },
    '4': { class_type: 'ImageCrop', inputs: { image: ['2', 0], width: cropW, height: cropH, x: cropX, y: cropY } },
    '5': { class_type: 'ImageScale', inputs: { image: ['4', 0], upscale_method: 'lanczos', width: poster.slotMacro.size, height: poster.slotMacro.size, crop: 'disabled' } },
    '6': { class_type: 'ImageSharpen', inputs: { image: ['5', 0], sharpen_radius: 1, sigma: 1.0, alpha: 0.45 } },
    '7': { class_type: 'ImageCompositeMasked', inputs: { destination: ['1', 0], source: ['3', 0], x: poster.slotMain.x, y: poster.slotMain.y, resize_source: false } },
    '8': { class_type: 'ImageCompositeMasked', inputs: { destination: ['7', 0], source: ['6', 0], x: poster.slotMacro.x, y: poster.slotMacro.y, resize_source: false } },
    '9': { class_type: 'SaveImage', inputs: { images: ['8', 0], filename_prefix: `straw_detail_${job.id}` } },
  };
  const nodeLabels = {
    '1': 'LoadImage · 加载详情页排版底版',
    '2': 'LoadImage · 加载锁定原作画芯',
    '3': 'ImageScale · 缩放主展示画芯',
    '4': 'ImageCrop · 截取鹤翼麦秆微距',
    '5': 'ImageScale · 缩放工艺微距窗',
    '6': 'ImageSharpen · 增强细节纹理',
    '7': 'ImageCompositeMasked · 合成主画芯区域',
    '8': 'ImageCompositeMasked · 合成微距细节窗',
    '9': 'SaveImage · 导出电商详情页',
  };

  const res = await comfy.executeGraph(graph, { nodeLabels, onProgress, signal });
  const outImg = res.outputs['9']?.[0];
  if (!outImg) throw new Error('详情页未产出文件');
  const artifactName = `job-${job.id}-run-${Date.now()}.png`;
  const artifactPath = path.join(sources.artifactsDir, artifactName);
  await writeFile(artifactPath, outImg.buffer);

  return {
    workflowName: 'detail-poster',
    promptId: res.promptId,
    graph,
    nodeLabels,
    trace: res.trace,
    elapsedMs: res.elapsedMs,
    artifact: { type: 'image', filename: artifactName, path: artifactPath, url: `/artifacts/${artifactName}`, width: poster.width, height: poster.height, callout: job.callout || '麦秆为羽' },
    coreRoi: { left: poster.slotMain.x, top: poster.slotMain.y, width: poster.slotMain.size, height: poster.slotMain.size },
  };
}

async function buildVerticalShotPlate(comfyPngBuf: Buffer, badgeLabel: string): Promise<Buffer> {
  const W = 720;
  const H = 1280;
  const blurredBg = await sharp(comfyPngBuf)
    .resize(W, H, { fit: 'cover' })
    .blur(26)
    .modulate({ brightness: 0.42, saturation: 0.85 })
    .png()
    .toBuffer();

  const foreground = await sharp(comfyPngBuf)
    .resize(660, 660, { fit: 'cover', kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer();

  const badgeSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect x="26" y="286" width="668" height="668" rx="6" fill="none" stroke="rgba(229,193,129,0.55)" stroke-width="2"/>
      <rect x="220" y="138" width="280" height="44" rx="22" fill="rgba(12,26,27,0.78)" stroke="rgba(217,181,117,0.45)"/>
      <text x="360" y="167" text-anchor="middle" fill="#efd7a6" font-family="PingFang SC, LXGW WenKai Lite, sans-serif" font-size="20" letter-spacing="3">${badgeLabel}</text>
    </svg>`;

  return sharp(blurredBg)
    .composite([
      { input: foreground, left: 30, top: 290 },
      { input: Buffer.from(badgeSvg), left: 0, top: 0 },
    ])
    .png()
    .toBuffer();
}

async function runVideoStoryboardWorkflow({
  job,
  artworkTitle,
  frameStyle,
  paintingPath,
  paintingW,
  paintingH,
  sources,
  comfy,
  onProgress,
  signal,
}: {
  job: Job;
  artworkTitle: string;
  frameStyle: FrameStyleId;
  paintingPath: string;
  paintingW: number;
  paintingH: number;
  sources: SourceAssets;
  comfy: ComfyClient;
  onProgress?: (patch: ComfyExecuteProgress) => void;
  signal?: AbortSignal;
}): Promise<WorkflowExecutionResult> {
  const roomIdx = clamp(Number(job.room) || 0, 0, 2) as RoomIndex;
  const durationSec = clamp(Number(job.duration) || 15, 10, 30);
  const canvasSize = 1024;

  const studioFramed = await buildFramedPainting({ paintingPath, targetCoreSize: 640, frameStyle });
  const studioX = Math.round((canvasSize - studioFramed.width) / 2);
  const studioY = Math.round((canvasSize - studioFramed.height) / 2);
  const studioBg = await buildStudioBackdrop({ width: canvasSize, height: canvasSize, title: artworkTitle });
  const studioShadow = await buildCastShadowLayer({
    canvasWidth: canvasSize,
    canvasHeight: canvasSize,
    boxX: studioX,
    boxY: studioY,
    boxW: studioFramed.width,
    boxH: studioFramed.height,
    roomIndex: -1,
  });

  const anchor = ROOM_ANCHORS[roomIdx]!;
  const roomArtW = Math.round(canvasSize * 0.5);
  const roomArtH = Math.round((studioFramed.height / studioFramed.width) * roomArtW);
  const roomX = Math.round(canvasSize * anchor.centerX - roomArtW / 2);
  const roomY = Math.round(canvasSize * anchor.centerY - roomArtH / 2);
  const roomShadow = await buildCastShadowLayer({
    canvasWidth: canvasSize,
    canvasHeight: canvasSize,
    boxX: roomX,
    boxY: roomY,
    boxW: roomArtW,
    boxH: roomArtH,
    roomIndex: roomIdx,
  });

  const [paintingBuf, roomBuf] = await Promise.all([
    readFile(paintingPath),
    readFile(sources.roomPaths[roomIdx]),
  ]);

  const [upPaint, upStudioBg, upStudioSh, upFramed, upRoom, upRoomSh] = await Promise.all([
    comfy.uploadImage(makeAssetKey(job, 'vid_core'), paintingBuf),
    comfy.uploadImage(makeAssetKey(job, 'vid_sbg'), studioBg),
    comfy.uploadImage(makeAssetKey(job, 'vid_ssh'), studioShadow),
    comfy.uploadImage(makeAssetKey(job, 'vid_framed'), studioFramed.buffer),
    comfy.uploadImage(makeAssetKey(job, 'vid_room'), roomBuf),
    comfy.uploadImage(makeAssetKey(job, 'vid_rsh'), roomShadow),
  ]);

  const cropW = Math.max(128, Math.round(paintingW * 0.48));
  const cropH = Math.max(128, Math.round(paintingH * 0.48));
  const cropX = Math.round(paintingW * 0.3);
  const cropY = Math.round(paintingH * 0.12);

  const graph: ComfyWorkflowGraph = {
    '1': { class_type: 'LoadImage', inputs: { image: upStudioBg.name } },
    '2': { class_type: 'LoadImage', inputs: { image: upStudioSh.name } },
    '3': { class_type: 'InvertMask', inputs: { mask: ['2', 1] } },
    '4': { class_type: 'ImageCompositeMasked', inputs: { destination: ['1', 0], source: ['2', 0], x: 0, y: 0, resize_source: false, mask: ['3', 0] } },
    '5': { class_type: 'LoadImage', inputs: { image: upFramed.name } },
    '6': { class_type: 'ImageCompositeMasked', inputs: { destination: ['4', 0], source: ['5', 0], x: studioX, y: studioY, resize_source: false } },
    '7': { class_type: 'SaveImage', inputs: { images: ['6', 0], filename_prefix: `straw_shot1_wide_${job.id}` } },
    '8': { class_type: 'LoadImage', inputs: { image: upRoom.name } },
    '9': { class_type: 'ImageScale', inputs: { image: ['8', 0], upscale_method: 'lanczos', width: canvasSize, height: canvasSize, crop: 'disabled' } },
    '10': { class_type: 'LoadImage', inputs: { image: upRoomSh.name } },
    '11': { class_type: 'InvertMask', inputs: { mask: ['10', 1] } },
    '12': { class_type: 'ImageCompositeMasked', inputs: { destination: ['9', 0], source: ['10', 0], x: 0, y: 0, resize_source: false, mask: ['11', 0] } },
    '13': { class_type: 'ImageScale', inputs: { image: ['5', 0], upscale_method: 'lanczos', width: roomArtW, height: roomArtH, crop: 'disabled' } },
    '14': { class_type: 'ImageCompositeMasked', inputs: { destination: ['12', 0], source: ['13', 0], x: roomX, y: roomY, resize_source: false } },
    '15': { class_type: 'SaveImage', inputs: { images: ['14', 0], filename_prefix: `straw_shot2_room_${job.id}` } },
    '16': { class_type: 'LoadImage', inputs: { image: upPaint.name } },
    '17': { class_type: 'ImageCrop', inputs: { image: ['16', 0], width: cropW, height: cropH, x: cropX, y: cropY } },
    '18': { class_type: 'ImageScale', inputs: { image: ['17', 0], upscale_method: 'lanczos', width: canvasSize, height: canvasSize, crop: 'disabled' } },
    '19': { class_type: 'ImageSharpen', inputs: { image: ['18', 0], sharpen_radius: 1, sigma: 1.0, alpha: 0.55 } },
    '20': { class_type: 'SaveImage', inputs: { images: ['19', 0], filename_prefix: `straw_shot3_macro_${job.id}` } },
  };
  const nodeLabels = {
    '1': '镜头1 · 加载展陈背景',
    '4': '镜头1 · 合成空间投影',
    '6': '镜头1 · 合成原作全景帧',
    '7': 'SaveImage · 导出镜头1关键帧',
    '8': `镜头2 · 加载${ROOM_NAMES[roomIdx]}实景`,
    '12': '镜头2 · 合成墙面光影',
    '14': '镜头2 · 合成挂画实景帧',
    '15': 'SaveImage · 导出镜头2关键帧',
    '17': '镜头3 · 裁切麦秆纹理微距',
    '19': '镜头3 · 强化纹理质感',
    '20': 'SaveImage · 导出镜头3关键帧',
  };

  const res = await comfy.executeGraph(graph, {
    nodeLabels,
    onProgress: (p) => {
      const scaled = Math.min(72, Math.round((p.progress || 10) * 0.72));
      onProgress?.({ ...p, progress: scaled });
    },
    signal,
  });

  const shot1 = res.outputs['7']?.[0]?.buffer;
  const shot2 = res.outputs['15']?.[0]?.buffer;
  const shot3 = res.outputs['20']?.[0]?.buffer;
  if (!shot1 || !shot2 || !shot3) throw new Error('短视频三镜头关键帧生成不完整');

  onProgress?.({ progress: 76, nodeLabel: 'FFmpeg · 排版 9:16 竖屏关键帧' });

  const stamp = Date.now();
  const s1Path = path.join(sources.artifactsDir, `job-${job.id}-shot1-${stamp}.png`);
  const s2Path = path.join(sources.artifactsDir, `job-${job.id}-shot2-${stamp}.png`);
  const s3Path = path.join(sources.artifactsDir, `job-${job.id}-shot3-${stamp}.png`);
  const overlayPath = path.join(sources.artifactsDir, `job-${job.id}-ov-${stamp}.png`);
  const posterName = `job-${job.id}-poster-${stamp}.png`;
  const posterPath = path.join(sources.artifactsDir, posterName);
  const videoName = `job-${job.id}-run-${stamp}.mp4`;
  const videoPath = path.join(sources.artifactsDir, videoName);
  const verifyPlatePath = path.join(sources.artifactsDir, `job-${job.id}-verify-${stamp}.png`);

  const [v1, v2, v3, overlayBuf] = await Promise.all([
    buildVerticalShotPlate(shot1, '01 · 原作全景'),
    buildVerticalShotPlate(shot2, `02 · ${ROOM_NAMES[roomIdx]}`),
    buildVerticalShotPlate(shot3, '03 · 麦秆纹理特写'),
    buildVideoOverlayPng({ artworkTitle, subtitle: `${ROOM_NAMES[roomIdx]} · ${durationSec} 秒电商竖屏成片` }),
  ]);

  await Promise.all([
    writeFile(s1Path, v1),
    writeFile(s2Path, v2),
    writeFile(s3Path, v3),
    writeFile(overlayPath, overlayBuf),
    writeFile(posterPath, shot2),
    writeFile(verifyPlatePath, shot1),
  ]);

  onProgress?.({ progress: 84, nodeLabel: `FFmpeg · 编码 ${durationSec} 秒 MP4 运镜成片` });

  const fps = 24;
  const xfadeDur = 0.6;
  const segDur = Number(((durationSec + xfadeDur * 2) / 3).toFixed(2));
  const segFrames = Math.max(48, Math.round(segDur * fps));
  const offset1 = Number((segDur - xfadeDur).toFixed(2));
  const offset2 = Number((segDur * 2 - xfadeDur * 2).toFixed(2));

  const filterComplex = [
    `[0:v]scale=900:1600,zoompan=z='min(1.0+0.0009*on,1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${segFrames}:s=720x1280:fps=${fps},setsar=1,format=yuv420p[v0]`,
    `[1:v]scale=900:1600,zoompan=z='1.10-min(0.0008*on,0.10)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${segFrames}:s=720x1280:fps=${fps},setsar=1,format=yuv420p[v1]`,
    `[2:v]scale=900:1600,zoompan=z='min(1.02+0.0010*on,1.15)':x='iw/2-(iw/zoom/2)+on*0.18':y='ih/2-(ih/zoom/2)':d=${segFrames}:s=720x1280:fps=${fps},setsar=1,format=yuv420p[v2]`,
    `[v0][v1]xfade=transition=fade:duration=${xfadeDur}:offset=${offset1}[v01]`,
    `[v01][v2]xfade=transition=smoothleft:duration=${xfadeDur}:offset=${offset2}[vmain]`,
    `[vmain][3:v]overlay=0:0:shortest=1,format=yuv420p[outv]`,
  ].join(';');

  const ffmpegArgs = [
    '-y',
    '-loop', '1', '-t', String(segDur), '-i', s1Path,
    '-loop', '1', '-t', String(segDur), '-i', s2Path,
    '-loop', '1', '-t', String(segDur), '-i', s3Path,
    '-loop', '1', '-t', String(durationSec + 1), '-i', overlayPath,
    '-filter_complex', filterComplex,
    '-map', '[outv]',
    '-t', String(durationSec),
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '22',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    videoPath,
  ];

  const ffStart = Date.now();
  await execFileAsync('ffmpeg', ffmpegArgs, { timeout: 60000, signal });
  const ffMs = Date.now() - ffStart;

  const fullGraph: ComfyWorkflowGraph = {
    ...graph,
    '21': {
      class_type: 'FFmpegEncodeMP4',
      inputs: { shot1: ['7', 0], shot2: ['15', 0], shot3: ['20', 0], duration: durationSec, resolution: '720x1280' },
    },
  };

  return {
    workflowName: 'video-storyboard-mp4',
    promptId: res.promptId,
    graph: fullGraph,
    nodeLabels: { ...nodeLabels, '21': `FFmpeg · 合成 ${durationSec}s 竖屏运镜 MP4` },
    trace: [
      ...res.trace,
      { nodeId: '21', classType: 'FFmpegEncodeMP4', label: `FFmpeg · 合成 ${durationSec}s 竖屏运镜视频 (720×1280)`, cached: false, durationMs: ffMs },
    ],
    elapsedMs: res.elapsedMs + ffMs,
    artifact: {
      type: 'video',
      filename: videoName,
      path: videoPath,
      url: `/artifacts/${videoName}`,
      posterUrl: `/artifacts/${posterName}`,
      posterPath,
      verifyPlatePath,
      shots: [`/artifacts/${path.basename(s1Path)}`, `/artifacts/${path.basename(s2Path)}`, `/artifacts/${path.basename(s3Path)}`],
      width: 720,
      height: 1280,
      duration: durationSec,
      room: roomIdx,
      roomName: ROOM_NAMES[roomIdx],
    },
    coreRoi: { left: studioX + studioFramed.coreOffsetX, top: studioY + studioFramed.coreOffsetY, width: studioFramed.coreWidth, height: studioFramed.coreHeight },
  };
}

async function runFidelityQaWorkflow({
  job,
  paintingPath,
  referenceJob,
  sources,
  comfy,
  onProgress,
  signal,
}: {
  job: Job;
  paintingPath: string;
  referenceJob: Job | null;
  sources: SourceAssets;
  comfy: ComfyClient;
  onProgress?: (patch: ComfyExecuteProgress) => void;
  signal?: AbortSignal;
}): Promise<WorkflowExecutionResult> {
  let candidateBuf: Buffer;
  let targetLabel = '原作画芯自检';
  let metrics: QaReport;

  const inspectPath =
    referenceJob?.artifact?.type === 'video'
      ? referenceJob.artifact.verifyPlatePath
      : referenceJob?.artifact?.path;

  if (referenceJob && inspectPath && (await fileExists(inspectPath))) {
    targetLabel = `#${referenceJob.id} ${referenceJob.title}`.slice(0, 16);
    metrics = await verifyArtworkFidelity({
      originalPath: paintingPath,
      renderedPath: inspectPath,
      roi: referenceJob.coreRoi,
    });
    let pipe = sharp(inspectPath);
    if (referenceJob.coreRoi && referenceJob.coreRoi.width > 16) {
      const m = await sharp(inspectPath).metadata();
      const mw = m.width || 1024;
      const mh = m.height || 1024;
      const left = clamp(Math.round(referenceJob.coreRoi.left), 0, mw - 1);
      const top = clamp(Math.round(referenceJob.coreRoi.top), 0, mh - 1);
      const width = clamp(Math.round(referenceJob.coreRoi.width), 1, mw - left);
      const height = clamp(Math.round(referenceJob.coreRoi.height), 1, mh - top);
      pipe = pipe.extract({ left, top, width, height });
    }
    candidateBuf = await pipe.png().toBuffer();
  } else {
    candidateBuf = await readFile(paintingPath);
    metrics = await verifyArtworkFidelity({ originalPath: paintingPath, renderedPath: paintingPath, roi: null });
  }

  const sheet = await buildQaSheetBase({
    title: `${job.title || '原作画芯核对'} · ComfyUI 质检报告`,
    targetLabel,
    fidelityText: `${metrics.passed ? '✓ 通过' : '⚠ 需复核'} · 保真度 ${metrics.fidelityScore}% · PSNR ${metrics.psnr}dB`,
    passed: metrics.passed,
  });

  const origBuf = await readFile(paintingPath);
  const [upSheet, upOrig, upCand] = await Promise.all([
    comfy.uploadImage(makeAssetKey(job, 'qa_sheet'), sheet.buffer),
    comfy.uploadImage(makeAssetKey(job, 'qa_orig'), origBuf),
    comfy.uploadImage(makeAssetKey(job, 'qa_cand'), candidateBuf),
  ]);

  const panelSize = sheet.slots[0].size;
  const graph: ComfyWorkflowGraph = {
    '1': { class_type: 'LoadImage', inputs: { image: upSheet.name } },
    '2': { class_type: 'LoadImage', inputs: { image: upOrig.name } },
    '3': { class_type: 'ImageScale', inputs: { image: ['2', 0], upscale_method: 'lanczos', width: panelSize, height: panelSize, crop: 'disabled' } },
    '4': { class_type: 'LoadImage', inputs: { image: upCand.name } },
    '5': { class_type: 'ImageScale', inputs: { image: ['4', 0], upscale_method: 'lanczos', width: panelSize, height: panelSize, crop: 'disabled' } },
    '6': { class_type: 'ImageBlend', inputs: { image1: ['3', 0], image2: ['5', 0], blend_factor: 1.0, blend_mode: 'difference' } },
    '7': { class_type: 'ImageCompositeMasked', inputs: { destination: ['1', 0], source: ['3', 0], x: sheet.slots[0].x, y: sheet.slots[0].y, resize_source: false } },
    '8': { class_type: 'ImageCompositeMasked', inputs: { destination: ['7', 0], source: ['5', 0], x: sheet.slots[1].x, y: sheet.slots[1].y, resize_source: false } },
    '9': { class_type: 'ImageCompositeMasked', inputs: { destination: ['8', 0], source: ['6', 0], x: sheet.slots[2].x, y: sheet.slots[2].y, resize_source: false } },
    '10': { class_type: 'SaveImage', inputs: { images: ['9', 0], filename_prefix: `straw_qa_${job.id}` } },
  };
  const nodeLabels = {
    '1': 'LoadImage · 加载质检三联底板',
    '2': 'LoadImage · 加载基准原作画芯',
    '3': 'ImageScale · 对齐基准画芯尺寸',
    '4': 'LoadImage · 加载待检成品画芯',
    '5': 'ImageScale · 对齐待检画芯尺寸',
    '6': 'ImageBlend · 计算像素差异热图 (difference)',
    '7': 'ImageCompositeMasked · 贴合基准画芯',
    '8': 'ImageCompositeMasked · 贴合待检裁切',
    '9': 'ImageCompositeMasked · 贴合差异对比图',
    '10': 'SaveImage · 导出画芯质检报告图',
  };

  const res = await comfy.executeGraph(graph, { nodeLabels, onProgress, signal });
  const outImg = res.outputs['10']?.[0];
  if (!outImg) throw new Error('质检对比图未产出文件');
  const artifactName = `job-${job.id}-run-${Date.now()}.png`;
  const artifactPath = path.join(sources.artifactsDir, artifactName);
  await writeFile(artifactPath, outImg.buffer);

  return {
    workflowName: 'fidelity-qa-sheet',
    promptId: res.promptId,
    graph,
    nodeLabels,
    trace: res.trace,
    elapsedMs: res.elapsedMs,
    artifact: { type: 'image', filename: artifactName, path: artifactPath, url: `/artifacts/${artifactName}`, width: sheet.width, height: sheet.height },
    qaOverride: metrics,
    coreRoi: null,
  };
}

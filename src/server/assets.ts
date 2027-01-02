import { mkdirSync, writeFileSync } from 'node:fs';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ArtworkState, CoreRoi, FrameStyleId, QaReport } from '../shared/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '../..');
export const ASSETS_DIR = path.join(ROOT_DIR, 'assets');
export const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
export const PUBLIC_SAMPLES_DIR = path.join(PUBLIC_DIR, 'assets', 'samples');
export const DEFAULT_SPRITE_PATH = path.join(ASSETS_DIR, 'hewu.jpg');

// Configure bundled CJK fontconfig BEFORE sharp/libvips initializes on Linux (Vercel Serverless)
if (process.platform === 'linux' && !process.env.FONTCONFIG_FILE) {
  const fontsDir = path.join(ASSETS_DIR, 'fonts');
  const fcCache = path.join(os.tmpdir(), 'straw-fontconfig-cache');
  const fcConf = path.join(os.tmpdir(), 'straw-fonts.conf');
  try {
    mkdirSync(fcCache, { recursive: true });
    writeFileSync(
      fcConf,
      `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
<fontconfig>
  <dir>${fontsDir}</dir>
  <cachedir>${fcCache}</cachedir>
  <alias><family>Songti SC</family><prefer><family>LXGW WenKai Lite</family></prefer></alias>
  <alias><family>STSong</family><prefer><family>LXGW WenKai Lite</family></prefer></alias>
  <alias><family>PingFang SC</family><prefer><family>LXGW WenKai Lite</family></prefer></alias>
  <alias><family>serif</family><prefer><family>LXGW WenKai Lite</family></prefer></alias>
  <alias><family>sans-serif</family><prefer><family>LXGW WenKai Lite</family></prefer></alias>
</fontconfig>\n`,
      'utf8',
    );
    process.env.FONTCONFIG_PATH = os.tmpdir();
    process.env.FONTCONFIG_FILE = fcConf;
  } catch {
    process.env.FONTCONFIG_PATH = fontsDir;
    process.env.FONTCONFIG_FILE = path.join(fontsDir, 'fonts.conf');
  }
}

const { default: sharp } = await import('sharp');

export const ROOM_NAMES = ['暖光玄关', '墨绿书房', '奶油客厅'] as const;

interface FramePalette {
  id: FrameStyleId;
  label: string;
  outer: string;
  outerLight: string;
  inner: string;
  mat: string;
  matEdge: string;
}

export const FRAME_PALETTES: Record<FrameStyleId, FramePalette> = {
  walnut: {
    id: 'walnut',
    label: '胡桃木画框',
    outer: '#4b2f1c',
    outerLight: '#6e472b',
    inner: '#24140a',
    mat: '#f2e6cf',
    matEdge: '#c8b48e',
  },
  gold: {
    id: 'gold',
    label: '鎏金细框',
    outer: '#b38b47',
    outerLight: '#e1c17b',
    inner: '#61461a',
    mat: '#f5ecd9',
    matEdge: '#cab388',
  },
  ebony: {
    id: 'ebony',
    label: '典雅黑檀',
    outer: '#23201e',
    outerLight: '#47413d',
    inner: '#0f0d0c',
    mat: '#efe7d6',
    matEdge: '#c3b69d',
  },
  none: {
    id: 'none',
    label: '无边框画芯',
    outer: '#0b2425',
    outerLight: '#0b2425',
    inner: '#0b2425',
    mat: '#0b2425',
    matEdge: '#0b2425',
  },
};

export interface DataDirs {
  dataDir: string;
  sourcesDir: string;
  artifactsDir: string;
  statePath: string;
}

export interface SourceAssets extends DataDirs {
  defaultPaintingPath: string;
  customPaintingPath: string;
  roomPaths: [string, string, string];
}

export function getDataDirs(dataDir = process.env.STRAW_DATA_DIR || path.join(ROOT_DIR, 'data')): DataDirs {
  return {
    dataDir,
    sourcesDir: path.join(dataDir, 'sources'),
    artifactsDir: path.join(dataDir, 'artifacts'),
    statePath: path.join(dataDir, 'state.json'),
  };
}

export async function fileExists(filePath: string): Promise<boolean> {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function resolveSampleFile(filename: string): Promise<string | null> {
  const safe = path.basename(filename);
  const candidates = [
    path.join(PUBLIC_SAMPLES_DIR, safe),
    path.join(ASSETS_DIR, 'samples', safe),
  ];
  for (const c of candidates) {
    if (await fileExists(c)) return c;
  }
  return null;
}

function escapeXml(str: string | undefined | null): string {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function wrapText(str: string | undefined | null, maxChars = 20, maxLines = 3): string[] {
  const clean = String(str ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const lines: string[] = [];
  let current = '';
  for (const ch of clean) {
    current += ch;
    if (current.length >= maxChars) {
      lines.push(current);
      current = '';
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && clean.length > lines.join('').length) {
    lines[maxLines - 1] = lines[maxLines - 1]!.slice(0, -1) + '…';
  }
  return lines;
}

export async function ensureSourceAssets(dataDir?: string): Promise<SourceAssets> {
  const dirs = getDataDirs(dataDir);
  await mkdir(dirs.sourcesDir, { recursive: true });
  await mkdir(dirs.artifactsDir, { recursive: true });

  const defaultPaintingPath = path.join(dirs.sourcesDir, 'painting-default.png');
  const roomPaths: [string, string, string] = [
    path.join(dirs.sourcesDir, 'room-0.png'),
    path.join(dirs.sourcesDir, 'room-1.png'),
    path.join(dirs.sourcesDir, 'room-2.png'),
  ];

  const needsSlice =
    !(await fileExists(defaultPaintingPath)) ||
    (await Promise.all(roomPaths.map((p) => fileExists(p)))).some((ok) => !ok);

  if (needsSlice) {
    const meta = await sharp(DEFAULT_SPRITE_PATH).metadata();
    const halfW = Math.floor((meta.width || 1254) / 2);
    const halfH = Math.floor((meta.height || 1254) / 2);
    const inset = 2;
    const regions = [
      { out: defaultPaintingPath, left: 0, top: 0, width: halfW - inset, height: halfH - inset },
      { out: roomPaths[0], left: halfW + inset, top: 0, width: halfW - inset, height: halfH - inset },
      { out: roomPaths[1], left: 0, top: halfH + inset, width: halfW - inset, height: halfH - inset },
      { out: roomPaths[2], left: halfW + inset, top: halfH + inset, width: halfW - inset, height: halfH - inset },
    ];
    await Promise.all(
      regions.map((r) =>
        sharp(DEFAULT_SPRITE_PATH)
          .extract({ left: r.left, top: r.top, width: r.width, height: r.height })
          .png({ compressionLevel: 6 })
          .toFile(r.out),
      ),
    );
  }

  return {
    ...dirs,
    defaultPaintingPath,
    customPaintingPath: path.join(dirs.sourcesDir, 'painting-custom.png'),
    roomPaths,
  };
}

export async function getActivePaintingPath(
  artworkState?: Pick<ArtworkState, 'custom'> | null,
  dataDir?: string,
): Promise<string> {
  const sources = await ensureSourceAssets(dataDir);
  if (artworkState?.custom && (await fileExists(sources.customPaintingPath))) {
    return sources.customPaintingPath;
  }
  return sources.defaultPaintingPath;
}

export async function saveCustomArtwork(
  buffer: Buffer,
  filename: string,
  dataDir?: string,
): Promise<ArtworkState> {
  const sources = await ensureSourceAssets(dataDir);
  let meta;
  try {
    meta = await sharp(buffer).metadata();
  } catch {
    throw new Error('上传的文件不是有效图片');
  }
  if (!meta.width || !meta.height) {
    throw new Error('上传的文件不是有效图片');
  }
  const normalized = await sharp(buffer)
    .rotate()
    .resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 6 })
    .toBuffer({ resolveWithObject: true });

  await writeFile(sources.customPaintingPath, normalized.data);
  const artifactName = `artwork-${Date.now()}.png`;
  await writeFile(path.join(sources.artifactsDir, artifactName), normalized.data);

  return {
    custom: true,
    title: path.parse(filename || '自定义麦秆画').name.slice(0, 24) || '自定义麦秆画',
    filename: filename || 'custom-artwork.png',
    width: normalized.info.width,
    height: normalized.info.height,
    previewUrl: `/artifacts/${artifactName}`,
    updatedAt: new Date().toISOString(),
  };
}

export interface FramedPaintingResult {
  buffer: Buffer;
  width: number;
  height: number;
  coreOffsetX: number;
  coreOffsetY: number;
  coreWidth: number;
  coreHeight: number;
}

export async function buildFramedPainting({
  paintingPath,
  targetCoreSize = 680,
  frameStyle = 'walnut',
}: {
  paintingPath: string;
  targetCoreSize?: number;
  frameStyle?: FrameStyleId;
}): Promise<FramedPaintingResult> {
  const style = FRAME_PALETTES[frameStyle] || FRAME_PALETTES.walnut;
  const meta = await sharp(paintingPath).metadata();
  const aspect = (meta.width || 1) / (meta.height || 1);
  let coreW = targetCoreSize;
  let coreH = Math.round(targetCoreSize / aspect);
  if (coreH > targetCoreSize) {
    coreH = targetCoreSize;
    coreW = Math.round(targetCoreSize * aspect);
  }
  coreW = Math.max(64, coreW);
  coreH = Math.max(64, coreH);

  const coreBuf = await sharp(paintingPath)
    .resize(coreW, coreH, { kernel: sharp.kernel.lanczos3, fit: 'fill' })
    .png()
    .toBuffer();

  if (style.id === 'none') {
    return {
      buffer: coreBuf,
      width: coreW,
      height: coreH,
      coreOffsetX: 0,
      coreOffsetY: 0,
      coreWidth: coreW,
      coreHeight: coreH,
    };
  }

  const minSide = Math.min(coreW, coreH);
  const matPx = Math.max(10, Math.round(minSide * 0.075));
  const framePx = Math.max(8, Math.round(minSide * 0.048));
  const totalW = coreW + (matPx + framePx) * 2;
  const totalH = coreH + (matPx + framePx) * 2;
  const coreX = framePx + matPx;
  const coreY = framePx + matPx;

  const frameSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}">
      <defs>
        <linearGradient id="wood" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${style.outerLight}"/>
          <stop offset="45%" stop-color="${style.outer}"/>
          <stop offset="100%" stop-color="${style.inner}"/>
        </linearGradient>
        <linearGradient id="mat" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${style.mat}"/>
          <stop offset="100%" stop-color="#e8dac0"/>
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="${totalW}" height="${totalH}" fill="url(#wood)"/>
      <rect x="2" y="2" width="${totalW - 4}" height="${totalH - 4}" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="2"/>
      <rect x="${framePx}" y="${framePx}" width="${totalW - framePx * 2}" height="${totalH - framePx * 2}" fill="url(#mat)"/>
      <rect x="${framePx}" y="${framePx}" width="${totalW - framePx * 2}" height="${totalH - framePx * 2}" fill="none" stroke="rgba(0,0,0,0.28)" stroke-width="2"/>
      <rect x="${coreX - 2}" y="${coreY - 2}" width="${coreW + 4}" height="${coreH + 4}" fill="none" stroke="${style.matEdge}" stroke-width="2"/>
    </svg>`;

  const buffer = await sharp(Buffer.from(frameSvg))
    .composite([{ input: coreBuf, left: coreX, top: coreY }])
    .png({ compressionLevel: 6 })
    .toBuffer();

  return {
    buffer,
    width: totalW,
    height: totalH,
    coreOffsetX: coreX,
    coreOffsetY: coreY,
    coreWidth: coreW,
    coreHeight: coreH,
  };
}

export async function buildCastShadowLayer({
  canvasWidth,
  canvasHeight,
  boxX,
  boxY,
  boxW,
  boxH,
  roomIndex = 0,
}: {
  canvasWidth: number;
  canvasHeight: number;
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
  roomIndex?: number;
}): Promise<Buffer> {
  const presets: Record<number, { dx: number; dy: number; blur: number; opacity: number; color: string }> = {
    [-1]: { dx: 0, dy: 20, blur: 24, opacity: 0.52, color: '#040809' },
    0: { dx: 16, dy: 22, blur: 22, opacity: 0.42, color: '#2b1a0c' },
    1: { dx: -10, dy: 18, blur: 24, opacity: 0.5, color: '#0e140c' },
    2: { dx: -16, dy: 20, blur: 22, opacity: 0.34, color: '#3a2d21' },
  };
  const cfg = presets[roomIndex] ?? presets[0]!;

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${canvasWidth}" height="${canvasHeight}">
      <defs>
        <filter id="s" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="${cfg.blur}"/>
        </filter>
        <filter id="ambient" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="8"/>
        </filter>
      </defs>
      <rect x="${boxX + cfg.dx}" y="${boxY + cfg.dy}" width="${boxW}" height="${boxH}" rx="4"
        fill="${cfg.color}" fill-opacity="${cfg.opacity}" filter="url(#s)"/>
      <rect x="${boxX + Math.round(cfg.dx * 0.25)}" y="${boxY + Math.round(cfg.dy * 0.35)}" width="${boxW}" height="${boxH}" rx="2"
        fill="${cfg.color}" fill-opacity="${(cfg.opacity * 0.55).toFixed(2)}" filter="url(#ambient)"/>
    </svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}

export async function buildStudioBackdrop({
  width = 1024,
  height = 1024,
  title = '鹤舞朝阳',
  preset = 'studio',
}: {
  width?: number;
  height?: number;
  title?: string;
  preset?: string;
}): Promise<Buffer> {
  const isWarm = preset === 'warm';
  const c1 = isWarm ? '#2f2419' : '#123133';
  const c2 = isWarm ? '#19130e' : '#081819';
  const accent = '#d9b575';
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <defs>
        <radialGradient id="spot" cx="50%" cy="42%" r="68%">
          <stop offset="0%" stop-color="${c1}"/>
          <stop offset="100%" stop-color="${c2}"/>
        </radialGradient>
        <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="rgba(0,0,0,0)"/>
          <stop offset="100%" stop-color="rgba(0,0,0,0.45)"/>
        </linearGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#spot)"/>
      <rect y="${Math.round(height * 0.72)}" width="${width}" height="${Math.round(height * 0.28)}" fill="url(#floor)"/>
      <rect x="34" y="34" width="${width - 68}" height="${height - 68}" fill="none" stroke="${accent}" stroke-opacity="0.22" stroke-width="1.5"/>
      <text x="${width / 2}" y="76" text-anchor="middle" fill="${accent}" fill-opacity="0.82"
        font-family="PingFang SC, LXGW WenKai Lite, Songti SC, sans-serif" font-size="18" letter-spacing="7">非遗麦秆画 · 原作保真直出</text>
      <text x="${width / 2}" y="${height - 46}" text-anchor="middle" fill="#e9d8b8" fill-opacity="0.72"
        font-family="Songti SC, LXGW WenKai Lite, STSong, serif" font-size="22" letter-spacing="8">${escapeXml(title)}</text>
    </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

export async function buildDetailPosterBase({
  width = 1080,
  height = 1350,
  artworkTitle = '鹤舞朝阳',
  callout = '麦秆为羽',
  note = '突出麦秆纹理，文案不遮挡鹤翼。',
}: {
  width?: number;
  height?: number;
  artworkTitle?: string;
  callout?: string;
  note?: string;
}) {
  const noteLines = wrapText(note, 18, 3);
  const slotMain = { x: 240, y: 218, size: 600 };
  const slotMacro = { x: 108, y: 906, size: 320 };

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0b2627"/>
          <stop offset="55%" stop-color="#081b1c"/>
          <stop offset="100%" stop-color="#0d1718"/>
        </linearGradient>
        <linearGradient id="goldLine" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="rgba(229,193,129,0)"/>
          <stop offset="50%" stop-color="rgba(229,193,129,0.65)"/>
          <stop offset="100%" stop-color="rgba(229,193,129,0)"/>
        </linearGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#bg)"/>
      <rect x="36" y="36" width="${width - 72}" height="${height - 72}" fill="none" stroke="#d9b575" stroke-opacity="0.25" stroke-width="1.5"/>

      <text x="${width / 2}" y="106" text-anchor="middle" fill="#c7a974" font-family="PingFang SC, LXGW WenKai Lite, sans-serif" font-size="22" letter-spacing="10">手工非遗麦秆画</text>
      <text x="${width / 2}" y="170" text-anchor="middle" fill="#f3dcb1" font-family="Songti SC, LXGW WenKai Lite, STSong, serif" font-weight="600" font-size="56" letter-spacing="14">${escapeXml(artworkTitle)}</text>
      <rect x="190" y="192" width="700" height="1.5" fill="url(#goldLine)"/>

      <rect x="${slotMain.x - 18}" y="${slotMain.y - 18}" width="${slotMain.size + 36}" height="${slotMain.size + 36}" fill="#f1e4cb"/>
      <rect x="${slotMain.x - 30}" y="${slotMain.y - 30}" width="${slotMain.size + 60}" height="${slotMain.size + 60}" fill="none" stroke="#7d5932" stroke-width="12"/>

      <rect x="108" y="868" width="${width - 216}" height="1" fill="rgba(229,193,129,0.28)"/>

      <rect x="${slotMacro.x - 6}" y="${slotMacro.y - 6}" width="${slotMacro.size + 12}" height="${slotMacro.size + 12}" fill="none" stroke="#d9b575" stroke-opacity="0.6" stroke-width="2"/>
      <text x="${slotMacro.x}" y="${slotMacro.y + slotMacro.size + 34}" fill="#b99e70" font-family="PingFang SC, LXGW WenKai Lite, sans-serif" font-size="18" letter-spacing="3">局部微距 · 保留原画纹理走向</text>

      <text x="478" y="960" fill="#f0d5a0" font-family="Songti SC, LXGW WenKai Lite, STSong, serif" font-weight="600" font-size="44" letter-spacing="8">${escapeXml(callout || '麦秆为羽')}</text>
      <rect x="478" y="982" width="110" height="2" fill="#d9b575" fill-opacity="0.75"/>
      ${noteLines
        .map(
          (line, idx) =>
            `<text x="478" y="${1036 + idx * 42}" fill="#ddd2be" font-family="PingFang SC, LXGW WenKai Lite, sans-serif" font-size="24" letter-spacing="1.5">${escapeXml(line)}</text>`,
        )
        .join('')}

      <rect x="478" y="1168" width="490" height="58" rx="10" fill="rgba(217,181,117,0.09)" stroke="rgba(217,181,117,0.3)"/>
      <text x="502" y="1204" fill="#e6ca96" font-family="PingFang SC, LXGW WenKai Lite, sans-serif" font-size="20" letter-spacing="2">工艺承诺：原作画芯像素锁真 · 无重绘失真</text>

      <text x="${width / 2}" y="${height - 54}" text-anchor="middle" fill="#8b9d9c" font-family="PingFang SC, LXGW WenKai Lite, sans-serif" font-size="17" letter-spacing="4">COMFYUI 多 AGENT 工坊 · 审核交付稿</text>
    </svg>`;

  const buffer = await sharp(Buffer.from(svg)).png().toBuffer();
  return { buffer, width, height, slotMain, slotMacro };
}

export async function buildQaSheetBase({
  title = '原作画芯核对',
  targetLabel = '对比目标',
  fidelityText = '待测算',
  passed = true,
}: {
  title?: string;
  targetLabel?: string;
  fidelityText?: string;
  passed?: boolean;
}) {
  const width = 1260;
  const height = 520;
  const panelSize = 360;
  const slots = [
    { x: 45, y: 112, size: panelSize, label: '01 · 锁定原作画芯' },
    { x: 450, y: 112, size: panelSize, label: `02 · ${targetLabel}` },
    { x: 855, y: 112, size: panelSize, label: '03 · 像素差异热图' },
  ] as const;
  const badgeColor = passed ? '#82d1af' : '#f2b476';

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <rect width="${width}" height="${height}" fill="#121415"/>
      <rect x="20" y="20" width="${width - 40}" height="${height - 40}" rx="16" fill="#181b1c" stroke="#2f3436" stroke-width="1.5"/>
      <text x="46" y="66" fill="#f2f2f0" font-family="PingFang SC, LXGW WenKai Lite, sans-serif" font-weight="600" font-size="26">${escapeXml(title)}</text>
      <text x="${width - 46}" y="66" text-anchor="end" fill="${badgeColor}" font-family="PingFang SC, LXGW WenKai Lite, sans-serif" font-weight="600" font-size="22">${escapeXml(fidelityText)}</text>
      ${slots
        .map(
          (s) => `
          <rect x="${s.x - 2}" y="${s.y - 2}" width="${s.size + 4}" height="${s.size + 4}" fill="#0d0f10" stroke="#363c3e" stroke-width="1.5"/>
          <text x="${s.x}" y="${s.y + s.size + 28}" fill="#a6b0b2" font-family="PingFang SC, LXGW WenKai Lite, sans-serif" font-size="18">${escapeXml(s.label)}</text>`,
        )
        .join('')}
    </svg>`;

  const buffer = await sharp(Buffer.from(svg)).png().toBuffer();
  return { buffer, width, height, slots };
}

export async function buildVideoOverlayPng({
  width = 720,
  height = 1280,
  artworkTitle = '鹤舞朝阳',
  subtitle = '非遗麦秆画 · 原作保真展示',
}: {
  width?: number;
  height?: number;
  artworkTitle?: string;
  subtitle?: string;
}): Promise<Buffer> {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <defs>
        <linearGradient id="topFade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="rgba(8,22,23,0.82)"/>
          <stop offset="100%" stop-color="rgba(8,22,23,0)"/>
        </linearGradient>
        <linearGradient id="botFade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="rgba(8,22,23,0)"/>
          <stop offset="100%" stop-color="rgba(8,22,23,0.88)"/>
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="${width}" height="240" fill="url(#topFade)"/>
      <rect x="0" y="${height - 290}" width="${width}" height="290" fill="url(#botFade)"/>
      <text x="${width / 2}" y="96" text-anchor="middle" fill="#dfbe83" font-family="PingFang SC, LXGW WenKai Lite, sans-serif" font-size="22" letter-spacing="8">麦秆画创作工坊</text>
      <text x="${width / 2}" y="${height - 148}" text-anchor="middle" fill="#f5e1ba" font-family="Songti SC, LXGW WenKai Lite, STSong, serif" font-weight="600" font-size="52" letter-spacing="12">${escapeXml(artworkTitle)}</text>
      <text x="${width / 2}" y="${height - 96}" text-anchor="middle" fill="#d8cdb6" font-family="PingFang SC, LXGW WenKai Lite, sans-serif" font-size="22" letter-spacing="4">${escapeXml(subtitle)}</text>
    </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

export async function verifyArtworkFidelity({
  originalPath,
  renderedPath,
  roi,
}: {
  originalPath: string;
  renderedPath: string;
  roi?: CoreRoi | null;
}): Promise<QaReport> {
  const renderedMeta = await sharp(renderedPath).metadata();
  const rw = renderedMeta.width || 1024;
  const rh = renderedMeta.height || 1024;
  const sampleSize = 256;

  let candidatePipeline = sharp(renderedPath);
  if (roi && roi.width > 16 && roi.height > 16) {
    const left = Math.max(0, Math.min(Math.round(roi.left), rw - 1));
    const top = Math.max(0, Math.min(Math.round(roi.top), rh - 1));
    const width = Math.max(1, Math.min(Math.round(roi.width), rw - left));
    const height = Math.max(1, Math.min(Math.round(roi.height), rh - top));
    candidatePipeline = candidatePipeline.extract({ left, top, width, height });
  }

  const [origRaw, candRaw] = await Promise.all([
    sharp(originalPath).resize(sampleSize, sampleSize, { fit: 'fill' }).removeAlpha().raw().toBuffer(),
    candidatePipeline.resize(sampleSize, sampleSize, { fit: 'fill' }).removeAlpha().raw().toBuffer(),
  ]);

  let absDiffSum = 0;
  let sqDiffSum = 0;
  let rShift = 0;
  let gShift = 0;
  let bShift = 0;
  const pixels = sampleSize * sampleSize;
  const channels = 3;

  for (let i = 0; i < origRaw.length; i += channels) {
    const dr = candRaw[i]! - origRaw[i]!;
    const dg = candRaw[i + 1]! - origRaw[i + 1]!;
    const db = candRaw[i + 2]! - origRaw[i + 2]!;
    rShift += dr;
    gShift += dg;
    bShift += db;
    absDiffSum += Math.abs(dr) + Math.abs(dg) + Math.abs(db);
    sqDiffSum += dr * dr + dg * dg + db * db;
  }

  const meanAbsError = absDiffSum / (pixels * channels);
  const mse = sqDiffSum / (pixels * channels);
  const psnr = mse === 0 ? 60 : Math.min(60, 10 * Math.log10((255 * 255) / mse));
  const fidelityScore = Number(Math.max(0, Math.min(100, (1 - meanAbsError / 255) * 100)).toFixed(2));
  const colorShift = Number(
    ((Math.abs(rShift) + Math.abs(gShift) + Math.abs(bShift)) / (pixels * channels)).toFixed(2),
  );
  const passed = fidelityScore >= 94.0 && colorShift <= 10.0;

  return {
    passed,
    fidelityScore,
    meanAbsError: Number(meanAbsError.toFixed(2)),
    psnr: Number(psnr.toFixed(1)),
    colorShift,
    dimensions: `${rw}×${rh}`,
    summary: passed
      ? `画芯保真 ${fidelityScore}% · 尺寸 ${rw}×${rh} · 色偏 ${colorShift}`
      : `画芯差异偏大 (${fidelityScore}%) · 请复核裁切或锐化参数`,
  };
}

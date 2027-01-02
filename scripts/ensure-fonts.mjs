import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FONT_URL =
  'https://github.com/lxgw/LxgwWenKai-Lite/releases/download/v1.530/LXGWWenKaiLite-Regular.ttf';
const fontPath = path.join(ROOT, 'assets', 'fonts', 'LXGWWenKaiLite-Regular.ttf');

try {
  const info = await stat(fontPath);
  if (info.size > 1_000_000) {
    console.log(`[ensure-fonts] CJK font ready (${(info.size / 1e6).toFixed(1)} MB)`);
    process.exit(0);
  }
} catch {
  // download below
}

await mkdir(path.dirname(fontPath), { recursive: true });
console.log('[ensure-fonts] Downloading LXGWWenKaiLite-Regular.ttf...');
const res = await fetch(FONT_URL, { redirect: 'follow' });
if (!res.ok) throw new Error(`Failed to download CJK font: HTTP ${res.status}`);
const buf = Buffer.from(await res.arrayBuffer());
await writeFile(fontPath, buf);
console.log(`[ensure-fonts] Downloaded CJK font (${(buf.length / 1e6).toFixed(1)} MB)`);

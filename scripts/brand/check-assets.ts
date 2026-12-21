import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import sharp from 'sharp';

import { BRAND_CONFIG, validateBrandConfig } from '../../src/brand/config.js';

const root = resolve(import.meta.dirname, '../..');

type GeneratedAsset = {
  path: string;
  width: number;
  height: number;
};

async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(resolve(root, path), 'utf8')) as T;
}

const errors = validateBrandConfig();
if (errors.length) throw new Error(errors.join('\n'));

const sourceBytes = await readFile(resolve(root, BRAND_CONFIG.assets.sourceLogo));
const source = await sharp(sourceBytes).metadata();
if (source.width !== 208 || source.height !== 208 || !source.hasAlpha) {
  throw new Error('Brand source logo must remain a 208x208 transparent PNG');
}

const manifest = await readJson<{
  brandBuild: string;
  upstreamVersion: string;
  source: { path: string; width: number; height: number; sha256: string };
  generated: GeneratedAsset[];
}>('src/brand/generated-assets.json');

if (manifest.brandBuild !== BRAND_CONFIG.version.brandBuild) throw new Error('Brand build manifest is stale');
if (manifest.upstreamVersion !== BRAND_CONFIG.version.upstream) throw new Error('Upstream version manifest is stale');
if (manifest.source.path !== BRAND_CONFIG.assets.sourceLogo) throw new Error('Source logo path manifest is stale');
if (manifest.source.sha256 !== createHash('sha256').update(sourceBytes).digest('hex')) {
  throw new Error('Source logo hash changed; run npm run brand:assets');
}

const expectedDimensions = new Map<string, [number, number]>([
  ['src/web/public/logo.png', [208, 208]],
  ['src/web/public/logo-transparent.png', [208, 208]],
  ['src/web/public/favicon.png', [32, 32]],
  ['src/web/public/favicon-64.png', [64, 64]],
  ['src/web/public/og-image.png', [1200, 630]],
  ['docs/public/favicon.png', [32, 32]],
  ['docs/public/favicon-64.png', [64, 64]],
]);

for (const asset of manifest.generated) {
  if (!asset.path.endsWith('.png')) continue;
  const metadata = await sharp(resolve(root, asset.path)).metadata();
  if (metadata.width !== asset.width || metadata.height !== asset.height) {
    throw new Error(`Manifest dimensions are stale for ${asset.path}`);
  }
  const expected = expectedDimensions.get(asset.path);
  if (expected && (metadata.width !== expected[0] || metadata.height !== expected[1])) {
    throw new Error(`Unexpected dimensions for ${asset.path}: ${metadata.width}x${metadata.height}`);
  }
}

for (const [path, expected] of expectedDimensions) {
  const metadata = await sharp(resolve(root, path)).metadata();
  if (metadata.width !== expected[0] || metadata.height !== expected[1]) {
    throw new Error(`${path} must be ${expected[0]}x${expected[1]} (found ${metadata.width}x${metadata.height})`);
  }
}

const favicon = await readFile(resolve(root, 'src/web/public/favicon.ico'));
if (favicon.readUInt16LE(0) !== 0 || favicon.readUInt16LE(2) !== 1 || favicon.readUInt16LE(4) !== 1) {
  throw new Error('favicon.ico must contain one PNG image');
}
if (favicon[6] !== 32 || favicon[7] !== 32) throw new Error('favicon.ico must describe a 32x32 image');

const requiredFiles = [
  'src/web/public/logo.svg',
  'src/web/public/desktop-icon.png',
  'src/web/public/desktop-tray-template.png',
  'docs/public/favicon.ico',
  'docs/logos/logo-full.png',
  'docs/public/logos/logo-full.png',
];
for (const path of requiredFiles) await readFile(resolve(root, path));

const indexHtml = await readFile(resolve(root, 'src/web/index.html'), 'utf8');
for (const expected of [
  '<title>Lemonfate（柠缘）中转站</title>',
  'content="一个入口，连接所有 AI 能力"',
  'href="/favicon.png"',
  'href="/favicon-64.png"',
  'href="/favicon.ico"',
  'content="/og-image.png"',
]) {
  if (!indexHtml.includes(expected)) throw new Error(`Brand HTML metadata is missing: ${expected}`);
}

console.log(`Brand assets verified (${manifest.generated.length} generated PNG files, source ${basename(manifest.source.path)}).`);

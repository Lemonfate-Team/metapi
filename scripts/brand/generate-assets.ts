import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import sharp from 'sharp';

import { BRAND_CONFIG, validateBrandConfig, type BrandLocale } from '../../src/brand/config.js';
import { generateDesktopIconAssets } from '../desktop/generate-icons.mjs';

const root = resolve(import.meta.dirname, '../..');

type PngAsset = {
  path: string;
  width: number;
  height: number;
};

const generatedPngAssets: PngAsset[] = [];

async function write(path: string, data: string | Buffer) {
  const target = resolve(root, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, data);
}

async function writePng(path: string, buffer: Buffer) {
  const metadata = await sharp(buffer).metadata();
  generatedPngAssets.push({
    path,
    width: metadata.width || 0,
    height: metadata.height || 0,
  });
  await write(path, buffer);
}

function renderOgImage(locale: BrandLocale) {
  const copy = locale === 'zh'
    ? {
      name: BRAND_CONFIG.names.full.zh,
      tagline: BRAND_CONFIG.taglines.functional.zh,
      motto: BRAND_CONFIG.taglines.organization.zh,
      font: 'Microsoft YaHei, PingFang SC, Noto Sans SC, sans-serif',
    }
    : {
      name: BRAND_CONFIG.names.full.en,
      tagline: BRAND_CONFIG.taglines.functional.en,
      motto: BRAND_CONFIG.taglines.organization.en,
      font: 'Inter, Segoe UI, sans-serif',
    };
  const escape = (value: string) => value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FFF9E6"/>
      <stop offset="0.58" stop-color="#FFF1B8"/>
      <stop offset="1" stop-color="#F9C628"/>
    </linearGradient>
    <radialGradient id="glow" cx="0" cy="0" r="1" gradientTransform="translate(215 315) rotate(90) scale(270)">
      <stop stop-color="#FFFFFF" stop-opacity="0.9"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <circle cx="215" cy="315" r="270" fill="url(#glow)"/>
  <text x="455" y="244" fill="${BRAND_CONFIG.colors.primaryText}" font-family="${copy.font}" font-size="58" font-weight="800">${escape(copy.name)}</text>
  <text x="455" y="322" fill="#4B3512" font-family="${copy.font}" font-size="32" font-weight="500">${escape(copy.tagline)}</text>
  <line x1="455" y1="373" x2="1080" y2="373" stroke="${BRAND_CONFIG.colors.primaryText}" stroke-opacity="0.2" stroke-width="2"/>
  <text x="455" y="433" fill="#6A4A0A" font-family="${copy.font}" font-size="24" font-weight="600">${escape(copy.motto)}</text>
  <text x="455" y="520" fill="#6A4A0A" font-family="Inter, Segoe UI, sans-serif" font-size="18" font-weight="600" letter-spacing="3">${BRAND_CONFIG.version.brandBuild.toUpperCase()}</text>
</svg>`);
}

const errors = validateBrandConfig();
if (errors.length) throw new Error(`Invalid brand configuration:\n${errors.join('\n')}`);

const source = resolve(root, BRAND_CONFIG.assets.sourceLogo);
const sourceBuffer = await readFile(source);
const sourceMetadata = await sharp(sourceBuffer).metadata();
if (sourceMetadata.width !== 208 || sourceMetadata.height !== 208 || !sourceMetadata.hasAlpha) {
  throw new Error('Lemonfate source logo must be a 208x208 transparent PNG');
}

const publicRoot = 'src/web/public';
await writePng(`${publicRoot}/logo.png`, sourceBuffer);
await writePng(`${publicRoot}/logo-transparent.png`, sourceBuffer);
await writePng('build/icon.png', sourceBuffer);

const favicon32 = await sharp(sourceBuffer).resize(32, 32, { fit: 'contain' }).png().toBuffer();
const favicon64 = await sharp(sourceBuffer).resize(64, 64, { fit: 'contain' }).png().toBuffer();
await writePng(`${publicRoot}/favicon.png`, favicon32);
await writePng(`${publicRoot}/favicon-64.png`, favicon64);

const icoHeader = Buffer.alloc(22);
icoHeader.writeUInt16LE(0, 0);
icoHeader.writeUInt16LE(1, 2);
icoHeader.writeUInt16LE(1, 4);
icoHeader[6] = 32;
icoHeader[7] = 32;
icoHeader[8] = 0;
icoHeader[9] = 0;
icoHeader.writeUInt16LE(1, 10);
icoHeader.writeUInt16LE(32, 12);
icoHeader.writeUInt32LE(favicon32.length, 14);
icoHeader.writeUInt32LE(22, 18);
await write(`${publicRoot}/favicon.ico`, Buffer.concat([icoHeader, favicon32]));

const ogLogo = await sharp(sourceBuffer).resize(250, 250, { fit: 'contain' }).png().toBuffer();
await writePng(`${publicRoot}/og-image.png`, await sharp(renderOgImage('zh'))
  .composite([{ input: ogLogo, left: 105, top: 190 }])
  .png()
  .toBuffer());

const logoSvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="208" height="208" viewBox="0 0 208 208">
  <image href="data:image/png;base64,${sourceBuffer.toString('base64')}" width="208" height="208"/>
</svg>`);
await write(`${publicRoot}/logo.svg`, logoSvg);

for (const base of ['docs/logos', 'docs/public/logos']) {
  await writePng(`${base}/logo.png`, await sharp(sourceBuffer).resize(96, 96, { fit: 'contain' }).png().toBuffer());
  for (const size of [32, 64, 128, 512]) {
    await writePng(`${base}/logo-icon-${size}.png`, await sharp(sourceBuffer).resize(size, size, { fit: 'contain' }).png().toBuffer());
  }
  await write(`${base}/logo.svg`, logoSvg);

  for (const [name, width, height, imageX, imageSize, nameX, nameY, nameFontSize] of [
    ['logo-full', 600, 272, 25, 178, 245, 164, 72],
    ['logo-full-sm', 300, 136, 12.5, 89, 122.5, 82, 36],
    ['logo-banner', 600, 163, 18, 120, 162, 92, 56],
    ['logo-banner-sm', 300, 82, 9, 60, 81, 47, 28],
  ] as const) {
    const sourceImage = await sharp(sourceBuffer).resize(imageSize, imageSize, { fit: 'contain' }).png().toBuffer();
    await writePng(`${base}/${name}.png`, await sharp({
      create: {
        width,
        height,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite([
        { input: sourceImage, left: Math.round(imageX), top: Math.round((height - imageSize) / 2) },
        {
          input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><text x="${nameX}" y="${nameY}" font-family="Segoe UI, PingFang SC, Microsoft YaHei, sans-serif" font-size="${nameFontSize}" font-weight="800" fill="${BRAND_CONFIG.colors.primaryText}">Lemonfate</text></svg>`),
          left: 0,
          top: 0,
        },
      ])
      .png()
      .toBuffer());
  }
}

for (const base of ['docs/public']) {
  await writePng(`${base}/favicon.png`, favicon32);
  await writePng(`${base}/favicon-64.png`, favicon64);
  await write(`${base}/favicon.ico`, Buffer.concat([icoHeader, favicon32]));
}

await generateDesktopIconAssets({
  sourcePath: resolve(root, `${publicRoot}/logo.png`),
  buildOutputPath: resolve(root, 'build/desktop-icon.png'),
  webOutputPath: resolve(root, `${publicRoot}/desktop-icon.png`),
  trayTemplateOutputPath: resolve(root, `${publicRoot}/desktop-tray-template.png`),
});

const manifest = {
  brandBuild: BRAND_CONFIG.version.brandBuild,
  upstreamVersion: BRAND_CONFIG.version.upstream,
  source: {
    path: BRAND_CONFIG.assets.sourceLogo,
    width: sourceMetadata.width,
    height: sourceMetadata.height,
    sha256: createHash('sha256').update(sourceBuffer).digest('hex'),
  },
  generated: generatedPngAssets,
};
await write('src/brand/generated-assets.json', `${JSON.stringify(manifest, null, 2)}\n`);

console.log(`Generated ${generatedPngAssets.length} Lemonfate PNG assets from ${BRAND_CONFIG.assets.sourceLogo}.`);

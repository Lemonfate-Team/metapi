import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const root = resolve(process.cwd());
const outputDir = resolve(root, '..', '..', 'outputs', 'brand-validation');
const baseUrl = process.env.BRAND_PREVIEW_URL || 'http://127.0.0.1:4180';
const edgePath = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const authTokenStorageKey = 'auth_token';
const authExpiryStorageKey = 'auth_token_expires_at';

await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ executablePath: edgePath, headless: true });

async function pageFor({ locale = 'zh', theme = 'light', authenticated = false, viewport }) {
  const context = await browser.newContext({
    viewport,
    colorScheme: theme,
    locale: locale === 'zh' ? 'zh-CN' : 'en-US',
  });
  await context.addInitScript(({ locale, theme, authenticated, authTokenStorageKey, authExpiryStorageKey }) => {
    localStorage.setItem('app_language', locale);
    localStorage.setItem('metapi.theme.mode', theme);
    localStorage.setItem('metapi.firstUseDocReminder', '1');
    if (authenticated) {
      localStorage.setItem(authTokenStorageKey, 'ui-validation-only');
      localStorage.setItem(authExpiryStorageKey, String(Date.now() + 24 * 60 * 60 * 1000));
    }
  }, { locale, theme, authenticated, authTokenStorageKey, authExpiryStorageKey });
  const page = await context.newPage();
  await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  return { context, page };
}

const results = [];
async function capture(name, options, action) {
  const { context, page } = await pageFor(options);
  try {
    if (action) await action(page);
    const path = resolve(outputDir, name);
    await page.screenshot({ path, fullPage: true });
    const metrics = await page.evaluate(() => ({
      title: document.title,
      lang: document.documentElement.lang,
      width: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      height: document.documentElement.scrollHeight,
    }));
    results.push({ name, path, metrics });
  } finally {
    await context.close();
  }
}

await capture('01-login-desktop-light-zh.png', {
  locale: 'zh',
  theme: 'light',
  viewport: { width: 1440, height: 1000 },
});
await capture('02-login-desktop-dark-en.png', {
  locale: 'en',
  theme: 'dark',
  viewport: { width: 1440, height: 1000 },
});
await capture('03-login-mobile-light-zh.png', {
  locale: 'zh',
  theme: 'light',
  viewport: { width: 375, height: 812 },
});
await capture('04-login-mobile-dark-en.png', {
  locale: 'en',
  theme: 'dark',
  viewport: { width: 375, height: 812 },
});
await capture('05-topbar-about-desktop.png', {
  locale: 'zh',
  theme: 'light',
  authenticated: true,
  viewport: { width: 1440, height: 1000 },
}, async (page) => {
  await page.goto(`${baseUrl}/about`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.brand-build-card');
});
await capture('06-topbar-mobile.png', {
  locale: 'zh',
  theme: 'light',
  authenticated: true,
  viewport: { width: 375, height: 812 },
}, async (page) => {
  await page.getByRole('button', { name: '打开导航' }).click();
  await page.waitForSelector('.mobile-drawer-header');
  await page.waitForTimeout(500);
});

const report = {
  generatedAt: new Date().toISOString(),
  baseUrl,
  sourceLogoSha256: await (async () => {
    const { createHash } = await import('node:crypto');
    return createHash('sha256').update(await readFile(resolve(root, 'src/brand/assets/lemonfate-logo.png'))).digest('hex');
  })(),
  results,
};
await writeFile(resolve(outputDir, 'visual-report.json'), `${JSON.stringify(report, null, 2)}\n`);
await browser.close();
console.log(JSON.stringify(report, null, 2));

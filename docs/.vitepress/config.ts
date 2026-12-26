import { existsSync, globSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitepress';
import { withMermaid } from 'vitepress-plugin-mermaid';
import { sourceDocuments, englishDocuments, localizedDocument } from './docsCatalog';
import { localeTheme, chineseSearch } from './locales';
import english from './theme/locales/en.json';
import chinese from './theme/locales/zh-CN.json';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const alertLabels: Record<string, string> = {
  info: '说明', note: '说明', tip: '提示', warning: '注意',
  danger: '危险', caution: '小心', important: '重要',
};

function resolveDependencyEntry(hoistedRelativePath: string, pnpmPattern: string) {
  let currentRoot = repoRoot;

  while (true) {
    const hoistedEntry = resolve(currentRoot, hoistedRelativePath);
    if (existsSync(hoistedEntry)) return hoistedEntry;

    const [pnpmEntry] = globSync(resolve(currentRoot, pnpmPattern));
    if (pnpmEntry) return pnpmEntry;

    const parentRoot = dirname(currentRoot);
    if (parentRoot === currentRoot) break;
    currentRoot = parentRoot;
  }

  return undefined;
}

const dayjsEsmEntry = resolveDependencyEntry(
  'node_modules/dayjs/esm/index.js',
  'node_modules/.pnpm/dayjs@*/node_modules/dayjs/esm/index.js',
);
const sanitizeUrlSourceEntry = resolveDependencyEntry(
  'node_modules/@braintree/sanitize-url/src/index.ts',
  'node_modules/.pnpm/@braintree+sanitize-url@*/node_modules/@braintree/sanitize-url/src/index.ts',
);

if (!dayjsEsmEntry) {
  throw new Error('Unable to resolve the dayjs ESM entry required by vitepress-plugin-mermaid.');
}

if (!sanitizeUrlSourceEntry) {
  throw new Error('Unable to resolve the sanitize-url source entry required by vitepress-plugin-mermaid.');
}

export default withMermaid(
  defineConfig({
    lang: 'zh-CN',
    title: 'Lemonfate 中转站文档',
    description: 'Lemonfate 中转站使用文档、FAQ 与维护协作指南',
    head: [
      ['link', { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon.png' }],
      ['link', { rel: 'icon', type: 'image/png', sizes: '64x64', href: '/favicon-64.png' }],
      ['link', { rel: 'shortcut icon', href: '/favicon.ico' }],
    ],
    cleanUrls: true,
    lastUpdated: true,
    ignoreDeadLinks: true,
    markdown: {
      codeCopyButtonTitle: 'Copy code',
      config(md) {
        // Resolve English links against the finished batch, not translation order.
        md.core.ruler.before('block', 'metapi-english-links', (state) => {
          const source = typeof state.env.realPath === 'string'
            ? relative(resolve(repoRoot, 'docs'), state.env.realPath).replaceAll('\\', '/')
            : state.env.relativePath;
          if (typeof source === 'string' && source.startsWith('en/')) {
            state.src = localizedDocument(state.src, source.slice(3), 'en');
          }
        });
        // VitePress 1.6 uses one renderer; resolve page language from its render context.
        const fence = md.renderer.rules.fence!;
        md.renderer.rules.fence = (...args) => {
          const html = fence(...args);
          return args[3]?.relativePath?.startsWith('zh/') ? html.replaceAll('title="Copy code"', 'title="复制代码"') : html;
        };
        md.core.ruler.after('github-alerts', 'metapi-alert-labels', (state) => {
          if (!state.env.relativePath?.startsWith('zh/')) return;
          for (const token of state.tokens) {
            if (token.type.startsWith('container_') && token.type.endsWith('_open')) {
              const type = token.info.trim();
              const label = type === 'details' ? '详细说明' : alertLabels[type];
              if (label) token.info += ' ' + label;
            }
            if (token.type !== 'github_alert_open') continue;
            const type = String(token.meta?.type || '');
            if (token.meta?.title === type.toUpperCase() && alertLabels[type]) {
              token.meta.title = alertLabels[type];
            }
          }
        });
      },
    },
    vite: {
      resolve: {
        alias: [
          { find: /^dayjs$/, replacement: dayjsEsmEntry },
          { find: /^@braintree\/sanitize-url$/, replacement: sanitizeUrlSourceEntry },
        ],
      },
    },
    themeConfig: {
      siteTitle: 'Lemonfate Docs',
      logo: '/logos/logo-icon-512.png',
      nav: [
        { text: '首页', link: '/' },
        { text: '快速上手', link: '/getting-started' },
        { text: '上游接入', link: '/upstream-integration' },
        { text: 'OAuth 管理', link: '/oauth' },
        { text: 'FAQ', link: '/faq' },
        { text: '文档维护', link: '/README' },
        { text: 'Lemonfate 仓库', link: 'https://github.com/Lemonfate-Team/metapi' },
      ],
      sidebar: [
        {
          text: '开始',
          items: [
            { text: '文档首页', link: '/' },
            { text: '快速上手', link: '/getting-started' },
            { text: '部署指南', link: '/deployment' },
          ],
        },
        {
          text: '使用与运维',
          items: [
            { text: '上游接入', link: '/upstream-integration' },
            { text: 'OAuth 管理', link: '/oauth' },
            { text: '配置说明', link: '/configuration' },
            { text: '更新中心', link: '/deployment#应用内一键升级' },
            { text: '客户端接入', link: '/client-integration' },
            { text: '管理 API', link: '/management-api' },
            { text: '运维手册', link: '/operations' },
            { text: '常见问题 FAQ', link: '/faq' },
          ],
        },
        {
          text: '文档维护',
          items: [
            { text: '文档维护与贡献', link: '/README' },
            { text: '目录规范', link: '/project-structure' },
            { text: 'FAQ/教程贡献规范', link: '/community/faq-tutorial-guidelines' },
          ],
        },
      ],
      socialLinks: [
        { icon: 'github', link: 'https://github.com/Lemonfate-Team/metapi' },
      ],
      outline: {
        level: [2, 3],
      },
      footer: {
        message: 'Metapi code MIT Licensed · Lemonfate brand marks reserved',
        copyright: 'Copyright (c) 2026 Metapi Contributors · Lemonfate（柠缘）',
      },
      search: {
        provider: 'local',
      },
    },
  }),
);

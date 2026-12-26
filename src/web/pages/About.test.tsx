// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

import { BRAND_CONFIG } from '../../brand/config.js';
import About from './About.js';

let language: 'zh' | 'en' = 'zh';

vi.mock('../i18n.js', () => ({
  useI18n: () => ({ language }),
}));

describe('Lemonfate About page', () => {
  beforeEach(() => { language = 'zh'; });
  afterEach(() => { cleanup(); });

  it('renders the read-only brand build card without update-center actions', () => {
    const { container } = render(<About />);
    const text = container.textContent ?? '';
    expect(text).toContain('Lemonfate（柠缘）中转站');
    expect(text).toContain('brand-v1.4.1-r1');
    expect(text).toContain('v1.4.1');
    expect(text).toContain('查看 GitHub Release');
    expect(text).toContain('应用内在线更新已锁定');
    expect(text).not.toContain('一键升级');
    expect(text).not.toContain('前往更新中心');
  });

  it('renders English brand copy and ownership links', () => {
    language = 'en';
    const { container } = render(<About />);
    const text = container.textContent ?? '';
    expect(text).toContain('Lemonfate (Ningyuan) API');
    expect(text).toContain('One gateway for all your AI capabilities');
    expect(text).toContain('Gather passion, dream the future');
    expect(text).toContain('Metapi code is licensed under MIT');
    const links = Array.from(container.querySelectorAll('a')).map((node) => node.getAttribute('href'));
    expect(links).toEqual(expect.arrayContaining([
      BRAND_CONFIG.links.release,
      BRAND_CONFIG.links.repository,
      BRAND_CONFIG.links.organization,
      BRAND_CONFIG.links.upstream,
      BRAND_CONFIG.links.documentation,
    ]));
  });
});

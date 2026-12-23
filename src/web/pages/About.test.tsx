import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import { BRAND_CONFIG } from '../../brand/config.js';
import About from './About.js';

let language: 'zh' | 'en' = 'zh';

vi.mock('../i18n.js', () => ({
  useI18n: () => ({ language }),
}));

function collectText(node: ReactTestInstance): string {
  return (node.children || []).map((child) => typeof child === 'string' ? child : collectText(child)).join('');
}

describe('Lemonfate About page', () => {
  let root: ReactTestRenderer | undefined;
  beforeEach(() => { language = 'zh'; });
  afterEach(() => { root?.unmount(); root = undefined; });

  it('renders the read-only brand build card without update-center actions', () => {
    root = create(<About />);
    const text = collectText(root.root);
    expect(text).toContain('Lemonfate（柠缘）中转站');
    expect(text).toContain('brand-v1.4.0-r2');
    expect(text).toContain('v1.4.0');
    expect(text).toContain('查看 GitHub Release');
    expect(text).toContain('应用内在线更新已锁定');
    expect(text).not.toContain('一键升级');
    expect(text).not.toContain('前往更新中心');
  });

  it('renders English brand copy and ownership links', () => {
    language = 'en';
    root = create(<About />);
    const text = collectText(root.root);
    expect(text).toContain('Lemonfate (Ningyuan) API');
    expect(text).toContain('One gateway for all your AI capabilities');
    expect(text).toContain('Gather passion, dream the future');
    expect(text).toContain('Metapi code is licensed under MIT');
    const links = root.root.findAllByType('a').map((node) => node.props.href);
    expect(links).toEqual(expect.arrayContaining([
      BRAND_CONFIG.links.release,
      BRAND_CONFIG.links.repository,
      BRAND_CONFIG.links.organization,
      BRAND_CONFIG.links.upstream,
      BRAND_CONFIG.links.documentation,
    ]));
  });
});

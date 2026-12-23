import { describe, expect, it } from 'vitest';

import { BRAND_CONFIG, brandText, validateBrandConfig } from './config.js';

describe('brand configuration', () => {
  it('is complete and uses the fixed v1.4.0 baseline', () => {
    expect(validateBrandConfig()).toEqual([]);
    expect(BRAND_CONFIG.version.upstream).toBe('1.4.0');
    expect(BRAND_CONFIG.version.baselineCommit).toBe('6714f862cedadd150289fb9fc0bd501caa6ceaed');
    expect(BRAND_CONFIG.version.brandBuild).toBe('brand-v1.4.0-r5');
  });

  it('resolves the approved Chinese and English copy', () => {
    expect(brandText('zh')).toEqual({
      shortName: 'Lemonfate 中转站',
      fullName: 'Lemonfate（柠缘）中转站',
      functionalTagline: '一个入口，连接所有 AI 能力',
      organizationTagline: '柠聚热爱，缘梦未来',
    });
    expect(brandText('en')).toEqual({
      shortName: 'Lemonfate API',
      fullName: 'Lemonfate (Ningyuan) API',
      functionalTagline: 'One gateway for all your AI capabilities',
      organizationTagline: 'Gather passion, dream the future',
    });
  });

  it('reports invalid colors, links, and versions', () => {
    const errors = validateBrandConfig({
      ...BRAND_CONFIG,
      colors: { ...BRAND_CONFIG.colors, primary: 'gold' },
      links: { ...BRAND_CONFIG.links, repository: 'http://example.invalid' },
      version: { ...BRAND_CONFIG.version, upstream: 'latest' },
    } as unknown as typeof BRAND_CONFIG);
    expect(errors).toEqual(expect.arrayContaining([
      'colors.primary must be a six-digit hex color',
      'links.repository must use HTTPS',
      'version.upstream must be semver',
    ]));
  });
});

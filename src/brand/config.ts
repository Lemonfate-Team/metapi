export type BrandLocale = 'zh' | 'en';

export type BrandConfig = {
  names: {
    short: Record<BrandLocale, string>;
    full: Record<BrandLocale, string>;
  };
  taglines: {
    functional: Record<BrandLocale, string>;
    organization: Record<BrandLocale, string>;
  };
  colors: {
    primary: string;
    primaryHover: string;
    primaryHoverDark: string;
    primaryLight: string;
    primaryLightDark: string;
    primaryText: string;
  };
  assets: {
    sourceLogo: string;
    logo: string;
    logoSvg: string;
    logoTransparent: string;
    favicon: string;
    favicon64: string;
    faviconIco: string;
    ogImage: string;
  };
  links: {
    repository: string;
    organization: string;
    upstream: string;
    documentation: string;
    release: string;
  };
  version: {
    upstream: string;
    baselineCommit: string;
    brandBuild: string;
  };
};

export const BRAND_CONFIG = {
  names: {
    short: {
      zh: 'Lemonfate 中转站',
      en: 'Lemonfate API',
    },
    full: {
      zh: 'Lemonfate（柠缘）中转站',
      en: 'Lemonfate (Ningyuan) API',
    },
  },
  taglines: {
    functional: {
      zh: '一个入口，连接所有 AI 能力',
      en: 'One gateway for all your AI capabilities',
    },
    organization: {
      zh: '柠聚热爱，缘梦未来',
      en: 'Gather passion, dream the future',
    },
  },
  colors: {
    primary: '#F9C628',
    primaryHover: '#D99A0E',
    primaryHoverDark: '#FFD65A',
    primaryLight: '#FFF6D8',
    primaryLightDark: '#3D2E00',
    primaryText: '#2B1B00',
  },
  assets: {
    sourceLogo: 'src/brand/assets/lemonfate-logo.png',
    logo: '/logo.png',
    logoSvg: '/logo.svg',
    logoTransparent: '/logo-transparent.png',
    favicon: '/favicon.png',
    favicon64: '/favicon-64.png',
    faviconIco: '/favicon.ico',
    ogImage: '/og-image.png',
  },
  links: {
    repository: 'https://github.com/Lemonfate-Team/metapi',
    organization: 'https://github.com/Lemonfate-Team',
    upstream: 'https://github.com/cita-777/metapi',
    documentation: 'https://metapi.cita777.me',
    release: 'https://github.com/Lemonfate-Team/metapi/releases/tag/brand-v1.4.1-r1',
  },
  version: {
    upstream: '1.4.1',
    baselineCommit: '61fb5ab9a9083d1b7d07f5dc68f0103416dda1a4',
    brandBuild: 'brand-v1.4.1-r1',
  },
} as const satisfies BrandConfig;

export function brandText(locale: BrandLocale) {
  return {
    shortName: BRAND_CONFIG.names.short[locale],
    fullName: BRAND_CONFIG.names.full[locale],
    functionalTagline: BRAND_CONFIG.taglines.functional[locale],
    organizationTagline: BRAND_CONFIG.taglines.organization[locale],
  };
}

export function validateBrandConfig(config: BrandConfig = BRAND_CONFIG): string[] {
  const errors: string[] = [];
  for (const locale of ['zh', 'en'] as const) {
    if (!config.names.short[locale]?.trim()) errors.push(`names.short.${locale} is required`);
    if (!config.names.full[locale]?.trim()) errors.push(`names.full.${locale} is required`);
    if (!config.taglines.functional[locale]?.trim()) errors.push(`taglines.functional.${locale} is required`);
    if (!config.taglines.organization[locale]?.trim()) errors.push(`taglines.organization.${locale} is required`);
  }
  for (const [key, value] of Object.entries(config.colors)) {
    if (!/^#[0-9A-F]{6}$/i.test(value)) errors.push(`colors.${key} must be a six-digit hex color`);
  }
  for (const [key, value] of Object.entries(config.assets)) {
    if (!value.trim()) errors.push(`assets.${key} is required`);
  }
  for (const [key, value] of Object.entries(config.links)) {
    if (!/^https:\/\//.test(value)) errors.push(`links.${key} must use HTTPS`);
  }
  if (!/^\d+\.\d+\.\d+$/.test(config.version.upstream)) errors.push('version.upstream must be semver');
  if (!/^[a-f0-9]{40}$/.test(config.version.baselineCommit)) errors.push('version.baselineCommit must be a full SHA-1');
  if (!config.version.brandBuild.startsWith('brand-v')) errors.push('version.brandBuild must start with brand-v');
  return errors;
}

import { useI18n } from '../i18n.js';

import { BRAND_CONFIG, brandText } from '../../brand/config.js';

const FEATURES = [
  { icon: '🌐', title: '统一代理网关', en: 'Unified proxy gateway', desc: '一个 Key、一个入口，兼容 OpenAI / Claude 下游格式', enDesc: 'One key and endpoint with OpenAI / Claude compatible surfaces' },
  { icon: '🧠', title: '智能路由引擎', en: 'Smart routing engine', desc: '按成本、延迟、成功率自动选择最优通道，故障自动转移', enDesc: 'Cost, latency, and success-aware routing with automatic failover' },
  { icon: '📡', title: '多站点聚合', en: 'Multi-site aggregation', desc: '集中管理 New API / One API / OneHub / DoneHub / Veloera 等', enDesc: 'Manage New API / One API / OneHub / DoneHub / Veloera sites together' },
  { icon: '🔍', title: '自动模型发现', en: 'Automatic model discovery', desc: '上游新增模型自动出现在模型列表，零配置路由生成', enDesc: 'New upstream models appear automatically with zero-config routes' },
  { icon: '🏪', title: '模型广场', en: 'Model marketplace', desc: '跨站模型覆盖、定价对比、延迟与成功率实测数据', enDesc: 'Cross-site coverage, pricing, latency, and success metrics' },
  { icon: '✅', title: '自动签到', en: 'Automated check-in', desc: '定时签到 + 余额刷新，不再手动操心', enDesc: 'Scheduled check-in and balance refresh' },
  { icon: '🔔', title: '多渠道告警', en: 'Multi-channel alerts', desc: 'Webhook / Bark / Server酱 / 邮件，余额不足及时提醒', enDesc: 'Webhook / Bark / ServerChan / Email notifications' },
  { icon: '📦', title: '轻量部署', en: 'Lightweight deployment', desc: '单 Docker 容器，内置 SQLite，无外部依赖', enDesc: 'One Docker container with built-in SQLite' },
];

const TECH_STACK = [
  { name: 'Fastify', desc: '高性能 Node.js 后端框架', enDesc: 'High-performance Node.js backend' },
  { name: 'React', desc: '用户界面库', enDesc: 'User interface library' },
  { name: 'TypeScript', desc: '端到端类型安全', enDesc: 'End-to-end type safety' },
  { name: 'Tailwind CSS v4', desc: '原子化样式框架', enDesc: 'Utility-first styling' },
  { name: 'Drizzle ORM', desc: '轻量 TypeScript ORM', enDesc: 'Lightweight TypeScript ORM' },
  { name: 'SQLite', desc: '零配置嵌入式数据库', enDesc: 'Zero-config embedded database' },
];

export default function About() {
  const { language } = useI18n();
  const locale = language === 'en' ? 'en' : 'zh';
  const copy = brandText(locale);
  const links = [
    { label: locale === 'zh' ? 'Lemonfate 仓库' : 'Lemonfate repository', href: BRAND_CONFIG.links.repository, icon: '📂' },
    { label: locale === 'zh' ? 'Lemonfate 组织' : 'Lemonfate organization', href: BRAND_CONFIG.links.organization, icon: '🍋' },
    { label: locale === 'zh' ? 'Metapi 技术上游' : 'Metapi upstream', href: BRAND_CONFIG.links.upstream, icon: '⬆️' },
    { label: locale === 'zh' ? '部署文档' : 'Deployment docs', href: BRAND_CONFIG.links.documentation, icon: '📚' },
  ];

  return (
    <div className="animate-fade-in about-page">
      <div className="page-header">
        <h2 className="page-title">{locale === 'zh' ? '关于 Lemonfate 中转站' : 'About Lemonfate API'}</h2>
      </div>

      <div className="card animate-slide-up stagger-1 surface-card brand-about-hero">
        <div className="brand-about-mark">
          <img src={BRAND_CONFIG.assets.logo} alt={copy.fullName} />
        </div>
        <div className="brand-about-copy">
          <div className="brand-about-title">{copy.fullName}</div>
          <div className="brand-about-tagline">{copy.functionalTagline}</div>
          <p>{locale === 'zh'
            ? '由 Lemonfate（柠缘）团队打造的统一 AI API 网关，保留 Metapi v1.4.0 的核心能力与数据兼容性。'
            : 'A unified AI API gateway built by Lemonfate (Ningyuan), preserving Metapi v1.4.0 core capabilities and data compatibility.'}</p>
        </div>
      </div>

      <div className="card animate-slide-up stagger-1 surface-card brand-build-card">
        <h3 className="card-title">{locale === 'zh' ? '品牌构建' : 'Brand build'}</h3>
        <div className="brand-build-grid">
          <div><span>{locale === 'zh' ? '上游版本' : 'Upstream version'}</span><strong>v{BRAND_CONFIG.version.upstream}</strong></div>
          <div><span>{locale === 'zh' ? '品牌构建号' : 'Brand build'}</span><strong>{BRAND_CONFIG.version.brandBuild}</strong></div>
          <div><span>{locale === 'zh' ? '发布方式' : 'Release mode'}</span><strong>GitHub Actions</strong></div>
        </div>
        <p className="brand-build-note">{locale === 'zh'
          ? '品牌版由 Lemonfate 发布流程构建；应用内在线更新已锁定，升级请使用固定版本镜像和人工验收流程。'
          : 'Lemonfate releases this brand build. In-app updates are read-only; upgrade through immutable images and manual validation.'}</p>
        <a className="btn btn-soft-primary" href={BRAND_CONFIG.links.release} target="_blank" rel="noopener noreferrer">
          {locale === 'zh' ? '查看 GitHub Release' : 'View GitHub release'}
        </a>
      </div>

      <div className="card animate-slide-up stagger-2 surface-card">
        <h3 className="card-title">{locale === 'zh' ? '核心特色' : 'Key features'}</h3>
        <div className="brand-feature-grid">
          {FEATURES.map((feature) => (
            <div key={feature.title} className="brand-feature-row">
              <span>{feature.icon}</span>
              <div><strong>{locale === 'zh' ? feature.title : feature.en}</strong><p>{locale === 'zh' ? feature.desc : feature.enDesc}</p></div>
            </div>
          ))}
        </div>
      </div>

      <div className="card animate-slide-up stagger-3 surface-card">
        <h3 className="card-title">{locale === 'zh' ? '技术栈' : 'Tech stack'}</h3>
        <div className="brand-tech-grid">
          {TECH_STACK.map((item) => (
            <div key={item.name}><strong>{item.name}</strong><span>{locale === 'zh' ? item.desc : item.enDesc}</span></div>
          ))}
        </div>
      </div>

      <div className="card animate-slide-up stagger-4 surface-card">
        <h3 className="card-title">{locale === 'zh' ? '项目链接' : 'Project links'}</h3>
        <div className="brand-link-grid">
          {links.map((link) => (
            <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">
              <span>{link.icon}</span>{link.label}
            </a>
          ))}
        </div>
        <p className="brand-ownership-note">{locale === 'zh'
          ? 'Metapi 代码按 MIT License 授权；Lemonfate 名称、柠缘标识及本项目上传 Logo 归 Lemonfate 所有，不随 MIT 自动授权。'
          : 'Metapi code is licensed under MIT. The Lemonfate name, Ningyuan mark, and uploaded logo are owned by Lemonfate and are not automatically licensed under MIT.'}</p>
      </div>

      <div className="card animate-slide-up stagger-5 surface-card brand-motto-card">
        <div>{copy.organizationTagline}</div>
        <span>{copy.fullName}</span>
      </div>
    </div>
  );
}

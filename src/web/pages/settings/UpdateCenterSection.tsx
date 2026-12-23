import { BRAND_CONFIG } from '../../../brand/config.js';

export default function UpdateCenterSection() {
  return (
    <div className="card" data-settings-card="update-center-readonly">
      <div className="card-title">更新中心（只读）</div>
      <div style={{ display: 'grid', gap: 12, fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.75 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="badge badge-info">品牌构建锁定</span>
          <strong style={{ color: 'var(--color-text-primary)' }}>{BRAND_CONFIG.version.brandBuild}</strong>
        </div>
        <div>
          {`当前运行 Metapi v${BRAND_CONFIG.version.upstream} 的 Lemonfate 定制构建。应用内检查、安装、切换和回滚接口均已禁用，避免把品牌版覆盖成官方构建。`}
        </div>
        <div>
          升级由 GitHub Actions 生成不可变镜像，经数据库一致快照、4001 蓝绿验证后再切换生产。
        </div>
        <div>
          更新检测源：
          <a
            href={BRAND_CONFIG.links.repository}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--color-primary)' }}
          >
            {BRAND_CONFIG.links.repository.replace('https://github.com/', '')}
          </a>
          （只读诊断，不会在站内安装）
        </div>
        <a className="btn btn-soft-primary" style={{ justifySelf: 'start' }} href={BRAND_CONFIG.links.release} target="_blank" rel="noopener noreferrer">
          查看品牌发布记录
        </a>
      </div>
    </div>
  );
}

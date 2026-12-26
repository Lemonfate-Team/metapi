import { useDomainResource } from '@/app/domainResources';
import { EnumLabel } from '@/components/shared/EnumLabel';
import { Section } from '@/components/shared/ManagementUi';
import { BRAND_CONFIG } from '../../../../../brand/config.js';
import { ResourceFeedback } from '../management/ResourceFeedback';
import { api } from './useOperations';

export function UpdateCenterPanel() {
  const resource = useDomainResource(['settings', 'tasks'], async (signal) => {
    const [status, health] = await Promise.all([
      api.getUpdateCenterStatus({ signal }),
      api.getRuntimeHealth({ signal }),
    ]);
    return { status, health };
  });
  const status = resource.data?.status;
  const repoSlug = BRAND_CONFIG.links.repository.replace('https://github.com/', '');

  return (
    <Section
      title="更新中心（只读）"
      description={`当前运行 Metapi v${BRAND_CONFIG.version.upstream} 的 Lemonfate 定制构建，应用内配置、检查、安装和回滚已锁定。`}
    >
      <ResourceFeedback loading={resource.loading} error={resource.error} retry={() => void resource.reload()} />
      <div className="cb-well space-y-2 rounded-xl p-3 text-sm">
        <p>品牌构建：{BRAND_CONFIG.version.brandBuild}</p>
        <p>运行版本：{resource.data?.health.version ?? status?.currentVersion ?? BRAND_CONFIG.version.upstream}</p>
        {status && (
          <>
            <p>可用版本：{status.latestRelease?.displayVersion ?? '暂无发布'}</p>
            <p>状态：<EnumLabel kind="updateState" value={status.updateState} /></p>
            {status.lastError && <p role="alert">{status.lastError}</p>}
          </>
        )}
        <p>
          更新检测源：
          <a href={BRAND_CONFIG.links.repository} target="_blank" rel="noopener noreferrer" className="underline">
            {repoSlug}
          </a>
          （只读诊断，不会在站内安装）
        </p>
        <p>
          <a href={BRAND_CONFIG.links.release} target="_blank" rel="noopener noreferrer" className="underline">
            查看品牌发布记录
          </a>
        </p>
      </div>
    </Section>
  );
}

import type {
  FingerprintCatalogueStatus,
  FingerprintGlobalSettings,
  FingerprintRun,
  FingerprintTarget,
} from '../../../shared/fingerprint.js';
import { tr } from '../../i18n.js';
import { scheduleLabel } from './ScheduleEditor.js';

type Props = {
  settings: FingerprintGlobalSettings | undefined;
  timeZone: string;
  catalogue: FingerprintCatalogueStatus | undefined;
  targets: FingerprintTarget[] | undefined;
  runs: FingerprintRun[];
};

const CATALOGUE_STATUS_META: Record<FingerprintCatalogueStatus['status'], [string, string]> = {
  ready: ['已就绪', 'success'],
  refreshing: ['刷新中', 'info'],
  error: ['异常', 'error'],
  unloaded: ['未加载', 'muted'],
};

export function OverviewSection({ settings, timeZone, catalogue, targets, runs }: Props) {
  const totalTargets = targets?.length ?? 0;
  const enabledTargets = targets?.filter(t => t.enabled).length ?? 0;
  const scheduledTargets = targets?.filter(t => t.enabled && t.scheduled).length ?? 0;
  const activeAlerts = runs.filter(r => r.alert === 'suspected' || r.alert === 'suppressed' || r.alert === 'sent').length;
  const failedRuns = runs.filter(r => r.status === 'failed' || r.alert === 'failed').length;
  const catMeta = catalogue ? CATALOGUE_STATUS_META[catalogue.status] : ['加载中', 'muted'];

  return (
    <section className="fp-overview" aria-label={tr('指纹检测总览')}>
      <div className="card fp-stat">
        <div className="fp-stat-label">{tr('全局检测')}</div>
        <div className="fp-stat-value">
          <span className={'badge ' + (settings?.enabled ? 'badge-success' : 'badge-muted')}>
            {settings ? tr(settings.enabled ? '已启用' : '已关闭') : '—'}
          </span>
        </div>
        <div className="fp-note">
          {settings
            ? (settings.enabled
              ? tr('默认策略') + ' · ' + settings.sampleCount + ' ' + tr('样本') + ' / '
                + Math.round(settings.timeoutMs / 1000) + 's'
              : tr('自动巡检已停止，启用目标仍可手动运行'))
            : tr('正在加载全局策略...')}
        </div>
      </div>

      <div className="card fp-stat">
        <div className="fp-stat-label">{tr('定时巡检')}</div>
        <div className="fp-stat-value">
          <span className={'badge ' + (settings?.enabled && settings.scheduleEnabled ? 'badge-success' : 'badge-muted')}>
            {settings ? tr(settings.enabled && settings.scheduleEnabled ? '巡检运行中' : '巡检已关闭') : '—'}
          </span>
        </div>
        <div className="fp-note">
          {settings ? (
            <>
              {scheduleLabel(settings.cron)} · {timeZone || '—'} · {tr('巡检目标')} {scheduledTargets}/{totalTargets}
            </>
          ) : '—'}
        </div>
      </div>

      <div className="card fp-stat">
        <div className="fp-stat-label">{tr('告警与异常（仅站内记录）')}</div>
        <div className="fp-stat-value fp-stat-number">
          {activeAlerts} <span className="fp-stat-sub">/ {failedRuns} {tr('失败')}</span>
        </div>
        <div className="fp-note">
          {tr('启用目标')} {enabledTargets}/{totalTargets} · {tr('不发送邮件或 Webhook')}
        </div>
      </div>

      <div className="card fp-stat">
        <div className="fp-stat-label">{tr('Dubias 参考库')}</div>
        <div className="fp-stat-value">
          <span className={'badge badge-' + catMeta[1]}>{tr(catMeta[0])}</span>
        </div>
        <div className="fp-note">
          {catalogue?.version
            ? catalogue.version.slice(0, 10) + ' · ' + catalogue.modelCount + ' ' + tr('个模型')
            : tr(catalogue?.cached ? '本地缓存可用' : '尚无版本信息')}
        </div>
      </div>
    </section>
  );
}

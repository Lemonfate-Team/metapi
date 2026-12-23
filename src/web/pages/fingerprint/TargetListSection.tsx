import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  matchExpected,
  type FingerprintCatalogue,
  type FingerprintTarget,
} from '../../../shared/fingerprint.js';
import { MobileCard, MobileField } from '../../components/MobileCard.js';
import ModernSelect from '../../components/ModernSelect.js';
import ResponsiveFilterPanel from '../../components/ResponsiveFilterPanel.js';
import { useIsMobile } from '../../components/useIsMobile.js';
import { tr } from '../../i18n.js';
import { AlertBadge, probability, RunBadge } from './RunBadge.js';
import {
  boolStrategyLabel,
  protocolShortLabel,
  reasoningEffortDisplay,
  serviceTierLabel,
} from './strategyLabels.js';
import { bindingLabel } from './TargetEditor.js';

type StatusFilter = 'all' | 'enabled' | 'disabled' | 'scheduled' | 'overridden' | 'alerted';

type Props = {
  targets: FingerprintTarget[] | undefined;
  catalogue: FingerprintCatalogue | undefined;
  availableCount: number;
  running: boolean;
  saving: boolean;
  error: string;
  onRun: (target: FingerprintTarget) => void;
  onToggleScheduled: (target: FingerprintTarget, scheduled: boolean) => void;
  onToggleEnabled: (target: FingerprintTarget, enabled: boolean) => void;
  onHistory: (targetId: number) => void;
  onEdit: (target: FingerprintTarget) => void;
  onDelete: (target: FingerprintTarget) => void;
};

function hasAnyOverride(target: FingerprintTarget) {
  const eff = target.effectiveSettings;
  return eff.sampleCount.source === 'target'
    || eff.timeoutMs.source === 'target'
    || eff.confidenceThreshold.source === 'target'
    || eff.alertStreak.source === 'target'
    || eff.apiProtocol.source === 'target'
    || eff.reasoningEffort.source === 'target'
    || eff.serviceTier.source === 'target'
    || eff.stream.source === 'target'
    || eff.parallel.source === 'target'
    || eff.relaxedMode.source === 'target';
}

function EffectiveSettingPill({
  label,
  display,
  source,
}: {
  label: string;
  display: string;
  source: 'global' | 'target';
}) {
  return (
    <span className={'fp-eff-pill ' + (source === 'target' ? 'is-target' : 'is-global')}>
      <span>{tr(label)}：{display}</span>
      <em>{tr(source === 'target' ? '覆盖' : '全局')}</em>
    </span>
  );
}

export function TargetListSection({
  targets,
  catalogue,
  availableCount,
  running,
  saving,
  error,
  onRun,
  onToggleScheduled,
  onToggleEnabled,
  onHistory,
  onEdit,
  onDelete,
}: Props) {
  const mobile = useIsMobile();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const normalizedQuery = search.trim().toLowerCase();
  const filtered = (targets ?? []).filter(target => {
    if (statusFilter === 'enabled' && !target.enabled) return false;
    if (statusFilter === 'disabled' && target.enabled) return false;
    if (statusFilter === 'scheduled' && !target.scheduled) return false;
    if (statusFilter === 'overridden' && !hasAnyOverride(target)) return false;
    if (statusFilter === 'alerted') {
      const run = target.latestRun;
      if (!run || (!run.alert && run.status !== 'failed' && run.status !== 'suspected')) return false;
    }
    if (!normalizedQuery) return true;
    const haystack = [
      target.requestedModel,
      target.actualModel,
      target.siteName,
      target.note ?? '',
      String(target.channelId),
      String(target.accountId),
    ].join(' ').toLowerCase();
    return haystack.includes(normalizedQuery);
  });

  const filterControls = (
    <div className="fp-filter-controls">
      <input
        className="fp-text fp-search"
        type="search"
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder={tr('搜索站点、模型、备注或通道编号')}
        aria-label={tr('搜索检测目标')}
      />
      <div className="fp-select">
        <ModernSelect
          value={statusFilter}
          onChange={value => setStatusFilter(value as StatusFilter)}
          aria-label={tr('筛选目标状态')}
          options={[
            { value: 'all', label: tr('全部目标') },
            { value: 'enabled', label: tr('已启用') },
            { value: 'disabled', label: tr('已禁用') },
            { value: 'scheduled', label: tr('已纳入巡检') },
            { value: 'overridden', label: tr('含参数覆盖') },
            { value: 'alerted', label: tr('存在告警/失败') },
          ]}
        />
      </div>
    </div>
  );

  function renderEffective(target: FingerprintTarget) {
    const eff = target.effectiveSettings;
    return (
      <div className="fp-eff-grid">
        <EffectiveSettingPill
          label="样本"
          display={String(eff.sampleCount.value)}
          source={eff.sampleCount.source}
        />
        <EffectiveSettingPill
          label="超时"
          display={Math.round(eff.timeoutMs.value / 1000) + 's'}
          source={eff.timeoutMs.source}
        />
        <EffectiveSettingPill
          label="阈值"
          display={(Math.round(eff.confidenceThreshold.value * 1000) / 10) + '%'}
          source={eff.confidenceThreshold.source}
        />
        <EffectiveSettingPill
          label="轮数"
          display={String(eff.alertStreak.value)}
          source={eff.alertStreak.source}
        />
        <EffectiveSettingPill
          label="协议"
          display={tr(protocolShortLabel(eff.apiProtocol.value))}
          source={eff.apiProtocol.source}
        />
        {(eff.reasoningEffort.source === 'target' || eff.reasoningEffort.value) && (
          <EffectiveSettingPill
            label="推理"
            display={tr(reasoningEffortDisplay(eff.reasoningEffort.value))}
            source={eff.reasoningEffort.source}
          />
        )}
        {(eff.serviceTier.source === 'target' || eff.serviceTier.value !== 'default') && (
          <EffectiveSettingPill
            label="等级"
            display={tr(serviceTierLabel(eff.serviceTier.value))}
            source={eff.serviceTier.source}
          />
        )}
        {(eff.stream.source === 'target' || eff.stream.value) && (
          <EffectiveSettingPill
            label="流式"
            display={tr(boolStrategyLabel(eff.stream.value))}
            source={eff.stream.source}
          />
        )}
        {(eff.parallel.source === 'target' || eff.parallel.value) && (
          <EffectiveSettingPill
            label="并行"
            display={tr(boolStrategyLabel(eff.parallel.value))}
            source={eff.parallel.source}
          />
        )}
        {(eff.relaxedMode.source === 'target' || eff.relaxedMode.value) && (
          <EffectiveSettingPill
            label="宽松"
            display={tr(boolStrategyLabel(eff.relaxedMode.value))}
            source={eff.relaxedMode.source}
          />
        )}
      </div>
    );
  }

  function renderTarget(target: FingerprintTarget) {
    const run = target.latestRun;
    const expected = target.expectedOverride || (catalogue && matchExpected(target.requestedModel, catalogue.models));
    const title = (
      <div className="fp-target-title">
        <strong>{target.requestedModel}</strong>
        {!target.enabled && <span className="badge badge-muted">{tr('已禁用')}</span>}
      </div>
    );
    const binding = (
      <>
        {bindingLabel(target)}
        {target.actualModel !== target.requestedModel && (
          <div>{tr('上游模型')}：{target.actualModel}</div>
        )}
        {target.note && <div className="fp-note">{tr('备注')}：{target.note}</div>}
      </>
    );
    const expectedLabel = (
      <>
        {expected || (catalogue ? tr('待确认预期') : '—')}
        <div className="fp-note">{tr(target.expectedOverride ? '手动指定' : '自动匹配')}</div>
      </>
    );
    const verdict = (
      <>
        <div className="fp-status-row">
          <RunBadge run={run} expectedSamples={target.effectiveSettings.sampleCount.value} />
          {run?.alert && <AlertBadge alert={run.alert} />}
        </div>
        {run && <div className="fp-note">{new Date(run.createdAt).toLocaleString()}</div>}
        {run && run.candidates[0] && (
          <div className="fp-note">
            {run.candidates[0].model} · {probability(run.confidence)}
          </div>
        )}
        {run && run.expectedModel !== expected && run.status !== 'running' && expected && (
          <div className="fp-note">{tr('预期已变更，请重新检测')}</div>
        )}
      </>
    );
    const toggles = (
      <div className="fp-toggle-col">
        <label className="fp-check-sm">
          <input
            type="checkbox"
            checked={target.enabled}
            disabled={saving}
            aria-label={tr('启用目标') + ' · ' + target.requestedModel + ' #' + target.channelId}
            onChange={e => onToggleEnabled(target, e.target.checked)}
          />
          <span>{tr('启用')}</span>
        </label>
        <label className="fp-check-sm">
          <input
            type="checkbox"
            checked={target.scheduled}
            disabled={saving}
            aria-label={tr('纳入定时巡检') + ' · ' + target.requestedModel + ' #' + target.channelId}
            onChange={e => onToggleScheduled(target, e.target.checked)}
          />
          <span>{tr('巡检')}</span>
        </label>
      </div>
    );
    const actions = (
      <div className="fp-actions">
        <button
          type="button"
          className="btn btn-soft-primary"
          disabled={saving || running || !catalogue || !target.enabled}
          title={!target.enabled ? tr('目标已禁用，启用后可运行') : undefined}
          onClick={() => onRun(target)}
        >
          {tr('立即检测')}
        </button>
        <button type="button" className="btn btn-link" onClick={() => onHistory(target.id)}>{tr('历史')}</button>
        <button
          type="button"
          className="btn btn-link"
          disabled={saving || run?.status === 'running'}
          onClick={() => onEdit(target)}
        >
          {tr('编辑')}
        </button>
        <button
          type="button"
          className="btn btn-link btn-link-danger"
          disabled={saving || run?.status === 'running'}
          onClick={() => onDelete(target)}
        >
          {tr('移除')}
        </button>
      </div>
    );

    if (mobile) {
      return (
        <MobileCard key={target.id} title={title} subtitle={binding} footerActions={actions}>
          <MobileField label={tr('预期模型')} value={expectedLabel} />
          <MobileField label={tr('有效配置')} value={renderEffective(target)} stacked />
          <MobileField label={tr('最近检测')} value={verdict} stacked />
          <MobileField label={tr('开关状态')} value={toggles} />
        </MobileCard>
      );
    }

    return (
      <tr key={target.id} className={!target.enabled ? 'is-disabled-row' : undefined}>
        <td>{title}<div className="fp-note">{binding}</div></td>
        <td>{expectedLabel}</td>
        <td>{renderEffective(target)}</td>
        <td>{verdict}</td>
        <td>{toggles}</td>
        <td>{actions}</td>
      </tr>
    );
  }

  return (
    <section className="fp-targets-section">
      <div className="fp-line fp-heading">
        <strong>{tr('检测目标')} · {targets ? `${filtered.length}/${targets.length}` : '—'}</strong>
        <ResponsiveFilterPanel
          isMobile={mobile}
          mobileOpen={mobileFilterOpen}
          onMobileOpen={() => setMobileFilterOpen(true)}
          onMobileClose={() => setMobileFilterOpen(false)}
          mobileTitle={tr('筛选检测目标')}
          mobileTriggerLabel={tr('筛选')}
          mobileContent={<div className="fp-form">{filterControls}</div>}
          desktopContent={filterControls}
        />
      </div>

      {!targets ? (
        !error && <div role="status">{tr('加载中...')}</div>
      ) : !targets.length ? (
        <div className="card empty-state">
          <div className="empty-state-title">{tr('还没有检测目标')}</div>
          <p className="empty-state-desc">
            {availableCount
              ? tr('添加通道与模型后，可手动检测或勾选定时巡检。')
              : <Link to="/routes">{tr('暂无可选通道，前往路由检查模型和通道状态')}</Link>}
          </p>
        </div>
      ) : !filtered.length ? (
        <div className="card empty-state">
          <div className="empty-state-title">{tr('没有匹配的检测目标')}</div>
          <p className="empty-state-desc">{tr('请调整搜索词或筛选条件后重试。')}</p>
        </div>
      ) : mobile ? (
        <div className="fp-form">{filtered.map(renderTarget)}</div>
      ) : (
        <div className="card fp-table">
          <table className="data-table">
            <thead>
              <tr>
                {['通道与模型', '预期模型', '有效配置（来源）', '最近检测', '状态', '操作'].map(label => (
                  <th key={label}>{tr(label)}</th>
                ))}
              </tr>
            </thead>
            <tbody>{filtered.map(renderTarget)}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

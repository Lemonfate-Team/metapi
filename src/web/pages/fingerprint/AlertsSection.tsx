import { useState } from 'react';
import type { FingerprintRun } from '../../../shared/fingerprint.js';
import { tr } from '../../i18n.js';
import { AlertBadge, probability, RunBadge } from './RunBadge.js';

type Props = {
  runs: FingerprintRun[];
  onOpenHistory: (targetId?: number) => void;
};

type Filter = 'all' | 'active' | 'recovered' | 'failed' | 'legacy';

const LEGACY_ALERTS = new Set(['sent', 'unconfigured', 'throttled']);

export function AlertsSection({ runs, onOpenHistory }: Props) {
  const [filter, setFilter] = useState<Filter>('all');

  const notable = runs.filter(run => run.alert !== null || run.status === 'failed' || run.status === 'suspected');
  const filtered = notable.filter(run => {
    if (filter === 'active') return run.alert === 'suspected' || run.alert === 'suppressed';
    if (filter === 'recovered') return run.alert === 'recovered';
    if (filter === 'failed') return run.status === 'failed' || run.alert === 'failed';
    if (filter === 'legacy') return Boolean(run.alert && LEGACY_ALERTS.has(run.alert));
    return true;
  });

  const tabs: { key: Filter; label: string }[] = [
    { key: 'all', label: '全部状态' },
    { key: 'active', label: '疑似/抑制' },
    { key: 'recovered', label: '已恢复' },
    { key: 'failed', label: '失败' },
    { key: 'legacy', label: '历史告警' },
  ];

  return (
    <section className="card fp-panel">
      <div className="fp-line">
        <div>
          <h3 className="fp-panel-title">{tr('告警与异常结果')}</h3>
          <p className="fp-note">{tr('告警状态仅持久化并展示在此页面，不调用邮件、Webhook 或其他通知渠道；历史记录保持可读。')}</p>
        </div>
        <div className="fp-tabs" role="tablist" aria-label={tr('告警筛选')}>
          {tabs.map(tab => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={filter === tab.key}
              className={'btn btn-sm ' + (filter === tab.key ? 'btn-soft-primary' : 'btn-ghost')}
              onClick={() => setFilter(tab.key)}
            >
              {tr(tab.label)}
            </button>
          ))}
        </div>
      </div>

      {!filtered.length ? (
        <div className="fp-empty-inline">{tr('当前筛选下没有告警或异常记录')}</div>
      ) : (
        <div className="fp-alert-list">
          {filtered.map(run => (
            <div key={run.id} className="fp-alert-item">
              <div className="fp-line">
                <div className="fp-actions">
                  <RunBadge run={run} />
                  <AlertBadge alert={run.alert} />
                  <strong>{run.actualModel}</strong>
                  <span className="fp-note">{tr('通道')} #{run.channelId} · {tr('站点')} #{run.siteId}</span>
                </div>
                <button type="button" className="btn btn-link" onClick={() => onOpenHistory(run.targetId)}>
                  {tr('查看历史')}
                </button>
              </div>
              <div className="fp-note">
                {new Date(run.createdAt).toLocaleString()} · {tr(run.trigger === 'scheduled' ? '定时巡检' : '手动检测')}
                {run.candidates[0] && <> · {tr('首选候选')}：{run.candidates[0].model} ({probability(run.confidence)})</>}
                {run.streak > 0 && <> · {tr('连续轮次')}：{run.streak}</>}
                {run.reason && <> · {tr(run.reason)}</>}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

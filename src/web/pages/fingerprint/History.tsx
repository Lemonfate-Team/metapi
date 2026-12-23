import { useEffect, useState } from 'react';
import type { FingerprintRun } from '../../../shared/fingerprint.js';
import { api } from '../../api.js';
import CenteredModal from '../../components/CenteredModal.js';
import { tr } from '../../i18n.js';
import { AlertBadge, probability, RunBadge } from './RunBadge.js';

const sampleLabels = { complete: '完整', truncated: '回答截断', invalid: '有效数字不足', failed: '请求失败' };

function HistoryRow({ run, expanded }: { run: FingerprintRun; expanded: boolean }) {
  const [open, setOpen] = useState(expanded);
  return (
    <details className="fp-history" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>
        <RunBadge run={run} expectedSamples={Math.max(run.samples.length, 1)} />
        {run.alert && <> <AlertBadge alert={run.alert} /></>}
        {' '}<strong>{run.actualModel}</strong> · {tr('通道')} #{run.channelId}
        <div className="fp-note">
          {new Date(run.createdAt).toLocaleString()} · {tr(run.trigger === 'scheduled' ? '定时巡检' : '手动检测')}
          {run.candidates.length > 0 && <> · {run.candidates[0].model} {probability(run.confidence)}</>}
        </div>
      </summary>
      <div className="fp-details">
        <div>
          {tr('站点')} #{run.siteId} · {tr('实际账号')} {run.accountId ? '#' + run.accountId : '—'}
          {run.unitId && <> · OAuth #{run.unitId}</>}
        </div>
        <div>{tr('预期模型')}：{run.expectedModel || tr('待确认预期')}</div>
        {run.reason && <div className="fp-note">{tr(run.reason)}</div>}
        {run.streak > 0 && <div>{tr('连续达到告警条件的轮次')}：{run.streak}</div>}
        {run.alert && <div className="fp-label"><AlertBadge alert={run.alert} /></div>}
        {run.candidates.length > 0 && (
          <div>
            <div className="fp-label">{tr('候选模型与库内置信度')}</div>
            {run.candidates.map((candidate, i) => (
              <div className="fp-line" key={candidate.model}>
                <span>{i + 1}. {candidate.model}</span>
                <strong>{probability(candidate.probability)}</strong>
              </div>
            ))}
          </div>
        )}
        {!!run.samples.length && (
          <div>
            <div className="fp-label">{tr('样本详情')} · {run.samples.length}</div>
            {run.samples.map((sample, index) => (
              <div key={index} className="fp-line">
                <span>#{index + 1} {tr(sampleLabels[sample.status])} · {sample.count}/{sample.expected}</span>
                <span>{sample.latencyMs} ms</span>
              </div>
            ))}
          </div>
        )}
        {run.referenceVersion && <div className="fp-note">{tr('参考库版本')}：{run.referenceVersion}</div>}
      </div>
    </details>
  );
}

export function History({
  targetId,
  retentionDays = 90,
  onClose,
}: {
  targetId?: number;
  retentionDays?: number;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<FingerprintRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [before, setBefore] = useState<number>();
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let stale = false;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const data = await api.getFingerprintRuns(targetId, before);
        if (stale) return;
        setRows(data);
        setError('');
        if (data.some(run => run.status === 'running')) timer = setTimeout(load, 2500);
      } catch (err) {
        if (!stale) setError((err as Error).message);
      } finally {
        if (!stale) setLoading(false);
      }
    }
    setLoading(true);
    void load();
    return () => { stale = true; clearTimeout(timer); };
  }, [before, targetId, refresh]);
  return (
    <CenteredModal
      open
      onClose={onClose}
      closeOnEscape
      closeOnBackdrop
      maxWidth={680}
      title={tr('检测历史')}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={() => { setBefore(undefined); setRefresh(n => n + 1); }}>
          {tr('查看最新')}
        </button>
        {rows.length === 30 && (
          <button type="button" className="btn btn-ghost" disabled={loading} onClick={() => setBefore(rows.at(-1)?.id)}>
            {tr('更早记录')}
          </button>
        )}
        <button type="button" className="btn btn-primary" onClick={onClose}>{tr('关闭')}</button>
      </>}
    >
      <p className="fp-note">
        {tr('记录保留')} {retentionDays} {tr('天。置信度只表示 Dubias 参考库内的相对匹配程度，不会发送外部通知。')}
      </p>
      {error ? (
        <div role="alert" className="alert alert-error">{tr(error)}</div>
      ) : loading ? (
        <div role="status">{tr('加载中...')}</div>
      ) : !rows.length ? (
        <div className="empty-state">{tr('暂无检测记录')}</div>
      ) : (
        rows.map((run, index) => <HistoryRow key={run.id} run={run} expanded={index === 0} />)
      )}
    </CenteredModal>
  );
}

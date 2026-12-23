import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { matchExpected, type FingerprintCatalogue, type FingerprintOption,
  type FingerprintSchedule, type FingerprintTarget } from '../../shared/fingerprint.js';
import { api } from '../api.js';
import DeleteConfirmModal from '../components/DeleteConfirmModal.js';
import { MobileCard, MobileField } from '../components/MobileCard.js';
import { useToast } from '../components/Toast.js';
import { useIsMobile } from '../components/useIsMobile.js';
import { tr } from '../i18n.js';
import { History } from './fingerprint/History.js';
import { probability, RunBadge } from './fingerprint/RunBadge.js';
import { ScheduleEditor, scheduleLabel } from './fingerprint/ScheduleEditor.js';
import { TargetEditor, bindingLabel } from './fingerprint/TargetEditor.js';
import './fingerprint/fingerprint.css';

type Dialog = { kind: 'edit'; target?: FingerprintTarget } | { kind: 'history'; id?: number }
  | { kind: 'delete'; target: FingerprintTarget } | { kind: 'schedule' };

export default function Fingerprint() {
  const mobile = useIsMobile();
  const toast = useToast();
  const [targets, setTargets] = useState<FingerprintTarget[]>();
  const [options, setOptions] = useState<FingerprintOption[]>([]);
  const [catalogue, setCatalogue] = useState<FingerprintCatalogue>();
  const [catalogueError, setCatalogueError] = useState('');
  const [schedule, setSchedule] = useState<FingerprintSchedule>();
  const [dialog, setDialog] = useState<Dialog>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const requestNo = useRef(0);
  const running = targets?.some(target => target.latestRun?.status === 'running');
  const count = targets?.filter(target => target.scheduled).length ?? 0;
  const reload = useCallback(async () => {
    const current = ++requestNo.current;
    try {
      const result = await api.getFingerprintTargets();
      if (requestNo.current === current) { setTargets(result); setError(''); }
    } catch (err) {
      if (requestNo.current === current) setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    let stale = false;
    void reload();
    void Promise.all([api.getFingerprintOptions(), api.getFingerprintSchedule()]).then(([items, plan]) => {
      if (!stale) { setOptions(items); setSchedule(plan); }
    }).catch(err => { if (!stale) toast.error(tr(err.message)); });
    setCatalogueError('');
    void api.getFingerprintCatalogue().then(bank => { if (!stale) setCatalogue(bank); })
      .catch(err => { if (!stale) setCatalogueError(err.message); });
    return () => { stale = true; requestNo.current++; };
  }, [refresh, reload, toast]);

  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) void reload(); }, running ? 2500 : 30_000);
    return () => clearInterval(timer);
  }, [running, reload]);

  function close() { if (!saving) setDialog(undefined); }
  async function change(action: () => Promise<unknown>, message: string) {
    setSaving(true);
    try {
      await action();
      setDialog(undefined);
      toast.success(tr(message));
      await reload();
    } catch (err) {
      toast.error(tr((err as Error).message));
    } finally {
      setSaving(false);
    }
  }

  const available = options.filter(row => !targets?.some(target =>
    target.channelId === row.channelId && target.actualModel === row.actualModel));

  function renderTarget(target: FingerprintTarget) {
    const run = target.latestRun;
    const expected = target.expectedOverride || (catalogue && matchExpected(target.requestedModel, catalogue.models));
    const title = <strong>{target.requestedModel}</strong>;
    const binding = <>{bindingLabel(target)}{target.actualModel !== target.requestedModel &&
      <div>{tr('上游模型')}：{target.actualModel}</div>}</>;
    const expectedLabel = <>{expected || (catalogue ? tr('待确认预期') : '—')}
      <div className="fp-note">{tr(target.expectedOverride ? '手动指定' : '自动匹配')}</div></>;
    const verdict = <><RunBadge run={run} />
      {run && <div className="fp-note">{new Date(run.createdAt).toLocaleString()}</div>}
      {run && run.expectedModel !== expected && run.status !== 'running' && expected &&
        <div className="fp-note">{tr('预期已变更，请重新检测')}</div>}
    </>;
    const candidate = run?.candidates.length ? <>{run.candidates[0].model}
      <div className="fp-note">{probability(run.confidence)}</div></> : '—';
    const checkbox = <input type="checkbox" checked={target.scheduled} disabled={saving}
      aria-label={tr('纳入定时巡检') + ' · ' + target.requestedModel + ' #' + target.channelId}
      onChange={e => {
        const scheduled = e.target.checked;
        void change(() => api.updateFingerprintTarget(target.id, { scheduled }), scheduled ? '已纳入巡检' : '已取消巡检');
      }} />;
    const actions = <div className="fp-actions">
      <button className="btn btn-soft-primary" disabled={saving || running || !catalogue}
        onClick={() => void change(() => api.runFingerprintTarget(target.id), '已开始检测')}>{tr('立即检测')}</button>
      <button className="btn btn-link" onClick={() => setDialog({ kind: 'history', id: target.id })}>{tr('历史')}</button>
      <button className="btn btn-link" disabled={saving || run?.status === 'running'}
        onClick={() => setDialog({ kind: 'edit', target })}>{tr('编辑')}</button>
      <button className="btn btn-link btn-link-danger" disabled={saving || run?.status === 'running'}
        onClick={() => setDialog({ kind: 'delete', target })}>{tr('移除')}</button>
    </div>;
    if (mobile) return (
      <MobileCard key={target.id} title={title} subtitle={binding} footerActions={actions}>
        <MobileField label={tr('预期模型')} value={expectedLabel} />
        <MobileField label={tr('最近检测')} value={verdict} />
        <MobileField label={tr('首选候选')} value={candidate} />
        <MobileField label={tr('纳入定时巡检')} value={checkbox} />
      </MobileCard>
    );
    return <tr key={target.id}>
      <td>{title}<div className="fp-note">{binding}</div></td><td>{expectedLabel}</td>
      <td>{verdict}</td><td>{candidate}</td><td>{checkbox}</td><td>{actions}</td>
    </tr>;
  }

  return (
    <div className="fp-page animate-fade-in">
      <div className="page-header">
        <div><h2 className="page-title">{tr('模型指纹')}</h2>
          <p className="page-subtitle">{tr('用 Dubias 对比指定通道的模型表现。置信度仅反映库内匹配程度，不能证明模型身份。')}</p>
        </div>
        <div className="page-actions">
          <button className="btn btn-ghost" onClick={() => setRefresh(value => value + 1)}>{tr('刷新')}</button>
          <button className="btn btn-ghost" onClick={() => setDialog({ kind: 'history' })}>{tr('检测历史')}</button>
          <button className="btn btn-primary" disabled={!targets || !available.length || saving}
            onClick={() => setDialog({ kind: 'edit' })}>+ {tr('添加检测目标')}</button>
        </div>
      </div>
      {error && <div className="alert alert-error" role="alert">{tr(error)}</div>}
      {catalogueError && <div className="alert alert-error" role="alert">{tr(catalogueError)}
        <button className="btn btn-link" onClick={() => setRefresh(value => value + 1)}>{tr('重试')}</button></div>}
      <section className="card fp-schedule">
        <div className="fp-line">
          <div className="fp-actions"><strong>{tr('定时巡检')}</strong>
            {schedule && <><span className={'badge ' + (schedule.enabled ? 'badge-success' : 'badge-muted')}>
              {tr(schedule.enabled ? '已启用' : '已关闭')}</span>
              <span>{scheduleLabel(schedule.cron)} · {schedule.timeZone}</span>
              <span>{tr('已勾选目标')}：{count}</span></>}
          </div>
          <button className="btn btn-ghost" disabled={!schedule || saving} onClick={() => setDialog({ kind: 'schedule' })}>
            {tr('巡检设置')}</button>
        </div>
        <div className="fp-note">{tr('连续两轮完整检测均疑似不符且每轮置信度 ≥ 90% 才通知管理员，不会自动修改通道。')}
          {' '}<Link to="/settings/notify">{tr('通知设置')}</Link></div>
      </section>
      <div className="fp-line fp-heading"><strong>{tr('检测目标')} · {targets?.length ?? '—'}</strong>
        <span className="fp-note">{catalogue ? tr('参考库版本') + ' · ' + new Date(catalogue.version).toLocaleDateString()
          : !catalogueError && tr('正在加载 Dubias 参考库…')}</span></div>
      {!targets ? !error && <div role="status">{tr('加载中...')}</div> : !targets.length ? (
        <div className="card empty-state">
          <div className="empty-state-title">{tr('还没有检测目标')}</div>
          <p className="empty-state-desc">{available.length ? tr('添加通道与模型后，可手动检测或勾选定时巡检。')
            : <Link to="/routes">{tr('暂无可选通道，前往路由检查模型和通道状态')}</Link>}</p>
        </div>
      ) : mobile ? <div className="fp-form">{targets.map(renderTarget)}</div> : (
        <div className="card fp-table"><table className="data-table">
          <thead><tr>{['通道与模型', '预期模型', '最近检测', '首选候选', '巡检', '操作'].map(label => <th key={label}>{tr(label)}</th>)}</tr></thead>
          <tbody>{targets.map(renderTarget)}</tbody>
        </table></div>
      )}
      <p className="fp-note fp-cost">{tr('每轮最多发送 3 次请求，会消耗上游 token。检测历史保留 90 天。')}</p>
      {dialog?.kind === 'history' && <History targetId={dialog.id} onClose={close} />}
      {dialog?.kind === 'edit' && <TargetEditor target={dialog.target} options={available} models={catalogue?.models ?? []}
        saving={saving} onClose={close} onSave={(selection, settings) => void change(() => dialog.target
          ? api.updateFingerprintTarget(dialog.target.id, settings)
          : api.addFingerprintTarget({ ...selection, ...settings }), '检测目标已保存')} />}
      {dialog?.kind === 'schedule' && schedule && <ScheduleEditor schedule={schedule} count={count} saving={saving}
        onClose={close} onSave={input => void change(async () => setSchedule(await api.updateFingerprintSchedule(input)), '巡检设置已保存')} />}
      {dialog?.kind === 'delete' && <DeleteConfirmModal open loading={saving} onClose={close} title={tr('移除检测目标')}
        description={<>{bindingLabel(dialog.target)} · {dialog.target.requestedModel}<br />{tr('只移除检测目标，保留通道和已有检测历史。')}</>}
        confirmText={tr('移除')} onConfirm={() => void change(() => api.deleteFingerprintTarget(dialog.target.id), '检测目标已移除')} />}
    </div>
  );
}

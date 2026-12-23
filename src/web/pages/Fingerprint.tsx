import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type FingerprintCatalogue,
  type FingerprintGlobalSettingsInput,
  type FingerprintOption,
  type FingerprintRun,
  type FingerprintSelection,
  type FingerprintSettingsResponse,
  type FingerprintTarget,
  type FingerprintTargetUpdateInput,
} from '../../shared/fingerprint.js';
import { api } from '../api.js';
import DeleteConfirmModal from '../components/DeleteConfirmModal.js';
import { useToast } from '../components/Toast.js';
import { tr } from '../i18n.js';
import { AlertsSection } from './fingerprint/AlertsSection.js';
import { GlobalSettingsPanel } from './fingerprint/GlobalSettingsPanel.js';
import { History } from './fingerprint/History.js';
import { OverviewSection } from './fingerprint/OverviewSection.js';
import { TargetEditor, bindingLabel } from './fingerprint/TargetEditor.js';
import { TargetListSection } from './fingerprint/TargetListSection.js';
import './fingerprint/fingerprint.css';

type Dialog =
  | { kind: 'edit'; target?: FingerprintTarget }
  | { kind: 'history'; id?: number }
  | { kind: 'delete'; target: FingerprintTarget };

type RefreshFeedback = { tone: 'success' | 'info' | 'error'; message: string } | null;

export default function Fingerprint() {
  const toast = useToast();
  const [targets, setTargets] = useState<FingerprintTarget[]>();
  const [options, setOptions] = useState<FingerprintOption[]>([]);
  const [runs, setRuns] = useState<FingerprintRun[]>([]);
  const [catalogue, setCatalogue] = useState<FingerprintCatalogue>();
  const [catalogueError, setCatalogueError] = useState('');
  const [settingsResp, setSettingsResp] = useState<FingerprintSettingsResponse>();
  const [settingsError, setSettingsError] = useState('');
  const [dialog, setDialog] = useState<Dialog>();
  const [saving, setSaving] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [refreshingCatalogue, setRefreshingCatalogue] = useState(false);
  const [refreshFeedback, setRefreshFeedback] = useState<RefreshFeedback>(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const requestNo = useRef(0);
  const running = Boolean(targets?.some(target => target.latestRun?.status === 'running'));

  const reloadTargets = useCallback(async () => {
    const current = ++requestNo.current;
    try {
      const result = await api.getFingerprintTargets();
      if (requestNo.current === current) {
        setTargets(result);
        setError('');
      }
    } catch (err) {
      if (requestNo.current === current) setError((err as Error).message);
    }
  }, []);

  const reloadRuns = useCallback(async () => {
    try {
      const result = await api.getFingerprintRuns();
      setRuns(result);
    } catch {
      /* Preserve existing run list on transient polling errors. */
    }
  }, []);

  const reloadSettings = useCallback(async () => {
    try {
      const result = await api.getFingerprintSettings();
      setSettingsResp(result);
      setSettingsError('');
    } catch (err) {
      setSettingsError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    let stale = false;
    void reloadTargets();
    void reloadRuns();
    void reloadSettings();
    void api.getFingerprintOptions()
      .then(items => { if (!stale) setOptions(items); })
      .catch(err => { if (!stale) toast.error(tr(err.message)); });
    setCatalogueError('');
    void api.getFingerprintCatalogue()
      .then(bank => { if (!stale) setCatalogue(bank); })
      .catch(err => { if (!stale) setCatalogueError(err.message); });
    return () => { stale = true; requestNo.current++; };
  }, [refresh, reloadTargets, reloadRuns, reloadSettings, toast]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) {
        void reloadTargets();
        void reloadRuns();
      }
    }, running ? 2500 : 30_000);
    return () => clearInterval(timer);
  }, [running, reloadTargets, reloadRuns]);

  function close() {
    if (!saving) setDialog(undefined);
  }

  async function handleSaveSettings(input: FingerprintGlobalSettingsInput) {
    setSavingSettings(true);
    try {
      const saved = await api.updateFingerprintSettings(input);
      setSettingsResp(saved);
      setSettingsError('');
      toast.success(tr('全局指纹设置已保存'));
      await reloadTargets();
    } catch (err) {
      toast.error(tr((err as Error).message));
      throw err;
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleRefreshCatalogue() {
    setRefreshingCatalogue(true);
    setRefreshFeedback(null);
    try {
      const result = await api.refreshFingerprintCatalogue();
      if (result.catalogue) {
        setCatalogue(result.catalogue);
        setCatalogueError('');
      }
      setSettingsResp(prev => (prev ? { ...prev, catalogue: result.status } : prev));
      setRefreshFeedback({
        tone: result.outcome === 'loaded' ? 'success' : 'info',
        message: result.message,
      });
      if (result.outcome === 'loaded') {
        toast.success(tr(result.message));
      } else {
        toast.info(tr(result.message));
      }
      return result;
    } catch (err) {
      const message = (err as Error).message || '刷新 Dubias 参考库失败';
      setRefreshFeedback({ tone: 'error', message });
      toast.error(tr(message));
      await reloadSettings();
    } finally {
      setRefreshingCatalogue(false);
    }
  }

  async function change(action: () => Promise<unknown>, message: string, options?: { reloadRuns?: boolean; closeDialog?: boolean }) {
    setSaving(true);
    try {
      await action();
      if (options?.closeDialog !== false) setDialog(undefined);
      toast.success(tr(message));
      await reloadTargets();
      if (options?.reloadRuns) await reloadRuns();
    } catch (err) {
      toast.error(tr((err as Error).message));
      throw err;
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveTarget(selection: FingerprintSelection, settings: FingerprintTargetUpdateInput) {
    const editing = dialog?.kind === 'edit' ? dialog.target : undefined;
    await change(
      () => editing
        ? api.updateFingerprintTarget(editing.id, settings)
        : api.addFingerprintTarget({ ...selection, ...settings }),
      '检测目标已保存',
      { closeDialog: true },
    );
  }

  const available = options.filter(row => !targets?.some(target =>
    target.channelId === row.channelId && target.actualModel === row.actualModel));
  const settings = settingsResp?.settings;
  const retentionDays = settings?.retentionDays ?? 90;

  return (
    <div className="fp-page animate-fade-in">
      <div className="page-header">
        <div>
          <h2 className="page-title">{tr('模型指纹')}</h2>
          <p className="page-subtitle">
            {tr('管理 Dubias 模型指纹全局策略、目标覆盖与站内告警状态。置信度仅反映库内匹配程度，不能证明模型身份。')}
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-ghost" onClick={() => setRefresh(value => value + 1)}>{tr('刷新')}</button>
          <button type="button" className="btn btn-ghost" onClick={() => setDialog({ kind: 'history' })}>{tr('检测历史')}</button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!targets || !available.length || !settings || saving}
            onClick={() => setDialog({ kind: 'edit' })}
          >
            + {tr('添加检测目标')}
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error" role="alert">{tr(error)}</div>}
      {settingsError && <div className="alert alert-error" role="alert">{tr(settingsError)}</div>}
      {catalogueError && (
        <div className="alert alert-error" role="alert">
          {tr(catalogueError)}
          <button type="button" className="btn btn-link" onClick={() => setRefresh(value => value + 1)}>{tr('重试')}</button>
        </div>
      )}

      <OverviewSection
        settings={settings}
        timeZone={settingsResp?.timeZone ?? ''}
        catalogue={settingsResp?.catalogue}
        targets={targets}
        runs={runs}
      />

      {settings && (
        <GlobalSettingsPanel
          settings={settings}
          timeZone={settingsResp?.timeZone ?? ''}
          catalogueStatus={settingsResp?.catalogue}
          saving={savingSettings}
          refreshingCatalogue={refreshingCatalogue}
          refreshFeedback={refreshFeedback}
          onSave={handleSaveSettings}
          onRefreshCatalogue={handleRefreshCatalogue}
        />
      )}

      <TargetListSection
        targets={targets}
        catalogue={catalogue}
        availableCount={available.length}
        running={running}
        saving={saving}
        error={error}
        onRun={target => void change(() => api.runFingerprintTarget(target.id), '已开始检测', { reloadRuns: true }).catch(() => {})}
        onToggleScheduled={(target, scheduled) => void change(
          () => api.updateFingerprintTarget(target.id, { scheduled }),
          scheduled ? '已纳入巡检' : '已取消巡检',
        ).catch(() => {})}
        onToggleEnabled={(target, enabled) => void change(
          () => api.updateFingerprintTarget(target.id, { enabled }),
          enabled ? '检测目标已启用' : '检测目标已禁用',
        ).catch(() => {})}
        onHistory={id => setDialog({ kind: 'history', id })}
        onEdit={target => setDialog({ kind: 'edit', target })}
        onDelete={target => setDialog({ kind: 'delete', target })}
      />

      <AlertsSection runs={runs} onOpenHistory={id => setDialog({ kind: 'history', id })} />

      <p className="fp-note fp-cost">
        {tr('每轮最多发送')} {settings?.sampleCount ?? 3} {tr('次请求（单目标可覆盖），会消耗上游 token。检测历史保留')} {retentionDays} {tr('天。')}
      </p>

      {dialog?.kind === 'history' && <History targetId={dialog.id} retentionDays={retentionDays} onClose={close} />}
      {dialog?.kind === 'edit' && settings && (
        <TargetEditor
          target={dialog.target}
          options={available}
          models={catalogue?.models ?? []}
          globalSettings={settings}
          saving={saving}
          onClose={close}
          onSave={handleSaveTarget}
        />
      )}
      {dialog?.kind === 'delete' && (
        <DeleteConfirmModal
          open
          loading={saving}
          onClose={close}
          title={tr('移除检测目标')}
          description={
            <>
              {bindingLabel(dialog.target)} · {dialog.target.requestedModel}
              <br />
              {tr('只移除检测目标，保留通道和已有检测历史。')}
            </>
          }
          confirmText={tr('移除')}
          onConfirm={() => void change(() => api.deleteFingerprintTarget(dialog.target.id), '检测目标已移除').catch(() => {})}
        />
      )}
    </div>
  );
}

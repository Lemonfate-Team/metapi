import { useEffect, useState, type FormEvent } from 'react';
import {
  FINGERPRINT_LIMITS,
  type FingerprintCatalogueRefreshResult,
  type FingerprintCatalogueStatus,
  type FingerprintGlobalSettings,
  type FingerprintGlobalSettingsInput,
} from '../../../shared/fingerprint.js';
import { tr } from '../../i18n.js';
import { scheduleLabel } from './ScheduleEditor.js';

type Props = {
  settings: FingerprintGlobalSettings;
  timeZone: string;
  catalogueStatus: FingerprintCatalogueStatus | undefined;
  saving: boolean;
  refreshingCatalogue: boolean;
  refreshFeedback: { tone: 'success' | 'info' | 'error'; message: string } | null;
  onSave: (input: FingerprintGlobalSettingsInput) => Promise<void>;
  onRefreshCatalogue: () => Promise<FingerprintCatalogueRefreshResult | void>;
};

const CATALOGUE_LABELS: Record<FingerprintCatalogueStatus['status'], [string, string]> = {
  ready: ['已就绪', 'success'],
  refreshing: ['刷新中', 'info'],
  error: ['异常', 'error'],
  unloaded: ['未加载', 'muted'],
};

type Draft = {
  enabled: boolean;
  scheduleEnabled: boolean;
  cron: string;
  sampleCount: string;
  timeoutSeconds: string;
  confidencePercent: string;
  alertStreak: string;
  retentionDays: string;
};

function toDraft(settings: FingerprintGlobalSettings): Draft {
  return {
    enabled: settings.enabled,
    scheduleEnabled: settings.scheduleEnabled,
    cron: settings.cron,
    sampleCount: String(settings.sampleCount),
    timeoutSeconds: String(Math.round(settings.timeoutMs / 1000)),
    confidencePercent: String(Math.round(settings.confidenceThreshold * 1000) / 10),
    alertStreak: String(settings.alertStreak),
    retentionDays: String(settings.retentionDays),
  };
}

export function GlobalSettingsPanel({
  settings,
  timeZone,
  catalogueStatus,
  saving,
  refreshingCatalogue,
  refreshFeedback,
  onSave,
  onRefreshCatalogue,
}: Props) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(settings));
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saveSuccess, setSaveSuccess] = useState('');

  useEffect(() => {
    if (!dirty) setDraft(toDraft(settings));
  }, [settings, dirty]);

  function updateField<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDirty(true);
    setSaveError('');
    setSaveSuccess('');
    setDraft(prev => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaveError('');
    setSaveSuccess('');
    const sampleCount = Number(draft.sampleCount);
    const timeoutSeconds = Number(draft.timeoutSeconds);
    const confidencePercent = Number(draft.confidencePercent);
    const alertStreak = Number(draft.alertStreak);
    const retentionDays = Number(draft.retentionDays);

    const payload: FingerprintGlobalSettingsInput = {
      enabled: draft.enabled,
      scheduleEnabled: draft.scheduleEnabled,
      cron: draft.cron.trim(),
      sampleCount,
      timeoutMs: Math.round(timeoutSeconds * 1000),
      confidenceThreshold: Math.round(confidencePercent * 10) / 1000,
      alertStreak,
      retentionDays,
    };

    try {
      await onSave(payload);
      setDirty(false);
      setSaveSuccess('全局指纹设置已保存');
    } catch (err) {
      // Preserve user input on save failure and display the server response.
      setSaveError((err as Error).message || '保存全局设置失败');
    }
  }

  function handleReset() {
    setDraft(toDraft(settings));
    setDirty(false);
    setSaveError('');
    setSaveSuccess('');
  }

  const parsedSamples = Number(draft.sampleCount);
  const lowSamples = Number.isFinite(parsedSamples) && parsedSamples < FINGERPRINT_LIMITS.sampleCount.max;
  const statusMeta = catalogueStatus ? CATALOGUE_LABELS[catalogueStatus.status] : ['未加载', 'muted'];

  return (
    <section className="fp-settings-grid">
      <form className="card fp-panel" onSubmit={event => void handleSubmit(event)} noValidate>
        <div className="fp-line">
          <div>
            <h3 className="fp-panel-title">{tr('全局检测策略')}</h3>
            <p className="fp-note">{tr('作为所有未覆盖目标的默认值。仅保存页面状态，不发送外部通知。')}</p>
          </div>
          {settings.updatedAt && (
            <span className="fp-note">{tr('最近保存')}：{new Date(settings.updatedAt).toLocaleString()}</span>
          )}
        </div>

        {saveError && <div className="alert alert-error" role="alert">{tr(saveError)}</div>}
        {saveSuccess && <div className="alert alert-success" role="status">{tr(saveSuccess)}</div>}

        <div className="fp-switch-row">
          <label className="fp-check">
            <input
              type="checkbox"
              checked={draft.enabled}
              disabled={saving}
              onChange={e => updateField('enabled', e.target.checked)}
            />
            <span>{tr('启用全局指纹检测')}</span>
          </label>
          <label className="fp-check">
            <input
              type="checkbox"
              checked={draft.scheduleEnabled}
              disabled={saving}
              onChange={e => updateField('scheduleEnabled', e.target.checked)}
            />
            <span>{tr('启用定时巡检')}</span>
          </label>
        </div>

        {!draft.enabled && (
          <div className="fp-callout fp-callout-muted" role="note">
            {tr('关闭全局检测后会停止自动巡检；管理员仍可手动运行已启用的检测目标。')}
          </div>
        )}

        <div className="fp-form-grid">
          <label className="fp-field">
            <span className="fp-label">{tr('定时巡检 Cron')} · {timeZone}</span>
            <input
              className="fp-text"
              type="text"
              value={draft.cron}
              maxLength={FINGERPRINT_LIMITS.cronMaxLength}
              disabled={saving}
              onChange={e => updateField('cron', e.target.value)}
              placeholder="0 3 * * *"
            />
            <span className="fp-note">{tr('五段 Cron（分 时 日 月 周）')}：{scheduleLabel(draft.cron.trim() || '0 3 * * *')}</span>
          </label>

          <label className="fp-field">
            <span className="fp-label">{tr('每目标每轮样本数')}</span>
            <input
              className="fp-text"
              type="number"
              step={1}
              min={FINGERPRINT_LIMITS.sampleCount.min}
              max={FINGERPRINT_LIMITS.sampleCount.max}
              value={draft.sampleCount}
              disabled={saving}
              onChange={e => updateField('sampleCount', e.target.value)}
            />
            <span className="fp-note">{tr('Dubias SDK 仅支持 1–3 个样本')}</span>
          </label>

          <label className="fp-field">
            <span className="fp-label">{tr('单样本超时（秒）')}</span>
            <input
              className="fp-text"
              type="number"
              step={1}
              min={FINGERPRINT_LIMITS.timeoutMs.min / 1000}
              max={FINGERPRINT_LIMITS.timeoutMs.max / 1000}
              value={draft.timeoutSeconds}
              disabled={saving}
              onChange={e => updateField('timeoutSeconds', e.target.value)}
            />
            <span className="fp-note">{tr('范围 5–600 秒，按单个样本请求独立计时')}</span>
          </label>

          <label className="fp-field">
            <span className="fp-label">{tr('置信度阈值（%）')}</span>
            <input
              className="fp-text"
              type="number"
              step={0.1}
              min={FINGERPRINT_LIMITS.confidenceThreshold.min * 100}
              max={FINGERPRINT_LIMITS.confidenceThreshold.max * 100}
              value={draft.confidencePercent}
              disabled={saving}
              onChange={e => updateField('confidencePercent', e.target.value)}
            />
            <span className="fp-note">{tr('范围 50%–100%，仅 3 份完整样本参与校准判定')}</span>
          </label>

          <label className="fp-field">
            <span className="fp-label">{tr('连续疑似告警轮数')}</span>
            <input
              className="fp-text"
              type="number"
              step={1}
              min={FINGERPRINT_LIMITS.alertStreak.min}
              max={FINGERPRINT_LIMITS.alertStreak.max}
              value={draft.alertStreak}
              disabled={saving}
              onChange={e => updateField('alertStreak', e.target.value)}
            />
            <span className="fp-note">{tr('范围 1–10 轮，达标后持久化告警状态')}</span>
          </label>

          <label className="fp-field">
            <span className="fp-label">{tr('历史保留天数')}</span>
            <input
              className="fp-text"
              type="number"
              step={1}
              min={FINGERPRINT_LIMITS.retentionDays.min}
              max={FINGERPRINT_LIMITS.retentionDays.max}
              value={draft.retentionDays}
              disabled={saving}
              onChange={e => updateField('retentionDays', e.target.value)}
            />
            <span className="fp-note">{tr('范围 1–365 天，不影响正在运行的记录')}</span>
          </label>
        </div>

        {lowSamples && (
          <div className="fp-callout fp-callout-warning" role="note">
            {tr('少于 3 个样本时 Dubias 不会计算校准置信度，状态仅返回 partial/inconclusive，不会触发置信度疑似告警。')}
          </div>
        )}

        <div className="fp-actions">
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? tr('保存中...') : tr('保存全局设置')}
          </button>
          <button type="button" className="btn btn-ghost" disabled={saving || !dirty} onClick={handleReset}>
            {tr('撤销修改')}
          </button>
        </div>
      </form>

      <div className="card fp-panel">
        <div className="fp-line">
          <div>
            <h3 className="fp-panel-title">{tr('Dubias 参考库状态')}</h3>
            <p className="fp-note">{tr('刷新可能先返回现有本地缓存并在后台检查更新；不会在失败时清除有效旧缓存。')}</p>
          </div>
          <span className={'badge badge-' + statusMeta[1]}>
            {refreshingCatalogue ? tr('刷新中') : tr(statusMeta[0])}
          </span>
        </div>

        <dl className="fp-kv">
          <div>
            <dt>{tr('当前版本')}</dt>
            <dd>{catalogueStatus?.version || '—'}</dd>
          </div>
          <div>
            <dt>{tr('模型数量')}</dt>
            <dd>{catalogueStatus ? catalogueStatus.modelCount : '—'}</dd>
          </div>
          <div>
            <dt>{tr('本地缓存')}</dt>
            <dd>{catalogueStatus ? tr(catalogueStatus.cached ? '可用' : '暂无缓存') : '—'}</dd>
          </div>
          <div>
            <dt>{tr('最近加载时间')}</dt>
            <dd>{catalogueStatus?.lastLoadedAt ? new Date(catalogueStatus.lastLoadedAt).toLocaleString() : '—'}</dd>
          </div>
          <div>
            <dt>{tr('最近刷新请求')}</dt>
            <dd>{catalogueStatus?.lastRefreshRequestedAt ? new Date(catalogueStatus.lastRefreshRequestedAt).toLocaleString() : '—'}</dd>
          </div>
        </dl>

        {catalogueStatus?.lastError && (
          <div className="alert alert-error" role="alert">{tr(catalogueStatus.lastError)}</div>
        )}
        {refreshFeedback && (
          <div
            className={'alert ' + (refreshFeedback.tone === 'error'
              ? 'alert-error'
              : refreshFeedback.tone === 'success'
                ? 'alert-success'
                : 'alert-info')}
            role={refreshFeedback.tone === 'error' ? 'alert' : 'status'}
          >
            {tr(refreshFeedback.message)}
          </div>
        )}

        <div className="fp-actions">
          <button
            type="button"
            className="btn btn-soft-primary"
            disabled={refreshingCatalogue}
            onClick={() => void onRefreshCatalogue()}
          >
            {refreshingCatalogue ? tr('正在请求刷新...') : tr('刷新参考库')}
          </button>
        </div>
      </div>
    </section>
  );
}

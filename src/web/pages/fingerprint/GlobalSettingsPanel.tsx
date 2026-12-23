import { useEffect, useState, type FormEvent } from 'react';
import {
  FINGERPRINT_LIMITS,
  FINGERPRINT_REASONING_EFFORT_PRESETS,
  type FingerprintApiProtocol,
  type FingerprintCatalogueRefreshResult,
  type FingerprintCatalogueStatus,
  type FingerprintGlobalSettings,
  type FingerprintGlobalSettingsInput,
  type FingerprintServiceTier,
} from '../../../shared/fingerprint.js';
import { tr } from '../../i18n.js';
import { scheduleLabel } from './ScheduleEditor.js';
import { API_PROTOCOL_OPTIONS, SERVICE_TIER_OPTIONS, serviceTierHint } from './strategyLabels.js';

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
  apiProtocol: FingerprintApiProtocol;
  reasoningEffort: string;
  serviceTier: FingerprintServiceTier;
  stream: boolean;
  parallel: boolean;
  relaxedMode: boolean;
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
    apiProtocol: settings.apiProtocol,
    reasoningEffort: settings.reasoningEffort,
    serviceTier: settings.serviceTier,
    stream: settings.stream,
    parallel: settings.parallel,
    relaxedMode: settings.relaxedMode,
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
      apiProtocol: draft.apiProtocol,
      reasoningEffort: draft.reasoningEffort.trim(),
      serviceTier: draft.serviceTier,
      stream: draft.stream,
      parallel: draft.parallel,
      relaxedMode: draft.relaxedMode,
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

        <div className="fp-strategy-section">
          <div>
            <strong className="fp-section-label">{tr('请求协议与取样策略')}</strong>
            <p className="fp-note">{tr('控制上游接口协议、推理强度、服务等级与流式/并行/宽松取样行为。')}</p>
          </div>

          <div className="fp-field">
            <span className="fp-label">{tr('接口协议')}</span>
            <div className="fp-seg-group" role="group" aria-label={tr('接口协议')}>
              {API_PROTOCOL_OPTIONS.map(option => {
                const active = draft.apiProtocol === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    className={'fp-seg' + (active ? ' is-active' : '')}
                    aria-pressed={active}
                    disabled={saving}
                    onClick={() => updateField('apiProtocol', option.value)}
                  >
                    {tr(option.label)}
                  </button>
                );
              })}
            </div>
            <span className="fp-note">{tr('自动模式下按站点平台推导协议；Gemini 原生协议需显式选择 Gemini API。')}</span>
          </div>

          <div className="fp-form-grid">
            <div className="fp-field">
              <label className="fp-label" htmlFor="fp-global-reasoning">{tr('推理强度')}</label>
              <input
                id="fp-global-reasoning"
                className="fp-text"
                type="text"
                value={draft.reasoningEffort}
                maxLength={FINGERPRINT_LIMITS.reasoningEffortMaxLength}
                disabled={saving}
                onChange={e => updateField('reasoningEffort', e.target.value)}
                placeholder={tr('留空表示不发送该参数')}
              />
              <div className="fp-chip-row">
                {FINGERPRINT_REASONING_EFFORT_PRESETS.map(preset => {
                  const active = draft.reasoningEffort.trim() === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      className={'fp-chip' + (active ? ' is-active' : '')}
                      disabled={saving}
                      onClick={() => updateField('reasoningEffort', preset)}
                    >
                      {preset}
                    </button>
                  );
                })}
                {draft.reasoningEffort.trim() && (
                  <button
                    type="button"
                    className="fp-chip"
                    disabled={saving}
                    onClick={() => updateField('reasoningEffort', '')}
                  >
                    {tr('不发送')}
                  </button>
                )}
              </div>
              <span className="fp-note">{tr('点击预设填入，也可输入自定义值或 Gemini 数字预算（-1 / 0 / 正整数）。')}</span>
            </div>

            <div className="fp-field">
              <span className="fp-label">{tr('服务等级')}</span>
              <div className="fp-seg-group" role="group" aria-label={tr('服务等级')}>
                {SERVICE_TIER_OPTIONS.map(option => {
                  const active = draft.serviceTier === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      className={'fp-seg' + (active ? ' is-active' : '')}
                      aria-pressed={active}
                      disabled={saving}
                      onClick={() => updateField('serviceTier', option.value)}
                    >
                      {tr(option.label)}
                    </button>
                  );
                })}
              </div>
              <span className="fp-note">{tr(serviceTierHint(draft.serviceTier))}</span>
            </div>
          </div>

          <div className="fp-switch-stack">
            <label className="fp-switch-card">
              <div>
                <div className="fp-label">{tr('流式输出')}</div>
                <div className="fp-note">{tr('通过 SSE 接收上游响应，搭配宽松模式可在凑满数字后提前结束。')}</div>
              </div>
              <input
                type="checkbox"
                checked={draft.stream}
                disabled={saving}
                onChange={e => updateField('stream', e.target.checked)}
              />
            </label>

            <label className="fp-switch-card">
              <div>
                <div className="fp-label">{tr('并行请求')}</div>
                <div className="fp-note">{tr('同轮样本同时发送，仍受站点并发上限约束。')}</div>
              </div>
              <input
                type="checkbox"
                checked={draft.parallel}
                disabled={saving}
                onChange={e => updateField('parallel', e.target.checked)}
              />
            </label>

            <label className="fp-switch-card">
              <div>
                <div className="fp-label">{tr('宽松模式')}</div>
                <div className="fp-note">{tr('达到目标数字数时自动结束流式取样；非流式完整回复超出目标时裁剪多余数字。关闭后要求回复自然完整结束。')}</div>
              </div>
              <input
                type="checkbox"
                checked={draft.relaxedMode}
                disabled={saving}
                onChange={e => updateField('relaxedMode', e.target.checked)}
              />
            </label>
          </div>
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

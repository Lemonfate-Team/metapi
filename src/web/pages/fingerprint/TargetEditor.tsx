import { useState } from 'react';
import {
  FINGERPRINT_LIMITS,
  matchExpected,
  type FingerprintGlobalSettings,
  type FingerprintModel,
  type FingerprintOption,
  type FingerprintSelection,
  type FingerprintTarget,
  type FingerprintTargetUpdateInput,
} from '../../../shared/fingerprint.js';
import CenteredModal from '../../components/CenteredModal.js';
import ModernSelect from '../../components/ModernSelect.js';
import { tr } from '../../i18n.js';

type Props = {
  target?: FingerprintTarget;
  options: FingerprintOption[];
  models: FingerprintModel[];
  globalSettings: FingerprintGlobalSettings;
  saving: boolean;
  onSave: (selection: FingerprintSelection, settings: FingerprintTargetUpdateInput) => Promise<void>;
  onClose: () => void;
};

export function bindingLabel(row: FingerprintOption) {
  const account = row.unitId ? 'OAuth #' + row.unitId : tr('账号') + ' #' + row.accountId;
  return row.siteName + ' · ' + account + ' · ' + tr('通道') + ' #' + row.channelId;
}

function parseOptionalInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return Number(trimmed);
}

function parseOptionalSecondsMs(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? Math.round(num * 1000) : num;
}

function parseOptionalPercentRatio(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? Math.round(num * 10) / 1000 : num;
}

export function TargetEditor({ target, options, models, globalSettings, saving, onSave, onClose }: Props) {
  const [channel, setChannel] = useState('');
  const [expected, setExpected] = useState(target?.expectedOverride ?? '');
  const [scheduled, setScheduled] = useState(target?.scheduled ?? false);
  const [enabled, setEnabled] = useState(target?.enabled ?? true);
  const [note, setNote] = useState(target?.note ?? '');
  const [sampleOverride, setSampleOverride] = useState(
    target?.sampleCountOverride != null ? String(target.sampleCountOverride) : '',
  );
  const [timeoutOverrideSec, setTimeoutOverrideSec] = useState(
    target?.timeoutMsOverride != null ? String(Math.round(target.timeoutMsOverride / 1000)) : '',
  );
  const [confidenceOverridePct, setConfidenceOverridePct] = useState(
    target?.confidenceThresholdOverride != null ? String(Math.round(target.confidenceThresholdOverride * 1000) / 10) : '',
  );
  const [streakOverride, setStreakOverride] = useState(
    target?.alertStreakOverride != null ? String(target.alertStreakOverride) : '',
  );
  const [saveError, setSaveError] = useState('');

  const selected = target ?? options.find(option => String(option.channelId) === channel);
  const suggested = selected && matchExpected(selected.requestedModel, models);
  const unavailable = expected && !models.some(row => row.id === expected);
  const auto = tr('自动匹配') + (selected ? ' · ' + (suggested || tr('待确认预期')) : '');

  const effectiveSamples = sampleOverride.trim() ? Number(sampleOverride) : globalSettings.sampleCount;
  const validEffectiveSamples = Number.isSafeInteger(effectiveSamples) && effectiveSamples >= 1 && effectiveSamples <= 3
    ? effectiveSamples
    : globalSettings.sampleCount;
  const globalTimeoutSec = Math.round(globalSettings.timeoutMs / 1000);
  const globalConfidencePct = Math.round(globalSettings.confidenceThreshold * 1000) / 10;

  async function save() {
    if (!selected) return;
    setSaveError('');
    const { channelId, requestedModel, actualModel } = selected;
    const settings: FingerprintTargetUpdateInput = {
      expectedOverride: expected || null,
      scheduled,
      enabled,
      note: note.trim() ? note.trim() : null,
      sampleCountOverride: parseOptionalInt(sampleOverride),
      timeoutMsOverride: parseOptionalSecondsMs(timeoutOverrideSec),
      confidenceThresholdOverride: parseOptionalPercentRatio(confidenceOverridePct),
      alertStreakOverride: parseOptionalInt(streakOverride),
    };
    try {
      await onSave({ channelId, requestedModel, actualModel }, settings);
    } catch (err) {
      // Keep the editor open and preserve all user input on server error.
      setSaveError((err as Error).message || '保存检测目标失败');
    }
  }

  return (
    <CenteredModal
      open
      title={tr(target ? '编辑检测目标' : '添加检测目标')}
      maxWidth={640}
      onClose={onClose}
      closeOnEscape={!saving}
      footer={<>
        <button type="button" className="btn btn-ghost" disabled={saving} onClick={onClose}>{tr('取消')}</button>
        <button type="button" className="btn btn-primary" disabled={saving || !selected} onClick={() => void save()}>
          {saving ? tr('保存中...') : tr('保存')}
        </button>
      </>}
    >
      <div className="fp-form">
        {saveError && <div className="alert alert-error" role="alert">{tr(saveError)}</div>}

        <div>
          <div className="fp-label">{tr('通道与模型')}</div>
          {target ? (
            <>
              <strong>{target.requestedModel}</strong>
              <div>{bindingLabel(target)}</div>
            </>
          ) : (
            <ModernSelect
              searchable
              value={channel}
              onChange={value => { setChannel(value); setExpected(''); }}
              aria-label={tr('通道与模型')}
              placeholder={tr('选择通道与模型')}
              searchPlaceholder={tr('搜索站点、模型或通道编号')}
              emptyLabel={tr('没有可添加的通道与模型')}
              menuMaxHeight={190}
              options={options.map(row => ({
                value: String(row.channelId),
                label: row.requestedModel + ' · ' + row.siteName + ' #' + row.channelId,
                description: bindingLabel(row) + ' · ' + row.actualModel,
              }))}
            />
          )}
          {selected && (
            <div className="fp-note">
              {tr('实际上游模型（只读）')}：{selected.actualModel}
            </div>
          )}
        </div>

        <div>
          <div className="fp-label">{tr('预期模型')}</div>
          <ModernSelect
            searchable
            value={expected}
            onChange={setExpected}
            aria-label={tr('预期模型')}
            disabled={!selected}
            menuMaxHeight={180}
            searchPlaceholder={tr('搜索 Dubias 参考库')}
            emptyLabel={tr('没有找到匹配结果')}
            options={[
              { value: '', label: auto },
              ...(unavailable ? [{ value: expected, label: expected + ' · ' + tr('参考库中未找到') }] : []),
              ...models.map(row => ({
                value: row.id,
                label: row.displayName,
                description: row.id === row.displayName ? undefined : row.id,
              })),
            ]}
          />
          {selected && (!expected && !suggested || unavailable) && (
            <p className="fp-note">{tr('未确认预期模型时只显示候选排名，不触发不符告警。')}</p>
          )}
        </div>

        <div className="fp-switch-row">
          <label className="fp-check">
            <input type="checkbox" checked={enabled} disabled={saving} onChange={e => setEnabled(e.target.checked)} />
            <span>{tr('启用此检测目标')}</span>
          </label>
          <label className="fp-check">
            <input type="checkbox" checked={scheduled} disabled={saving} onChange={e => setScheduled(e.target.checked)} />
            <span>{tr('纳入定时巡检')}</span>
          </label>
        </div>
        {!enabled && (
          <div className="fp-callout fp-callout-muted" role="note">
            {tr('禁用目标后将同时阻止手动运行和自动巡检。')}
          </div>
        )}

        <label className="fp-field">
          <span className="fp-label">{tr('备注')}</span>
          <textarea
            className="fp-text fp-textarea"
            rows={2}
            maxLength={FINGERPRINT_LIMITS.noteMaxLength}
            disabled={saving}
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder={tr('可选备注，例如线路用途或观察说明')}
          />
        </label>

        <div className="fp-overrides">
          <div className="fp-line">
            <strong className="fp-section-label">{tr('参数覆盖（留空即继承全局默认值）')}</strong>
          </div>

          <div className="fp-override-row">
            <div className="fp-line">
              <label className="fp-label" htmlFor="fp-override-samples">{tr('样本数覆盖')}</label>
              <span className={'fp-source-pill ' + (sampleOverride.trim() ? 'is-target' : 'is-global')}>
                {tr(sampleOverride.trim() ? '目标覆盖' : '继承全局')}
              </span>
            </div>
            <div className="fp-override-control">
              <input
                id="fp-override-samples"
                className="fp-text"
                type="number"
                step={1}
                min={FINGERPRINT_LIMITS.sampleCount.min}
                max={FINGERPRINT_LIMITS.sampleCount.max}
                disabled={saving}
                value={sampleOverride}
                onChange={e => setSampleOverride(e.target.value)}
                placeholder={String(globalSettings.sampleCount)}
              />
              {sampleOverride.trim() && (
                <button type="button" className="btn btn-link" disabled={saving} onClick={() => setSampleOverride('')}>
                  {tr('恢复继承')}
                </button>
              )}
            </div>
            <div className="fp-note">
              {tr('全局默认')}：{globalSettings.sampleCount} · {tr('当前生效')}：{sampleOverride.trim() || globalSettings.sampleCount}
            </div>
          </div>

          <div className="fp-override-row">
            <div className="fp-line">
              <label className="fp-label" htmlFor="fp-override-timeout">{tr('单样本超时覆盖（秒）')}</label>
              <span className={'fp-source-pill ' + (timeoutOverrideSec.trim() ? 'is-target' : 'is-global')}>
                {tr(timeoutOverrideSec.trim() ? '目标覆盖' : '继承全局')}
              </span>
            </div>
            <div className="fp-override-control">
              <input
                id="fp-override-timeout"
                className="fp-text"
                type="number"
                step={1}
                min={FINGERPRINT_LIMITS.timeoutMs.min / 1000}
                max={FINGERPRINT_LIMITS.timeoutMs.max / 1000}
                disabled={saving}
                value={timeoutOverrideSec}
                onChange={e => setTimeoutOverrideSec(e.target.value)}
                placeholder={String(globalTimeoutSec)}
              />
              {timeoutOverrideSec.trim() && (
                <button type="button" className="btn btn-link" disabled={saving} onClick={() => setTimeoutOverrideSec('')}>
                  {tr('恢复继承')}
                </button>
              )}
            </div>
            <div className="fp-note">
              {tr('全局默认')}：{globalTimeoutSec}s · {tr('当前生效')}：{timeoutOverrideSec.trim() || globalTimeoutSec}s
            </div>
          </div>

          <div className="fp-override-row">
            <div className="fp-line">
              <label className="fp-label" htmlFor="fp-override-confidence">{tr('置信度阈值覆盖（%）')}</label>
              <span className={'fp-source-pill ' + (confidenceOverridePct.trim() ? 'is-target' : 'is-global')}>
                {tr(confidenceOverridePct.trim() ? '目标覆盖' : '继承全局')}
              </span>
            </div>
            <div className="fp-override-control">
              <input
                id="fp-override-confidence"
                className="fp-text"
                type="number"
                step={0.1}
                min={FINGERPRINT_LIMITS.confidenceThreshold.min * 100}
                max={FINGERPRINT_LIMITS.confidenceThreshold.max * 100}
                disabled={saving}
                value={confidenceOverridePct}
                onChange={e => setConfidenceOverridePct(e.target.value)}
                placeholder={String(globalConfidencePct)}
              />
              {confidenceOverridePct.trim() && (
                <button type="button" className="btn btn-link" disabled={saving} onClick={() => setConfidenceOverridePct('')}>
                  {tr('恢复继承')}
                </button>
              )}
            </div>
            <div className="fp-note">
              {tr('全局默认')}：{globalConfidencePct}% · {tr('当前生效')}：{confidenceOverridePct.trim() || globalConfidencePct}%
            </div>
          </div>

          <div className="fp-override-row">
            <div className="fp-line">
              <label className="fp-label" htmlFor="fp-override-streak">{tr('连续疑似轮数覆盖')}</label>
              <span className={'fp-source-pill ' + (streakOverride.trim() ? 'is-target' : 'is-global')}>
                {tr(streakOverride.trim() ? '目标覆盖' : '继承全局')}
              </span>
            </div>
            <div className="fp-override-control">
              <input
                id="fp-override-streak"
                className="fp-text"
                type="number"
                step={1}
                min={FINGERPRINT_LIMITS.alertStreak.min}
                max={FINGERPRINT_LIMITS.alertStreak.max}
                disabled={saving}
                value={streakOverride}
                onChange={e => setStreakOverride(e.target.value)}
                placeholder={String(globalSettings.alertStreak)}
              />
              {streakOverride.trim() && (
                <button type="button" className="btn btn-link" disabled={saving} onClick={() => setStreakOverride('')}>
                  {tr('恢复继承')}
                </button>
              )}
            </div>
            <div className="fp-note">
              {tr('全局默认')}：{globalSettings.alertStreak} · {tr('当前生效')}：{streakOverride.trim() || globalSettings.alertStreak}
            </div>
          </div>
        </div>

        <div className="fp-callout fp-callout-info" role="note">
          {tr('预计每轮最多发送')} <strong>{validEffectiveSamples}</strong> {tr('次上游请求，会消耗上游 token。保存目标不会立即检测。')}
          {validEffectiveSamples < 3 && (
            <> {tr('少于 3 个样本无法计算校准置信度，仅提供参考排名。')}</>
          )}
        </div>
      </div>
    </CenteredModal>
  );
}

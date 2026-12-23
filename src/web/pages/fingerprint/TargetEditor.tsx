import { useState } from 'react';
import { matchExpected, type FingerprintModel, type FingerprintOption, type FingerprintSelection,
  type FingerprintSettings, type FingerprintTarget } from '../../../shared/fingerprint.js';
import CenteredModal from '../../components/CenteredModal.js';
import ModernSelect from '../../components/ModernSelect.js';
import { tr } from '../../i18n.js';

type Props = {
  target?: FingerprintTarget;
  options: FingerprintOption[];
  models: FingerprintModel[];
  saving: boolean;
  onSave: (selection: FingerprintSelection, settings: FingerprintSettings) => void;
  onClose: () => void;
};

export function bindingLabel(row: FingerprintOption) {
  const account = row.unitId ? 'OAuth #' + row.unitId : tr('账号') + ' #' + row.accountId;
  return row.siteName + ' · ' + account + ' · ' + tr('通道') + ' #' + row.channelId;
}

export function TargetEditor({ target, options, models, saving, onSave, onClose }: Props) {
  const [channel, setChannel] = useState('');
  const [expected, setExpected] = useState(target?.expectedOverride ?? '');
  const [scheduled, setScheduled] = useState(target?.scheduled ?? false);
  const selected = target ?? options.find(option => String(option.channelId) === channel);
  const suggested = selected && matchExpected(selected.requestedModel, models);
  const unavailable = expected && !models.some(row => row.id === expected);
  const auto = tr('自动匹配') + (selected ? ' · ' + (suggested || tr('待确认预期')) : '');
  function save() {
    if (!selected) return;
    const { channelId, requestedModel, actualModel } = selected;
    onSave({ channelId, requestedModel, actualModel }, { expectedOverride: expected || null, scheduled });
  }
  return (
    <CenteredModal open title={tr(target ? '编辑检测目标' : '添加检测目标')} maxWidth={560}
      onClose={onClose} closeOnEscape={!saving} footer={<>
        <button className="btn btn-ghost" disabled={saving} onClick={onClose}>{tr('取消')}</button>
        <button className="btn btn-primary" disabled={saving || !selected} onClick={save}>{tr('保存')}</button>
      </>}>
      <div className="fp-form">
        <div>
          <div className="fp-label">{tr('通道与模型')}</div>
          {target ? <><strong>{target.requestedModel}</strong><div>{bindingLabel(target)}</div></> : (
            <ModernSelect searchable value={channel} onChange={value => { setChannel(value); setExpected(''); }}
              aria-label={tr('通道与模型')} placeholder={tr('选择通道与模型')} searchPlaceholder={tr('搜索站点、模型或通道编号')}
              emptyLabel={tr('没有可添加的通道与模型')} menuMaxHeight={190}
              options={options.map(row => ({ value: String(row.channelId),
                label: row.requestedModel + ' · ' + row.siteName + ' #' + row.channelId,
                description: bindingLabel(row) + ' · ' + row.actualModel }))} />
          )}
          {selected && <div className="fp-note">{tr('上游模型')}：{selected.actualModel}</div>}
        </div>
        <div>
          <div className="fp-label">{tr('预期模型')}</div>
          <ModernSelect searchable value={expected} onChange={setExpected} aria-label={tr('预期模型')}
            disabled={!selected} menuMaxHeight={180} searchPlaceholder={tr('搜索 Dubias 参考库')}
            emptyLabel={tr('没有找到匹配结果')} options={[
              { value: '', label: auto },
              ...(unavailable ? [{ value: expected, label: expected + ' · ' + tr('参考库中未找到') }] : []),
              ...models.map(row => ({ value: row.id, label: row.displayName,
                description: row.id === row.displayName ? undefined : row.id })),
            ]} />
          {selected && (!expected && !suggested || unavailable) && (
            <p className="fp-note">{tr('未确认预期模型时只显示候选排名，不发送不符告警。')}</p>
          )}
        </div>
        <label className="fp-check"><input type="checkbox" checked={scheduled} onChange={e => setScheduled(e.target.checked)} />
          {tr('纳入定时巡检')}</label>
        <p className="fp-note">{tr('每轮最多发送 3 次请求，会消耗上游 token。保存目标不会立即检测。')}</p>
      </div>
    </CenteredModal>
  );
}

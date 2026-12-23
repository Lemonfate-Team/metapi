import { useState } from 'react';
import type { FingerprintSchedule } from '../../../shared/fingerprint.js';
import CenteredModal from '../../components/CenteredModal.js';
import { tr } from '../../i18n.js';

type Props = {
  schedule: FingerprintSchedule;
  count: number;
  saving: boolean;
  onSave: (value: Omit<FingerprintSchedule, 'timeZone'>) => void;
  onClose: () => void;
};

export function scheduleLabel(cron: string) {
  const [minute, hour, ...rest] = cron.split(/\s+/);
  return /^\d+$/.test(hour) && /^\d+$/.test(minute) && rest.join(' ') === '* * *'
    ? tr('每天') + ' ' + hour.padStart(2, '0') + ':' + minute.padStart(2, '0') : cron;
}

export function ScheduleEditor({ schedule, count, saving, onSave, onClose }: Props) {
  const [enabled, setEnabled] = useState(schedule.enabled);
  const [cron, setCron] = useState(schedule.cron);
  return (
    <CenteredModal open title={tr('巡检设置')} onClose={onClose} maxWidth={490} closeOnEscape={!saving}
      footer={<>
        <button className="btn btn-ghost" disabled={saving} onClick={onClose}>{tr('取消')}</button>
        <button className="btn btn-primary" disabled={saving || !cron.trim()}
          onClick={() => onSave({ enabled, cron: cron.trim() })}>{tr('保存')}</button>
      </>}>
      <div className="fp-form">
        <label className="fp-check"><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} />
          {tr('启用定时巡检')}</label>
        <label><span className="fp-label">{tr('巡检时间')} · {schedule.timeZone}</span>
          <input className="fp-text" value={cron} maxLength={100} onChange={e => setCron(e.target.value)} placeholder="0 3 * * *" />
        </label>
        <p className="fp-note">{tr('五段 Cron：分 时 日 月 周。默认每天 03:00，按服务器时区执行。')}</p>
        <div>{tr('已勾选目标')}：{count} · {tr('每次巡检最多请求数')}：{count * 3}</div>
        <p className="fp-note">{tr('只检测勾选的目标，会消耗上游 token。关闭巡检仍可手动检测。')}</p>
      </div>
    </CenteredModal>
  );
}

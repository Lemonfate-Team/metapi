import type { FingerprintAlertState, FingerprintRun } from '../../../shared/fingerprint.js';
import { tr } from '../../i18n.js';

const labels: Record<FingerprintRun['status'], [string, string]> = {
  running: ['检测中', 'info'],
  match: ['与预期一致', 'success'],
  suspected: ['疑似不符', 'warning'],
  partial: ['样本不完整', 'muted'],
  failed: ['检测失败', 'error'],
  interrupted: ['检测中断', 'muted'],
  inconclusive: ['无法判定', 'muted'],
  unconfirmed: ['待确认预期', 'info'],
};

export const ALERT_BADGE_MAP: Record<FingerprintAlertState, [string, string]> = {
  suspected: ['疑似告警', 'warning'],
  suppressed: ['持续异常，已抑制', 'muted'],
  recovered: ['已恢复一致', 'success'],
  failed: ['历史告警失败', 'error'],
  sent: ['历史已发送', 'info'],
  unconfigured: ['历史未配置渠道', 'muted'],
  throttled: ['历史通知冷却中', 'muted'],
};

export function probability(value: number | null) {
  return value === null ? '—' : (Math.floor(value * 1000) / 10).toFixed(1) + '%';
}

export function RunBadge({ run, expectedSamples = 3 }: { run: FingerprintRun | null; expectedSamples?: number }) {
  if (!run) return <span className="badge badge-muted">{tr('未检测')}</span>;
  const [label, tone] = labels[run.status];
  return (
    <span className={'badge badge-' + tone}>
      {tr(label)}{run.status === 'running' && ' ' + run.samples.length + '/' + expectedSamples}
    </span>
  );
}

export function AlertBadge({ alert }: { alert: FingerprintRun['alert'] }) {
  if (!alert) return null;
  const [label, tone] = ALERT_BADGE_MAP[alert];
  return <span className={'badge badge-' + tone}>{tr(label)}</span>;
}

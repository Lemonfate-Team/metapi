import type { FingerprintRun } from '../../../shared/fingerprint.js';
import { tr } from '../../i18n.js';

const labels = {
  running: ['检测中', 'info'], match: ['与预期一致', 'success'], suspected: ['疑似不符', 'warning'],
  partial: ['样本不完整', 'muted'], failed: ['检测失败', 'error'], interrupted: ['检测中断', 'muted'],
  inconclusive: ['无法判定', 'muted'], unconfirmed: ['待确认预期', 'info'],
};

export function probability(value: number | null) {
  return value === null ? '—' : (Math.floor(value * 1000) / 10).toFixed(1) + '%';
}

export function RunBadge({ run }: { run: FingerprintRun | null }) {
  if (!run) return <span className="badge badge-muted">{tr('未检测')}</span>;
  const [label, tone] = labels[run.status];
  return <span className={'badge badge-' + tone}>{tr(label)}{run.status === 'running' && ' ' + run.samples.length + '/3'}</span>;
}

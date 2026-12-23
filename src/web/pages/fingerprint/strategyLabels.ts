import type { FingerprintApiProtocol, FingerprintServiceTier } from '../../../shared/fingerprint.js';

export const API_PROTOCOL_OPTIONS: ReadonlyArray<{
  value: FingerprintApiProtocol;
  label: string;
  shortLabel: string;
}> = [
  { value: 'auto', label: '自动', shortLabel: '自动' },
  { value: 'chat_completions', label: 'Chat Completions', shortLabel: 'Chat' },
  { value: 'responses', label: 'Responses', shortLabel: 'Responses' },
  { value: 'messages', label: 'Messages', shortLabel: 'Messages' },
  { value: 'gemini', label: 'Gemini API', shortLabel: 'Gemini' },
];

export const SERVICE_TIER_OPTIONS: ReadonlyArray<{
  value: FingerprintServiceTier;
  label: string;
  hint: string;
}> = [
  { value: 'default', label: '默认', hint: '不发送服务等级参数。' },
  { value: 'flex', label: 'Flex', hint: '弹性低价档位，响应可能更慢。' },
  { value: 'fast', label: 'Fast', hint: '优先加速档位（Gemini 映射为 priority）。' },
  { value: 'ultrafast', label: 'Ultrafast', hint: '极速档位（Gemini API 不支持）。' },
];

export function protocolLabel(protocol: FingerprintApiProtocol): string {
  return API_PROTOCOL_OPTIONS.find(item => item.value === protocol)?.label ?? protocol;
}

export function protocolShortLabel(protocol: FingerprintApiProtocol): string {
  return API_PROTOCOL_OPTIONS.find(item => item.value === protocol)?.shortLabel ?? protocol;
}

export function serviceTierLabel(tier: FingerprintServiceTier): string {
  return SERVICE_TIER_OPTIONS.find(item => item.value === tier)?.label ?? tier;
}

export function serviceTierHint(tier: FingerprintServiceTier): string {
  return SERVICE_TIER_OPTIONS.find(item => item.value === tier)?.hint ?? '';
}

export function reasoningEffortDisplay(effort: string): string {
  return effort.trim() ? effort.trim() : '不发送';
}

export function boolStrategyLabel(value: boolean): string {
  return value ? '已开启' : '已关闭';
}

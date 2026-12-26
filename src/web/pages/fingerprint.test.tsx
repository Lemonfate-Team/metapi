// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type {
  FingerprintCatalogue,
  FingerprintCatalogueRefreshResult,
  FingerprintRun,
  FingerprintSettingsResponse,
  FingerprintTarget,
} from '../../shared/fingerprint.js';
import { ToastProvider } from '../components/Toast.js';
import { translateText } from '../i18n.js';
import Fingerprint from './Fingerprint.js';

const mocks = vi.hoisted(() => ({
  isMobile: false,
  api: {
    getFingerprintOptions: vi.fn(),
    getFingerprintCatalogue: vi.fn<() => Promise<FingerprintCatalogue>>(),
    refreshFingerprintCatalogue: vi.fn<() => Promise<FingerprintCatalogueRefreshResult>>(),
    getFingerprintSettings: vi.fn<() => Promise<FingerprintSettingsResponse>>(),
    updateFingerprintSettings: vi.fn(),
    getFingerprintTargets: vi.fn<() => Promise<FingerprintTarget[]>>(),
    getFingerprintTargetEffectiveSettings: vi.fn(),
    addFingerprintTarget: vi.fn(),
    updateFingerprintTarget: vi.fn(),
    deleteFingerprintTarget: vi.fn(),
    runFingerprintTarget: vi.fn(),
    getFingerprintRuns: vi.fn<() => Promise<FingerprintRun[]>>(),
    getFingerprintSchedule: vi.fn(),
    updateFingerprintSchedule: vi.fn(),
  },
}));

vi.mock('../api.js', () => ({ api: mocks.api }));
vi.mock('../components/useAnimatedVisibility.js', () => ({
  useAnimatedVisibility: (open: boolean) => ({ shouldRender: open, isVisible: open }),
}));
vi.mock('../components/useIsMobile.js', () => ({
  useIsMobile: () => mocks.isMobile,
}));
vi.mock('../components/ModernSelect.js', () => ({
  default: ({
    value,
    onChange,
    options,
    'aria-label': ariaLabel,
  }: {
    value: string;
    onChange: (value: string) => void;
    options: Array<{ value: string; label: string }>;
    'aria-label'?: string;
  }) => (
    <select aria-label={ariaLabel} value={value} onChange={e => onChange(e.target.value)}>
      {options.map(option => (
        <option key={option.value} value={option.value}>{option.label}</option>
      ))}
    </select>
  ),
}));

const baseSettings: FingerprintSettingsResponse = {
  settings: {
    enabled: true,
    scheduleEnabled: true,
    cron: '0 3 * * *',
    sampleCount: 3,
    timeoutMs: 120000,
    confidenceThreshold: 0.9,
    alertStreak: 2,
    retentionDays: 90,
    apiProtocol: 'auto',
    reasoningEffort: '',
    serviceTier: 'default',
    stream: false,
    parallel: false,
    relaxedMode: false,
    updatedAt: '2026-12-20T01:00:00.000Z',
  },
  timeZone: 'Asia/Shanghai',
  catalogue: {
    status: 'ready',
    version: '2026-12-19T00:00:00.000Z',
    modelCount: 2,
    cached: true,
    lastLoadedAt: '2026-12-20T00:00:00.000Z',
    lastRefreshRequestedAt: null,
    lastError: null,
  },
};

const baseCatalogue: FingerprintCatalogue = {
  version: '2026-12-19T00:00:00.000Z',
  models: [
    { id: 'alpha', displayName: 'Alpha' },
    { id: 'beta', displayName: 'Beta' },
  ],
};

function makeRun(id: number, overrides: Partial<FingerprintRun> = {}): FingerprintRun {
  return {
    id,
    targetId: 1,
    channelId: 10,
    siteId: 1,
    accountId: 5,
    unitId: null,
    actualModel: 'alpha-upstream',
    expectedModel: 'alpha',
    trigger: 'manual',
    status: 'suspected',
    referenceVersion: '2026-12-19T00:00:00.000Z',
    samples: [{ status: 'complete', expected: 300, count: 300, latencyMs: 1200 }],
    candidates: [{ model: 'beta', probability: 0.95 }],
    confidence: 0.95,
    reason: null,
    streak: 2,
    alert: 'suspected',
    createdAt: '2026-12-20T02:00:00.000Z',
    finishedAt: '2026-12-20T02:00:05.000Z',
    ...overrides,
  };
}

const baseTarget: FingerprintTarget = {
  id: 1,
  channelId: 10,
  siteId: 1,
  siteName: 'Primary Site',
  accountId: 5,
  unitId: null,
  requestedModel: 'alpha',
  actualModel: 'alpha-upstream',
  scheduled: true,
  enabled: true,
  expectedOverride: null,
  sampleCountOverride: 2,
  timeoutMsOverride: 30000,
  confidenceThresholdOverride: null,
  alertStreakOverride: null,
  apiProtocolOverride: null,
  reasoningEffortOverride: null,
  serviceTierOverride: null,
  streamOverride: null,
  parallelOverride: null,
  relaxedModeOverride: null,
  note: 'main-route',
  effectiveSettings: {
    targetId: 1,
    globalEnabled: true,
    scheduleEnabled: true,
    targetEnabled: true,
    scheduled: true,
    canRunManual: true,
    canRunScheduled: true,
    sampleCount: { value: 2, source: 'target', globalValue: 3, targetValue: 2 },
    timeoutMs: { value: 30000, source: 'target', globalValue: 120000, targetValue: 30000 },
    confidenceThreshold: { value: 0.9, source: 'global', globalValue: 0.9, targetValue: null },
    alertStreak: { value: 2, source: 'global', globalValue: 2, targetValue: null },
    apiProtocol: { value: 'auto', source: 'global', globalValue: 'auto', targetValue: null },
    reasoningEffort: { value: '', source: 'global', globalValue: '', targetValue: null },
    serviceTier: { value: 'default', source: 'global', globalValue: 'default', targetValue: null },
    stream: { value: false, source: 'global', globalValue: false, targetValue: null },
    parallel: { value: false, source: 'global', globalValue: false, targetValue: null },
    relaxedMode: { value: false, source: 'global', globalValue: false, targetValue: null },
    calibratedConfidenceEligible: false,
  },
  latestRun: makeRun(1),
};

const sampleRuns: FingerprintRun[] = [
  makeRun(1, { alert: 'suspected', status: 'suspected' }),
  makeRun(2, { alert: 'suppressed', status: 'suspected', streak: 3 }),
  makeRun(3, { alert: 'recovered', status: 'match', streak: 0 }),
  makeRun(4, { alert: 'failed', status: 'failed', streak: 0, reason: '上游请求失败或响应格式无效' }),
  makeRun(5, { alert: 'sent', status: 'suspected', streak: 2 }),
];

describe('Fingerprint settings center UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isMobile = false;
    mocks.api.getFingerprintSettings.mockResolvedValue(baseSettings);
    mocks.api.updateFingerprintSettings.mockImplementation(async input => ({
      ...baseSettings,
      settings: { ...input, updatedAt: '2026-12-20T05:00:00.000Z' },
    }));
    mocks.api.getFingerprintCatalogue.mockResolvedValue(baseCatalogue);
    mocks.api.refreshFingerprintCatalogue.mockResolvedValue({
      outcome: 'refresh_requested_cached',
      message: '已请求刷新 Dubias 参考库；SDK 已先返回现有缓存并在后台检查更新，请稍后重新查看版本状态',
      previousVersion: baseCatalogue.version,
      status: baseSettings.catalogue,
      catalogue: baseCatalogue,
    });
    mocks.api.getFingerprintOptions.mockResolvedValue([]);
    mocks.api.getFingerprintTargets.mockResolvedValue([baseTarget]);
    mocks.api.getFingerprintRuns.mockResolvedValue(sampleRuns);
    mocks.api.updateFingerprintTarget.mockResolvedValue({ id: 1 });
  });

  afterEach(() => {
    cleanup();
  });

  async function mountPage() {
    const view = render(
      <MemoryRouter>
        <ToastProvider>
          <Fingerprint />
        </ToastProvider>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(document.body.textContent).toContain('全局检测策略');
    });
    return view;
  }

  it('renders desktop overview, global policy, effective sources, and alert states without notify links', async () => {
    const view = await mountPage();
    const text = document.body.textContent ?? '';
    expect(text).toContain('全局检测策略');
    expect(text).toContain('Asia/Shanghai');
    expect(text).toContain('覆盖');
    expect(text).toContain('全局');
    expect(text).toContain('疑似告警');
    expect(text).toContain('持续异常，已抑制');
    expect(text).toContain('已恢复一致');
    expect(text).toContain('历史告警失败');
    expect(text).toContain('历史已发送');

    const links = Array.from(view.container.querySelectorAll('a')).map(node => node.getAttribute('href'));
    expect(links).not.toContain('/settings/notify');
  });

  it('renders mobile target card content and filter sheet trigger in mobile layout', async () => {
    mocks.isMobile = true;
    await mountPage();
    expect(screen.queryByRole('table')).toBeNull();
    expect(document.body.textContent).toContain('Primary Site');
    expect(document.body.textContent).toContain('alpha');
    expect(screen.getByRole('button', { name: '筛选' })).toBeTruthy();
  });

  it('preserves user edits and shows server error when saving global settings fails', async () => {
    mocks.api.updateFingerprintSettings.mockRejectedValueOnce(new Error('请输入有效的五段 Cron 表达式'));
    const view = await mountPage();

    const cronInput = screen.getByPlaceholderText('0 3 * * *') as HTMLInputElement;
    fireEvent.change(cronInput, { target: { value: 'bad cron' } });

    const form = view.container.querySelector('form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(document.body.textContent).toContain('请输入有效的五段 Cron 表达式');
    });
    expect(cronInput.value).toBe('bad cron');
  });

  it('shows honest catalogue refresh feedback for cached background, loaded, and failed refreshes', async () => {
    await mountPage();
    const refreshBtn = () => screen.getByRole('button', { name: '刷新参考库' });

    fireEvent.click(refreshBtn());
    await waitFor(() => {
      expect(document.body.textContent).toContain('后台检查更新');
    });

    mocks.api.refreshFingerprintCatalogue.mockResolvedValueOnce({
      outcome: 'loaded',
      message: 'Dubias 参考库已更新到新版本',
      previousVersion: baseCatalogue.version,
      status: { ...baseSettings.catalogue, version: '2026-12-22T00:00:00.000Z', modelCount: 3 },
      catalogue: { version: '2026-12-22T00:00:00.000Z', models: [...baseCatalogue.models, { id: 'gamma', displayName: 'Gamma' }] },
    });
    fireEvent.click(refreshBtn());
    await waitFor(() => {
      expect(document.body.textContent).toContain('Dubias 参考库已更新到新版本');
      expect(document.body.textContent).toContain('2026-12-22T00:00:00.000Z');
    });

    mocks.api.getFingerprintSettings.mockResolvedValueOnce({
      ...baseSettings,
      catalogue: { ...baseSettings.catalogue, status: 'error', version: '2026-12-22T00:00:00.000Z', modelCount: 3, cached: true },
    });
    mocks.api.refreshFingerprintCatalogue.mockRejectedValueOnce(
      new Error('刷新 Dubias 参考库失败，请检查网络或本地缓存；当前仍可继续使用已有本地缓存'),
    );
    fireEvent.click(refreshBtn());
    await waitFor(() => {
      expect(document.body.textContent).toContain('刷新 Dubias 参考库失败');
      expect(document.body.textContent).toContain('2026-12-22T00:00:00.000Z');
    });
  });

  it('supports target override reset to null, shows cost notice, and preserves input on save error', async () => {
    mocks.api.updateFingerprintTarget.mockRejectedValueOnce(new Error('样本数覆盖必须是 1–3 的整数'));
    await mountPage();

    fireEvent.click(screen.getByRole('button', { name: '编辑' }));
    await waitFor(() => {
      expect(document.body.textContent).toContain('预计每轮最多发送 2 次上游请求');
      expect(document.body.textContent).toContain('少于 3 个样本无法计算校准置信度');
    });

    const resetButtons = screen.getAllByRole('button', { name: '恢复继承' });
    expect(resetButtons.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(resetButtons[0]);

    const noteTextarea = document.querySelector('textarea') as HTMLTextAreaElement;
    fireEvent.change(noteTextarea, { target: { value: 'edited-note' } });

    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => {
      expect(mocks.api.updateFingerprintTarget).toHaveBeenCalledWith(1, expect.objectContaining({
        sampleCountOverride: null,
        note: 'edited-note',
      }));
      expect(document.body.textContent).toContain('样本数覆盖必须是 1–3 的整数');
    });
    expect((document.querySelector('textarea') as HTMLTextAreaElement).value).toBe('edited-note');
  });

  it('translates fingerprint UI and server strings cleanly into strict English', () => {
    const phrases = [
      '模型指纹',
      '全局检测策略',
      '定时巡检',
      'Dubias 参考库状态',
      '刷新参考库',
      '已请求刷新 Dubias 参考库；SDK 已先返回现有缓存并在后台检查更新，请稍后重新查看版本状态',
      '刷新 Dubias 参考库失败，请检查网络或本地缓存；当前仍可继续使用已有本地缓存',
      '告警与异常结果',
      '疑似告警',
      '持续异常，已抑制',
      '已恢复一致',
      '历史告警失败',
      '历史已发送',
      '参数覆盖（留空即继承全局默认值）',
      '恢复继承',
      '实际上游模型（只读）',
      '检测目标已禁用',
      '全局模型指纹检测已关闭',
      '样本数不足 3 个，仅提供参考排名，无法计算校准置信度',
      '请求协议与取样策略',
      '接口协议',
      '推理强度',
      '服务等级',
      '流式输出',
      '并行请求',
      '宽松模式',
      '清空为不发送',
      '不发送',
      'Gemini API 不支持 ultrafast 服务等级，请选择 default、flex 或 fast',
      'Gemini 推理强度需为 none、minimal、low、medium、high、xhigh 或数字预算',
    ];
    for (const phrase of phrases) {
      const translated = translateText(phrase, 'en');
      expect(translated, phrase).not.toBe('Untranslated');
      expect(translated, phrase).not.toMatch(/[\u3400-\u9fff]/);
    }
  });

  it('allows configuring global protocol, reasoning effort, service tier, and sampling toggles', async () => {
    const view = await mountPage();

    fireEvent.click(screen.getByRole('button', { name: 'Gemini API' }));
    fireEvent.click(screen.getByRole('button', { name: 'high' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fast' }));

    const form = view.container.querySelector('form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(mocks.api.updateFingerprintSettings).toHaveBeenCalledWith(expect.objectContaining({
        apiProtocol: 'gemini',
        reasoningEffort: 'high',
        serviceTier: 'fast',
      }));
    });
  });
});

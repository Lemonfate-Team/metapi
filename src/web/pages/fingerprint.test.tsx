import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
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
vi.mock('react-dom', async () => {
  const actual = await vi.importActual<typeof import('react-dom')>('react-dom');
  return { ...actual, createPortal: (node: unknown) => node };
});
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

function collectText(node: ReactTestInstance): string {
  return (node.children || []).map(child => (typeof child === 'string' ? child : collectText(child))).join('');
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('Fingerprint settings center UI', () => {
  let renderer: ReactTestRenderer | undefined;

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
    renderer?.unmount();
    renderer = undefined;
  });

  async function mountPage() {
    await act(async () => {
      renderer = create(
        <MemoryRouter>
          <ToastProvider>
            <Fingerprint />
          </ToastProvider>
        </MemoryRouter>,
      );
    });
    await flush();
    return renderer!;
  }

  it('renders desktop overview, global policy, effective sources, and alert states without notify links', async () => {
    const view = await mountPage();
    const text = collectText(view.root);
    expect(text).toContain('全局检测策略');
    expect(text).toContain('Asia/Shanghai');
    expect(text).toContain('覆盖');
    expect(text).toContain('全局');
    expect(text).toContain('疑似告警');
    expect(text).toContain('持续异常，已抑制');
    expect(text).toContain('已恢复一致');
    expect(text).toContain('历史告警失败');
    expect(text).toContain('历史已发送');

    const links = view.root.findAllByType('a').map(node => node.props.to || node.props.href);
    expect(links).not.toContain('/settings/notify');
  });

  it('renders MobileCard and filter sheet trigger in mobile layout', async () => {
    mocks.isMobile = true;
    const view = await mountPage();
    expect(view.root.findAllByProps({ className: 'mobile-card' }).length).toBe(1);
    const buttons = view.root.findAllByType('button').map(b => collectText(b));
    expect(buttons).toContain('筛选');
  });

  it('preserves user edits and shows server error when saving global settings fails', async () => {
    mocks.api.updateFingerprintSettings.mockRejectedValueOnce(new Error('请输入有效的五段 Cron 表达式'));
    const view = await mountPage();

    const cronInput = view.root.findAllByType('input').find(node => node.props.placeholder === '0 3 * * *')!;
    await act(async () => {
      cronInput.props.onChange({ target: { value: 'bad cron' } });
    });

    const form = view.root.findByType('form');
    await act(async () => {
      form.props.onSubmit({ preventDefault: () => {} });
    });
    await flush();

    expect(cronInput.props.value).toBe('bad cron');
    expect(collectText(view.root)).toContain('请输入有效的五段 Cron 表达式');
  });

  it('shows honest catalogue refresh feedback for cached background, loaded, and failed refreshes', async () => {
    const view = await mountPage();
    const refreshBtn = () => view.root.findAllByType('button').find(b => collectText(b) === '刷新参考库')!;

    // Cached background refresh
    await act(async () => { refreshBtn().props.onClick(); });
    await flush();
    expect(collectText(view.root)).toContain('后台检查更新');

    // Newly loaded version
    mocks.api.refreshFingerprintCatalogue.mockResolvedValueOnce({
      outcome: 'loaded',
      message: 'Dubias 参考库已更新到新版本',
      previousVersion: baseCatalogue.version,
      status: { ...baseSettings.catalogue, version: '2026-12-22T00:00:00.000Z', modelCount: 3 },
      catalogue: { version: '2026-12-22T00:00:00.000Z', models: [...baseCatalogue.models, { id: 'gamma', displayName: 'Gamma' }] },
    });
    await act(async () => { refreshBtn().props.onClick(); });
    await flush();
    expect(collectText(view.root)).toContain('Dubias 参考库已更新到新版本');
    expect(collectText(view.root)).toContain('2026-12-22T00:00:00.000Z');

    // Failed refresh keeps old cached version visible
    mocks.api.getFingerprintSettings.mockResolvedValueOnce({
      ...baseSettings,
      catalogue: { ...baseSettings.catalogue, status: 'error', version: '2026-12-22T00:00:00.000Z', modelCount: 3, cached: true },
    });
    mocks.api.refreshFingerprintCatalogue.mockRejectedValueOnce(
      new Error('刷新 Dubias 参考库失败，请检查网络或本地缓存；当前仍可继续使用已有本地缓存'),
    );
    await act(async () => { refreshBtn().props.onClick(); });
    await flush();
    const text = collectText(view.root);
    expect(text).toContain('刷新 Dubias 参考库失败');
    expect(text).toContain('2026-12-22T00:00:00.000Z');
  });

  it('supports target override reset to null, shows cost notice, and preserves input on save error', async () => {
    mocks.api.updateFingerprintTarget.mockRejectedValueOnce(new Error('样本数覆盖必须是 1–3 的整数'));
    const view = await mountPage();

    const editBtn = view.root.findAllByType('button').find(b => collectText(b) === '编辑')!;
    await act(async () => { editBtn.props.onClick(); });
    await flush();

    // Cost prompt reflects effective sampleCount = 2
    expect(collectText(view.root)).toContain('预计每轮最多发送 2 次上游请求');
    expect(collectText(view.root)).toContain('少于 3 个样本无法计算校准置信度');

    // Reset sample count override to inherit global (empty -> null)
    const resetButtons = view.root.findAllByType('button').filter(b => collectText(b) === '恢复继承');
    expect(resetButtons.length).toBeGreaterThanOrEqual(2);
    await act(async () => { resetButtons[0].props.onClick(); });

    const noteTextarea = view.root.findByType('textarea');
    await act(async () => {
      noteTextarea.props.onChange({ target: { value: 'edited-note' } });
    });

    const saveBtn = view.root.findAllByType('button').find(b => collectText(b) === '保存')!;
    await act(async () => { saveBtn.props.onClick(); });
    await flush();

    expect(mocks.api.updateFingerprintTarget).toHaveBeenCalledWith(1, expect.objectContaining({
      sampleCountOverride: null,
      note: 'edited-note',
    }));
    // Modal stays open & preserves input on failure
    expect(view.root.findByType('textarea').props.value).toBe('edited-note');
    expect(collectText(view.root)).toContain('样本数覆盖必须是 1–3 的整数');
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

    const geminiBtn = view.root.findAllByType('button').find(b => collectText(b) === 'Gemini API')!;
    const highChip = view.root.findAllByType('button').find(b => collectText(b) === 'high')!;
    const fastBtn = view.root.findAllByType('button').find(b => collectText(b) === 'Fast')!;
    await act(async () => {
      geminiBtn.props.onClick();
      highChip.props.onClick();
      fastBtn.props.onClick();
    });

    const form = view.root.findByType('form');
    await act(async () => {
      form.props.onSubmit({ preventDefault: () => {} });
    });
    await flush();

    expect(mocks.api.updateFingerprintSettings).toHaveBeenCalledWith(expect.objectContaining({
      apiProtocol: 'gemini',
      reasoningEffort: 'high',
      serviceTier: 'fast',
    }));
  });
});
